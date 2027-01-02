/**
 * OpenPanel: product and web analytics, hosted or self-hosted, read through
 * its own HTTP API.
 *
 * EVERY PATH AND FIELD BELOW WAS READ IN THE DOCS OR THE SOURCE, not
 * remembered. Docs: https://openpanel.dev/docs/api/authentication,
 * /docs/api/insights, /docs/api/export, /docs/api/manage/projects and
 * /docs/api-reference/rate-limits. Source: github.com/Openpanel-dev/openpanel,
 * `packages/core/src/modules/{export,project,overview}` on 3.x and
 * `apps/api/src/routes/{insights,export,manage}.router.ts` on 2.x. The same
 * paths exist on both.
 *
 *   GET /manage/projects                    every project (root client only)
 *   GET /export/events?limit=1              which project a read client is on
 *   GET /insights/{id}/overview             a window's figures and its days
 *   GET /insights/{id}/pages                top pages
 *   GET /insights/{id}/{column}             country, device, browser, os,
 *                                           referrer_name, utm_campaign
 *   GET /insights/{id}/events/names         which events exist
 *   GET /export/charts                      how often each of them fired
 *   GET /insights/{id}/user_flow            what sessions do after they start
 *   GET /insights/{id}/funnel               a funnel over named events
 *
 * ONLY GET, EVER. A `root` client may also create and delete projects through
 * the same `/manage` surface; nothing in this file can send anything but GET.
 *
 * THE CLIENT TYPES ARE NOT THREE SIZES OF ONE THING. From the source
 * (`http/client-auth.ts`, `project.service.ts`):
 *   write  sends events and is refused by every read route.
 *   read   belongs to ONE project. Insights routes IGNORE the project in the
 *          path for it and answer for its own project, without saying so. So
 *          a read client asked about someone else's project returns the wrong
 *          project's figures with a 200, which is why `open` finds out which
 *          project the client is on before anything is read.
 *   root   belongs to the ORGANISATION and must name the project every time.
 * So one root client covers an organisation, or one read client per project.
 *
 * DAYS ARE THE ORGANISATION'S DAYS. OpenPanel buckets by the timezone set on
 * the organisation. A day here is that day and is not restated as UTC.
 */

const TIMEOUT_MS = 25_000;
const USER_AGENT = "onepersoncompany-collector/1.0";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export const TOP_LIMIT = 20;
/** Rows asked for per dimension. The API caps a list at 1000. */
export const DIMENSION_LIMIT = 200;
/** Events counted per project. They travel in one query string. */
export const EVENT_LIMIT = 25;
/** The API names the 50 commonest events (event/src/sql.ts) and no more. */
export const NAMES_LIMIT = 50;

/**
 * The documented limits are 100 requests in 10 seconds for Insights and
 * Export and 20 in 10 for Manage, per client id. Starting one request every
 * 130 ms stays under the first with room for somebody else's script, and this
 * box asks Manage one question per pass.
 */
export const GAP_MS = 130;
/** The limiter is a fixed 10 second window, so one window later is clear. */
const RATE_LIMIT_WAIT_MS = 10_500;

export type Credentials = {
  url: string;
  "client-id": string;
  "client-secret": string;
  /** Only for a read client whose project has no events yet. */
  "project-id"?: string;
};

export type ProjectKind = "web" | "app" | "server";

export type Project = {
  id: string;
  name: string;
  domain: string | null;
  types: string[];
  /** The day of its first event, where this version publishes one. */
  firstEventDay: string | null;
};

export type Figures = {
  pageviews: number | null;
  visitors: number | null;
  sessions: number | null;
  /** Percent, 0 to 100, as OpenPanel answers it. */
  bounceRate: number | null;
  /** Seconds, averaged over the sessions that lasted more than none. */
  avgSeconds: number | null;
};

export type DayPoint = Figures & { day: string };
export type Overview = { window: Figures; days: DayPoint[] };
export type DimensionRow = { name: string; sessions: number; pageviews: number };
export type PageRow = { origin: string; path: string; sessions: number; pageviews: number };
export type Flow = {
  steps: { step: number; name: string; sessions: number; percentage: number }[];
  links: { from: string; to: string; step: number; sessions: number }[];
};
export type Funnel = {
  steps: { event: string; sessions: number; fromStart: number }[];
  total: number;
  completed: number;
};

export class OpenPanelError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "OpenPanelError";
    this.status = status;
  }
}

/** Anything where the next question about the same project is pointless too: no
 *  answer, a refused client, or a proxy with nothing behind it. A plain 500 is
 *  not here, because one query can fail alone. Whether the other PROJECTS are
 *  worth asking is `breaker`'s decision, in shared/pool.ts. */
export const instanceIsDown = (err: unknown) =>
  err instanceof OpenPanelError &&
  (err.status === 0 || err.status === 401 || err.status === 429 || err.status > 500);

/* ------------------------------------------------------------------- url */

/** The API's base. A path is KEPT: self-hosted installs serve the API under
 *  `/api` on the dashboard's own host, so `https://host/api` is a base. */
export function normaliseUrl(raw: string): string | null {
  const value = raw.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

/* ------------------------------------------------------------------ http */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export type Session = {
  url: string;
  headers: Record<string, string>;
  /** When the next request may start. Shared by every worker on the account. */
  nextAt: number;
};

async function send(session: Session, path: string): Promise<unknown> {
  /* The slot is taken before the wait, so concurrent workers queue behind one
     another instead of all waking at the same moment. */
  const at = Math.max(Date.now(), session.nextAt);
  session.nextAt = at + GAP_MS;
  if (at > Date.now()) await sleep(at - Date.now());

  let res: Response;
  try {
    res = await fetch(`${session.url}${path}`, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT, ...session.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      /* The secret is in a header and must not follow a redirect elsewhere. */
      redirect: "error",
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "Error";
    throw new OpenPanelError(
      0,
      name === "TimeoutError"
        ? `OpenPanel did not answer within ${TIMEOUT_MS / 1000} seconds.`
        : `Could not reach OpenPanel at that address (${name}).`,
    );
  }
  const text = await res.text();
  let doc: unknown;
  let json = true;
  try {
    doc = JSON.parse(text);
  } catch {
    json = false;
  }
  if (!res.ok) {
    const body = json ? (doc as { message?: unknown; error?: unknown } | null) : null;
    const reason =
      typeof body?.message === "string"
        ? body.message
        : typeof body?.error === "string"
          ? body.error
          : /^\s*</.test(text)
            ? "that address answered a web page, not the API"
            : text.trim();
    throw new OpenPanelError(res.status, `HTTP ${res.status} ${reason.slice(0, 200)}`.trim());
  }
  if (!json)
    throw new OpenPanelError(
      404,
      "That address answered with a page, not the OpenPanel API. A self-hosted API is usually at https://your-host/api.",
    );
  return doc;
}

async function get(session: Session, path: string): Promise<unknown> {
  try {
    return await send(session, path);
  } catch (err) {
    if (!(err instanceof OpenPanelError) || err.status !== 429) throw err;
    /* Every worker waits, not only the one that was told. Once: a second
       refusal means something else is spending this client's budget. */
    session.nextAt = Math.max(session.nextAt, Date.now() + RATE_LIMIT_WAIT_MS);
    return await send(session, path);
  }
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const rowsOf = (doc: unknown): Record<string, unknown>[] => {
  const raw = Array.isArray(doc) ? doc : (doc as { data?: unknown } | null)?.data;
  return Array.isArray(raw) ? (raw.filter((r) => r && typeof r === "object") as Record<string, unknown>[]) : [];
};

/* --------------------------------------------------------------- opening */

export function openSession(values: Credentials): Session {
  const url = normaliseUrl(values.url ?? "");
  if (!url) throw new OpenPanelError(0, "That is not an http(s) address.");
  const id = (values["client-id"] ?? "").trim().toLowerCase();
  const secret = (values["client-secret"] ?? "").trim();
  /* The API tests the id against a lower-case UUID pattern before it looks at
     anything else, so a wrong shape is refused here with a clearer sentence. */
  if (!UUID.test(id))
    throw new OpenPanelError(0, "The client ID is a UUID, like 00000000-0000-4000-8000-000000000000.");
  if (!secret) throw new OpenPanelError(0, "The client secret is missing.");
  return {
    url,
    headers: { "openpanel-client-id": id, "openpanel-client-secret": secret },
    nextAt: 0,
  };
}

export type Opened = { session: Session; client: "root" | "read"; projects: Project[] };

/**
 * Which projects this client can answer for.
 *
 * `/manage/projects` is tried first because it settles the type: only a root
 * client is let in, and the refusal for the others has fixed words. A read
 * client is then asked for one event without naming a project, which the
 * source resolves to the client's own project and which comes back carrying
 * its `projectId`.
 */
export async function open(values: Credentials): Promise<Opened> {
  const session = openSession(values);
  const typed = (values["project-id"] ?? "").trim();
  try {
    const all = projectRows(await get(session, "/manage/projects"));
    if (!typed) return { session, client: "root", projects: all };
    const one = all.filter((p) => p.id === typed);
    if (!one.length)
      throw new OpenPanelError(404, `This organisation has no project with the ID “${typed}”.`);
    return { session, client: "root", projects: one };
  } catch (err) {
    if (!(err instanceof OpenPanelError) || !/only root clients/i.test(err.message)) throw err;
  }

  if (typed) {
    /* A read client is refused with 403 when the project named here is not
       its own, so this proves the pair before a figure is filed under it. */
    await get(session, `/export/events?limit=1&projectId=${encodeURIComponent(typed)}`);
    return { session, client: "read", projects: [bareProject(typed)] };
  }
  const events = rowsOf(await get(session, "/export/events?limit=1"));
  const id = str(events[0]?.projectId) ?? str(events[0]?.project_id);
  if (!id)
    throw new OpenPanelError(
      404,
      "This read client works, but its project has no events yet, so the API cannot say which project it is. Add the project ID, shown in the project's settings in OpenPanel.",
    );
  return { session, client: "read", projects: [bareProject(id)] };
}

/** A read client is not told its project's name, domain or type. */
const bareProject = (id: string): Project => ({ id, name: id, domain: null, types: [], firstEventDay: null });

export function projectRows(doc: unknown): Project[] {
  return rowsOf(doc).flatMap((r) => {
    const id = str(r.id);
    if (!id) return [];
    return [{
      id,
      name: str(r.name) ?? id,
      domain: str(r.domain),
      types: Array.isArray(r.types) ? r.types.filter((t): t is string => typeof t === "string") : [],
      firstEventDay: str(r.firstEventAt)?.slice(0, 10) ?? null,
    }];
  });
}

/* ------------------------------------------------------------ what it is */

const APP_WORDS = /\b(mobile|app|ios|iphone|ipad|android|desktop|macos|mac|windows|linux)$/i;
const SERVER_WORDS = /\b(server|api|backend|worker|service)$/i;
const WEB_WORDS = /\b(web|website|site|landing|marketing)$/i;

/**
 * Is this project a website, an app or a server?
 *
 * IT MATTERS BECAUSE THEIR VISITORS MUST NOT BE ADDED. One product usually has
 * a project for each, and "website traffic" is the web project alone. The
 * domain is the best evidence, since OpenPanel asks for one only for a site;
 * then the last word of the name; then the type ticked when it was created.
 * Null means nothing said, and such a project is listed and never counted as
 * a website.
 */
export function kindOf(p: Pick<Project, "name" | "domain" | "types">, origin?: string | null): ProjectKind | null {
  const has = (t: string) => p.types.includes(t);
  if (p.types.length === 1 && has("app")) return "app";
  if (p.types.length === 1 && has("backend")) return "server";
  if (p.domain) return "web";
  const name = p.name.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (APP_WORDS.test(name)) return "app";
  if (SERVER_WORDS.test(name)) return "server";
  if (WEB_WORDS.test(name)) return "web";
  if (has("website")) return "web";
  if (has("app")) return "app";
  if (has("backend")) return "server";
  return origin && /^https?:\/\//i.test(origin) ? "web" : null;
}

/* --------------------------------------------------------------- readers */

const insights = (project: string, path: string) => `/insights/${encodeURIComponent(project)}/${path}`;

/** Full datetimes, because 2.x reads a bare end date as that day's midnight
 *  and drops the day. */
const range = (startDay: string, endDay: string) =>
  `startDate=${encodeURIComponent(`${startDay} 00:00:00`)}&endDate=${encodeURIComponent(`${endDay} 23:59:59`)}`;

function figures(raw: unknown): Figures {
  const r = (raw ?? {}) as Record<string, unknown>;
  const sessions = num(r.total_sessions);
  const avg = num(r.avg_session_duration);
  return {
    pageviews: num(r.total_screen_views),
    visitors: num(r.unique_visitors),
    sessions,
    /* A rate over no sessions is not 0%, and an average that found no session
       with a length answers 0, which is "not measured" and not "instant". */
    bounceRate: sessions ? num(r.bounce_rate) : null,
    avgSeconds: sessions && avg ? Math.round(avg) : null,
  };
}

/* ---------------------------------------------- what a zero is made of */

export const NO_SESSIONS = "Its events arrive without sessions, so visitors, sessions and views are not measured.";
export const NO_SCREENS = "It never sends screen_view, so its views and bounce rate are not measured.";
export const LOST_SCREENS = "Its screen views arrive outside its sessions, so its views and bounce rate are not measured.";

export type Settled = {
  /** Null when nothing in this window was measured. */
  figures: Figures | null;
  missing: string | null;
};

/**
 * Is a zero from /overview a zero? A function that answers it for one project.
 *
 * THE OVERVIEW READS THE `sessions` TABLE AND NOTHING ELSE
 * (`sessionMetricsQuery`, overview/src/overview.sql.ts), and answers 0 where it
 * finds no row. So a project whose events carry no session, as a server's
 * often do, answers 0 visitors however many events arrive. And
 * `screen_view_count` rises only on an event called `screen_view`, while
 * `is_bounce` starts true and falls on the second one (session-buffer.ts), so
 * an app that never sends it answers 0 views and a bounce rate of 100%.
 *
 * The events settle it. They are asked about only when there is a zero to
 * explain, and when they cannot be read the answer is "not known" and not 0.
 */
export function zeroReader(s: Session, project: string) {
  let asked: Promise<string[]> | null = null;
  const names = () => (asked ??= eventNames(s, project));
  const fired = async (some: string[], startDay: string, endDay: string) => {
    for (let i = 0; i < some.length; i += EVENT_LIMIT)
      if ((await eventCounts(s, project, some.slice(i, i + EVENT_LIMIT), startDay, endDay)).some((e) => e.count > 0)) return true;
    return false;
  };
  return async (f: Figures, startDay: string, endDay: string): Promise<Settled> => {
    if (f.pageviews) return { figures: f, missing: null };
    const visited = !!(f.visitors || f.sessions);
    const noScreens = (missing: string): Settled => ({ figures: { ...f, pageviews: null, bounceRate: null }, missing });
    try {
      const all = await names();
      if (!visited)
        return (await fired(all, startDay, endDay)) ? { figures: null, missing: NO_SESSIONS } : { figures: f, missing: null };
      /* Not among the 50 commonest is not the same as never sent. */
      const sends =
        all.includes("screen_view") || (all.length >= NAMES_LIMIT && (await fired(["screen_view"], startDay, endDay)));
      if (!sends) return noScreens(NO_SCREENS);
      /* It does send them, so either none came in this window or they carry no session. */
      return (await fired(["screen_view"], startDay, endDay)) ? noScreens(LOST_SCREENS) : { figures: f, missing: null };
    } catch (err) {
      if (instanceIsDown(err)) throw err;
      const why = `OpenPanel answered zero, and its events could not be read to check that: ${err instanceof Error ? err.message : String(err)}`;
      return visited ? noScreens(why) : { figures: null, missing: why };
    }
  };
}

/** The count behind a rate OpenPanel publishes without one. */
export const bouncesOf = (rate: number | null, sessions: number | null) =>
  rate === null || sessions === null ? null : Math.round((rate / 100) * sessions);

/** `{summary, series}` from /overview. The series is zero-filled by the API. */
export function parseOverview(doc: unknown): Overview {
  const d = (doc ?? {}) as { summary?: unknown; metrics?: unknown; series?: unknown };
  const summary = d.summary ?? d.metrics;
  if (!summary || typeof summary !== "object")
    throw new OpenPanelError(200, "OpenPanel answered an overview without a summary.");
  const days = new Map<string, DayPoint>();
  for (const raw of Array.isArray(d.series) ? d.series : []) {
    const day = str((raw as { date?: unknown })?.date)?.slice(0, 10);
    if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) days.set(day, { day, ...figures(raw) });
  }
  return { window: figures(summary), days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)) };
}

export const overview = async (s: Session, project: string, startDay: string, endDay: string) =>
  parseOverview(await get(s, `${insights(project, "overview")}?${range(startDay, endDay)}&interval=day`));

export async function pages(s: Session, project: string, startDay: string, endDay: string): Promise<PageRow[]> {
  const doc = await get(s, `${insights(project, "pages")}?${range(startDay, endDay)}&limit=${DIMENSION_LIMIT}`);
  return rowsOf(doc)
    .map((r) => ({
      origin: str(r.origin) ?? "",
      path: str(r.path) ?? "(none)",
      sessions: num(r.sessions) ?? 0,
      pageviews: num(r.pageviews) ?? 0,
    }))
    .sort((a, b) => b.pageviews - a.pageviews);
}

/** One column. The API counts SESSIONS and page views here, never visitors.
 *  A row with no name is a session with no value and keeps a label. */
export async function dimension(
  s: Session,
  project: string,
  column: string,
  startDay: string,
  endDay: string,
): Promise<DimensionRow[]> {
  const doc = await get(s, `${insights(project, column)}?${range(startDay, endDay)}&limit=${DIMENSION_LIMIT}`);
  const none = column.startsWith("referrer") ? "(direct)" : "(none)";
  const out = new Map<string, DimensionRow>();
  for (const r of rowsOf(doc)) {
    const name = str(r.name) ?? none;
    const held = out.get(name) ?? { name, sessions: 0, pageviews: 0 };
    held.sessions += num(r.sessions) ?? 0;
    held.pageviews += num(r.pageviews) ?? 0;
    out.set(name, held);
  }
  return [...out.values()].sort((a, b) => b.sessions - a.sessions);
}

export async function eventNames(s: Session, project: string): Promise<string[]> {
  const doc = await get(s, insights(project, "events/names"));
  const raw = Array.isArray(doc) ? doc : (doc as { data?: unknown } | null)?.data;
  return (Array.isArray(raw) ? raw : []).filter((n): n is string => typeof n === "string" && n !== "");
}

/**
 * How often each event fired. `metrics.sum` with the `event` segment is
 * occurrences.
 *
 * This route reads its dates differently from Insights: it takes them as UTC
 * and then moves them to the organisation's timezone (export.routes.ts), so
 * its window can start and end a few hours off the one beside it.
 */
export async function eventCounts(
  s: Session,
  project: string,
  names: string[],
  startDay: string,
  endDay: string,
): Promise<{ name: string; count: number }[]> {
  if (!names.length) return [];
  const series = JSON.stringify(names.map((name) => ({ name, segment: "event" })));
  const doc = await get(
    s,
    `/export/charts?projectId=${encodeURIComponent(project)}&interval=day&range=custom` +
      `&startDate=${startDay}T00:00:00Z&endDate=${endDay}T23:59:59Z&series=${encodeURIComponent(series)}`,
  );
  return rowsOf((doc as { series?: unknown } | null)?.series).flatMap((r) => {
    const name = str((r.event as { name?: unknown } | undefined)?.name) ?? (Array.isArray(r.names) ? str(r.names[0]) : null);
    const count = num((r.metrics as { sum?: unknown } | undefined)?.sum);
    return name && count !== null ? [{ name, count }] : [];
  });
}

/** One event as it was sent. `visitor` is the person, or the device when they
 *  have no name, and null for an event a server sent on its own. */
export type EventRow = {
  at: number; name: string; visitor: string | null; country: string | null; device: string | null;
  path: string | null; query: string | null; referrer: string | null;
};
const EVENT_PAGE = 1000;
const EVENT_PAGES = 20;
const hostIn = (url: string | null) => (url ? url.replace(/^[a-z]+:\/\//i, "").split(/[/?#]/)[0] || null : null);

/** Every event of one name, or of one person, between two days. `ask` counts
 *  the requests, so a caller can stop after as many as it can afford. */
export async function eventRows(
  s: Session,
  project: string,
  by: { event: string } | { profileId: string },
  startDay: string,
  endDay: string,
  ask: <T>(work: () => Promise<T>) => Promise<T> = (work) => work(),
): Promise<EventRow[]> {
  const filter = Object.entries(by).map(([k, v]) => `&${k}=${encodeURIComponent(v)}`).join("");
  const fields = ["device", "referrer", "properties"].map((f) => `&includes=${f}`).join("");
  const out: EventRow[] = [];
  for (let page = 1; page <= EVENT_PAGES; page++) {
    const doc = await ask(() => get(
      s,
      `/export/events?projectId=${encodeURIComponent(project)}${filter}&start=${startDay}&end=${endDay}` +
        `&limit=${EVENT_PAGE}&page=${page}${fields}`,
    ));
    const rows = rowsOf(doc);
    for (const r of rows) {
      const at = Date.parse(String(r.createdAt ?? ""));
      if (!Number.isFinite(at)) continue;
      const props = (r.properties ?? {}) as Record<string, unknown>;
      const tag = str(props["__query.utm_source"]) ?? str((props.__query as { utm_source?: unknown } | undefined)?.utm_source);
      out.push({
        at, name: str(r.name) ?? "", visitor: str(r.profileId) ?? str(r.deviceId), country: str(r.country), device: str(r.device),
        path: str(r.path), query: tag ? `utm_source=${encodeURIComponent(tag)}` : null, referrer: hostIn(str(r.referrer)),
      });
    }
    if (rows.length < EVENT_PAGE) break;
  }
  return out;
}

/** What sessions do after they start, as a flow of steps. */
export async function userFlow(s: Session, project: string, startDay: string, endDay: string): Promise<Flow> {
  const doc = (await get(
    s,
    `${insights(project, "user_flow")}?${range(startDay, endDay)}&startEvent=session_start&mode=after&steps=5`,
  )) as { nodes?: unknown; links?: unknown } | null;
  const nodes = rowsOf(doc?.nodes);
  const byId = new Map(nodes.map((n) => [str(n.id), n]));
  return {
    steps: nodes.map((n) => ({
      step: num(n.step) ?? 0,
      name: str(n.label) ?? "(none)",
      sessions: num(n.value) ?? 0,
      percentage: num(n.percentage) ?? 0,
    })),
    links: rowsOf(doc?.links).flatMap((l) => {
      const from = byId.get(str(l.source));
      const to = byId.get(str(l.target));
      return from && to
        ? [{ from: str(from.label) ?? "(none)", to: str(to.label) ?? "(none)", step: num(from.step) ?? 0, sessions: num(l.value) ?? 0 }]
        : [];
    }),
  };
}

/** A real funnel: the same session, in order, within a day. */
export async function funnel(
  s: Session,
  project: string,
  steps: string[],
  startDay: string,
  endDay: string,
): Promise<Funnel> {
  const query = steps.map((e) => `steps=${encodeURIComponent(e)}`).join("&");
  const doc = (await get(
    s,
    `${insights(project, "funnel")}?${range(startDay, endDay)}&windowHours=24&groupBy=session_id&${query}`,
  )) as { steps?: unknown; totalUsers?: unknown; completedUsers?: unknown } | null;
  /* The field is called `users`; grouped by session_id it counts sessions. */
  return {
    steps: rowsOf(doc?.steps).map((r) => ({
      event: str(r.eventName) ?? "",
      sessions: num(r.users) ?? 0,
      fromStart: num(r.conversionRateFromStart) ?? 0,
    })),
    total: num(doc?.totalUsers) ?? 0,
    completed: num(doc?.completedUsers) ?? 0,
  };
}

/* -------------------------------------------------------------- verify */

/** Null when this set works, or the sentence for the settings page. */
export async function verify(values: Credentials): Promise<string | null> {
  try {
    const { projects } = await open(values);
    return projects.length ? null : "That client works, but its organisation has no projects yet.";
  } catch (err) {
    if (!(err instanceof OpenPanelError)) return err instanceof Error ? err.message : String(err);
    if (/not allowed to export/i.test(err.message))
      return (
        "That is a write client: it can send events and cannot read them. In OpenPanel, create a client " +
        "of type read (one project) or root (every project in the organisation)."
      );
    if (err.status === 401)
      return `${err.message}. The address is right and the client is not: check the client ID and its secret.`;
    if (err.status === 403)
      return "That read client belongs to a different project. Leave the project ID empty, or use the ID of the client's own project.";
    /* The commonest wrong address is the dashboard's, one path above the API. */
    if (err.status === 404 && /page/.test(err.message)) {
      const url = normaliseUrl(values.url ?? "");
      if (url && !url.endsWith("/api")) {
        const there = await open({ ...values, url: `${url}/api` }).then(() => true, () => false);
        if (there) return `The OpenPanel API is at ${url}/api. Use that address.`;
      }
      return "There is no OpenPanel API at that address. The hosted API is https://api.openpanel.dev, and a self-hosted one is usually https://your-host/api.";
    }
    return err.message;
  }
}
