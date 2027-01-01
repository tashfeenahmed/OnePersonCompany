import { test } from "node:test";
import assert from "node:assert/strict";
import { clearWords, plainMessage, tripWords, type TripFacts } from "./alert-words.ts";
import { judge } from "./engine.ts";

const Z = "Europe/Dublin";
const NOW = new Date("2026-09-24T10:40:00Z");
const base = (p: Partial<TripFacts>): TripFacts => ({
  rule: "Rule", skill: "x", path: "y", op: ">", threshold: 0, window_minutes: null, observed: 1, previous: 0,
  message: "", context: null, ts: "2026-09-24T10:32:37Z", cleared_at: null, recovery_message: null, venture: null, ...p,
});
const say = (w: { emoji: string; head: string; lines: string[] }) => [`${w.emoji} ${w.head}`, ...w.lines].join("\n");

test("disk: the box by name, from the snapshot the rule read", () => {
  const t = base({ rule: "A box is filling up", skill: "fleet", path: "totals.fullestDisk.percent", threshold: 85, observed: 86.6 });
  const doc = { totals: { fullestDisk: { box: "Web box", mount: "/", percent: 86.6 } } };
  assert.equal(say(tripWords(t, doc, Z, NOW)), "💾 Disk is 87% full on Web box");
  const later = { totals: { fullestDisk: { box: "Build box", mount: "/", percent: 79.5 } } };
  assert.equal(
    say(clearWords({ ...t, cleared_at: "2026-09-24T19:02:48Z" }, later, Z, NOW, doc)),
    "✅ Disk on Web box is back under 85%\nIt lasted 8 h 30 min.",
    "the box that filled up, not whichever is fullest now",
  );
  assert.equal(say(tripWords(t, null, Z, NOW)), "💾 Disk is 87% full on one of your boxes", "a pruned snapshot still says what happened");
});

test("sites: the names, and a DNS-wide failure blamed on this box's internet", () => {
  const t = base({ rule: "A site is not answering", skill: "uptime", path: "summary.down", observed: 24 });
  const dns = (host: string) => ({ host, current: { ok: false, status: null, error: `EAI_AGAIN — getaddrinfo EAI_AGAIN ${host}` } });
  const doc = { hosts: [dns("helpdock.example"), dns("planfinder.example"), dns("acme.example"), ...Array.from({ length: 21 }, (_, i) => dns(`s${i}.com`)), { host: "up.com", current: { ok: true } }] };
  assert.equal(
    say(tripWords(t, doc, Z, NOW)),
    "🔴 24 sites aren't responding: helpdock.example, planfinder.example, acme.example, +21 more\n" +
      "Every check failed at the address lookup, so it's probably this box's internet rather than the sites.",
  );
  const one = { hosts: [{ host: "maple.example", current: { ok: false, status: 502, error: null } }] };
  assert.equal(say(tripWords({ ...t, observed: 1 }, one, Z, NOW)), "🔴 maple.example isn't responding\nIt answered with error 502.");
});

test("MRR: which way, by how much, and what it is now — never the JSON path", () => {
  const t = base({ rule: "MRR moved for Cedar", skill: "stripe", path: "byVenture.v-cedar.mrrAbsDelta", threshold: 20, observed: 29, venture: "Cedar" });
  const doc = { byVenture: { "v-cedar": { name: "Cedar", currency: "USD", mrr: 15, previousMrr: 44, mrrDelta: -29 } } };
  const text = say(tripWords(t, doc, Z, NOW));
  assert.equal(text, "📉 Cedar MRR is down $29/mo\nNow $15/mo, was $44/mo.");
  assert.ok(!text.includes("v-cedar"));
  assert.equal(say(tripWords(t, null, Z, NOW)), "📊 Cedar MRR moved by $29/mo");
});

test("signups and page views out of their usual range, from the anomaly pass's sentence", () => {
  const t = base({
    rule: "Maple · signups changed unusually", skill: "insights", path: "daily.value", op: "changed", observed: 8,
    message: "Maple · signups: 8 signups on 2026-09-23; expected 0.0–5.0 from 28 prior days (2026-08-25–2026-09-21).",
    recovery_message: "Maple · signups returned to its baseline range: 0 signups on 2026-09-24.",
  });
  assert.equal(say(tripWords(t, null, Z, NOW)), "📈 Maple had 8 signups yesterday\nMore than usual: normally 0–5 a day.");
  assert.equal(clearWords(t, null, Z, NOW).head, "Maple signups are back to normal (0 signups today)");
  const views = base({ message: "Example App · pageviews: 17000 views on 2026-09-23; expected 5000.0–13000.0 from 28 prior days (x)." });
  assert.equal(tripWords(views, null, Z, NOW).head, "Example App had 17,000 page views yesterday");
});

test("failed payments and expiring domains", () => {
  const pay = base({ rule: "A payment failed today", skill: "stripe", path: "charges[0].failed", observed: 11 });
  assert.equal(
    say(tripWords(pay, { charges: [{ failed: 11, blocked: 5, declined: 6 }] }, Z, NOW)),
    "❌ 11 payments failed today\n5 blocked by Stripe's fraud checks, 6 declined by the bank.",
  );
  const dom = base({ rule: "A domain expires within 30 days", skill: "domains", path: "summary.expiring30", observed: 1 });
  assert.equal(
    say(tripWords(dom, { domains: [{ name: "example.net", expiresInDays: 12, autoRenew: false }, { name: "x.co", expiresInDays: 200 }] }, Z, NOW)),
    "📅 example.net expires in 12 days\nAuto-renew is off.",
  );
});

test("a rule with no reading of its own says its name and the figure against its line", () => {
  const t = base({ rule: "Pageviews dropped by half against last week", skill: "umami", path: "portfolio.window.pageviews", op: "dropped_by_pct", threshold: 50, window_minutes: 10_080, observed: 1200, previous: 3000 });
  assert.equal(say(tripWords(t, null, Z, NOW)), "⚠️ Pageviews dropped by half against last week\nDown 60% on last week: 3,000 → 1,200.");
  const custom = base({ rule: "Queue too long", skill: "ops", path: "queue.length", op: ">", threshold: 10, observed: 14, venture: "Maple" });
  assert.equal(say(tripWords(custom, null, Z, NOW)), "⚠️ Queue too long (Maple)\nIt's at 14, above your limit of 10.");
});

test("new errors: how many, the first two by project, and a stranger's title quoted and cut", () => {
  const t = base({ rule: "A new error appeared", skill: "glitchtip", path: "summary.justAppeared", observed: 2 });
  const issue = (projectName: string, title: string, firstSeen: string) => ({ projectName, title, firstSeen });
  const doc = { summary: { issues: [
    issue("Acme Web", `${"x".repeat(200)}`, "2026-09-24T09:00:00Z"),
    issue("Acme Server", "Connection refused", "2026-09-24T01:00:00Z"),
    issue("Acme Web", "An old one", "2026-09-01T01:00:00Z"),
  ] } };
  const w = tripWords(t, doc, Z, NOW);
  assert.equal(w.head, "2 new errors");
  assert.equal(w.lines.length, 2);
  assert.ok(w.lines[0]!.length < 110);
  assert.equal(w.lines[1], "Acme Server: “Connection refused”");
  assert.equal(tripWords({ ...t, observed: 1 }, null, Z, NOW).head, "1 new error");
  assert.equal(clearWords(t, null, Z, NOW).head, "No new errors for three hours");
  const spike = base({ message: "Acme Web · errors: 400 errors on 2026-09-23; expected 0.0–20.0 from 28 prior days (x)." });
  assert.equal(tripWords(spike, null, Z, NOW).head, "Acme Web had 400 errors yesterday");
});

test("the engine's sentence loses its path and keeps its figures", () => {
  const rule = (path: string, op: string, threshold: number) => ({ name: "Rule", path, op, threshold, window_minutes: 10_080 }) as Parameters<typeof judge>[0];
  const say = (r: Parameters<typeof judge>[0], value: number, h: Partial<Parameters<typeof judge>[2]> = {}, name = "A box is filling up: ") =>
    plainMessage(name + judge(r, value, { previous: null, windowStart: null, ...h }).message);
  const disk = rule("totals.fullestDisk.percent", ">", 85);
  assert.equal(say(disk, 86.1), "A box is filling up. It's at 86.1%, above your limit of 85%.");
  assert.equal(say(disk, 82.1, {}, "Tested — "), "Tested. It's at 82.1%, inside your limit of 85%.");
  assert.equal(say(rule("byVenture.v-cedar.renewalRate", "<", 0.9), 0.87, {}, "Renewals fell: "), "Renewals fell. It's at 0.87, below your limit of 0.9.");
  assert.equal(say(rule("summary.open", "changed", 0), 5, { previous: 3 }, "Open changed: "), "Open changed. It went from 3 to 5.");
  assert.equal(
    say(rule("totals.views", "dropped_by_pct", 50), 400, { windowStart: { ts: "2026-09-17T10:00:00Z", value: 1000 } }, "Views dropped: "),
    "Views dropped. Down 60%, from 1,000 to 400. Your limit is a drop of 50%.",
  );
  assert.equal(plainMessage("The report could not be read."), "The report could not be read.", "any other sentence is left alone");
});
