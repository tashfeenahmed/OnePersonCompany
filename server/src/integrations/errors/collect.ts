/**
 * GlitchTip, collected.
 *
 * THE ISSUES ARE ONE LIST PER ORGANISATION, so many projects cost only what
 * their open issues do: a request per hundred. That is cheap enough for every
 * pass, which is what makes "a new error" news rather than history. The daily
 * counts are read per project every three hours, three at a time, inside a time
 * limit; what was not reached is first next time. The first read takes two
 * requests for the whole history, and every later one takes one for the last
 * few days.
 *
 * ONE PROJECT'S FAILURE IS ITS OWN, and so is one missing scope: a token with
 * no org:read has no daily counts and still has its issues, and one with no
 * event:read has the counts and no issues.
 */
import { finishRun, now, startRun, syncPlugin } from "../../db.ts";
import * as accounts from "../../accounts.ts";
import { breaker, pool } from "../../shared/pool.ts";
import { shiftDay } from "../../../../shared/workJournal.ts";
import { clockAt, due, markClock, pruneClocks } from "../analytics/store.ts";
import type { CollectResult } from "../manifest.ts";
import * as gt from "./glitchtip.ts";
import {
  entityFor,
  errorProjects,
  forgetOrgsExcept,
  noteProjectError,
  replaceIssues,
  replaceProjects,
  setOpenCount,
  writeErrorDays,
  type ProjectRow,
} from "./store.ts";

export const DAILY_EVERY_HOURS = 3;
/** Two baselines' worth, so a spike has something to be a spike against. */
export const DAILY_HISTORY = 60;
/** Days read again before the last one, for events that were counted late. */
const AGAIN_DAYS = 2;
const WIDTH = 3;
const PASS_MS = 3 * 60_000;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
const forbidden = (err: unknown) => err instanceof gt.GlitchTipError && err.status === 403;

async function readOrg(session: gt.Session, accountId: number, org: string, deadline: number, warnings: string[]) {
  const listed = await gt.projects(session, org);
  const mine = listed.flatMap((p) => {
    const entity = entityFor(accountId, session.url, org, p.slug);
    return entity ? [{ ...p, entity }] : [];
  });
  if (mine.length < listed.length)
    warnings.push(`${org}: ${listed.length - mine.length} project(s) are already read through another connection and were not read twice`);
  replaceProjects(accountId, session.url, org, mine);
  if (!mine.length) return;

  let issuesFailed: string | null = null;
  try {
    await readIssues(session, accountId, org, mine, deadline, warnings);
  } catch (err) {
    if (gt.instanceIsDown(err)) throw err;
    issuesFailed = forbidden(err)
      ? "open issues are not measured, because the token has no event:read scope"
      : `open issues could not be read: ${message(err)}`;
    warnings.push(`${org}: ${issuesFailed}`);
  }
  for (const p of mine) noteProjectError(accountId, p.entity, issuesFailed);
  await readDays(session, accountId, org, deadline, warnings, issuesFailed);
}

type Mine = gt.Project & { entity: string };

/** The open issues, all projects at once. */
async function readIssues(session: gt.Session, accountId: number, org: string, mine: Mine[], deadline: number, warnings: string[]) {
  const byId = new Map(mine.map((p) => [p.id, p]));
  const { issues, complete } = await gt.openIssues(session, org);
  const kept = issues.flatMap((i) => {
    const p = byId.get(i.projectId);
    return p ? [{ ...i, entity: p.entity, link: `${session.url}/${org}/issues/${i.id}` }] : [];
  });
  replaceIssues(accountId, mine.map((p) => p.entity), kept);
  const held = new Map<string, number>();
  for (const i of kept) held.set(i.entity, (held.get(i.entity) ?? 0) + 1);
  if (complete) for (const p of mine) setOpenCount(accountId, p.entity, held.get(p.entity) ?? 0, false);
  else {
    warnings.push(`${org} has more than ${gt.MAX_PAGES * 100} open issues; the most recently active are listed and the rest are only counted`);
    /* The list stopped short, so each project is asked for its own number.
       One that could not be asked keeps what the list proves, marked as such. */
    await pool(mine, WIDTH, async (p) => {
      const n = held.get(p.entity) ?? 0;
      let answer: Awaited<ReturnType<typeof gt.openCount>> = null;
      if (Date.now() < deadline)
        try {
          answer = await gt.openCount(session, org, p.id);
        } catch {
          answer = null;
        }
      setOpenCount(accountId, p.entity, Math.max(n, answer?.count ?? 0), answer ? answer.capped : true);
    });
  }
}

/** Errors per day, one project at a time. */
async function readDays(session: gt.Session, accountId: number, org: string, deadline: number, warnings: string[], known: string | null) {
  const key = (p: ProjectRow) => `${p.account_id}:${p.entity}`;
  const stop = breaker();
  let noScope = false;
  await pool(
    errorProjects()
      .filter((p) => p.account_id === accountId && p.org === org && due("glitchtip", key(p), DAILY_EVERY_HOURS))
      .sort((a, b) => (clockAt("glitchtip", key(a)) ?? "").localeCompare(clockAt("glitchtip", key(b)) ?? "")),
    WIDTH,
    async (p) => {
      if (noScope || stop.stopped || Date.now() > deadline) return false;
      try {
        /* Before its first event a project was not reporting, so those days
           are not asked for and are not noughts. */
        if (p.first_day) {
          const oldest = shiftDay(now().slice(0, 10), 1 - DAILY_HISTORY);
          const from = [oldest, p.first_day, p.days_to ? shiftDay(p.days_to, -AGAIN_DAYS) : oldest].sort().at(-1)!;
          writeErrorDays(accountId, p.entity, await gt.dailyErrors(session, org, p.project_id, from));
        }
        stop.ok();
      } catch (err) {
        noScope ||= forbidden(err);
        stop.failed(err, gt.statusOf(err));
        if (noScope || stop.stopped) return false;
        noteProjectError(accountId, p.entity, [known, message(err)].filter(Boolean).join("; "));
        warnings.push(`${p.name}: ${message(err)}`);
      }
      markClock("glitchtip", key(p));
    },
  );
  if (noScope) warnings.push(`${org}: errors per day are not measured, because the token has no org:read scope`);
  else if (stop.stopped) throw stop.stopped;
}

export async function collectGlitchTip(): Promise<CollectResult & { projects: number }> {
  const runId = startRun("glitchtip");
  const ready = accounts.credentialed("glitchtip", ["url", "token"], "collect_glitchtip").ready;
  if (!ready.length) {
    const error = "No GlitchTip is connected.";
    finishRun(runId, false, undefined, error);
    return { ok: false, error, projects: 0 };
  }

  const deadline = Date.now() + PASS_MS;
  const warnings: string[] = [];
  let answered = 0;
  for (const { account, values } of ready) {
    try {
      const session = gt.openSession(values as gt.Credentials);
      const orgs = await gt.organizations(session, values.organization);
      if (!orgs.length) throw new gt.GlitchTipError(200, "That token belongs to no organization.");
      forgetOrgsExcept(account.id, orgs);
      let read = 0;
      let last: unknown = null;
      for (const org of orgs) {
        try {
          await readOrg(session, account.id, org, deadline, warnings);
          read++;
        } catch (err) {
          if (gt.instanceIsDown(err)) throw err;
          last = err;
          warnings.push(`${account.label} · ${org}: ${message(err)}`);
        }
      }
      if (!read) throw last;
      accounts.markOk(account.id);
      answered++;
    } catch (err) {
      accounts.markFailed(account.id, message(err));
      warnings.push(`${account.label}: ${message(err)}`);
    }
  }
  const rows = errorProjects();
  pruneClocks("glitchtip", rows.map((p) => `${p.account_id}:${p.entity}`));

  const ok = answered > 0;
  const error = warnings.length
    ? warnings.slice(0, 6).join("; ") + (warnings.length > 6 ? `; and ${warnings.length - 6} more` : "")
    : null;
  const open = rows.reduce((n, p) => n + (p.open_count ?? 0), 0);
  const note = ok ? `${rows.length} project(s), ${open} open issue(s)` : undefined;
  finishRun(runId, ok, note, error ?? undefined);
  syncPlugin("glitchtip", error);
  return { ok, note: note ?? null, error, projects: rows.length };
}
