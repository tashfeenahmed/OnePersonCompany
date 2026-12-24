/**
 * OpenPanel, collected: many projects behind one client, without leaning on
 * the instance or holding up the other collectors.
 *
 * TWO READS AT TWO COSTS. The headline (this window, the one before it and
 * ninety days of days) is three requests, and up to a few more for a project
 * that answers zeros (see `zeroReader`), and is what every figure on the
 * dashboard comes from, so it is read for every project that is due. The
 * detail (audience, pages, events, journeys) is about thirty, so a pass reads
 * it for a dozen projects, the longest-unread first. An organisation with many
 * projects has every headline after one pass and its details over a morning.
 *
 * BOUNDED THREE WAYS: three projects at a time, one request every 130 ms
 * across them (see openpanel.ts for the published limits), and no new project
 * after four minutes. Whatever was not reached keeps its old clock and is
 * first in the next pass.
 *
 * ONE PROJECT'S FAILURE IS ITS OWN. It is written on that project's row and
 * the rows it already had stay. The account stops only when the client is
 * refused, or when three projects in a row get no answer or a server error.
 */
import { finishRun, startRun, syncPlugin, ventureRows } from "../../db.ts";
import * as accounts from "../../accounts.ts";
import { hostOf } from "../../shared/host.ts";
import { breaker, pool } from "../../shared/pool.ts";
import { shiftDay } from "../../../../shared/workJournal.ts";
import type { CollectResult } from "../manifest.ts";
import { linkIndex, normaliseEntity } from "../ventures/links.ts";
import { conversionEvents } from "../webanalytics/settings.ts";
import { forgetEvents, forgetSiteWindow, replaceDimensions, replaceUtm, writeEvent, writeSiteWindow } from "../webanalytics/store.ts";
import * as op from "./openpanel.ts";
import {
  entityFor,
  forgetJourney,
  forgetOpenPanelFigures,
  noteOpenPanelProject,
  openPanelProjects,
  openPanelWindows,
  replaceOpenPanelProjects,
  replaceOpenPanelTop,
  writeJourney,
  writeOpenPanelDays,
  writeOpenPanelWindow,
  type OpenPanelProjectRow,
} from "./openpanel-store.ts";
import { clockAt, due, markClock, pruneClocks } from "./store.ts";
import { DAYS_HISTORY, WINDOW_DAYS, dayStart, isoDay } from "./umami.ts";

export const HEADLINE_EVERY_HOURS = 6;
export const DETAIL_EVERY_HOURS = 12;
export const DETAIL_PER_PASS = 12;
const WIDTH = 3;
const PASS_MS = 4 * 60_000;
/** Events whose sessions are counted, one request each. */
const PARTICIPANT_LIMIT = 10;

/** OpenPanel's own bookkeeping events. They are the visit, not something a
 *  visitor did, and a list led by `screen_view` hides everything else. */
const BUILT_IN = new Set(["session_start", "session_end", "screen_view"]);

const DIMENSIONS: [column: string, stored: string][] = [
  ["country", "country"],
  ["device", "device"],
  ["browser", "browser"],
  ["os", "os"],
  ["referrer_name", "referrer"],
];

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

type Span = { days: number; offset: number; startDay: string; endDay: string };
/** `days` complete days ending `offset` days before yesterday. */
const span = (days: number, offset = 0): Span => ({
  days,
  offset,
  startDay: isoDay(dayStart(days + offset)),
  endDay: isoDay(dayStart(1 + offset)),
});

/** The windows only the detail pass reads. */
const weeks = () => [span(7), span(7, 7)];
const NOTHING: op.Figures = { pageviews: 0, visitors: 0, sessions: 0, bounceRate: null, avgSeconds: null };

/** The conversion events the owner named for the ventures this project belongs to. */
function namedEvents(entity: string): string[] {
  const owners = linkIndex("openpanel").get(normaliseEntity(entity)) ?? [];
  const wanted = conversionEvents();
  return [
    ...new Set(
      ventureRows()
        .filter((v) => owners.includes(v.id))
        .flatMap((v) => wanted.get(v.slug.toLowerCase()) ?? []),
    ),
  ];
}

async function readHeadline(s: op.Session, p: OpenPanelProjectRow) {
  const month = span(WINDOW_DAYS);
  const before = span(WINDOW_DAYS, WINDOW_DAYS);
  const settle = op.zeroReader(s, p.project_id);
  const read = async (w: Span) =>
    settle((await op.overview(s, p.project_id, w.startDay, w.endDay)).window, w.startDay, w.endDay);

  const start = span(DAYS_HISTORY).startDay;
  const history = await op.overview(s, p.project_id, start, month.endDay);
  const visited = history.days.find((d) => (d.sessions ?? 0) > 0 || (d.pageviews ?? 0) > 0)?.day;
  const now = await read(month);
  const firstDay = p.first_day ?? visited;
  if (!now.figures || !firstDay) {
    /* The API fills an empty project with zeros. Until there has been one
       visit nothing is being measured, and a zero here would read as a site
       that lost all its traffic. */
    forgetOpenPanelFigures(p.account_id, p.entity);
    for (const w of [month, ...weeks()]) forgetSiteWindow(p.account_id, p.entity, w.days, w.offset);
    noteOpenPanelProject(p.account_id, p.entity, { firstDay, missing: now.missing, error: null });
    return;
  }
  /* A window that starts before the first visit is part unknown, and the
     change against it would be a rise nobody had. */
  const previous = firstDay <= before.startDay ? (await read(before)).figures : null;

  /* Days before the first visit held here can be quiet days, or days on which
     events came without a session. */
  let from = firstDay > start ? firstDay : start;
  if (visited && from < visited) {
    const quiet = await settle(NOTHING, from, shiftDay(visited, -1));
    if (!quiet.figures) from = visited;
  }
  const screens = now.figures.pageviews !== null;
  writeOpenPanelDays(
    p.account_id, p.entity,
    history.days.filter((d) => d.day >= from).map((d) => (screens ? d : { ...d, pageviews: null, bounceRate: null })),
  );
  writeOpenPanelWindow(p.account_id, p.entity, month, now.figures, previous);
  writeWindow(p, month, now.figures);
  noteOpenPanelProject(p.account_id, p.entity, { firstDay, missing: now.missing, error: null });
}

const writeWindow = (p: OpenPanelProjectRow, w: Span, f: op.Figures) =>
  writeSiteWindow({
    account_id: p.account_id,
    website_id: p.entity,
    window_days: w.days,
    offset_days: w.offset,
    start_day: w.startDay,
    end_day: w.endDay,
    pageviews: f.pageviews,
    visitors: f.visitors,
    visits: f.sessions,
    bounces: op.bouncesOf(f.bounceRate, f.sessions),
    /* Not published by the API, and its average leaves out the sessions with
       no length, so it cannot be multiplied back. */
    totaltime: null,
  });

/** Every part is tried; the ones that failed are named together. */
async function readDetail(s: op.Session, p: OpenPanelProjectRow) {
  const month = span(WINDOW_DAYS);
  const failed: string[] = [];
  const part = async (name: string, read: () => Promise<void>) => {
    try {
      await read();
    } catch (err) {
      if (op.instanceIsDown(err)) throw err;
      failed.push(`${name}: ${message(err)}`);
    }
  };

  /* A project with no visits (a server, or one that is not live yet) has no
     audience to ask about. It can still have events. */
  const measured = openPanelWindows().some((w) => w.account_id === p.account_id && w.entity === p.entity);
  if (p.first_day && measured) {
    const settle = op.zeroReader(s, p.project_id);
    await part("pages", async () => {
      const rows = await op.pages(s, p.project_id, month.startDay, month.endDay);
      const origins = new Set(rows.map((r) => r.origin));
      const top = new Map<string, number>();
      for (const r of rows) {
        const name = origins.size > 1 ? `${r.origin}${r.path}` : r.path;
        top.set(name, (top.get(name) ?? 0) + r.pageviews);
      }
      replaceOpenPanelTop(
        p.account_id, p.entity, "url", WINDOW_DAYS,
        [...top].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, op.TOP_LIMIT),
      );
      /* A read client is never told its project's domain, so the site it saw the
         most pages on stands in for one. It is what the venture match uses. */
      const origin = rows.find((r) => hostOf(r.origin))?.origin;
      const kind = p.kind ?? op.kindOf({ name: p.name, domain: null, types: [] }, origin);
      if (kind) noteOpenPanelProject(p.account_id, p.entity, { kind, domain: kind === "web" ? (origin ?? undefined) : undefined });
    });

    for (const w of [month, ...weeks()]) {
      /* The week before last is not "no visitors" if nothing was counting. */
      if (w.offset && p.first_day > w.startDay) continue;
      if (w.days === 7)
        await part(`${w.days}-day window`, async () => {
          const { figures } = await settle((await op.overview(s, p.project_id, w.startDay, w.endDay)).window, w.startDay, w.endDay);
          if (figures) writeWindow(p, w, figures);
          else forgetSiteWindow(p.account_id, p.entity, w.days, w.offset);
        });
      for (const [column, stored] of DIMENSIONS)
        await part(column, async () => {
          const rows = await op.dimension(s, p.project_id, column, w.startDay, w.endDay);
          replaceDimensions(
            p.account_id, p.entity, stored, w.days, w.offset, w, "sessions",
            rows.map((r) => ({ name: r.name, count: r.sessions })),
            rows.length >= op.DIMENSION_LIMIT,
          );
        });
    }

    await part("campaigns", async () => {
      const rows = await op.dimension(s, p.project_id, "utm_campaign", month.startDay, month.endDay);
      replaceUtm(
        p.account_id, p.entity, month.days, 0, month,
        rows
          .filter((r) => r.name !== "(none)")
          .map((r) => ({ source: "", medium: "", campaign: r.name.toLowerCase(), content: "", term: "", views: r.pageviews })),
      );
    });

    await part("journeys", async () =>
      writeJourney(p.account_id, p.entity, "flow", month, await op.userFlow(s, p.project_id, month.startDay, month.endDay)),
    );
  }

  await part("events", async () => {
    const names = (await op.eventNames(s, p.project_id)).filter((n) => !BUILT_IN.has(n));
    const named = namedEvents(p.entity).filter((n) => names.includes(n));
    const asked = [...new Set([...named, ...names])].slice(0, op.EVENT_LIMIT);
    const counts = (await op.eventCounts(s, p.project_id, asked, month.startDay, month.endDay)).sort(
      (a, b) => b.count - a.count,
    );
    const counted = [...named, ...counts.map((c) => c.name).filter((n) => !named.includes(n))].slice(0, PARTICIPANT_LIMIT);
    const rows: Parameters<typeof writeEvent>[0][] = [];
    for (const e of counts) {
      let participants: number | null = null;
      let why: string | null = `Only the first ${PARTICIPANT_LIMIT} events of a project have their sessions counted.`;
      if (!measured) why = p.missing ?? "No session has been read for this project.";
      else if (counted.includes(e.name)) {
        try {
          /* A funnel from the start of a session to the event is the number
             of sessions that fired it, which no other route publishes for a
             whole window: a chart's session count is per day. */
          const f = await op.funnel(s, p.project_id, ["session_start", e.name], month.startDay, month.endDay);
          participants = f.steps[1]?.sessions ?? null;
          why = participants === null ? "OpenPanel answered no second step." : null;
          /* It fired, so somebody or something fired it. */
          if (participants === 0 && e.count > 0) {
            participants = null;
            why = "This event arrives without a session.";
          }
        } catch (err) {
          if (op.instanceIsDown(err)) throw err;
          why = message(err);
        }
      }
      rows.push({
        account_id: p.account_id, website_id: p.entity, event_name: e.name,
        window_days: month.days, start_day: month.startDay, end_day: month.endDay,
        occurrences: e.count, participants,
        participants_source: participants === null ? null : "openpanel:funnel", participants_error: why,
      });
    }
    replaceOpenPanelTop(p.account_id, p.entity, "event", WINDOW_DAYS, counts.slice(0, op.TOP_LIMIT));
    forgetEvents(p.account_id, p.entity, month.days);
    for (const r of rows) writeEvent(r);

    if (measured && named.length > 1)
      writeJourney(
        p.account_id, p.entity, "funnel", month,
        await op.funnel(s, p.project_id, named.slice(0, 10), month.startDay, month.endDay),
      );
    else forgetJourney(p.account_id, p.entity, "funnel");
  });

  noteOpenPanelProject(p.account_id, p.entity, { error: failed.length ? failed.slice(0, 4).join("; ") : null });
}

export async function collectOpenPanel(): Promise<CollectResult & { projects: number }> {
  const runId = startRun("openpanel");
  const ready = accounts.credentialed("openpanel", ["url", "client-id", "client-secret"], "collect_openpanel").ready;
  if (!ready.length) {
    const error = "No OpenPanel is connected.";
    finishRun(runId, false, undefined, error);
    return { ok: false, error, projects: 0 };
  }

  const deadline = Date.now() + PASS_MS;
  const warnings: string[] = [];
  let answered = 0;
  let headlines = 0;
  let details = 0;

  for (const { account, values } of ready) {
    try {
      const { session, projects } = await op.open(values as op.Credentials);
      const mine = projects.flatMap((p) => {
        const entity = entityFor(account.id, session.url, p.id);
        return entity ? [{ ...p, entity, kind: op.kindOf(p) }] : [];
      });
      if (mine.length < projects.length)
        warnings.push(
          `${account.label}: ${projects.length - mine.length} project(s) are already read through another connection and were not read twice`,
        );
      replaceOpenPanelProjects(account.id, session.url, mine);
      const rows = () => openPanelProjects().filter((p) => p.account_id === account.id);
      const key = (p: OpenPanelProjectRow) => `${p.account_id}:${p.entity}`;
      const stop = breaker();

      const pass = (clock: string, hours: number, limit: number, read: typeof readHeadline, done: () => void) =>
        pool(
          rows()
            .filter((p) => due(clock, key(p), hours))
            .sort((a, b) => (clockAt(clock, key(a)) ?? "").localeCompare(clockAt(clock, key(b)) ?? ""))
            .slice(0, limit),
          WIDTH,
          async (p) => {
            if (stop.stopped || Date.now() > deadline) return false;
            try {
              await read(session, p);
              done();
              stop.ok();
            } catch (err) {
              noteOpenPanelProject(p.account_id, p.entity, { error: message(err) });
              stop.failed(err, err instanceof op.OpenPanelError ? err.status : null);
              /* The clock stays old, so this one is asked again next pass. */
              if (stop.stopped) return false;
              warnings.push(`${p.name}: ${message(err)}`);
            }
            /* Marked after a failure too, or one broken project would be
               first in the queue, and fail, on every pass. */
            markClock(clock, key(p));
          },
        );
      await pass("openpanel", HEADLINE_EVERY_HOURS, Infinity, readHeadline, () => headlines++);
      if (!stop.stopped) await pass("openpanel-detail", DETAIL_EVERY_HOURS, DETAIL_PER_PASS, readDetail, () => details++);
      if (stop.stopped) throw stop.stopped;
      accounts.markOk(account.id);
      answered++;
    } catch (err) {
      accounts.markFailed(account.id, message(err));
      warnings.push(`${account.label}: ${message(err)}`);
    }
  }
  const keep = openPanelProjects().map((p) => `${p.account_id}:${p.entity}`);
  pruneClocks("openpanel", keep);
  pruneClocks("openpanel-detail", keep);

  const error = warnings.length ? boundedList(warnings) : null;
  const ok = answered > 0;
  const note = ok
    ? headlines || details
      ? `${keep.length} project(s) · ${headlines} headline and ${details} detail read(s)`
      : "fresh"
    : undefined;
  finishRun(runId, ok, note, error ?? undefined);
  syncPlugin("openpanel", error);
  return { ok, note: note ?? null, error, projects: keep.length };
}

/** A warning per project in one cell hides the first of them. */
export const boundedList = (all: string[], keep = 6) =>
  all.slice(0, keep).join("; ") + (all.length > keep ? `; and ${all.length - keep} more` : "");
