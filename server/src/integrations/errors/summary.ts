/**
 * What the errors say, computed on read and in one place: the page, the
 * agent's skill, the alert rules, the insights and the evidence for proposals
 * all read these functions.
 *
 * A VENTURE'S ERRORS MAY BE ADDED over its web, app and server projects,
 * unlike its visitors: an error event is one event wherever it was thrown. The
 * split travels with the sum.
 *
 * NULL IS NOT MEASURED. A project that has never sent an event is not a
 * project with no errors, and it makes no claim about its venture.
 */
import { ventureRows } from "../../db.ts";
import { groupBy } from "../../shared/group.ts";
import { shiftDay } from "../../../../shared/workJournal.ts";
import { linkIndex, normaliseEntity } from "../ventures/links.ts";
import { errorDaysSince, errorProjects, openIssueRows, type IssueRow, type ProjectRow } from "./store.ts";

export const WINDOW_DAYS = 30;
/** How long a new error stays "just appeared". See `justAppeared`. */
const APPEARED_HOURS = 3;
/** Counts that stop longer ago than this say nothing about this week. */
const STALE_DAYS = 3;
const DAY = 86_400_000;
const dayAgo = (n: number) => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
const LEVEL_ORDER = ["fatal", "error", "warning", "info", "debug", "sample"];

export type ErrorIssue = {
  id: string;
  project: string;
  projectName: string;
  shortId: string | null;
  title: string;
  culprit: string | null;
  level: string;
  events: number | null;
  firstSeen: string;
  lastSeen: string;
  link: string;
  /** When this box first saw it. */
  notedAt: string;
};

export type ErrorTotals = {
  /** Unresolved issues, or null when no project here has been read. */
  open: number | null;
  /** True when `open` is "at least". */
  openCapped: boolean;
  newLastDay: number | null;
  newLastWeek: number | null;
  /** Error events in the last 7 UTC days that were read whole, and the 7 before. */
  eventsWeek: number | null;
  eventsPrevious: number | null;
  /** Percent, or null with nothing to compare. Zero before is not infinity. */
  changePct: number | null;
};

export type ErrorProject = ErrorTotals & {
  accountId: number;
  entity: string;
  name: string;
  slug: string;
  platform: string | null;
  firstEventDay: string | null;
  /** False when no event has ever arrived: its noughts mean nothing yet. */
  reporting: boolean;
  error: string | null;
  link: string;
  seenAt: string;
  /** The last UTC day that was read whole, or null before the first read. */
  through: string | null;
  /** Days up to `through` only. */
  days: { day: string; errors: number }[];
};

/**
 * An error that began today and that this box noticed in the last few hours.
 *
 * THE ALERT GOES BY THIS AND NOT BY "new in 24 hours". An alert that is open is
 * not raised again, and over many projects a day's count is hardly ever
 * nought: the first new error would hold it open and hide all the others.
 */
const justAppeared = (i: ErrorIssue) =>
  Date.parse(i.notedAt) >= Date.now() - APPEARED_HOURS * 3_600_000 && Date.parse(i.firstSeen) >= Date.now() - DAY;

export type ErrorGroup = ErrorTotals & {
  /** New errors this box noticed in the last three hours. */
  justAppeared: number;
  levels: { level: string; open: number }[];
  /** Days that were read whole in every project. */
  days: { day: string; errors: number }[];
  issues: ErrorIssue[];
};

const keyOf = (r: { account_id: number; entity: string }) => `${r.account_id}:${r.entity}`;
const addUp = (values: (number | null)[]): number | null => {
  const known = values.filter((v): v is number => v !== null);
  return known.length ? known.reduce((a, b) => a + b, 0) : null;
};
const change = (now: number | null, before: number | null) =>
  now === null || before === null || before === 0 ? null : Math.round(((now - before) / before) * 1000) / 10;

function projectOf(p: ProjectRow, issues: IssueRow[], days: { day: string; errors: number }[]): ErrorProject {
  const read = p.open_count !== null;
  const since = (ms: number) => issues.filter((i) => Date.parse(i.first_seen) >= Date.now() - ms).length;
  /* The day of the read was still running. Just after midnight yesterday is
     that day until the next read, so this is not simply "yesterday". */
  const through = p.days_to && shiftDay(p.days_to, -1);
  /* Seven complete days, all of them on record; four of seven is not a week. */
  const week = (end: string | null) => {
    if (!through || !end || through < dayAgo(STALE_DAYS)) return null;
    const rows = days.filter((d) => d.day > shiftDay(end, -7) && d.day <= end);
    return rows.length === 7 ? rows.reduce((n, d) => n + d.errors, 0) : null;
  };
  const eventsWeek = week(through);
  const eventsPrevious = week(through && shiftDay(through, -7));
  return {
    accountId: p.account_id,
    entity: p.entity,
    name: p.name,
    slug: p.slug,
    platform: p.platform,
    firstEventDay: p.first_day,
    reporting: p.first_day !== null || (p.open_count ?? 0) > 0,
    error: p.error,
    link: `${p.base_url}/${p.org}/issues?project=${encodeURIComponent(p.project_id)}`,
    seenAt: p.seen_at,
    open: p.open_count,
    openCapped: p.open_capped === 1,
    newLastDay: read ? since(DAY) : null,
    newLastWeek: read ? since(7 * DAY) : null,
    eventsWeek,
    eventsPrevious,
    changePct: change(eventsWeek, eventsPrevious),
    through,
    days: days.filter((d) => through !== null && d.day >= dayAgo(WINDOW_DAYS) && d.day <= through),
  };
}

export type ErrorData = { projects: ErrorProject[]; issues: ErrorIssue[] };

/** Everything held, once. The functions below take a piece of it. */
export function errorData(): ErrorData {
  const rows = errorProjects();
  const names = new Map(rows.map((p) => [keyOf(p), p.name]));
  const issues = openIssueRows().filter((i) => names.has(keyOf(i)));
  const issuesBy = groupBy(issues, keyOf);
  const daysBy = groupBy(errorDaysSince(dayAgo(60)), keyOf);
  return {
    projects: rows.map((p) => projectOf(p, issuesBy.get(keyOf(p)) ?? [], (daysBy.get(keyOf(p)) ?? []).map((d) => ({ day: d.day, errors: d.errors })))),
    issues: issues.map((i) => ({
      id: i.issue_id,
      project: i.entity,
      projectName: names.get(keyOf(i))!,
      shortId: i.short_id,
      title: i.title,
      culprit: i.culprit,
      level: i.level,
      events: i.events,
      firstSeen: i.first_seen,
      lastSeen: i.last_seen,
      link: i.link,
      notedAt: i.noted_at,
    })),
  };
}

export function groupOf(data: ErrorData, projects: ErrorProject[], keep = 20): ErrorGroup {
  /* A project that has never reported is not evidence of no errors. */
  const live = projects.filter((p) => p.reporting);
  const mine = new Set(live.map((p) => p.entity));
  const issues = data.issues.filter((i) => mine.has(i.project));
  /* The same projects on both sides, or a project that began last week would
     read as a rise. */
  const both = live.filter((p) => p.eventsWeek !== null && p.eventsPrevious !== null);
  /* The sum stops where the first project still being read stops, or its last
     day would be short of the others. */
  const end = live.flatMap((p) => (p.through && p.through >= dayAgo(STALE_DAYS) ? p.through : [])).sort()[0];
  const days = new Map<string, number>();
  for (const p of live) for (const d of p.days) if (!end || d.day <= end) days.set(d.day, (days.get(d.day) ?? 0) + d.errors);
  return {
    open: addUp(live.map((p) => p.open)),
    openCapped: live.some((p) => p.openCapped),
    newLastDay: addUp(live.map((p) => p.newLastDay)),
    newLastWeek: addUp(live.map((p) => p.newLastWeek)),
    eventsWeek: addUp(live.map((p) => p.eventsWeek)),
    eventsPrevious: addUp(live.map((p) => p.eventsPrevious)),
    changePct: change(addUp(both.map((p) => p.eventsWeek)), addUp(both.map((p) => p.eventsPrevious))),
    justAppeared: issues.filter(justAppeared).length,
    levels: LEVEL_ORDER.map((level) => ({ level, open: issues.filter((i) => i.level === level).length })).filter((l) => l.open),
    days: [...days].map(([day, errors]) => ({ day, errors })).sort((a, b) => a.day.localeCompare(b.day)),
    issues: worst(issues).slice(0, keep),
  };
}

/** The ones that just appeared, then new ones, then the ones that fire most: what a person would open. */
function worst(issues: ErrorIssue[]): ErrorIssue[] {
  const cut = Date.now() - 7 * DAY;
  const fresh = (i: ErrorIssue) => (justAppeared(i) ? 2 : Date.parse(i.firstSeen) >= cut ? 1 : 0);
  return [...issues].sort((a, b) => fresh(b) - fresh(a) || (b.events ?? 0) - (a.events ?? 0) || b.lastSeen.localeCompare(a.lastSeen));
}

export type VentureErrors = ErrorGroup & {
  venture: { id: string; slug: string; name: string };
  /** The split: every linked project with its own figures. */
  projects: ErrorProject[];
};

export function ventureErrors(ventureId: string, data = errorData(), index = linkIndex("glitchtip"), keep = 20): VentureErrors | null {
  const v = ventureRows().find((x) => x.id === ventureId);
  if (!v) return null;
  const projects = data.projects.filter((p) => (index.get(normaliseEntity(p.entity)) ?? []).includes(ventureId));
  return projects.length
    ? { venture: { id: v.id, slug: v.slug, name: v.name }, ...groupOf(data, projects, keep), projects }
    : null;
}
