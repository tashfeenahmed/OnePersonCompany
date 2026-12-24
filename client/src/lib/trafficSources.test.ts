import test from "node:test";
import assert from "node:assert/strict";
import { LIVE_BUILDERS, type LiveInputs } from "./liveWidgets.ts";

const build = (key: string, data: Record<string, unknown>) => LIVE_BUILDERS[key]!({ points: [], ...data } as unknown as LiveInputs);
const site = (source: string, domain: string, w: Record<string, unknown> = {}, referrers: { name: string; count: number }[] = []) => ({
  source, entity: domain, websiteId: domain, name: domain, domain, days: [], previous: null,
  window: { days: 30, pageviews: 100, visitors: 10, visits: 40, bounces: 10, totaltime: null, bounceRate: 25, avgVisitSeconds: 60, ...w },
  top: { pages: [], referrers, events: [] },
});
const doc = (websites: unknown[], apps: unknown[] = []) => ({
  websites, apps,
  portfolio: { answering: websites.length, websites: websites.length, days: [], window: { days: 30, pageviews: 200, bounceRate: 25, avgVisitSeconds: null }, visitors: { perSite: [] } },
});

test("every traffic card says which product counted it", () => {
  assert.equal(build("umami.bounce", { umami: doc([site("openpanel", "a.example")]) })!.tag, "OpenPanel");
  assert.equal(build("umami.bounce", { umami: doc([site("umami", "a.example"), site("openpanel", "b.example")]) })!.sub, "left after one page · OpenPanel + Umami");
  assert.match(build("brief.views", { umami: doc([site("openpanel", "a.example")]) })!.caption!, /counted by OpenPanel/);
  assert.deepEqual(build("umami.sites", { umami: doc([site("openpanel", "a.example")]) })!.table![0]!.slice(0, 2), ["a.example", "OpenPanel"]);
});

test("the average visit is weighted by visits, and needs no total time", () => {
  const umami = doc([site("openpanel", "a.example", { visits: 30, avgVisitSeconds: 60 }), site("umami", "b.example", { visits: 10, avgVisitSeconds: 100 })]);
  const p = build("umami.avgVisit", { umami })!;
  assert.equal(p.value, "1m 10s");
  assert.equal(p.sub, "per visit · OpenPanel + Umami", "no earlier window, so nothing is said about one");
  assert.equal(build("umami.avgVisit", { umami: doc([site("openpanel", "a.example", { avgVisitSeconds: null })]) }), null);
});

test("referrers counted in views and in sessions are never one list", () => {
  const p = build("umami.referrers", {
    umami: doc([
      site("openpanel", "a.example", {}, [{ name: "Google", count: 5 }]),
      site("openpanel", "b.example", {}, [{ name: "Google", count: 7 }]),
      site("umami", "c.example", {}, [{ name: "Google", count: 900 }]),
    ]),
  })!;
  assert.deepEqual(p.ranked!.map((r) => [r.label, r.value]), [["Google", 12]]);
  assert.match(p.caption!, /Counted in sessions · 1 site not counted in sessions left out/);
});

test("a named referrer is sorted like its host, and a direct visit came from no link", () => {
  const p = build("analytics.sources", {
    umami: doc([site("openpanel", "a.example", {}, [{ name: "(direct)", count: 90 }, { name: "Google", count: 6 }, { name: "Hacker News", count: 3 }, { name: "Example News", count: 1 }])]),
  })!;
  assert.deepEqual(p.parts!.map((x) => [x.label, x.value]), [["Search", 6], ["Social", 3], ["Other", 1]]);
});

test("apps have a card of their own that says they are not website traffic", () => {
  const app = { ...site("openpanel", ""), name: "Acme Mobile", kind: "app" };
  const p = build("traffic.apps", { umami: doc([], [app, { ...app, name: "Quiet", window: null }]) })!;
  assert.equal(p.table!.length, 1);
  assert.match(p.caption!, /Not website traffic.*1 not measured yet/);
  assert.equal(build("traffic.apps", { umami: doc([]) }), null);
  assert.equal(p.rowLines![0], "app, 10 visitors, 100 screens");
  const silent = build("traffic.apps", { umami: doc([], [{ ...app, window: { ...app.window, pageviews: null } }]) })!;
  assert.deepEqual([silent.table![0]![4], silent.table![0]![5], silent.rowLines![0]], ["—", "—", "app, 10 visitors, screens not measured"]);
});

test("errors: null is no card, none open is a nought, and a capped count says so", () => {
  const summary = { open: 12, openCapped: true, newLastDay: 1, newLastWeek: 3, eventsWeek: 90, changePct: 50, days: [], issues: [] };
  assert.equal(build("glitchtip.open", {}), null);
  assert.equal(build("glitchtip.open", { errors: { summary: { ...summary, open: null }, projects: [] } }), null);
  const p = build("glitchtip.open", { errors: { summary, projects: [] } })!;
  assert.equal(p.value, "12+");
  assert.equal(p.tone, "warn");
  const issue = { title: "TypeError", projectName: "Acme Web", level: "error", events: 1, firstSeen: new Date().toISOString() };
  const table = build("glitchtip.issues", { errors: { summary: { ...summary, issues: [issue] }, projects: [] } })!;
  assert.match(table.rowLines![0]!, /^Acme Web, error, 1 event, first /, "a narrow card still says which project, how bad and how often");
  assert.equal(build("glitchtip.issues", { errors: { summary: { ...summary, open: 0 }, projects: [] } })!.caption, "No open errors");
});
