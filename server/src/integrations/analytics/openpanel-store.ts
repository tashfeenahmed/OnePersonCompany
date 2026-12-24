/**
 * OpenPanel's tables, read and written in one place. The two write shapes are
 * the ones store.ts describes: a replacement scoped to one account or one
 * project, and a daily line that only accumulates.
 */
import { db, now } from "../../db.ts";
import type { Figures, Project, ProjectKind } from "./openpanel.ts";

export type OpenPanelProjectRow = {
  account_id: number;
  entity: string;
  project_id: string;
  base_url: string;
  name: string;
  domain: string | null;
  kind: ProjectKind | null;
  first_day: string | null;
  error: string | null;
  seen_at: string;
  /** Why figures of it are not measured although it is installed, or null. */
  missing: string | null;
};

/** Run a set of writes as one. */
function together(write: () => void) {
  db.exec("BEGIN");
  try {
    write();
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** Projects of connected accounts only: a disconnected account's rows are
 *  kept, and are not a claim on a project somebody else now reads. */
export const openPanelProjects = () =>
  db
    .prepare(
      `SELECT p.* FROM openpanel_projects p JOIN plugin_accounts a ON a.id = p.account_id
        WHERE a.connected = 1 ORDER BY p.name COLLATE NOCASE, p.entity`,
    )
    .all() as unknown as OpenPanelProjectRow[];

/**
 * The key a project is stored and linked under, or null when another account
 * already reads this very project.
 *
 * ONE PROJECT IS READ ONCE. A root client and a read client on the same
 * project, or two root clients on one organisation, would otherwise double
 * every figure. The same id on a DIFFERENT install is a different project and
 * gets its host in the key.
 */
export function entityFor(accountId: number, baseUrl: string, projectId: string): string | null {
  const others = openPanelProjects().filter((p) => p.account_id !== accountId && p.project_id === projectId);
  if (others.some((p) => p.base_url === baseUrl)) return null;
  const mine = db
    .prepare("SELECT entity FROM openpanel_projects WHERE account_id = ? AND project_id = ? AND base_url = ?")
    .get(accountId, projectId, baseUrl) as { entity: string } | undefined;
  if (mine) return mine.entity;
  return others.length ? `${projectId}@${new URL(baseUrl).host}` : projectId;
}

/** One account's projects, replaced, keeping what earlier runs learned. */
export function replaceOpenPanelProjects(
  accountId: number,
  baseUrl: string,
  projects: (Project & { entity: string; kind: ProjectKind | null })[],
) {
  const held = new Map(
    (db.prepare("SELECT * FROM openpanel_projects WHERE account_id = ?").all(accountId) as unknown as OpenPanelProjectRow[]).map(
      (r) => [r.entity, r],
    ),
  );
  const seen = now();
  together(() => {
    db.prepare("DELETE FROM openpanel_projects WHERE account_id = ?").run(accountId);
    const insert = db.prepare(
      `INSERT INTO openpanel_projects
         (account_id, entity, project_id, base_url, name, domain, kind, first_day, error, seen_at, missing)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const p of projects) {
      const was = held.get(p.entity);
      insert.run(
        accountId, p.entity, p.id, baseUrl, p.name,
        p.domain ?? was?.domain ?? null, p.kind ?? was?.kind ?? null,
        was?.first_day ?? p.firstEventDay, was?.error ?? null, seen, was?.missing ?? null,
      );
    }
  });
}

export function noteOpenPanelProject(
  accountId: number,
  entity: string,
  patch: { firstDay?: string; error?: string | null; missing?: string | null; domain?: string; kind?: ProjectKind },
) {
  db.prepare(
    `UPDATE openpanel_projects SET
       first_day = COALESCE(first_day, ?), domain = COALESCE(domain, ?), kind = COALESCE(kind, ?),
       error = CASE WHEN ? THEN ? ELSE error END,
       missing = CASE WHEN ? THEN ? ELSE missing END
     WHERE account_id = ? AND entity = ?`,
  ).run(
    patch.firstDay ?? null, patch.domain ?? null, patch.kind ?? null,
    patch.error === undefined ? 0 : 1, patch.error ?? null,
    patch.missing === undefined ? 0 : 1, patch.missing ?? null, accountId, entity,
  );
}

/** Take away the figures of a project that turned out not to be measured. With
 *  no window it is "not measured" everywhere, and claims no website. */
export function forgetOpenPanelFigures(accountId: number, entity: string) {
  together(() => {
    for (const table of ["openpanel_windows", "openpanel_days"])
      db.prepare(`DELETE FROM ${table} WHERE account_id = ? AND entity = ?`).run(accountId, entity);
  });
}

export type OpenPanelDayRow = {
  account_id: number;
  entity: string;
  day: string;
  pageviews: number | null;
  visitors: number | null;
  sessions: number | null;
  bounce_rate: number | null;
  avg_seconds: number | null;
};

export function writeOpenPanelDays(accountId: number, entity: string, days: (Figures & { day: string })[]) {
  const put = db.prepare(
    `INSERT INTO openpanel_days
       (account_id, entity, day, pageviews, visitors, sessions, bounce_rate, avg_seconds)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(account_id, entity, day) DO UPDATE SET
       pageviews = excluded.pageviews, visitors = excluded.visitors, sessions = excluded.sessions,
       bounce_rate = excluded.bounce_rate, avg_seconds = excluded.avg_seconds`,
  );
  together(() => {
    for (const d of days)
      put.run(accountId, entity, d.day, d.pageviews, d.visitors, d.sessions, d.bounceRate, d.avgSeconds);
  });
}

export function openPanelDaysSince(days: number): OpenPanelDayRow[] {
  const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
  return db
    .prepare("SELECT * FROM openpanel_days WHERE day >= ? ORDER BY day")
    .all(since) as unknown as OpenPanelDayRow[];
}

export type OpenPanelWindowRow = {
  account_id: number;
  entity: string;
  window_days: number;
  start_day: string;
  end_day: string;
  pageviews: number | null;
  visitors: number | null;
  sessions: number | null;
  bounce_rate: number | null;
  avg_seconds: number | null;
  prev_pageviews: number | null;
  prev_visitors: number | null;
  prev_sessions: number | null;
  prev_bounce_rate: number | null;
  prev_avg_seconds: number | null;
  seen_at: string;
};

export function writeOpenPanelWindow(
  accountId: number,
  entity: string,
  span: { days: number; startDay: string; endDay: string },
  current: Figures,
  previous: Figures | null,
) {
  db.prepare(
    `INSERT OR REPLACE INTO openpanel_windows
       (account_id, entity, window_days, start_day, end_day,
        pageviews, visitors, sessions, bounce_rate, avg_seconds,
        prev_pageviews, prev_visitors, prev_sessions, prev_bounce_rate, prev_avg_seconds, seen_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    accountId, entity, span.days, span.startDay, span.endDay,
    current.pageviews, current.visitors, current.sessions, current.bounceRate, current.avgSeconds,
    previous?.pageviews ?? null, previous?.visitors ?? null, previous?.sessions ?? null,
    previous?.bounceRate ?? null, previous?.avgSeconds ?? null, now(),
  );
}

export const openPanelWindows = () =>
  db.prepare("SELECT * FROM openpanel_windows").all() as unknown as OpenPanelWindowRow[];

export function replaceOpenPanelTop(
  accountId: number,
  entity: string,
  kind: "url" | "event",
  windowDays: number,
  rows: { name: string; count: number }[],
) {
  const seen = now();
  together(() => {
    db.prepare(
      "DELETE FROM openpanel_top WHERE account_id = ? AND entity = ? AND kind = ? AND window_days = ?",
    ).run(accountId, entity, kind, windowDays);
    const put = db.prepare("INSERT OR REPLACE INTO openpanel_top VALUES (?, ?, ?, ?, ?, ?, ?)");
    for (const r of rows) put.run(accountId, entity, kind, r.name, r.count, windowDays, seen);
  });
}

export const openPanelTop = () =>
  db.prepare("SELECT * FROM openpanel_top ORDER BY count DESC, name").all() as unknown as {
    account_id: number; entity: string; kind: string; name: string; count: number;
  }[];

export function writeJourney(
  accountId: number,
  entity: string,
  kind: "flow" | "funnel",
  span: { startDay: string; endDay: string },
  body: unknown,
) {
  db.prepare("INSERT OR REPLACE INTO openpanel_journeys VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    accountId, entity, kind, span.startDay, span.endDay, JSON.stringify(body), now(),
  );
}

export function forgetJourney(accountId: number, entity: string, kind: "flow" | "funnel") {
  db.prepare("DELETE FROM openpanel_journeys WHERE account_id = ? AND entity = ? AND kind = ?").run(accountId, entity, kind);
}

export const journeysOf = (entity: string) =>
  db.prepare("SELECT * FROM openpanel_journeys WHERE entity = ?").all(entity) as unknown as {
    account_id: number; kind: "flow" | "funnel"; start_day: string; end_day: string; body: string; seen_at: string;
  }[];
