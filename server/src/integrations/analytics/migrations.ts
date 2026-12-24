/** Pure SQL, no imports — see integrations/manifest.ts for why.
 *
 * THE ANALYTICS AREA'S FOUR TABLES SETS, plus one clock shared by three of
 * them. Numbers 030–039 are this area's; nothing outside it may use them.
 *
 * TWO NAMING DEVIATIONS FROM THE BRIEF, both forced by SQLite's grammar and
 * both cheap: a column called `end` has to be quoted at every mention (END is
 * a keyword, and an unquoted one inside a CREATE TABLE is a syntax error on
 * some builds and a trap on all of them), so the window bounds are
 * `start_day`/`end_day` and an event's are `starts_at`/`ends_at`. The wire
 * documents still say `start` and `end`, because that is what a reader of a
 * window calls them.
 */
export const MIGRATIONS: { name: string; sql: string }[] = [
  {
    name: "030_analytics_clocks",
    sql: `
      -- WHEN AN EXPENSIVE COLLECTOR LAST RAN, one row per (plugin, thing).
      --
      -- Three collectors in this area are on a slow clock — Umami six hours,
      -- Calendar two, Bluesky six — for the reason collector.ts's
      -- TRAFFIC_EVERY_HOURS gives: they read day-grained figures, and asking
      -- every half hour spends requests to redraw the same buckets. The
      -- scheduler runs every connected plugin every thirty minutes and has no
      -- opinion about that, so each of these checks its own last run and
      -- returns early with note "fresh".
      --
      -- WHY NOT THE \`runs\` TABLE. A run row is per plugin and per attempt,
      -- including the attempts that returned "fresh" — so "when did we last
      -- actually READ Umami" is not a question it can answer without teaching
      -- every reader what a fresh run looks like. And the clock is per KEY:
      -- an Umami account added at nine collects immediately while its
      -- neighbour waits, exactly as a newly connected GitHub account does.
      --
      -- The key is the collector's own choice of unit — an account id for
      -- Umami and Calendar, a handle for Bluesky — as text, because a table
      -- shared by three collectors cannot have three types.
      CREATE TABLE analytics_clocks (
        plugin  TEXT NOT NULL,
        key     TEXT NOT NULL,
        at      TEXT NOT NULL,
        PRIMARY KEY (plugin, key)
      );
    `,
  },

  {
    name: "031_umami",
    sql: `
      -- THE WEBSITES ONE UMAMI INSTANCE SERVES, as the last collection saw
      -- them. Replaced per account each run, so a website deleted in Umami
      -- leaves this table rather than lingering as a card with a frozen
      -- figure; the days and windows below it are keyed by website_id and are
      -- deliberately NOT deleted with it, because history that was true stays
      -- true after somebody tidies a dashboard.
      CREATE TABLE umami_websites (
        account_id  INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        website_id  TEXT NOT NULL,
        name        TEXT,
        domain      TEXT,
        seen_at     TEXT NOT NULL,
        PRIMARY KEY (account_id, website_id)
      );

      -- THE DAILY LINE, one row per website per day. An ACCUMULATION keyed by
      -- its own day, like the npm downloads table: a run that dies half way
      -- leaves fewer days rather than a wrong picture, and the ninety days
      -- asked for on every run rewrite themselves harmlessly.
      --
      -- \`sessions\` is Umami's own word for what it counts here and is NOT
      -- the same population as \`visitors\` in the window table below — see
      -- that table's header.
      CREATE TABLE umami_days (
        account_id  INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        website_id  TEXT NOT NULL,
        day         TEXT NOT NULL,
        pageviews   INTEGER NOT NULL,
        sessions    INTEGER NOT NULL,
        PRIMARY KEY (account_id, website_id, day)
      );

      -- THE WINDOW AND THE ONE BEFORE IT, as Umami's own /stats answered.
      --
      -- Stored rather than summed from umami_days because two of these five
      -- figures CANNOT be summed from a daily line and never could:
      -- \`visitors\` is de-duplicated over the window Umami was asked about,
      -- so thirty daily visitor counts add up to something larger than the
      -- month's real visitors by an unknown amount, and \`bounces\` is defined
      -- against visits. Asking Umami for the window is the only way to get the
      -- window's own answer.
      --
      -- \`prev_*\` is the SAME LENGTH of window immediately before this one,
      -- fetched as a second call rather than read off Umami's own \`prev\`
      -- field, which some versions omit and others compute over a range this
      -- code did not choose. A delta computed here from two windows this code
      -- asked for is a delta whose denominator is knowable.
      --
      -- \`totaltime\` is Umami's seconds-on-site total for the window. The
      -- average visit length the route publishes is computed from it and
      -- \`visits\` at read time, never stored: a stored average is a derived
      -- number that decays.
      CREATE TABLE umami_windows (
        account_id      INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        website_id      TEXT NOT NULL,
        window_days     INTEGER NOT NULL,
        start_day       TEXT NOT NULL,
        end_day         TEXT NOT NULL,
        pageviews       INTEGER,
        visitors        INTEGER,
        visits          INTEGER,
        bounces         INTEGER,
        totaltime       INTEGER,
        prev_pageviews  INTEGER,
        prev_visitors   INTEGER,
        prev_visits     INTEGER,
        prev_bounces    INTEGER,
        prev_totaltime  INTEGER,
        seen_at         TEXT NOT NULL,
        PRIMARY KEY (account_id, website_id, window_days)
      );

      -- THE RANKED BREAKDOWNS: top urls, referrers and events.
      --
      -- A RANKING, NEVER A TOTAL — the universal rule the Search Console rows
      -- keep, and for the same reason: this is the top twenty of a list Umami
      -- truncated, so the rows sum to less than the window's pageviews by an
      -- amount nobody here can measure. Replaced per (account, website, kind,
      -- window) each run, because a ranking is a snapshot and a merged one is
      -- a ranking of two different days.
      CREATE TABLE umami_top (
        account_id   INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        website_id   TEXT NOT NULL,
        kind         TEXT NOT NULL,   -- 'url' | 'referrer' | 'event'
        name         TEXT NOT NULL,
        count        INTEGER NOT NULL,
        window_days  INTEGER NOT NULL,
        seen_at      TEXT NOT NULL,
        PRIMARY KEY (account_id, website_id, kind, window_days, name)
      );
    `,
  },

  {
    name: "032_calendar",
    sql: `
      -- THE CALENDARS ON ONE GOOGLE ACCOUNT. \`selected\` is the owner's own
      -- choice inside Google — the tick beside a calendar in the web UI — and
      -- it is what decides which calendars are read, because a Google account
      -- carries holiday feeds, birthday feeds and shared read-only calendars
      -- that would triple the events and mean nothing about the owner's day.
      CREATE TABLE calendar_calendars (
        account_id   INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        calendar_id  TEXT NOT NULL,
        summary      TEXT,
        timezone     TEXT,
        is_primary   INTEGER NOT NULL DEFAULT 0,
        selected     INTEGER NOT NULL DEFAULT 0,
        access_role  TEXT,
        seen_at      TEXT NOT NULL,
        PRIMARY KEY (account_id, calendar_id)
      );

      -- THE EVENTS IN THE WINDOW, AND NOT ONE WORD MORE THAN THE QUESTION
      -- NEEDS.
      --
      -- There is no description column and there will not be one — the same
      -- line the mail tables draw, which have no column that could hold a
      -- subject or a body. A meeting's notes are the most private text on a
      -- calendar and no figure on this dashboard is computed from them, so
      -- storing them would be collecting something in case it were wanted.
      --
      -- \`attendees\` IS A COUNT, not a list. "Is this a two-person call or a
      -- twelve-person meeting" is the only thing any figure here asks of the
      -- guest list, and a count answers it without writing down who the owner
      -- meets. \`organizer_self\` and \`response\` are about the OWNER only.
      --
      -- \`response\` is the owner's own responseStatus on the event
      -- ('accepted' | 'tentative' | 'declined' | 'needsAction'), or NULL on an
      -- event with no guest list. It is the column that makes the busy-hours
      -- figure honest: a declined meeting is not an hour of anybody's day, and
      -- without this the only alternative would be counting it.
      --
      -- \`starts_at\`/\`ends_at\` hold Google's own strings — an RFC3339
      -- timestamp WITH ITS OFFSET for a timed event, a bare 'YYYY-MM-DD' for
      -- an all-day one. Not normalised to UTC: an event at 09:00 is at 09:00
      -- in the calendar it lives in, and rewriting that to UTC would make
      -- "what is on today" a question about the reader's offset.
      CREATE TABLE calendar_events (
        account_id      INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        calendar_id     TEXT NOT NULL,
        event_id        TEXT NOT NULL,
        summary         TEXT,
        starts_at       TEXT,
        ends_at         TEXT,
        all_day         INTEGER NOT NULL DEFAULT 0,
        status          TEXT,
        location        TEXT,
        attendees       INTEGER,
        organizer_self  INTEGER,
        response        TEXT,
        updated_at      TEXT,
        PRIMARY KEY (account_id, calendar_id, event_id)
      );
      CREATE INDEX calendar_events_start ON calendar_events(starts_at);
    `,
  },

  {
    name: "033_pypi",
    sql: `
      -- PyPI DOWNLOADS, one row per package per day. npm's table, one registry
      -- across.
      --
      -- IT IS DOWNLOADS AND NEVER INSTALLS, and here the word is doing even
      -- more work than it does for npm: PyPI's counter is BigQuery-derived
      -- file requests, and pypistats publishes it with mirrors excluded by
      -- request (\`?mirrors=false\`, which this collector always sends) — but
      -- CI runs, Docker layer rebuilds and a person typing \`pip install\` are
      -- still one download each and nothing can tell them apart.
      CREATE TABLE pypi_days (
        package    TEXT NOT NULL,
        day        TEXT NOT NULL,
        downloads  INTEGER NOT NULL,
        PRIMARY KEY (package, day)
      );

      -- WHAT THE PACKAGE IS, from PyPI's own JSON, beside what pypistats last
      -- said about it. The two are different services with different outages,
      -- so each keeps its own error: a package whose metadata 404s can still
      -- have downloads, and a package pypistats has never heard of can still
      -- have a version.
      --
      -- \`last_day\`/\`last_week\`/\`last_month\` are pypistats' OWN rolling
      -- windows, stored as it answered them and never recomputed from
      -- pypi_days: they end yesterday rather than on a calendar boundary, and
      -- the route says so beside them rather than quietly presenting one as
      -- "this week".
      CREATE TABLE pypi_packages (
        package       TEXT PRIMARY KEY,
        version       TEXT,
        summary       TEXT,
        home_page     TEXT,
        project_urls  TEXT,       -- JSON object as PyPI returned it
        last_day      INTEGER,
        last_week     INTEGER,
        last_month    INTEGER,
        recent_at     TEXT,
        meta_at       TEXT,
        seen_at       TEXT,
        last_ok_at    TEXT,
        last_error    TEXT
      );
    `,
  },

  {
    name: "034_bluesky",
    sql: `
      -- ONE ROW PER HANDLE, as the public AppView last answered.
      --
      -- The counts are Bluesky's own totals and are current state rather than
      -- history — the history is in \`readings\` under
      -- \`bluesky.<handle>.followers\`, appended every collection, which is
      -- what survives a handle being renamed or a profile going quiet.
      CREATE TABLE bluesky_profiles (
        handle        TEXT PRIMARY KEY,
        did           TEXT,
        display_name  TEXT,
        followers     INTEGER,
        follows       INTEGER,
        posts         INTEGER,
        avatar        TEXT,
        seen_at       TEXT,
        last_ok_at    TEXT,
        last_error    TEXT
      );

      -- WHAT THE LAST FIFTY POSTS ADD UP TO OVER 7 AND 30 DAYS.
      --
      -- \`truncated\` IS THE WHOLE POINT OF THIS TABLE. The author feed is
      -- read one page deep — fifty posts — because that is one request and a
      -- prolific account would otherwise cost a dozen. When the oldest post on
      -- that page is NEWER than the window's start, the window did not fit in
      -- the page and every figure in this row is a FLOOR: there were at least
      -- this many likes, and possibly many more. A floor drawn as a total is
      -- how a busy month reads as a quiet one, so the flag rides with the row
      -- and the route refuses to hide it.
      --
      -- Reposts BY the handle are excluded from every count here: the feed
      -- carries them with a \`reason\`, they are somebody else's post, and
      -- their likes are somebody else's likes.
      CREATE TABLE bluesky_windows (
        handle       TEXT NOT NULL,
        window_days  INTEGER NOT NULL,
        posts        INTEGER NOT NULL,
        likes        INTEGER NOT NULL,
        reposts      INTEGER NOT NULL,
        replies      INTEGER NOT NULL,
        quotes       INTEGER NOT NULL,
        truncated    INTEGER NOT NULL DEFAULT 0,
        oldest_seen  TEXT,
        seen_at      TEXT NOT NULL,
        PRIMARY KEY (handle, window_days)
      );
    `,
  },

  {
    name: "035_bluesky_posts",
    sql: `
      -- THE POSTS THEMSELVES, so a figure can be read beside the words that
      -- earned it.
      --
      -- \`bluesky_windows\` above already holds what the last fifty posts add
      -- up to. It cannot answer "which post was that" — and a likes total
      -- without the post behind it is a number nobody can act on, which is the
      -- gap this table closes. One row per post per handle, rewritten on every
      -- collection because THE COUNTS ARE CURRENT STATE: an old post gathering
      -- new likes moves them, exactly as the window figures move.
      --
      -- \`url\` IS DERIVED AND NOT FETCHED. bsky.app addresses a post by the
      -- record key already inside the at:// uri, so the link costs no request.
      -- \`image\` is a CDN thumbnail URL and nothing here downloads it.
      --
      -- Reposts BY the handle never reach this table: they are somebody else's
      -- post, the same rule the window totals keep.
      CREATE TABLE bluesky_posts (
        handle      TEXT NOT NULL,
        uri         TEXT NOT NULL,
        created_at  TEXT,
        text        TEXT,
        image       TEXT,
        url         TEXT,
        likes       INTEGER NOT NULL DEFAULT 0,
        reposts     INTEGER NOT NULL DEFAULT 0,
        replies     INTEGER NOT NULL DEFAULT 0,
        quotes      INTEGER NOT NULL DEFAULT 0,
        is_reply    INTEGER NOT NULL DEFAULT 0,
        seen_at     TEXT NOT NULL,
        PRIMARY KEY (handle, uri)
      );

      CREATE INDEX bluesky_posts_at ON bluesky_posts (created_at DESC);
    `,
  },

  {
    name: "036_calendar_colour_and_link",
    sql: `
      -- THE TWO THINGS A CALENDAR PAGE NEEDS AND A CALENDAR WIDGET NEVER DID.
      --
      -- A widget draws a list of rows, and a row does not need a colour or a
      -- way out. A GRID does: six calendars merged into one week are
      -- indistinguishable without the colour the owner already assigned them
      -- in Google, and an occurrence on a read-only page has exactly one
      -- useful action — open it where it can be changed.
      --
      -- \`color\` IS GOOGLE'S OWN, NOT ONE THIS BOX PICKED. calendarList
      -- reports \`backgroundColor\` as a six-digit hex per calendar, which is
      -- what the owner sees in the app they already use; a palette invented
      -- here would mean the same calendar is teal in Google and coral on this
      -- dashboard, and a colour that disagrees with its source is worse than
      -- no colour. NULL where Google sent nothing usable, and the page falls
      -- back to its own neutral tokens rather than inventing one.
      --
      -- \`html_link\` AND \`hangout_link\` ARE ADDRESSES, NOT CONTENT. The
      -- first is Google's own permalink for the occurrence; the second is the
      -- Meet room when the event has one. Neither is a description and neither
      -- names a guest, so migration 032's line — no body, no guest list —
      -- stands exactly where it was. They are stored rather than derived
      -- because an occurrence id has to be base64'd with the calendar id to
      -- build a Google link, and a link this box GUESSED would 404 silently.
      --
      -- ADDED AS COLUMNS ON THE EXISTING TABLES rather than as a new table:
      -- both are one-to-one with a row that already exists, and a join table
      -- for a hex triplet is a table nobody would thank us for. They are NULL
      -- on every row written before this migration, and fill in on the next
      -- collection — a NULL colour and a NULL link are both drawn as absent,
      -- which is the truth until the collector next runs.
      ALTER TABLE calendar_calendars ADD COLUMN color TEXT;
      ALTER TABLE calendar_events ADD COLUMN html_link TEXT;
      ALTER TABLE calendar_events ADD COLUMN hangout_link TEXT;
    `,
  },
  {
    name: "037_calendar_writable",
    sql: `
      -- WHETHER THIS BOX MAY CHANGE EVENTS ON A CALENDAR, per calendar.
      --
      -- Two things decide it and the collector knows both at the same moment:
      -- the GRANT (a refresh token minted with \`calendar\` or
      -- \`calendar.events\` can write, one minted with \`calendar.readonly\`
      -- cannot) and the calendar's own \`accessRole\` (owner and writer can;
      -- a shared reader or a holiday feed cannot, whatever the grant).
      -- Stored rather than worked out per request because the page and the
      -- agent ask "can I add an event here?" on every read, and only a token
      -- refresh can answer the first half. 0 until the collector next runs.
      ALTER TABLE calendar_calendars ADD COLUMN writable INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    name: "494_github_insights",
    sql: `
      -- STARS BY DAY and RELEASE DOWNLOADS — see providers/githubInsights.ts.
      -- Stars come from the stargazers API's own timestamps; the state row
      -- says from which day a repo's history is complete.
      CREATE TABLE IF NOT EXISTS github_star_days (
        full_name TEXT NOT NULL,
        day       TEXT NOT NULL,
        n         INTEGER NOT NULL,
        PRIMARY KEY (full_name, day)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS github_star_state (
        full_name    TEXT PRIMARY KEY,
        covered_from TEXT NOT NULL,
        synced_at    TEXT NOT NULL
      );
      -- One row per release asset, replaced whole on every read.
      CREATE TABLE IF NOT EXISTS github_releases (
        full_name    TEXT NOT NULL,
        tag          TEXT NOT NULL,
        name         TEXT,
        published_at TEXT,
        asset        TEXT NOT NULL,
        downloads    INTEGER NOT NULL,
        seen_at      TEXT NOT NULL,
        PRIMARY KEY (full_name, tag, asset)
      ) WITHOUT ROWID;
      -- Each repo's running download total, one snapshot per day, so the
      -- difference between two days is that day's downloads.
      CREATE TABLE IF NOT EXISTS github_release_days (
        full_name TEXT NOT NULL,
        day       TEXT NOT NULL,
        downloads INTEGER NOT NULL,
        PRIMARY KEY (full_name, day)
      ) WITHOUT ROWID;
    `,
  },
  {
    name: "495_demand_item_body",
    sql: `
      -- The post's own words beside its title, so the Demand board can show
      -- what somebody actually asked (Reddit selftext, HN story/comment text).
      ALTER TABLE demand_items ADD COLUMN body TEXT;
    `,
  },
  {
    name: "496_tiktok_profiles",
    sql: `
      -- PUBLIC TIKTOK ACCOUNTS, as the last read of each profile page saw
      -- them. One row per watched handle; a failing read keeps the figures it
      -- had and records why beside them.
      CREATE TABLE IF NOT EXISTS tiktok_profiles (
        handle      TEXT PRIMARY KEY,
        user_id     TEXT,
        sec_uid     TEXT,
        nickname    TEXT,
        avatar      TEXT,
        bio         TEXT,
        bio_host    TEXT,
        followers   INTEGER,
        following   INTEGER,
        likes       INTEGER,
        videos      INTEGER,
        seen_at     TEXT,
        last_ok_at  TEXT,
        last_error  TEXT
      );
      -- ONE SNAPSHOT PER HANDLE PER DAY, the last read of the day winning.
      -- TikTok publishes no history of any of these, so this table IS the
      -- history. \`views\` is the sum of play counts over the videos read that
      -- day and \`views_complete\` says whether that was every video — the
      -- difference between two complete days is that day's views gained.
      CREATE TABLE IF NOT EXISTS tiktok_profile_days (
        handle          TEXT NOT NULL,
        day             TEXT NOT NULL,
        followers       INTEGER,
        likes           INTEGER,
        videos          INTEGER,
        views           INTEGER,
        views_complete  INTEGER NOT NULL DEFAULT 0,
        videos_read     INTEGER,
        seen_at         TEXT NOT NULL,
        PRIMARY KEY (handle, day)
      ) WITHOUT ROWID;
    `,
  },
  {
    name: "497_tiktok_videos",
    sql: `
      -- EVERY VIDEO THE GRID ENDPOINT RETURNED, with its counts as of the last
      -- read. Replaced per handle when the read reached the end of the
      -- catalogue (a deleted video leaves), upserted when it did not (a video
      -- nobody reached is not a deleted one). \`cover\` is a signed CDN URL
      -- that expires within days; nothing downloads it.
      CREATE TABLE IF NOT EXISTS tiktok_videos (
        handle     TEXT NOT NULL,
        video_id   TEXT NOT NULL,
        created_at TEXT,
        caption    TEXT,
        cover      TEXT,
        url        TEXT,
        duration   INTEGER,
        is_photo   INTEGER NOT NULL DEFAULT 0,
        pinned     INTEGER NOT NULL DEFAULT 0,
        views      INTEGER,
        likes      INTEGER,
        comments   INTEGER,
        shares     INTEGER,
        saves      INTEGER,
        seen_at    TEXT NOT NULL,
        PRIMARY KEY (handle, video_id)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS tiktok_videos_created ON tiktok_videos(created_at);
    `,
  },
  {
    name: "498_tiktok_searches",
    sql: `
      -- WHAT TIKTOK'S SEARCH BOX SUGGESTS around each seed phrase, one ranked
      -- list per seed per day. A score is reciprocal rank summed over probes —
      -- ORDINAL, never a search volume, which TikTok does not publish.
      CREATE TABLE IF NOT EXISTS tiktok_searches (
        seed     TEXT NOT NULL,
        term     TEXT NOT NULL,
        day      TEXT NOT NULL,
        score    REAL NOT NULL,
        rank     INTEGER NOT NULL,
        hits     INTEGER NOT NULL,
        seen_at  TEXT NOT NULL,
        PRIMARY KEY (seed, term, day)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS tiktok_searches_day ON tiktok_searches(day);
    `,
  },
  {
    name: "499_tiktok_discover",
    sql: `
      -- TIKTOK'S DISCOVER PAGE, one snapshot a day: suggested creators with
      -- follower counts and featured hashtags with view counts, for the region
      -- the request came from (stored beside each row).
      CREATE TABLE IF NOT EXISTS tiktok_discover (
        kind        TEXT NOT NULL,
        item_id     TEXT NOT NULL,
        day         TEXT NOT NULL,
        rank        INTEGER NOT NULL,
        title       TEXT,
        subtitle    TEXT,
        description TEXT,
        link        TEXT,
        cover       TEXT,
        views       INTEGER,
        followers   INTEGER,
        likes       INTEGER,
        videos      INTEGER,
        verified    INTEGER,
        region      TEXT,
        seen_at     TEXT NOT NULL,
        PRIMARY KEY (kind, item_id, day)
      ) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS tiktok_discover_day ON tiktok_discover(day);
    `,
  },
  {
    name: "500_openpanel",
    sql: `
      -- OPENPANEL'S PROJECTS, as the last collection saw them. \`entity\` is
      -- the key a venture links to and every table below uses: the project id,
      -- or \`id@host\` where two different installs both have that id.
      --
      -- \`kind\` is 'web', 'app', 'server' or NULL for "nothing said". Only
      -- 'web' is ever counted as website traffic. \`first_day\` is the first
      -- day with a visit: before it OpenPanel was not measuring, so a figure
      -- from before it is unknown and not nought. \`error\` is this project's
      -- own last failure; its neighbours are unaffected by it.
      CREATE TABLE openpanel_projects (
        account_id  INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        entity      TEXT NOT NULL,
        project_id  TEXT NOT NULL,
        base_url    TEXT NOT NULL,
        name        TEXT NOT NULL,
        domain      TEXT,
        kind        TEXT,
        first_day   TEXT,
        error       TEXT,
        seen_at     TEXT NOT NULL,
        PRIMARY KEY (account_id, entity)
      );
      CREATE INDEX openpanel_projects_entity ON openpanel_projects(entity);

      -- One row per project per day, from the day it began measuring.
      CREATE TABLE openpanel_days (
        account_id   INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        entity       TEXT NOT NULL,
        day          TEXT NOT NULL,
        pageviews    INTEGER,
        visitors     INTEGER,
        sessions     INTEGER,
        bounce_rate  REAL,
        avg_seconds  INTEGER,
        PRIMARY KEY (account_id, entity, day)
      );
      CREATE INDEX openpanel_days_day ON openpanel_days(day);

      -- The window OpenPanel was asked for, and the one before it. Visitors are
      -- de-duplicated over the window, so they cannot be summed from the days.
      -- The rate and the average are stored because OpenPanel publishes those
      -- and not the counts they came from.
      CREATE TABLE openpanel_windows (
        account_id        INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        entity            TEXT NOT NULL,
        window_days       INTEGER NOT NULL,
        start_day         TEXT NOT NULL,
        end_day           TEXT NOT NULL,
        pageviews         INTEGER,
        visitors          INTEGER,
        sessions          INTEGER,
        bounce_rate       REAL,
        avg_seconds       INTEGER,
        prev_pageviews    INTEGER,
        prev_visitors     INTEGER,
        prev_sessions     INTEGER,
        prev_bounce_rate  REAL,
        prev_avg_seconds  INTEGER,
        seen_at           TEXT NOT NULL,
        PRIMARY KEY (account_id, entity, window_days)
      );

      -- Rankings, replaced whole: 'url' and 'event'. Never a total. Countries,
      -- devices and referrers go to web_dimensions beside Umami's.
      CREATE TABLE openpanel_top (
        account_id   INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        entity       TEXT NOT NULL,
        kind         TEXT NOT NULL,
        name         TEXT NOT NULL,
        count        INTEGER NOT NULL,
        window_days  INTEGER NOT NULL,
        seen_at      TEXT NOT NULL,
        PRIMARY KEY (account_id, entity, kind, window_days, name)
      );

      -- What sessions do after they start ('flow'), and the funnel over the
      -- conversion events the owner named ('funnel'), as OpenPanel answered.
      CREATE TABLE openpanel_journeys (
        account_id   INTEGER NOT NULL REFERENCES plugin_accounts(id) ON DELETE CASCADE,
        entity       TEXT NOT NULL,
        kind         TEXT NOT NULL,
        start_day    TEXT NOT NULL,
        end_day      TEXT NOT NULL,
        body         TEXT NOT NULL,
        seen_at      TEXT NOT NULL,
        PRIMARY KEY (account_id, entity, kind)
      );
    `,
  },
  {
    name: "502_openpanel_missing",
    sql: `
      -- Why some or all of a project's figures are not measured although it is
      -- installed: its events carry no session, or it never sends screens.
      ALTER TABLE openpanel_projects ADD COLUMN missing TEXT;
      -- Figures read before this could hold a zero that meant "not measured".
      DELETE FROM openpanel_windows;
      DELETE FROM openpanel_days;
      DELETE FROM analytics_clocks WHERE plugin IN ('openpanel', 'openpanel-detail');
    `,
  },
];
