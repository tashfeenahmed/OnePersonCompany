/** The growth boards' own tables. Import-free, like every area's migrations. */
export const MIGRATIONS: { name: string; sql: string }[] = [
  {
    name: "540_growthboards",
    sql: `
      -- WHO REACHED EACH STEP OF A CHECKOUT, one row per visitor per day.
      -- The session id is the analytics server's own anonymous one: no name,
      -- no address, no email. Rows rather than counts because a person who
      -- comes back on a second day is one person, and daily counts cannot be
      -- added up without counting them twice.
      CREATE TABLE checkout_visits (
        website_id TEXT NOT NULL,
        event      TEXT NOT NULL,
        day        TEXT NOT NULL,
        session_id TEXT NOT NULL,
        country    TEXT,
        device     TEXT,
        PRIMARY KEY (website_id, event, day, session_id)
      ) WITHOUT ROWID;

      -- Which days were read in full, per step, so a step added later is
      -- filled in without reading the others again.
      CREATE TABLE checkout_days (
        website_id TEXT NOT NULL,
        event      TEXT NOT NULL,
        day        TEXT NOT NULL,
        people     INTEGER NOT NULL,
        read_at    TEXT NOT NULL,
        PRIMARY KEY (website_id, event, day)
      ) WITHOUT ROWID;

      -- How each buyer arrived: the first page, where from, and how long it
      -- took. One row per paying visitor.
      CREATE TABLE checkout_buyers (
        website_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        paid_day   TEXT NOT NULL,
        minutes    REAL,
        first_path TEXT,
        source     TEXT,
        read_at    TEXT NOT NULL,
        PRIMARY KEY (website_id, session_id)
      ) WITHOUT ROWID;

      -- Whole-site counts for the same windows: visitors by country, device
      -- and source, and the answers people gave. Replaced on each read.
      CREATE TABLE checkout_cuts (
        website_id  TEXT NOT NULL,
        window_days INTEGER NOT NULL,
        kind        TEXT NOT NULL,
        value       TEXT NOT NULL,
        n           INTEGER NOT NULL,
        end_day     TEXT NOT NULL,
        PRIMARY KEY (website_id, window_days, kind, value)
      ) WITHOUT ROWID;
    `,
  },
];
