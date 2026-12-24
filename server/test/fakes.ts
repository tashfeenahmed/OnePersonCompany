/**
 * Small stand-ins for OpenPanel and GlitchTip, answering in the shapes their
 * sources give (cited in the two clients). Used by the collector tests, and
 * safe to run by hand against a throwaway data directory. Every name is made up.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

const DAY = 86_400_000;
const HOUR = 3_600_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export type Seen = { method: string; path: string; auth: string };
export type Fake = { url: string; seen: Seen[]; close: () => Promise<void> };

async function serve(handle: (req: IncomingMessage, url: URL, res: ServerResponse) => void, auth: string, port = 0): Promise<Fake> {
  const seen: Seen[] = [];
  const server = createServer((req, res) => {
    const url = new URL(req.url!, "http://127.0.0.1");
    seen.push({ method: req.method!, path: req.url!, auth: String(req.headers[auth] ?? "") });
    res.setHeader("content-type", "application/json");
    handle(req, url, res);
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    seen,
    close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}

const say = (res: ServerResponse, status: number, doc: unknown) => {
  res.statusCode = status;
  res.end(JSON.stringify(doc));
};

/* ------------------------------------------------------------- openpanel */

export type FakeProject = {
  id: string;
  name: string;
  domain?: string;
  types?: string[];
  /** Visits a day. Nothing at all before `sinceDays` ago; 0 is a silent project. */
  daily: number;
  sinceDays?: number;
  /** The last visit was this many days ago. */
  untilDays?: number;
  /** Its events carry no session, so /overview knows nothing of them; a number
   *  is how many days ago they began to. */
  sessionless?: boolean | number;
  /** It never sends screen_view, or sends it "outside" its sessions. */
  noScreens?: boolean | "outside";
  /** Its events cannot be read. */
  eventsBroken?: boolean;
  /** Every Insights question about it answers 500. */
  broken?: boolean;
};
export type FakeClient = { id: string; secret: string; type: "root" | "read" | "write"; project?: string };

/** The API sits under `/api`, as a self-hosted one does. */
export async function fakeOpenPanel(o: { projects: FakeProject[]; clients: FakeClient[]; port?: number }) {
  const start = (p: FakeProject) => isoDay(Date.now() - (p.sinceDays ?? 400) * DAY);
  const liveOn = (p: FakeProject, d: string) => p.daily > 0 && d >= start(p) && d <= isoDay(Date.now() - (p.untilDays ?? 0) * DAY);
  const names = (p: FakeProject) =>
    !p.daily ? [] : p.sessionless === true ? ["job_done"] : [...(p.noScreens === true ? [] : ["screen_view"]), "session_start", "signup", "purchase"];
  const daysIn = (from: string, to: string) => {
    const days: string[] = [];
    for (let at = Date.parse(from); at <= Date.parse(to); at += DAY) days.push(isoDay(at));
    return days;
  };
  const figures = (p: FakeProject, days: number) => ({
    unique_visitors: Math.round(p.daily * days * 0.8),
    total_sessions: p.daily * days,
    total_screen_views: p.noScreens ? 0 : p.daily * days * 3,
    /* A session is a bounce until its second screen. */
    bounce_rate: days && p.daily ? (p.noScreens ? 100 : 40) : 0,
    avg_session_duration: days && p.daily ? 95.4 : 0,
  });
  const fake = await serve((req, url, res) => {
    if (!url.pathname.startsWith("/api/")) {
      res.setHeader("content-type", "text/html");
      return void res.end("<!doctype html><title>Dashboard</title>");
    }
    const path = url.pathname.slice(4);
    const client = o.clients.find((c) => c.id === req.headers["openpanel-client-id"]);
    const area = path.split("/")[1]!.replace(/^./, (c) => c.toUpperCase());
    if (!client) return say(res, 401, { error: "Unauthorized", message: `${area}: Client ID not found` });
    if (client.secret !== req.headers["openpanel-client-secret"])
      return say(res, 401, { error: "Unauthorized", message: `${area}: Invalid client secret` });
    if (path === "/manage/projects") {
      if (client.type !== "root")
        return say(res, 401, { error: "Unauthorized", message: "Manage: Only root clients are allowed to manage resources" });
      return say(res, 200, {
        data: o.projects.map((p) => ({
          id: p.id, name: p.name, domain: p.domain ?? null, types: p.types ?? [], organizationId: "example",
          firstEventAt: p.daily ? `${start(p)}T00:00:00.000Z` : null,
        })),
      });
    }
    if (client.type === "write") return say(res, 401, { error: "Unauthorized", message: "Export: Client is not allowed to export" });
    const asked = path.startsWith("/insights/") ? decodeURIComponent(path.split("/")[2]!) : url.searchParams.get("projectId");
    if (client.type === "read" && asked && asked !== client.project)
      return say(res, 403, { error: "Forbidden", message: "You do not have access to this project" });
    const p = o.projects.find((x) => x.id === (client.type === "read" ? client.project : asked));
    if (!p) return say(res, 404, { error: "Not Found", message: "Project not found" });

    if (path === "/export/events")
      return say(res, 200, { meta: { count: 1 }, data: p.daily ? [{ id: "e1", name: "screen_view", projectId: p.id }] : [] });
    if (path === "/export/charts") {
      if (p.eventsBroken) return say(res, 500, { error: "Internal Server Error", message: "Query timed out" });
      const fired = daysIn(url.searchParams.get("startDate")!.slice(0, 10), url.searchParams.get("endDate")!.slice(0, 10)).some((d) => liveOn(p, d));
      const series = JSON.parse(url.searchParams.get("series") ?? "[]") as { name: string }[];
      return say(res, 200, {
        series: series.map((s, i) => ({ id: s.name, names: [s.name], event: { name: s.name }, metrics: { sum: fired && names(p).includes(s.name) ? p.daily * 5 * (i + 1) : 0 }, data: [] })),
      });
    }
    if (p.broken) return say(res, 500, { error: "Internal Server Error", message: "Query timed out" });

    const from = String(url.searchParams.get("startDate")).slice(0, 10);
    const to = String(url.searchParams.get("endDate")).slice(0, 10);
    const days = daysIn(from, to);
    const live = (d: string) => liveOn(p, d) && (!p.sessionless || (p.sessionless !== true && d >= isoDay(Date.now() - p.sessionless * DAY)));
    const n = days.filter(live).length * p.daily;
    const rows = (names: [string, number][]) => (n ? names.map(([name, share]) => ({ name, sessions: Math.round(n * share), pageviews: Math.round(n * share * 3) })) : []);
    const what = path.split("/").slice(3).join("/");
    if (p.eventsBroken && what === "events/names") return say(res, 500, { error: "Internal Server Error", message: "Query timed out" });
    const answer: Record<string, () => unknown> = {
      overview: () => ({
        summary: figures(p, days.filter(live).length),
        series: days.map((date) => ({ date: `${date} 00:00:00`, ...figures(p, live(date) ? 1 : 0) })),
      }),
      pages: () => (n ? [["/", 0.5], ["/pricing", 0.3], ["/docs", 0.2]] : []).map(([path_, s]) => ({
        origin: p.domain ?? "", path: path_, title: "", sessions: Math.round(n * (s as number)), pageviews: Math.round(n * 3 * (s as number)),
      })),
      country: () => rows([["IE", 0.5], ["DE", 0.3], ["", 0.2]]),
      device: () => rows([["desktop", 0.6], ["mobile", 0.4]]),
      browser: () => rows([["Chrome", 0.7], ["Safari", 0.3]]),
      os: () => rows([["Windows", 0.6], ["iOS", 0.4]]),
      referrer_name: () => rows([["", 0.6], ["Google", 0.3], ["Example News", 0.1]]),
      utm_campaign: () => rows([["", 0.9], ["Launch", 0.1]]),
      "events/names": () => names(p),
      user_flow: () => ({
        nodes: [
          { id: "a", label: "session_start", step: 1, value: n, percentage: 100 },
          { id: "b", label: "signup", step: 2, value: Math.round(n * 0.1), percentage: 10 },
        ],
        links: [{ source: "a", target: "b", value: Math.round(n * 0.1) }],
      }),
      funnel: () => {
        const steps = url.searchParams.getAll("steps");
        return {
          steps: steps.map((eventName, i) => ({ eventName, users: Math.round(n / 10 ** i), conversionRateFromStart: 100 / 10 ** i })),
          totalUsers: n, completedUsers: Math.round(n / 10 ** (steps.length - 1)),
        };
      },
    };
    return answer[what] ? say(res, 200, answer[what]()) : say(res, 404, { error: "Not Found", message: `Route GET:${path} not found` });
  }, "openpanel-client-id", o.port);
  return { ...fake, api: `${fake.url}/api` };
}

/* ------------------------------------------------------------- glitchtip */

export type FakeIssue = { id: number; project: string; title: string; level?: string; count?: number; firstDaysAgo: number; lastDaysAgo?: number };
export type FakeErrorProject = { id: string; slug: string; name: string; platform?: string; perDay: number; todayTimes?: number; sinceDays?: number; broken?: boolean };

/** What really happened: the events of one project on one UTC day. */
export function errorsOn(p: FakeErrorProject, day: string): number {
  const at = Date.parse(day);
  if (!p.perDay || day < isoDay(Date.now() - (p.sinceDays ?? 300) * DAY) || at > Date.now()) return 0;
  return Math.round(p.perDay * (1 + ((at / DAY) % 5) * 0.05) * (day === isoDay(Date.now() - DAY) ? (p.todayTimes ?? 1) : 1));
}
/** The same events, spread over the day, so that most hours have none. */
function errorsInHour(p: FakeErrorProject, at: number): number {
  const hour = (at % DAY) / HOUR;
  const total = errorsOn(p, isoDay(at));
  let n = 0;
  for (let k = 0; k < total; k++) if ((k * 7 + Number(p.id)) % 24 === hour) n++;
  return n;
}

export async function fakeGlitchTip(o: {
  org: string;
  token: string;
  scopes: string[];
  projects: FakeErrorProject[];
  issues: FakeIssue[];
  /** Rows a page, whatever `limit` asks: a real one obeys the smaller. */
  page?: number;
  port?: number;
}) {
  return serve((req, url, res) => {
    const deny = (scope: string) => {
      if (o.scopes.includes(scope)) return false;
      say(res, 403, { detail: "Forbidden" });
      return true;
    };
    if (!url.pathname.startsWith("/api/0/")) {
      res.setHeader("content-type", "text/html");
      return void res.end("<!doctype html><title>GlitchTip</title>");
    }
    if (req.headers.authorization !== `Bearer ${o.token}`) return say(res, 401, { detail: "Unauthorized" });
    const path = url.pathname.slice("/api/0".length);
    if (path === "/organizations/") return deny("org:read") || say(res, 200, [{ id: "1", name: o.org, slug: o.org }]);
    if (!path.startsWith(`/organizations/${o.org}/`)) return say(res, 404, { detail: "Not Found" });
    const what = path.slice(`/organizations/${o.org}/`.length);
    if (what === "projects/")
      return deny("project:read") || say(res, 200, o.projects.map((p) => ({
        id: p.id, slug: p.slug, name: p.name, platform: p.platform ?? null,
        firstEvent: p.perDay ? new Date(Date.now() - (p.sinceDays ?? 300) * DAY).toISOString() : null,
      })));
    if (what === "issues/") {
      if (deny("event:read")) return;
      const only = url.searchParams.getAll("project");
      const all = o.issues.filter((i) => !only.length || only.includes(i.project));
      const from = Number(url.searchParams.get("cursor") ?? 0);
      const size = Math.min(o.page ?? 100, Number(url.searchParams.get("limit") ?? 50));
      const more = from + size < all.length;
      res.setHeader("x-hits", String(Math.min(all.length, 1000)));
      res.setHeader("x-max-hits", "1000");
      /* A Link header pointing somewhere else, as a proxy with a wrong Host
         makes: a client that follows it hands its token to a stranger. */
      res.setHeader(
        "link",
        `<http://elsewhere.example/api/0${path}?cursor=0>; rel="previous"; results="false"; cursor="0", ` +
          `<http://elsewhere.example/api/0${path}?cursor=${from + size}>; rel="next"; results="${more}"; cursor="${from + size}"`,
      );
      return say(res, 200, all.slice(from, from + size).map((i) => {
        const p = o.projects.find((x) => x.id === i.project)!;
        return {
          id: String(i.id), shortId: `${p.slug.toUpperCase()}-${i.id}`, title: i.title, culprit: "app/main", level: i.level ?? "error",
          status: "unresolved", count: String(i.count ?? 1), userCount: 0, project: { id: p.id, name: p.name, slug: p.slug },
          firstSeen: new Date(Date.now() - i.firstDaysAgo * DAY).toISOString(),
          lastSeen: new Date(Date.now() - (i.lastDaysAgo ?? 0) * DAY).toISOString(),
        };
      }));
    }
    if (what === "stats_v2/") {
      if (deny("org:read")) return;
      const p = o.projects.find((x) => x.id === url.searchParams.get("project"));
      if (!p || p.broken) return say(res, 500, { detail: "Server Error" });
      const from = Math.floor(Date.parse(url.searchParams.get("start")!) / HOUR) * HOUR;
      const asked = Date.parse(url.searchParams.get("end")!);
      const step = url.searchParams.get("interval") === "1d" ? DAY : HOUR;
      if (Math.floor((asked - Date.parse(url.searchParams.get("start")!)) / DAY) * (DAY / step) > 1000)
        return say(res, 422, { detail: [{ end: "Too many intervals" }] });
      /* As apps/stats/api.py does it in 7.0, faults included: `end` is an hour
         later than asked and is itself a bucket; a bucket is its FIRST HOUR
         whatever the interval; and one where only other projects had events is
         missing, where nobody did it is null. */
      const intervals: string[] = [];
      const values: (number | null)[] = [];
      for (let at = from; at <= Math.floor((asked + HOUR) / HOUR) * HOUR; at += step) {
        const mine = errorsInHour(p, at);
        if (!mine && o.projects.some((x) => errorsInHour(x, at))) continue;
        intervals.push(new Date(at).toISOString().replace("Z", "+00:00"));
        values.push(mine || null);
      }
      return say(res, 200, { intervals, groups: [{ series: { "sum(quantity)": values }, totals: {} }] });
    }
    return say(res, 404, { detail: "Not Found" });
  }, "authorization", o.port);
}
