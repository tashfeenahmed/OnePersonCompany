import { test } from "node:test";
import assert from "node:assert/strict";
import { db, demandOrderedTerms, demandQueries, demandQueryOwed, writeDemandQuery } from "../db.ts";

const row = (term: string, status: string, items: number | null = null) => ({
  source: "reddit",
  term,
  status,
  tier: status === "ok" ? "feed+token" : null,
  items,
  error: status === "skipped" ? "not asked — budget" : null,
});
const get = (term: string) => demandQueries("reddit").find((q) => q.term === term)!;

test("a deferral keeps the phrase's last real answer and only stamps deferred_at", () => {
  db.exec("DELETE FROM demand_queries");
  writeDemandQuery(row("long video to shorts", "ok", 7));
  const answered = get("long video to shorts");
  writeDemandQuery(row("long video to shorts", "skipped"));
  const after = get("long video to shorts");
  assert.equal(after.status, "ok");
  assert.equal(after.items, 7);
  assert.equal(after.tier, "feed+token");
  assert.equal(after.asked_at, answered.asked_at);
  assert.ok(after.deferred_at);
  assert.equal(demandQueryOwed(after), true);
});

test("a phrase never answered is still written as skipped", () => {
  db.exec("DELETE FROM demand_queries");
  writeDemandQuery(row("fidget app", "skipped"));
  const q = get("fidget app");
  assert.equal(q.status, "skipped");
  assert.ok(q.deferred_at);
  assert.equal(demandQueryOwed(q), true);
});

test("a real answer clears the deferral", () => {
  db.exec("DELETE FROM demand_queries");
  writeDemandQuery(row("shared shopping list", "ok", 2));
  writeDemandQuery(row("shared shopping list", "skipped"));
  writeDemandQuery(row("shared shopping list", "ok", 3));
  const q = get("shared shopping list");
  assert.equal(q.items, 3);
  assert.equal(q.deferred_at, null);
  assert.equal(demandQueryOwed(q), false);
});

test("a deferral does not move a phrase ahead of an older answer", () => {
  db.exec("DELETE FROM demand_queries");
  for (const [term, at] of [["a", "2026-01-01"], ["c", "2026-01-02"], ["b", "2026-01-03"]] as const) {
    writeDemandQuery(row(term, "ok", 1));
    db.prepare("UPDATE demand_queries SET asked_at = ? WHERE term = ?").run(at, term);
  }
  writeDemandQuery(row("b", "skipped"));
  assert.deepEqual(demandOrderedTerms("reddit", ["b", "c", "a", "d"]), ["d", "a", "c", "b"]);
});
