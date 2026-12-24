/** GlitchTip's tables: the projects, their open issues, and errors per day. */
export const MIGRATIONS: { name: string; sql: string }[] = [
  {
    name: "501_glitchtip",
    sql: `
      -- One row per project. \`entity\` is what a venture links to:
      -- \`organisation/project\`, or that with \`@host\` where two installs
      -- both have it. \`first_day\` is the day of its first event, before
      -- which there is no count to have. \`open_count\` is NULL until the
      -- issues have been read; \`open_capped\` says it is "at least".
      CREATE TABLE glitchtip_projects (
        account_id   INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        entity       TEXT NOT NULL,
        base_url     TEXT NOT NULL,
        org          TEXT NOT NULL,
        project_id   TEXT NOT NULL,
        slug         TEXT NOT NULL,
        name         TEXT NOT NULL,
        platform     TEXT,
        first_day    TEXT,
        open_count   INTEGER,
        open_capped  INTEGER NOT NULL DEFAULT 0,
        error        TEXT,
        seen_at      TEXT NOT NULL,
        PRIMARY KEY (account_id, entity)
      );
      CREATE INDEX glitchtip_projects_entity ON glitchtip_projects(entity);

      -- The issues that were unresolved at the last read, replaced whole per
      -- project: one that leaves this table was resolved or ignored there.
      -- Titles and culprits are text a stranger can choose. \`link\` is built
      -- here from the instance's address and never taken from the answer.
      -- \`noted_at\` is when this box first saw it, which the alert goes by.
      CREATE TABLE glitchtip_issues (
        account_id  INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        issue_id    TEXT NOT NULL,
        entity      TEXT NOT NULL,
        short_id    TEXT,
        title       TEXT NOT NULL,
        culprit     TEXT,
        level       TEXT NOT NULL,
        events      INTEGER,
        first_seen  TEXT NOT NULL,
        last_seen   TEXT NOT NULL,
        link        TEXT NOT NULL,
        noted_at    TEXT NOT NULL,
        seen_at     TEXT NOT NULL,
        PRIMARY KEY (account_id, issue_id)
      );
      CREATE INDEX glitchtip_issues_entity ON glitchtip_issues(entity, first_seen);

      -- Error events per UTC day. A day with no row was not measured.
      CREATE TABLE glitchtip_days (
        account_id  INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        entity      TEXT NOT NULL,
        day         TEXT NOT NULL,
        errors      INTEGER NOT NULL,
        PRIMARY KEY (account_id, entity, day)
      );
      CREATE INDEX glitchtip_days_day ON glitchtip_days(day);
    `,
  },
  {
    name: "503_glitchtip_hourly",
    sql: `
      -- The UTC day on which the daily counts were last read. That day was not
      -- over yet, so the counts are complete up to the day before. NULL means
      -- the whole history is still to be read.
      ALTER TABLE glitchtip_projects ADD COLUMN days_to TEXT;
      -- Counts read with interval=1d held the first hour of each day only.
      DELETE FROM glitchtip_days;
      DELETE FROM analytics_clocks WHERE plugin = 'glitchtip';
    `,
  },
];
