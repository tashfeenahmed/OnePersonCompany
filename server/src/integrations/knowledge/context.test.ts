/** The open context is written by several hands, so what is tested is that
 *  nobody's text is lost and that it only reaches the readers it is meant for. */
import test from "node:test";
import assert from "node:assert/strict";
import { db, now } from "../../db.ts";
import { knowledgeRoutes } from "./routes.ts";
import { SKILLS } from "./skills.ts";
import { factsForPrompt } from "./store.ts";
import {
  MAX_CONTEXT,
  MAX_LINE,
  MAX_VERSIONS,
  appendContext,
  byLabel,
  contextForPrompt,
  readContext,
  undoContext,
  writeContext,
} from "./context.ts";

function makeVenture(slug: string): string {
  const id = `v-${slug}`;
  db.prepare(
    `INSERT OR REPLACE INTO ventures
       (id, slug, name, description, website, host, stage, color, color_source,
        position, brand, created_at, updated_at)
     VALUES (?,?,?,?,?,?,'launched','#888','default',0,'{}',?,?)`,
  ).run(id, slug, slug, "", null, null, now(), now());
  return id;
}
const send = (method: string, path: string, body: unknown) =>
  knowledgeRoutes.request(path, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

test("a venture with no context reads as empty and gives a prompt nothing", () => {
  const id = makeVenture("ctx-empty");
  assert.deepEqual(readContext(id), { body: "", updatedAt: null, updatedBy: null, versions: 0 });
  assert.equal(contextForPrompt(id), null);
  assert.equal(undoContext(id).ok, false);
});

test("a save from a stale page is refused and changes nothing", () => {
  const id = makeVenture("ctx-stale");
  writeContext({ ventureId: id, body: "First.", by: "owner", expected: null });
  const seen = readContext(id).updatedAt;
  appendContext({ ventureId: id, line: "The client said yes.", by: "agent" });
  const out = writeContext({ ventureId: id, body: "Second.", by: "owner", expected: seen });
  assert.equal(out.ok === false && out.status, 409);
  assert.match(readContext(id).body, /First\.[\s\S]*The client said yes\./);
});

test("two writes in the same millisecond still have different dates", () => {
  const id = makeVenture("ctx-fast");
  const dates = new Set<string | null>();
  for (let i = 0; i < 20; i++) {
    writeContext({ ventureId: id, body: `v${i}`, by: "owner" });
    dates.add(readContext(id).updatedAt);
  }
  assert.equal(dates.size, 20);
});

test("lines go under one log, in order, and a repeat is not added twice", () => {
  const id = makeVenture("ctx-lines");
  writeContext({ ventureId: id, body: "## What it is\nA thing.", by: "owner" });
  appendContext({ ventureId: id, line: "One\n## Not a heading", by: "agent" });
  appendContext({ ventureId: id, line: "Two", by: "seo" });
  const again = appendContext({ ventureId: id, line: "Two", by: "agent" });
  assert.equal(again.ok && again.added, false);
  const d = now().slice(0, 10);
  assert.equal(
    readContext(id).body,
    `## What it is\nA thing.\n\n## Log\n- ${d} (agent): One ## Not a heading\n- ${d} (seo): Two`,
  );
});

test("a section written after the log is not broken into", () => {
  const id = makeVenture("ctx-after");
  writeContext({ ventureId: id, body: "## Log\n- old\n\n## Rules\nBe kind.", by: "owner" });
  appendContext({ ventureId: id, line: "New", by: "agent" });
  assert.match(readContext(id).body, /## Rules\nBe kind\.\n\n## Log\n- .*New$/);
});

test("undo steps back one change at a time, and the history is bounded", () => {
  const id = makeVenture("ctx-undo");
  for (const b of ["a", "b", "c"]) writeContext({ ventureId: id, body: b, by: "owner" });
  undoContext(id);
  assert.equal(readContext(id).body, "b");
  undoContext(id);
  assert.equal(readContext(id).body, "a");
  for (let i = 0; i < MAX_VERSIONS + 10; i++) writeContext({ ventureId: id, body: `n${i}`, by: "owner" });
  assert.equal(readContext(id).versions, MAX_VERSIONS);
});

test("too long is refused, for the page and for a line that would overfill it", () => {
  const id = makeVenture("ctx-long");
  assert.equal(writeContext({ ventureId: id, body: "x".repeat(MAX_CONTEXT + 1), by: "owner" }).ok, false);
  assert.equal(appendContext({ ventureId: id, line: "x".repeat(MAX_LINE + 1), by: "agent" }).ok, false);
  assert.equal(appendContext({ ventureId: id, line: "  ", by: "agent" }).ok, false);
  writeContext({ ventureId: id, body: "x".repeat(MAX_CONTEXT), by: "owner" });
  assert.equal(appendContext({ ventureId: id, line: "more", by: "agent" }).ok, false);
});

test("the prompt carries the page whole; the public copy block does not carry it at all", () => {
  const id = makeVenture("ctx-private");
  writeContext({ ventureId: id, body: "Client project for Acme.", by: "owner" });
  assert.match(contextForPrompt(id)!, /private[\s\S]*Client project for Acme\.$/);
  assert.equal(factsForPrompt(id), null);
});

test("a label cannot break the line it is written in", () => {
  assert.equal(byLabel("seo) : x\n- fake", "agent"), "seo : x - fake");
  assert.equal(byLabel(7, "agent"), "agent");
});

test("the routes: write, conflict, append, undo, unknown venture", async () => {
  makeVenture("ctx-routes");
  const venture = "ctx-routes";
  assert.equal((await send("PUT", "/context", { venture, body: "Hello.", expected: null })).status, 200);
  assert.equal((await send("PUT", "/context", { venture, body: "Bye.", expected: null })).status, 409);
  assert.equal((await send("PUT", "/context", { venture })).status, 400);
  assert.equal((await send("POST", "/context/lines", { venture, line: "Shipped." })).status, 200);
  const doc = (await (await knowledgeRoutes.request(`/context?venture=${venture}`)).json()) as {
    body: string;
    updatedBy: string;
  };
  assert.match(doc.body, /Hello\.[\s\S]*\(agent\): Shipped\.$/);
  assert.equal(doc.updatedBy, "agent");
  assert.equal((await send("POST", "/context/undo", { venture })).status, 200);
  assert.equal((await knowledgeRoutes.request("/context?venture=nobody")).status, 404);
});

test("an agent can add a line and has no action that replaces the page", () => {
  const actions = SKILLS[0]?.actions ?? [];
  assert.ok(actions.some((a) => a.key === "add_context"));
  assert.equal(actions.some((a) => a.path === "/api/knowledge/context"), false);
});
