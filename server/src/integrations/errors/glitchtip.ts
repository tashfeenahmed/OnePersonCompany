/**
 * GlitchTip: errors, read through its Sentry-compatible API.
 *
 * Read in the source, gitlab.com/glitchtip/glitchtip-backend, because the
 * public docs (https://glitchtip.com/documentation) describe the API as
 * Sentry-compatible and publish the endpoints only inside a running install
 * at /api/docs. With the scope each one asks for:
 *
 *   GET /api/0/organizations/                      org:read      organizations_ext/api.py
 *   GET /api/0/organizations/{org}/projects/       project:read  projects/api.py
 *   GET /api/0/organizations/{org}/issues/         event:read    issue_events/api/issues.py
 *   GET /api/0/organizations/{org}/stats_v2/       org:read      stats/api.py
 *
 * READ ONLY. Nothing here can send anything but GET, and the three scopes
 * above cannot change an issue.
 *
 * PAGES ARE FOLLOWED BY CURSOR AND NEVER BY ADDRESS. The Link header carries
 * a whole url built from the Host the server saw; behind a proxy that can be
 * wrong, and following it would send the token wherever it pointed. The
 * cursor is taken out and put on this account's own address.
 *
 * EVERY WORD OF AN ISSUE IS A STRANGER'S. Anyone who can make the product
 * throw chooses the title. It is trimmed and stripped of control characters
 * here and is treated as data everywhere after.
 */
const TIMEOUT_MS = 25_000;
const USER_AGENT = "onepersoncompany-collector/1.0";
/** A courtesy between requests to somebody's own server. */
const GAP_MS = 100;
const PAGE = 100;
/** Twenty pages is two thousand open issues in one organisation. */
export const MAX_PAGES = 20;

export type Credentials = { url: string; token: string; organization?: string };
export type Session = { url: string; headers: Record<string, string>; nextAt: number };
export type Project = {
  id: string;
  slug: string;
  name: string;
  platform: string | null;
  firstEventDay: string | null;
};
export type Issue = {
  id: string;
  projectId: string;
  shortId: string | null;
  title: string;
  culprit: string | null;
  level: string;
  /** How many events it has had, or null where the answer had no number. */
  events: number | null;
  firstSeen: string;
  lastSeen: string;
};

export class GlitchTipError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "GlitchTipError";
    this.status = status;
  }
}

export const statusOf = (err: unknown): number | null => (err instanceof GlitchTipError ? err.status : null);
/** The next organisation would get the same answer. A 403 is not here: it is
 *  one missing scope, and the other reads may still work. */
export const instanceIsDown = (err: unknown) => [0, 401, 429, 502, 503, 504].includes(statusOf(err) ?? -1);

/** The dashboard's address. A pasted `/api/0` is taken off again. */
export function normaliseUrl(raw: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "").replace(/\/api(\/0)?$/, "")}`;
}

/** Text from an issue, safe to store: one line, no control or direction
 *  characters, and short. */
export function clean(raw: unknown, max: number): string {
  const text = String(raw ?? "")
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** The cursor of the next page out of a Sentry Link header, or null at the end. */
export function nextCursor(link: string | null): string | null {
  for (const part of (link ?? "").split(/,\s*(?=<)/)) {
    if (!/rel="next"/.test(part) || !/results="true"/.test(part)) continue;
    const cursor = /cursor="([^"]+)"/.exec(part)?.[1];
    if (cursor) return cursor;
  }
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send(session: Session, path: string): Promise<Response> {
  const at = Math.max(Date.now(), session.nextAt);
  session.nextAt = at + GAP_MS;
  if (at > Date.now()) await sleep(at - Date.now());
  try {
    return await fetch(`${session.url}/api/0${path}`, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT, ...session.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "error",
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : "Error";
    throw new GlitchTipError(
      0,
      name === "TimeoutError"
        ? `GlitchTip did not answer within ${TIMEOUT_MS / 1000} seconds.`
        : `Could not reach GlitchTip at that address (${name}).`,
    );
  }
}

async function get(session: Session, path: string): Promise<{ doc: unknown; headers: Headers }> {
  let res = await send(session, path);
  if (res.status === 429) {
    const asked = Number(res.headers.get("retry-after"));
    session.nextAt = Date.now() + Math.min(60, Number.isFinite(asked) && asked > 0 ? asked : 10) * 1000;
    res = await send(session, path);
  }
  const text = await res.text();
  let doc: unknown = null;
  let json = true;
  try {
    doc = JSON.parse(text);
  } catch {
    json = false;
  }
  if (!res.ok) {
    const detail = json && typeof (doc as { detail?: unknown } | null)?.detail === "string" ? (doc as { detail: string }).detail : "";
    throw new GlitchTipError(res.status, `HTTP ${res.status} ${clean(detail, 200)}`.trim());
  }
  if (!json) throw new GlitchTipError(404, "That address answered with a page, not the GlitchTip API.");
  return { doc, headers: res.headers };
}

const rowsOf = (doc: unknown) =>
  (Array.isArray(doc) ? doc.filter((r) => r && typeof r === "object") : []) as Record<string, unknown>[];
const str = (v: unknown): string | null =>
  typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null;
const num = (v: unknown): number | null => {
  const n = typeof v === "string" && v.trim() ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};

/** Every page of a list, up to `pages` of them. `complete` is false when there
 *  were more, so a count over the rows is known to be a floor. */
async function all(session: Session, path: string, pages = MAX_PAGES) {
  const rows: Record<string, unknown>[] = [];
  let cursor: string | null = null;
  const seen = new Set<string>();
  for (let page = 0; page < pages; page++) {
    const join = path.includes("?") ? "&" : "?";
    const { doc, headers } = await get(
      session,
      `${path}${join}limit=${PAGE}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    rows.push(...rowsOf(doc));
    cursor = nextCursor(headers.get("link"));
    /* A server that hands back a cursor already used would never end. */
    if (!cursor || seen.has(cursor)) return { rows, complete: true };
    seen.add(cursor);
  }
  return { rows, complete: false };
}

export function openSession(values: Credentials): Session {
  const url = normaliseUrl(values.url ?? "");
  if (!url) throw new GlitchTipError(0, "That is not an http(s) address.");
  const token = (values.token ?? "").trim();
  if (!token) throw new GlitchTipError(0, "The API token is missing.");
  return { url, headers: { Authorization: `Bearer ${token}` }, nextAt: 0 };
}

const SLUG = /^[\w-]+$/;

/** The organisations to read: the one that was typed, or every one the token
 *  belongs to. */
export async function organizations(session: Session, typed?: string): Promise<string[]> {
  const slug = (typed ?? "").trim();
  if (slug) {
    if (!SLUG.test(slug)) throw new GlitchTipError(0, "An organization slug is one word, as it is in GlitchTip's address bar.");
    return [slug];
  }
  const { rows } = await all(session, "/organizations/");
  return rows.flatMap((r) => str(r.slug) ?? []).filter((s) => SLUG.test(s));
}

export async function projects(session: Session, org: string): Promise<Project[]> {
  const { rows } = await all(session, `/organizations/${org}/projects/`);
  return rows.flatMap((r) => {
    const id = str(r.id);
    const slug = str(r.slug);
    return id && slug
      ? [{
          id,
          slug,
          name: clean(r.name, 120) || slug,
          platform: str(r.platform),
          firstEventDay: str(r.firstEvent)?.slice(0, 10) ?? null,
        }]
      : [];
  });
}

const LEVELS = new Set(["fatal", "error", "warning", "info", "debug", "sample"]);

export function issueRow(r: Record<string, unknown>): Issue | null {
  const id = str(r.id);
  const projectId = str((r.project as { id?: unknown } | undefined)?.id);
  const firstSeen = str(r.firstSeen);
  const lastSeen = str(r.lastSeen);
  if (!id || !/^\d+$/.test(id) || !projectId || !firstSeen || !lastSeen) return null;
  if (!Number.isFinite(Date.parse(firstSeen)) || !Number.isFinite(Date.parse(lastSeen))) return null;
  const level = String(r.level ?? "").toLowerCase();
  return {
    id,
    projectId,
    shortId: clean(r.shortId, 60) || null,
    title: clean(r.title, 300) || "(no title)",
    culprit: clean(r.culprit, 200) || null,
    /* An unknown level is an error rather than nothing: that is GlitchTip's
       own default for an event that names none. */
    level: LEVELS.has(level) ? level : "error",
    events: num(r.count),
    firstSeen: new Date(firstSeen).toISOString(),
    lastSeen: new Date(lastSeen).toISOString(),
  };
}

/** Every unresolved issue of one organisation, newest activity first. One
 *  list for all its projects, so many projects cost only what their issues do. */
export async function openIssues(session: Session, org: string): Promise<{ issues: Issue[]; complete: boolean }> {
  const { rows, complete } = await all(
    session,
    `/organizations/${org}/issues/?query=${encodeURIComponent("is:unresolved")}&sort=-last_seen`,
  );
  return { issues: rows.flatMap((r) => issueRow(r) ?? []), complete };
}

/** How many unresolved issues one project has, from the count GlitchTip puts
 *  in a header. It stops counting at `X-Max-Hits`. */
export async function openCount(session: Session, org: string, projectId: string): Promise<{ count: number; capped: boolean } | null> {
  const { headers } = await get(
    session,
    `/organizations/${org}/issues/?query=${encodeURIComponent("is:unresolved")}&project=${encodeURIComponent(projectId)}&limit=1`,
  );
  const count = num(headers.get("x-hits"));
  if (count === null) return null;
  return { count, capped: count >= (num(headers.get("x-max-hits")) ?? Infinity) };
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Days asked for at once. The endpoint refuses more than 1000 intervals
 *  (apps/stats/schema.py), which is 41 days of hours. */
export const CHUNK_DAYS = 30;

/**
 * Error events per UTC day for one project, from `fromDay` up to today. Ask
 * from its first event at the earliest: every day asked for is answered, and
 * one with nothing in it is a nought.
 *
 * ASKED BY THE HOUR AND ADDED UP HERE, because `interval=1d` is wrong. In
 * GlitchTip 7.0 the SQL in apps/stats/api.py joins every bucket to
 * `date < gs.ts + interval '1 hour'` whatever interval was asked for, so a day
 * holds its first hour alone. The same query also drops a bucket in which only
 * OTHER projects had events, so a missing hour means none.
 */
export async function dailyErrors(
  session: Session,
  org: string,
  projectId: string,
  fromDay: string,
  now = new Date(),
): Promise<{ day: string; errors: number }[]> {
  const first = Date.parse(`${fromDay}T00:00:00Z`);
  const end = Math.floor(now.getTime() / DAY) * DAY + DAY;
  const days = new Map<string, number>();
  for (let at = first; at < end; at += DAY) days.set(new Date(at).toISOString().slice(0, 10), 0);
  for (let from = first; from < end; from += CHUNK_DAYS * DAY) {
    const to = Math.min(from + CHUNK_DAYS * DAY, end);
    /* The server adds an hour to `end` and includes the bucket that starts
       there, so the last hour wanted, `to` less one, is asked for one earlier. */
    const { doc } = await get(
      session,
      `/organizations/${org}/stats_v2/?category=error&interval=1h&field=${encodeURIComponent("sum(quantity)")}` +
        `&project=${encodeURIComponent(projectId)}&start=${new Date(from).toISOString()}&end=${new Date(to - 2 * HOUR).toISOString()}`,
    );
    for (const { at, errors } of parseHours(doc)) {
      /* An hour outside this request belongs to the next one. */
      if (at < from || at >= to) continue;
      const day = new Date(at).toISOString().slice(0, 10);
      days.set(day, days.get(day)! + errors);
    }
  }
  return [...days].map(([day, errors]) => ({ day, errors }));
}

export function parseHours(doc: unknown): { at: number; errors: number }[] {
  const d = doc as { intervals?: unknown; groups?: { series?: Record<string, unknown> }[] } | null;
  const values = d?.groups?.[0]?.series?.["sum(quantity)"];
  if (!Array.isArray(d?.intervals) || !Array.isArray(values))
    throw new GlitchTipError(200, "GlitchTip answered its error counts in a shape this does not know.");
  return d.intervals.flatMap((raw, i) => {
    /* Intervals come back in the server's own offset; the instant is what counts. */
    const at = Date.parse(String(raw));
    return Number.isFinite(at) ? [{ at, errors: num(values[i]) ?? 0 }] : [];
  });
}

/** Null when this set works, or the sentence for the settings page. Each part
 *  is tried, because a token can be good for two of the three. */
export async function verify(values: Credentials): Promise<string | null> {
  try {
    const session = openSession(values);
    let orgs: string[];
    try {
      orgs = await organizations(session, values.organization);
    } catch (err) {
      if (err instanceof GlitchTipError && err.status === 403)
        return "That token cannot list organizations. Give it the org:read scope, or fill in the organization slug.";
      throw err;
    }
    if (!orgs.length) return "That token works, but it belongs to no organization.";
    for (const [scope, read] of [
      ["project:read", () => projects(session, orgs[0]!)],
      ["event:read", () => all(session, `/organizations/${orgs[0]!}/issues/?query=${encodeURIComponent("is:unresolved")}`, 1)],
    ] as const) {
      try {
        await read();
      } catch (err) {
        if (err instanceof GlitchTipError && err.status === 403)
          return `That token is missing the ${scope} scope. It needs org:read, project:read and event:read, and nothing else.`;
        if (err instanceof GlitchTipError && err.status === 404)
          return `There is no organization “${orgs[0]}” that this token can see. The slug is the word after the host in GlitchTip's address bar.`;
        throw err;
      }
    }
    return null;
  } catch (err) {
    if (err instanceof GlitchTipError && err.status === 401)
      return `${err.message}. The address is right and the token is not. Create one under Profile, Auth Tokens.`;
    if (err instanceof GlitchTipError && err.status === 404)
      return "There is no GlitchTip API at that address. Use the address you open GlitchTip at, without a path.";
    return err instanceof Error ? err.message : String(err);
  }
}
