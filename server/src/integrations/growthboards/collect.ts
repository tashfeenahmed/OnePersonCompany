/**
 * READING THE BUYERS OUT OF THE ANALYTICS SERVER, a little at a time.
 *
 * THREE READS, each with its own memory of what it has done: who reached each
 * step per finished day, how each buyer arrived, and whole-site counts for the
 * same windows. Only finished days are read, because a day still running would
 * look like a fall every morning. Nothing here is asked twice: a finished day
 * does not change.
 *
 * A PASS IS CAPPED IN REQUESTS and stops at once when the server asks to be
 * left alone, so the first fill of ninety days spreads itself over the hour.
 */
import { credentialed } from "../../accounts.ts";
import { db, getPlugin, now, ventureRows } from "../../db.ts";
import { hostOf, ventureForHost } from "../../shared/host.ts";
import * as umami from "../analytics/umami.ts";
import * as panel from "../analytics/openpanel.ts";
import { openPanelProjects } from "../analytics/openpanel-store.ts";
import { umamiWebsites } from "../analytics/store.ts";
import { ventureOfEntity } from "../ventures/links.ts";
import { eventsOf } from "../webanalytics/store.ts";
import { panelReader, umamiReader, type Ask, type Reader } from "./readers.ts";
import { arrivalOf, guessSteps, namedSteps, type Step } from "./steps.ts";

export const KEEP_DAYS = 200;
export const FILL_DAYS = 120;
export const CUT_WINDOWS = [7, 30, 90] as const;
const RETRY_MS = 6 * 3_600_000;
const TICK_MS = 15 * 60_000;
const GAP_MS = 80;
const REQUESTS = 450;
/** Fewer people than this at the paying step is not a funnel yet. */
const MIN_PEOPLE = 30;

export type Source = "openpanel" | "umami";
export type Shop = {
  source: Source;
  /** What the tool calls the site: a website id, or a project id. */
  site: string;
  /** The key its rows are stored under. */
  websiteId: string; accountId: number; domain: string | null;
  ventureId: string | null; venture: string; steps: Step[]; named: boolean;
};

/**
 * Every checkout this box can follow, the busiest first.
 *
 * OPENPANEL FIRST, AND UMAMI WHERE OPENPANEL CANNOT TELL. A business moving
 * from one to the other sends to both for a while. Its OpenPanel project is
 * used as soon as it holds every step; until then its Umami website is. A paid
 * event sent by a server on its own has no visitor, so it cannot be a step:
 * nobody knows who paid, only that somebody did.
 */
export function shops(): Shop[] {
  const ventures = ventureRows();
  const found = (source: Source, s: { entity: string; site: string; account: number; name: string | null; domain: string | null; app: boolean }) => {
    const id = ventureOfEntity(source, s.entity) ?? ventureForHost(s.domain, ventures)?.id ?? null;
    const venture = ventures.find((v) => v.id === id);
    const events = eventsOf(s.entity, 30).map((e) => ({ event: e.event_name, people: e.participants ?? 0 }));
    const counted = (step: Step) => events.find((e) => e.event === step.event)?.people ?? 0;
    /* The owner's list is for one tool's names. The other tool guesses. */
    const list = venture ? namedSteps(venture.slug) : null;
    const named = list?.every(counted) ? list : null;
    const steps = named ?? guessSteps(events);
    if (!steps || counted(steps.at(-2)!) < MIN_PEOPLE) return [];
    const name = venture?.name ?? s.name ?? s.domain ?? s.entity;
    return [{
      source, site: s.site, websiteId: s.entity, accountId: s.account, domain: s.domain, ventureId: venture?.id ?? null,
      venture: s.app ? `${name} app` : name, steps, named: !!named, people: counted(steps.at(-2)!), app: s.app,
    }];
  };
  const measured = openPanelProjects()
    .filter((p) => p.kind !== "server")
    .flatMap((p) => found("openpanel", { entity: p.entity, site: p.project_id, account: p.account_id, name: p.name, domain: hostOf(p.domain), app: p.kind === "app" }));
  const taken = new Set(measured.filter((s) => !s.app).map((s) => s.ventureId ?? s.domain));
  const rest = umamiWebsites()
    .flatMap((s) => found("umami", { entity: s.website_id, site: s.website_id, account: s.account_id, name: s.name, domain: s.domain, app: false }))
    .filter((s) => !taken.has(s.ventureId ?? hostOf(s.domain)));
  return [...measured, ...rest].sort((a, b) => b.people - a.people).map(({ people: _people, app: _app, ...shop }) => shop);
}

/* ------------------------------------------------------------------ pass */

class Enough extends Error {}
export type PassResult = { ok: boolean; requests: number; days: number; buyers: number; more: boolean; error: string | null };

let running = false;
export const passRunning = () => running;
let changedAt = 0;
/** When the tables last changed, so a cached document knows it is old. */
export const lastChange = () => changedAt;

export async function runPass(cap = REQUESTS): Promise<PassResult> {
  const out: PassResult = { ok: true, requests: 0, days: 0, buyers: 0, more: false, error: null };
  if (running) return { ...out, ok: false, error: "A read is already running." };
  running = true;
  try {
    const all = shops();
    if (!all.length) return out;
    const ask: Ask = async (work) => {
      if (out.requests >= cap) throw new Enough();
      out.requests++;
      const value = await work();
      await new Promise((r) => setTimeout(r, GAP_MS));
      return value;
    };
    for (const source of ["openpanel", "umami"] as const) {
      if (!all.some((s) => s.source === source)) continue;
      for (const { account, values } of credentialed(source, ["url"], "growthboards").ready) {
        const mine = all.filter((s) => s.source === source && s.accountId === account.id);
        if (!mine.length) continue;
        const open = await opened(source, values, ask);
        for (const shop of mine) {
          const reader = open(shop);
          await readDays(reader, shop, out);
          await readCuts(reader, shop);
          await readBuyers(reader, shop, out);
        }
      }
    }
    const old = umami.isoDay(umami.dayStart(KEEP_DAYS));
    for (const [table, column] of [["checkout_visits", "day"], ["checkout_days", "day"], ["checkout_buyers", "paid_day"]])
      db.prepare(`DELETE FROM ${table} WHERE ${column} < ?`).run(old);
  } catch (err) {
    if (err instanceof Enough) out.more = true;
    else {
      out.ok = false;
      out.error = err instanceof Error ? err.message : String(err);
    }
  } finally {
    running = false;
    changedAt = Date.now();
  }
  return out;
}

/** One login, and a reader for any of its sites. */
async function opened(source: Source, values: Record<string, string>, ask: Ask): Promise<(shop: Shop) => Reader> {
  if (source === "openpanel") {
    const session = panel.openSession(values as panel.Credentials);
    return (shop) => panelReader(session, shop.site, shop.domain, ask);
  }
  const session = await ask(() => umami.open(values as umami.Credentials));
  return (shop) => umamiReader(session, shop.site, shop.domain, ask);
}

/** Newest day first, so a new box has last week before it has last quarter. */
async function readDays(reader: Reader, shop: Shop, out: PassResult) {
  const done = new Set(
    (db.prepare("SELECT event, day FROM checkout_days WHERE website_id = ?").all(shop.websiteId) as { event: string; day: string }[])
      .map((r) => `${r.event}|${r.day}`),
  );
  const put = db.prepare(
    "INSERT OR IGNORE INTO checkout_visits (website_id, event, day, session_id, country, device) VALUES (?,?,?,?,?,?)",
  );
  for (let back = 1; back <= FILL_DAYS; back++) {
    const day = umami.isoDay(umami.dayStart(back));
    for (const { event } of shop.steps) {
      if (done.has(`${event}|${day}`)) continue;
      const rows = await reader.day(event, day);
      db.exec("BEGIN");
      try {
        for (const r of rows) put.run(shop.websiteId, event, day, r.id, r.country, r.device);
        db.prepare("INSERT OR REPLACE INTO checkout_days (website_id, event, day, people, read_at) VALUES (?,?,?,?,?)")
          .run(shop.websiteId, event, day, new Set(rows.map((r) => r.id)).size, now());
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
      out.days++;
    }
  }
}

async function readBuyers(reader: Reader, shop: Shop, out: PassResult) {
  const paid = shop.steps.at(-1)!.event;
  const waiting = db
    .prepare(
      `SELECT v.session_id AS id, MIN(v.day) AS day FROM checkout_visits v
        WHERE v.website_id = ? AND v.event = ?
          AND NOT EXISTS (SELECT 1 FROM checkout_buyers b WHERE b.website_id = v.website_id AND b.session_id = v.session_id)
        GROUP BY v.session_id ORDER BY day DESC`,
    )
    .all(shop.websiteId, paid) as { id: string; day: string }[];
  const put = db.prepare(
    `INSERT OR REPLACE INTO checkout_buyers (website_id, session_id, paid_day, minutes, first_path, source, read_at)
     VALUES (?,?,?,?,?,?,?)`,
  );
  for (const { id, day } of waiting) {
    const a = arrivalOf(await reader.visits(id, day), paid, shop.domain);
    /* A buyer whose visits the server no longer holds is kept with no
       arrival, so it is not asked for again and is counted as unknown. */
    put.run(shop.websiteId, id, day, a?.minutes ?? null, a?.firstPath ?? null, a?.source ?? null, now());
    out.buyers++;
  }
}

/** A window too slow to answer is asked again in a few hours, not every tick. */
const triedAt = new Map<string, number>();
async function readCuts(reader: Reader, shop: Shop) {
  const names = [...new Set([...eventsOf(shop.websiteId, 30).map((e) => e.event_name), ...shop.steps.map((s) => s.event)])];
  const reasons = names.filter((e) => /reason/i.test(e));
  const checkout = shop.steps.at(-2)!.event;
  const paid = names.filter((e) => /(payment|purchase|order).*(complet|confirm|succe|paid)/i.test(e));
  for (const days of CUT_WINDOWS) {
    const { endDay } = umami.windowAt(days);
    const key = `${shop.websiteId}|${days}`;
    const held = db
      .prepare("SELECT end_day FROM checkout_cuts WHERE website_id = ? AND window_days = ? LIMIT 1")
      .get(shop.websiteId, days) as { end_day: string } | undefined;
    if (held?.end_day === endDay || Date.now() - (triedAt.get(key) ?? 0) < RETRY_MS) continue;
    triedAt.set(key, Date.now());
    const rows = new Map<string, number>();
    const add = (kind: string, value: string, n: number) => rows.set(`${kind}|${value}`, (rows.get(`${kind}|${value}`) ?? 0) + n);
    /* A window the server is too slow to answer keeps its last reading; the
       shorter windows still get theirs. */
    try {
      await reader.counts(days, { checkout, paid, reasons }, add);
    } catch (err) {
      if (err instanceof Enough) triedAt.delete(key);
      if (err instanceof Enough || ((err instanceof umami.UmamiError || err instanceof panel.OpenPanelError) && err.status === 429)) throw err;
      console.error(`[growthboards] ${days}-day counts:`, err instanceof Error ? err.message : err);
      continue;
    }
    db.exec("BEGIN");
    try {
      db.prepare("DELETE FROM checkout_cuts WHERE website_id = ? AND window_days = ?").run(shop.websiteId, days);
      const put = db.prepare("INSERT INTO checkout_cuts (website_id, window_days, kind, value, n, end_day) VALUES (?,?,?,?,?,?)");
      for (const [k, n] of rows) {
        const at = k.indexOf("|");
        put.run(shop.websiteId, days, k.slice(0, at), k.slice(at + 1), n, endDay);
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }
}

/* ----------------------------------------------------------------- timer */

let timer: ReturnType<typeof setInterval> | null = null;
export function startGrowthTimer() {
  if (timer) clearInterval(timer);
  timer = setInterval(() => {
    if (running || !["openpanel", "umami"].some((id) => getPlugin(id)?.connected === 1)) return;
    void runPass().then((r) => { if (!r.ok) console.error("[growthboards] read failed:", r.error); });
  }, TICK_MS);
  timer.unref?.();
}
