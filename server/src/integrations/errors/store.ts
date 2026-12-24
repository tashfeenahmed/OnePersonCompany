/** GlitchTip's tables, read and written in one place. */
import { db, now } from "../../db.ts";
import type { Issue, Project } from "./glitchtip.ts";

export type ProjectRow = {
  account_id: number;
  entity: string;
  base_url: string;
  org: string;
  project_id: string;
  slug: string;
  name: string;
  platform: string | null;
  first_day: string | null;
  open_count: number | null;
  open_capped: number;
  error: string | null;
  seen_at: string;
  /** The day the daily counts were last read; complete up to the day before. */
  days_to: string | null;
};

export type IssueRow = {
  account_id: number;
  issue_id: string;
  entity: string;
  short_id: string | null;
  title: string;
  culprit: string | null;
  level: string;
  events: number | null;
  first_seen: string;
  last_seen: string;
  link: string;
  noted_at: string;
};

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

export const errorProjects = () =>
  db
    .prepare(
      `SELECT p.* FROM glitchtip_projects p JOIN plugin_accounts a ON a.id = p.account_id
        WHERE a.connected = 1 ORDER BY p.name COLLATE NOCASE, p.entity`,
    )
    .all() as unknown as ProjectRow[];

/** The key a project is stored and linked under, or null when another account
 *  already reads it: two tokens on one organisation must not double its
 *  errors. The same name on a different install gets its host. */
export function entityFor(accountId: number, baseUrl: string, org: string, slug: string): string | null {
  const plain = `${org}/${slug}`;
  const others = errorProjects().filter((p) => p.account_id !== accountId && p.org === org && p.slug === slug);
  if (others.some((p) => p.base_url === baseUrl)) return null;
  const mine = db
    .prepare("SELECT entity FROM glitchtip_projects WHERE account_id = ? AND org = ? AND slug = ? AND base_url = ?")
    .get(accountId, org, slug, baseUrl) as { entity: string } | undefined;
  if (mine) return mine.entity;
  return others.length ? `${plain}@${new URL(baseUrl).host}` : plain;
}

/** One organisation's projects, replaced, keeping their counts until the next
 *  read of the issues writes new ones. */
export function replaceProjects(
  accountId: number,
  baseUrl: string,
  org: string,
  projects: (Project & { entity: string })[],
) {
  const held = new Map(
    (db.prepare("SELECT * FROM glitchtip_projects WHERE account_id = ? AND org = ?").all(accountId, org) as unknown as ProjectRow[]).map(
      (r) => [r.entity, r],
    ),
  );
  const seen = now();
  together(() => {
    db.prepare("DELETE FROM glitchtip_projects WHERE account_id = ? AND org = ?").run(accountId, org);
    const put = db.prepare("INSERT INTO glitchtip_projects VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const p of projects) {
      const was = held.get(p.entity);
      put.run(
        accountId, p.entity, baseUrl, org, p.id, p.slug, p.name, p.platform,
        p.firstEventDay ?? was?.first_day ?? null, was?.open_count ?? null, was?.open_capped ?? 0, was?.error ?? null, seen,
        was?.days_to ?? null,
      );
    }
    /* A project deleted there takes its open issues with it. */
    db.prepare(
      `DELETE FROM glitchtip_issues WHERE account_id = ?
        AND entity NOT IN (SELECT entity FROM glitchtip_projects WHERE account_id = ?)`,
    ).run(accountId, accountId);
  });
}

/** Projects this account no longer reads, when its organisations changed. */
export function forgetOrgsExcept(accountId: number, orgs: string[]) {
  const marks = orgs.map(() => "?").join(",");
  db.prepare(`DELETE FROM glitchtip_projects WHERE account_id = ? AND org NOT IN (${marks})`).run(accountId, ...orgs);
  db.prepare(
    `DELETE FROM glitchtip_issues WHERE account_id = ?
      AND entity NOT IN (SELECT entity FROM glitchtip_projects WHERE account_id = ?)`,
  ).run(accountId, accountId);
}

export function replaceIssues(
  accountId: number,
  entities: string[],
  issues: (Issue & { entity: string; link: string })[],
) {
  const seen = now();
  together(() => {
    const noted = new Map(
      (db.prepare("SELECT issue_id, noted_at FROM glitchtip_issues WHERE account_id = ?").all(accountId) as { issue_id: string; noted_at: string }[]).map(
        (r) => [r.issue_id, r.noted_at],
      ),
    );
    const drop = db.prepare("DELETE FROM glitchtip_issues WHERE account_id = ? AND entity = ?");
    for (const e of entities) drop.run(accountId, e);
    const put = db.prepare("INSERT OR REPLACE INTO glitchtip_issues VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    for (const i of issues)
      put.run(accountId, i.id, i.entity, i.shortId, i.title, i.culprit, i.level, i.events, i.firstSeen, i.lastSeen, i.link, noted.get(i.id) ?? seen, seen);
  });
}

export function setOpenCount(accountId: number, entity: string, count: number, capped: boolean) {
  db.prepare("UPDATE glitchtip_projects SET open_count = ?, open_capped = ? WHERE account_id = ? AND entity = ?").run(
    count, capped ? 1 : 0, accountId, entity,
  );
}

export function noteProjectError(accountId: number, entity: string, error: string | null) {
  db.prepare("UPDATE glitchtip_projects SET error = ? WHERE account_id = ? AND entity = ?").run(error, accountId, entity);
}

/** The days just read, and the day they were read on. */
export function writeErrorDays(accountId: number, entity: string, days: { day: string; errors: number }[]) {
  const put = db.prepare(
    `INSERT INTO glitchtip_days VALUES (?, ?, ?, ?)
     ON CONFLICT(account_id, entity, day) DO UPDATE SET errors = excluded.errors`,
  );
  together(() => {
    for (const d of days) put.run(accountId, entity, d.day, d.errors);
    db.prepare("UPDATE glitchtip_projects SET days_to = ? WHERE account_id = ? AND entity = ?").run(days.at(-1)?.day ?? null, accountId, entity);
  });
}

export const openIssueRows = () =>
  db.prepare("SELECT * FROM glitchtip_issues ORDER BY last_seen DESC, issue_id").all() as unknown as IssueRow[];

export function errorDaysSince(day: string) {
  return db
    .prepare("SELECT account_id, entity, day, errors FROM glitchtip_days WHERE day >= ? ORDER BY day")
    .all(day) as unknown as { account_id: number; entity: string; day: string; errors: number }[];
}
