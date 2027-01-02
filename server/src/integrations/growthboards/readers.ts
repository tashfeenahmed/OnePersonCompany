/**
 * THE SAME THREE QUESTIONS, ASKED OF WHICHEVER ANALYTICS TOOL COUNTS A SITE.
 *
 * Who fired this event on this day, what did this buyer do before paying, and
 * how many visitors came from where. Umami and OpenPanel answer all three in
 * their own shapes, and everything after this file works on one.
 */
import * as panel from "../analytics/openpanel.ts";
import * as umami from "../analytics/umami.ts";
import { DIRECT, sourceOfHost, sourceOfName, sourceOfTag, type Visit } from "./steps.ts";

export type Ask = <T>(work: () => Promise<T>) => Promise<T>;
export type Seen = { id: string; country: string | null; device: string | null };
export type Names = { checkout: string; paid: string[]; reasons: string[] };
type Add = (kind: string, value: string, n: number) => void;

export type Reader = {
  /** Everyone who fired an event on one day. A person can be in it twice. */
  day(event: string, day: string): Promise<Seen[]>;
  /** What one visitor did in the sixty days up to the end of a day. */
  visits(id: string, day: string): Promise<Visit[]>;
  /** Whole-site counts for a window of finished days. */
  counts(days: number, names: Names, add: Add): Promise<void>;
};

const DAY = 86_400_000;
const LOOK_BACK_DAYS = 60;
const PAGE = 500;
const startOf = (day: string) => Date.parse(`${day}T00:00:00Z`);
const shift = (day: string, by: number) => new Date(startOf(day) + by * DAY).toISOString().slice(0, 10);

/* ----------------------------------------------------------------- Umami */

export function umamiReader(session: umami.Session, site: string, domain: string | null, ask: Ask): Reader {
  return {
    async day(event, day) {
      const start = startOf(day);
      const rows: Seen[] = [];
      for (let page = 1; ; page++) {
        const got = await ask(() => umami.eventSessions(session, site, event, start, start + DAY - 1, page, PAGE));
        rows.push(...got.rows);
        if (!got.rows.length || rows.length >= (got.count ?? 0)) return rows;
      }
    },
    visits(id, day) {
      const end = startOf(day) + DAY - 1;
      return ask(() => umami.sessionActivity(session, site, id, end - LOOK_BACK_DAYS * DAY, end));
    },
    async counts(days, { checkout, paid, reasons }, add) {
      const { start, end } = umami.windowAt(days);
      const stats = await ask(() => umami.stats(session, site, start, end));
      if (stats.visitors !== null) add("visitors", "all", stats.visitors);
      for (const kind of ["country", "device"] as const)
        for (const r of (await ask(() => umami.breakdown(session, site, kind, start, end))).rows) add(kind, r.name, r.count);
      let referred = 0;
      for (const r of (await ask(() => umami.breakdown(session, site, "referrer", start, end))).rows) {
        const source = r.name === "(none)" ? null : sourceOfHost(r.name, domain);
        if (source) { add("source", source, r.count); referred += r.count; }
      }
      for (const [source, { n, more }] of await tagged(start, end)) { add("source", source, n); referred += more; }
      if (stats.visitors !== null && stats.visitors > referred) add("source", DIRECT, stats.visitors - referred);
      for (const event of reasons)
        for (const r of await ask(() => umami.propertyValues(session, site, event, "reason", start, end))) add("reason", r.name, r.count);
      for (const r of await ask(() => umami.propertyValues(session, site, checkout, "plan", start, end))) add("plan-checkout", r.name, r.count);
      for (const event of paid) {
        const got = await ask(() => umami.propertyValues(session, site, event, "plan", start, end));
        for (const r of got) add("plan-paid", r.name, r.count);
        if (got.length) break;
      }
    },
  };

  /**
   * VISITORS BY TAGGED LINK. A tagged link is often clicked on a page that
   * also names itself, so a visitor can be in both lists: those are taken off
   * here and the two lists add up to people. A tag that is no known site is
   * listed by its own name and not taken from the direct visitors, because
   * sites tag their own links too.
   */
  async function tagged(start: number, end: number) {
    const out = new Map<string, { n: number; more: number }>();
    let tags: umami.TopRow[] = [];
    try {
      tags = (await ask(() => umami.breakdown(session, site, "utmSource", start, end))).rows;
    } catch (err) {
      /* An older analytics server has no such list. */
      if (!(err instanceof umami.UmamiError) || err.status === 429) throw err;
    }
    for (const t of tags.filter((r) => r.count >= 50).slice(0, 12)) {
      const source = t.name === "(none)" ? null : sourceOfTag(t.name, domain);
      if (!source) continue;
      const known = !source.startsWith("Tagged link");
      const both = known
        ? (await ask(() => umami.breakdown(session, site, "referrer", start, end, undefined, { utmSource: t.name }))).rows
            .filter((r) => sourceOfHost(r.name, domain) === source).reduce((n, r) => n + r.count, 0)
        : 0;
      const n = Math.max(0, t.count - both);
      const was = out.get(source) ?? { n: 0, more: 0 };
      out.set(source, { n: was.n + n, more: was.more + (known ? n : 0) });
    }
    return out;
  }
}

/* ------------------------------------------------------------- OpenPanel */

/** Its days are the organisation's days, and its whole-site lists count
 *  sessions. Plans and reasons are event properties, which are not read. */
export function panelReader(session: panel.Session, project: string, domain: string | null, ask: Ask): Reader {
  return {
    async day(event, day) {
      const rows = await panel.eventRows(session, project, { event }, day, day, ask);
      return rows.flatMap((r) => (r.visitor ? [{ id: r.visitor, country: r.country, device: r.device }] : []));
    },
    async visits(id, day) {
      const rows = await panel.eventRows(session, project, { profileId: id }, shift(day, -LOOK_BACK_DAYS), day, ask);
      return rows.map((r) => ({ at: r.at, event: r.name, path: r.path, query: r.query, referrer: r.referrer }));
    },
    async counts(days, _names, add) {
      const to = umami.isoDay(umami.dayStart(1));
      const from = shift(to, -days + 1);
      const { window } = await ask(() => panel.overview(session, project, from, to));
      if (window.visitors !== null) add("visitors", "all", window.visitors);
      for (const kind of ["country", "device"] as const)
        for (const r of await ask(() => panel.dimension(session, project, kind, from, to))) add(kind, r.name, r.sessions);
      for (const r of await ask(() => panel.dimension(session, project, "referrer_name", from, to)))
        add("source", r.name === "(direct)" ? DIRECT : (sourceOfName(r.name, domain) ?? DIRECT), r.sessions);
    },
  };
}
