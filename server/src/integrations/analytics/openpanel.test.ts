/** OpenPanel end to end against a fake one, and the choice between it and Umami. */
import test, { after, mock } from "node:test";
import assert from "node:assert/strict";
import { fakeOpenPanel } from "../../../test/fakes.ts";
import { create, writeCredentials } from "../../accounts.ts";
import { db, now, upsertPlugin } from "../../db.ts";
import { trafficSeries } from "../insights/providers.ts";
import { breaker } from "../../shared/pool.ts";
import { packetFor } from "../pipeline/evidence.ts";
import { segmentsFor } from "../webanalytics/segments.ts";
import * as op from "./openpanel.ts";
import { collectOpenPanel } from "./openpanel-collect.ts";
import { openPanelProjects } from "./openpanel-store.ts";
import { openPanelRoutes, openPanelSites } from "./openpanel-route.ts";
import { chosenSites, linkedSites, trafficDocument, trafficRoutes } from "./traffic.ts";
import { portfolioOf } from "./umami-route.ts";
import { markClock } from "./store.ts";
import { isoDay, dayStart } from "./umami.ts";

const ROOT = "00000000-0000-4000-8000-000000000001";
const READ = "00000000-0000-4000-8000-000000000002";
const WRITE = "00000000-0000-4000-8000-000000000003";
const fake = await fakeOpenPanel({
  projects: [
    { id: "acme-web", name: "Acme Web", domain: "https://acme.example", types: ["website"], daily: 100 },
    { id: "acme-mobile", name: "Acme Mobile", types: ["app"], daily: 50, sinceDays: 40 },
    { id: "new-web", name: "New Web", domain: "https://new.example", daily: 0 },
    { id: "slow-web", name: "Slow Web", domain: "https://slow.example", daily: 9, broken: true },
  ],
  clients: [
    { id: ROOT, secret: "s-root", type: "root" },
    { id: READ, secret: "s-read", type: "read", project: "acme-web" },
    { id: WRITE, secret: "s-write", type: "write", project: "acme-web" },
  ],
});
after(() => fake.close());
const root = { url: fake.api, "client-id": ROOT, "client-secret": "s-root" };
const read = { url: fake.api, "client-id": READ, "client-secret": "s-read" };

function connect(label: string, values: Record<string, string>) {
  upsertPlugin("openpanel", true, null);
  writeCredentials(create("openpanel", label), "openpanel", ["url", "client-id", "client-secret", "project-id"], values);
}

test("the API address keeps its path, and only http(s) is an address", () => {
  assert.equal(op.normaliseUrl("https://analytics.example.com/api/"), "https://analytics.example.com/api");
  assert.equal(op.normaliseUrl("ftp://example.com"), null);
  assert.equal(op.normaliseUrl("https://a:b@example.com"), null);
});

test("a project's kind: the type, the domain, then the last word of its name", () => {
  const kind = (name: string, domain: string | null = null, types: string[] = []) => op.kindOf({ name, domain, types });
  assert.equal(kind("Acme Web"), "web");
  assert.equal(kind("Acme Mobile"), "app");
  assert.equal(kind("Acme Server"), "server");
  assert.equal(kind("Acme Desktop"), "app");
  assert.equal(kind("Acme", "https://acme.example"), "web");
  assert.equal(kind("Acme Web", null, ["app"]), "app");
  assert.equal(kind("Acme"), null, "nothing said, so nothing is claimed");
});

test("an overview: a rate over no sessions is not measured, and a missing summary is an error", () => {
  const o = op.parseOverview({
    summary: { unique_visitors: 8, total_sessions: 10, total_screen_views: 30, bounce_rate: 40, avg_session_duration: 95.4 },
    series: [
      { date: "2026-09-02 00:00:00", unique_visitors: 0, total_sessions: 0, total_screen_views: 0, bounce_rate: 0, avg_session_duration: 0 },
      { date: "2026-09-01 00:00:00", unique_visitors: 8, total_sessions: 10, total_screen_views: 30, bounce_rate: 40, avg_session_duration: 95.4 },
    ],
  });
  assert.deepEqual(o.window, { pageviews: 30, visitors: 8, sessions: 10, bounceRate: 40, avgSeconds: 95 });
  assert.deepEqual(o.days.map((d) => d.day), ["2026-09-01", "2026-09-02"]);
  assert.equal(o.days[1]!.bounceRate, null);
  assert.equal(o.days[1]!.avgSeconds, null);
  assert.throws(() => op.parseOverview({ data: [] }), /without a summary/);
});

test("a root client lists the organisation; a read client answers for its own project and no other", async () => {
  const all = await op.open(root);
  assert.equal(all.client, "root");
  assert.equal(all.projects.length, 4);
  const one = await op.open(read);
  assert.equal(one.client, "read");
  assert.deepEqual(one.projects.map((p) => p.id), ["acme-web"]);
  assert.equal(await op.verify(root), null);
  assert.equal(await op.verify(read), null);
  assert.match((await op.verify({ ...read, "project-id": "acme-mobile" }))!, /belongs to a different project/);
  assert.match((await op.verify({ ...root, "project-id": "nothing" }))!, /no project with the ID/);
});

test("verify tells a write client, a wrong secret and a wrong address apart", async () => {
  assert.match((await op.verify({ ...root, "client-id": WRITE, "client-secret": "s-write" }))!, /write client.*cannot read/);
  assert.match((await op.verify({ ...root, "client-secret": "wrong" }))!, /check the client ID and its secret/);
  assert.match((await op.verify({ ...root, "client-id": "not-a-uuid" }))!, /UUID/);
  assert.match((await op.verify({ ...root, url: fake.url }))!, /The OpenPanel API is at .*\/api\. Use that address/);
});

test("a rate limit is waited out once, and then it is an error", async (t) => {
  const replies = [429, 200, 429, 429];
  const calls: number[] = [];
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: Date.now() });
  t.after(() => mock.timers.reset());
  t.mock.method(globalThis, "fetch", async () => {
    calls.push(Date.now());
    const status = replies.shift()!;
    return new Response(JSON.stringify(status === 200 ? ["signup"] : { message: "Too many requests" }), { status });
  });
  const settle = async <T,>(p: Promise<T>) => {
    let done = false;
    p.then(() => (done = true), () => (done = true));
    while (!done) {
      await new Promise((r) => setImmediate(r));
      mock.timers.tick(1000);
    }
    return p;
  };
  const session = op.openSession(root);
  assert.deepEqual(await settle(op.eventNames(session, "acme-web")), ["signup"]);
  assert.ok(calls[1]! - calls[0]! >= 10_000, "a whole window of the limit");
  await assert.rejects(settle(op.eventNames(session, "acme-web")), /429/);
  assert.equal(calls.length, 4);
});

test("one bad project is not the instance; three in a row are, and a refusal is at once", () => {
  const b = breaker();
  b.failed("a", 500);
  b.failed("b", 0);
  b.ok();
  b.failed("c", 500);
  b.failed("d", 500);
  assert.equal(b.stopped, null);
  b.failed("e", 502);
  assert.equal(b.stopped, "e");
  const refused = breaker();
  refused.failed("no", 401);
  assert.equal(refused.stopped, "no");
});

test("a collection: kinds apart, one failure on its own row, and nothing claimed before the first visit", async () => {
  connect("Everything", root);
  fake.seen.length = 0;
  const r = await collectOpenPanel();
  assert.equal(r.ok, true);
  assert.match(r.error!, /Slow Web: HTTP 500/);
  assert.ok(fake.seen.every((s) => s.method === "GET"));

  const by = new Map(openPanelSites(90).map((s) => [s.entity, s]));
  const web = by.get("acme-web")!;
  assert.equal(web.kind, "web");
  assert.equal(web.window!.visits, 3000);
  assert.equal(web.window!.pageviews, 9000);
  assert.equal(web.window!.bounceRate, 40);
  assert.equal(web.window!.totaltime, null, "the API does not give it");
  assert.equal(web.deltas!.pageviews, 0);
  assert.deepEqual(web.top.pages[0], { name: "/", count: 4500 });
  assert.deepEqual(web.top.events.map((e) => e.name).sort(), ["purchase", "signup"], "its own bookkeeping events are not events");
  assert.equal(web.days.length, 89, "ninety back from today, which is not over");

  const app = by.get("acme-mobile")!;
  assert.equal(app.kind, "app");
  assert.equal(app.previous, null, "it began inside the window before, which is not growth");
  assert.equal(app.days.length, 40);

  assert.equal(by.get("new-web")!.window, null, "no visit yet is not measured, not zero");
  assert.equal(by.get("slow-web")!.window, null);
  assert.match(by.get("slow-web")!.error!, /500/);

  fake.seen.length = 0;
  await collectOpenPanel();
  assert.equal(fake.seen.length, 1, "the project list, and nothing that is not due");
});

test("one project's audience and journeys, counted in sessions and said to be", async () => {
  const doc = (await (await openPanelRoutes.request("/projects/acme-web")).json()) as {
    audience: { dimension: string; counts: string; values: { name: string; count: number }[] }[];
    events: { event: string; occurrences: number; sessions: number }[];
    flow: { steps: { name: string }[] };
    funnel: unknown;
  };
  const country = doc.audience.find((a) => a.dimension === "country")!;
  assert.equal(country.counts, "sessions");
  assert.deepEqual(country.values[0], { name: "IE", count: 1500 });
  assert.equal(doc.events.find((e) => e.event === "signup")!.sessions, 300);
  assert.equal(doc.flow.steps[1]!.name, "signup");
  assert.equal(doc.funnel, null, "no conversion events are named, so it was not measured");
  const segments = segmentsFor("acme-web", 30)!;
  assert.equal(segments.source, "openpanel");
  assert.equal(segments.adjusted.visitors.excluded, 0, "no bot guess on a source it was not made for");
  assert.ok(segments.refusals.length);
});

test("a read client on a project another connection reads does not count it twice", async () => {
  connect("One project", read);
  const r = await collectOpenPanel();
  assert.match(r.error!, /not read twice/);
  assert.equal(openPanelProjects().filter((p) => p.project_id === "acme-web").length, 1);
});

/* ---------------------------------------------------- umami or openpanel */

function ventures() {
  db.exec("DELETE FROM ventures; DELETE FROM venture_links;");
  const add = db.prepare(
    `INSERT INTO ventures (id, slug, name, description, website, host, stage, color, color_source, position, brand, created_at, updated_at)
     VALUES (?,?,?,'','',?,'launched','#000','auto',0,'{}',?,?)`,
  );
  add.run("v-acme", "acme", "Acme", "acme.example", now(), now());
  add.run("v-new", "new", "New", "new.example", now(), now());
}
const link = (venture: string, plugin: string, entity: string) =>
  db.prepare("INSERT INTO venture_links (venture_id, plugin, entity, label, source, created_at) VALUES (?,?,?,NULL,'owner',?)").run(venture, plugin, entity, now());
function umami() {
  upsertPlugin("umami", true, null);
  const account = create("umami", "Umami").id;
  const site = db.prepare("INSERT INTO umami_websites (account_id, website_id, name, domain, seen_at) VALUES (?,?,?,?,?)");
  const window = db.prepare(
    `INSERT INTO umami_windows (account_id, website_id, window_days, start_day, end_day, pageviews, visitors, visits, bounces, totaltime,
       prev_pageviews, prev_visitors, prev_visits, prev_bounces, prev_totaltime, seen_at)
     VALUES (?,?,30,?,?,1000,400,500,200,50000,800,300,400,160,40000,?)`,
  );
  const day = db.prepare("INSERT INTO umami_days (account_id, website_id, day, pageviews, sessions) VALUES (?,?,?,?,?)");
  for (const [id, domain] of [["u-acme", "acme.example"], ["u-blog", "blog.acme-notes.example"], ["u-new", "new.example"], ["u-other", "other.example"]] as const) {
    site.run(account, id, id, domain, now());
    window.run(account, id, isoDay(dayStart(30)), isoDay(dayStart(1)), now());
    day.run(account, id, isoDay(dayStart(1)), 33, 16);
  }
}

test("a venture measured by both is OpenPanel's alone, and what was left out is named", () => {
  ventures();
  umami();
  link("v-acme", "umami", "u-acme");
  link("v-acme", "umami", "u-blog");
  link("v-acme", "openpanel", "acme-web");
  link("v-acme", "openpanel", "acme-mobile");
  link("v-new", "umami", "u-new");
  link("v-new", "openpanel", "new-web");

  const { sites, replaced } = chosenSites();
  assert.deepEqual(sites.map((s) => `${s.source}:${s.website_id}`).sort(), ["openpanel:acme-web", "umami:u-new", "umami:u-other"]);
  assert.deepEqual(replaced.map((r) => r.website_id).sort(), ["u-acme", "u-blog"], "the venture's other site too");
  assert.deepEqual(linkedSites("v-acme").map((s) => s.website_id), ["acme-web"], "and the app is not a website");
  assert.deepEqual(linkedSites("v-new").map((s) => s.website_id), ["u-new"], "Umami stands until OpenPanel has a visit");

  const doc = trafficDocument(30);
  assert.equal(doc.portfolio.window.pageviews, 9000 + 1000 + 1000);
  assert.deepEqual(doc.portfolio.sources, ["openpanel", "umami"]);
  assert.deepEqual(doc.apps.map((a) => a.entity), ["acme-mobile"]);
  const yesterday = doc.portfolio.days.find((d) => d.day === isoDay(dayStart(1)))!;
  assert.equal(yesterday.pageviews, 300 + 33 + 33, "the replaced sites are out of the line too");
});

test("without a venture, the same hostname is enough", () => {
  db.exec("DELETE FROM ventures; DELETE FROM venture_links;");
  const { sites, replaced } = chosenSites();
  assert.deepEqual(replaced.map((r) => r.website_id), ["u-acme"]);
  assert.ok(sites.some((s) => s.website_id === "u-blog"));
});

test("the average visit over a mixed set is weighted by visits, whichever product gave it", () => {
  const doc = trafficDocument(30);
  const p = portfolioOf(doc.websites, []);
  assert.equal(p.window.avgVisitSeconds, 97, "3,000 visits of 95 s and 1,500 of 100 s");
  assert.equal(p.window.totaltime, 150_000, "and the total stays what was measured");
});

test("one venture's traffic, with its app beside it", async () => {
  ventures();
  link("v-acme", "openpanel", "acme-web");
  link("v-acme", "openpanel", "acme-mobile");
  const doc = (await (await trafficRoutes.request("/ventures/acme")).json()) as { websites: { source: string }[]; apps: { entity: string }[]; why: null };
  assert.deepEqual(doc.websites.map((w) => w.source), ["openpanel"]);
  assert.deepEqual(doc.apps.map((a) => a.entity), ["acme-mobile"]);
  db.exec("DELETE FROM venture_links; UPDATE ventures SET host = 'nothing.example' WHERE id = 'v-new'");
  const none = (await (await trafficRoutes.request("/ventures/new")).json()) as { why: string };
  assert.match(none.why, /not measured/);
  assert.equal((await trafficRoutes.request("/ventures/nobody")).status, 404);
});

test("the evidence names the source, keeps the app apart, and says what to link when there is nothing", async (t) => {
  link("v-acme", "openpanel", "acme-web");
  link("v-acme", "openpanel", "acme-mobile");
  t.mock.method(globalThis, "fetch", async () => Response.json(trafficDocument(30)));
  const { traffic } = (await packetFor("v-acme"))!;
  assert.deepEqual(traffic.measured!.sites.map((s) => [s.source, s.pageviews]), [["openpanel", 9000]]);
  assert.deepEqual(traffic.measured!.apps.map((a) => [a.name, a.kind, a.views]), [["Acme Mobile", "app", 4500]]);
  assert.match((await packetFor("v-new"))!.traffic.why!, /no OpenPanel project or Umami website is linked/);
});

/* ------------------------------------------------- a zero that is not one */

test("a zero is checked against the events, before the detail pass has run", async (t) => {
  const other = await fakeOpenPanel({
    projects: [
      { id: "z-server", name: "Zed Server", types: ["backend"], daily: 200, sessionless: true },
      { id: "z-web", name: "Zed Web", domain: "https://zed.example", types: ["website"], daily: 20, sessionless: true },
      { id: "z-mobile", name: "Zed Mobile", types: ["app"], daily: 5, noScreens: true },
      { id: "z-outside", name: "Outside Mobile", types: ["app"], daily: 5, noScreens: "outside" },
      { id: "z-quiet", name: "Quiet Web", domain: "https://quiet.example", types: ["website"], daily: 5, untilDays: 45 },
      { id: "z-unsure", name: "Unsure Mobile", types: ["app"], daily: 5, noScreens: true, eventsBroken: true },
      { id: "z-fixed", name: "Fixed Mobile", types: ["app"], daily: 5, sessionless: 10 },
      { id: "z-unread", name: "Unread Server", types: ["backend"], daily: 5, sessionless: true, eventsBroken: true },
    ],
    clients: [{ id: ROOT, secret: "s-root", type: "root" }],
  });
  t.after(() => other.close());
  db.exec("DELETE FROM plugin_accounts WHERE plugin_id = 'openpanel'; DELETE FROM analytics_clocks; DELETE FROM venture_links;");
  const account = create("openpanel", "Zeros");
  writeCredentials(account, "openpanel", ["url", "client-id", "client-secret", "project-id"], { ...root, url: other.api });
  const ids = ["z-server", "z-web", "z-mobile", "z-outside", "z-quiet", "z-unsure", "z-fixed", "z-unread"];
  for (const id of ids) markClock("openpanel-detail", `${account.id}:${id}`);
  /* A clock is forgotten with its project, so the projects are listed first. */
  await collectOpenPanel();
  assert.ok(!other.seen.some((s) => s.path.includes("user_flow")), "the headline pass alone");

  const check = () => {
    const by = new Map(openPanelSites(90).map((s) => [s.entity, s]));
    for (const id of ["z-server", "z-web"]) {
      assert.equal(by.get(id)!.window, null, "events came, so 0 visitors is not measured");
      assert.equal(by.get(id)!.missing, op.NO_SESSIONS);
      assert.deepEqual(by.get(id)!.days, []);
    }
    const app = by.get("z-mobile")!;
    assert.deepEqual([app.window!.visitors, app.window!.visits, app.window!.pageviews, app.window!.bounceRate], [120, 150, null, null]);
    assert.equal(app.previous!.pageviews, null);
    assert.equal(app.missing, op.NO_SCREENS);
    assert.ok(app.days.length > 80 && app.days.every((d) => d.pageviews === null && d.sessions === 5));
    const outside = by.get("z-outside")!;
    assert.deepEqual([outside.window!.visitors, outside.window!.pageviews, outside.missing], [120, null, op.LOST_SCREENS]);
    const quiet = by.get("z-quiet")!;
    assert.deepEqual([quiet.window!.visitors, quiet.window!.visits, quiet.window!.pageviews], [0, 0, 0], "nobody came, and that was measured");
    assert.equal(quiet.missing, null);
    assert.ok(quiet.previous!.pageviews! > 0);
    assert.equal(quiet.deltas!.pageviews, -100);
    assert.equal(by.get("z-unsure")!.window!.pageviews, null, "not known is not 0");
    assert.equal(by.get("z-unsure")!.window!.visitors, 120, "and what was measured stays");
    const fixed = by.get("z-fixed")!;
    assert.equal(fixed.window!.visits, 50);
    assert.equal(fixed.previous, null, "events without sessions, so there is nothing to compare with");
    assert.equal(fixed.days.length, 10, "and the days before the first session are left out, not noughts");
    assert.equal(by.get("z-unread")!.window, null);
    assert.match(by.get("z-unread")!.missing!, /could not be read/);
  };
  check();
  db.exec("DELETE FROM analytics_clocks WHERE plugin = 'openpanel-detail'");
  await collectOpenPanel();
  check();

  const event = (id: string) => db.prepare("SELECT occurrences, participants, participants_error FROM web_events WHERE website_id = ?").all(id) as { occurrences: number; participants: number | null; participants_error: string }[];
  assert.deepEqual(event("z-server").map((e) => [e.occurrences > 0, e.participants]), [[true, null]], "the events are counted, and no session is claimed");
  assert.equal(event("z-server")[0]!.participants_error, op.NO_SESSIONS);
});

test("what is not measured is in no total, no alert series and no proposal, and is said by name", async (t) => {
  ventures();
  db.exec("UPDATE ventures SET host = NULL");
  link("v-acme", "openpanel", "z-web");
  link("v-acme", "openpanel", "z-server");
  const doc = trafficDocument(30);
  assert.ok(!doc.websites.some((w) => w.entity === "z-web"), "so Umami would still stand for it");
  assert.deepEqual(doc.unmeasured.map((u) => [u.entity, u.why]), [["z-web", op.NO_SESSIONS]]);
  const lines = (await trafficSeries()).filter((s) => s.source === "openpanel").map((s) => s.label);
  assert.deepEqual(lines.sort(), ["Fixed Mobile · screens", "Quiet Web · pageviews"]);

  const page = (await (await trafficRoutes.request("/ventures/acme")).json()) as { why: null; unmeasured: unknown[]; apps: { missing: string }[] };
  assert.equal(page.why, null);
  assert.equal(page.unmeasured.length, 1);
  assert.equal(page.apps[0]!.missing, op.NO_SESSIONS);
  t.mock.method(globalThis, "fetch", async () => Response.json(doc));
  assert.match((await packetFor("v-acme"))!.traffic.why!, /not measured yet\. Zed Server: Its events arrive without sessions.*Zed Web/);
});
