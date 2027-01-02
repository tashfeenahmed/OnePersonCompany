/**
 * THE FIVE GROWTH BOARDS, computed from tables other collectors filled.
 *
 * ONE DOCUMENT WITH FIVE PARTS, because they are read together and share
 * their slowest steps. Every part carries the counts behind its rates, so a
 * card can say "144 of 3,564" and not only "4%". Money is in the display
 * currency; anything converted or spread over days says so in `approximate`.
 */
import { configValue, db, ventureRows, type VentureRow } from "../../db.ts";
import { currencyCode } from "../../shared/money.ts";
import { umamiWebsites } from "../analytics/store.ts";
import { SOURCE_NAMES, sitesOfVenture, trafficDocument } from "../analytics/traffic.ts";
import { crossRate, referenceRates } from "../finance/prices.ts";
import { parseRates } from "../finance/money.ts";
import { appsDoc } from "../mobilehealth/apps.ts";
import { linkIndex, normaliseEntity } from "../ventures/links.ts";
import { ventureForHost, hostOf } from "../../shared/host.ts";
import { CUT_WINDOWS, lastChange, shops, type Shop } from "./collect.ts";
import {
  addDays, burst, cents, compare, counters, dayList, daysBetween, joinMonths, kindOf, median, renewalMonths, seasons, visitsOver,
  type ChargeKind, type Counter, type Sale, type Season, type Side, type Sub, type Verdict,
} from "./math.ts";

const all = <T>(sql: string, ...args: (string | number | null)[]) => db.prepare(sql).all(...args) as T[];
const today = () => new Date().toISOString().slice(0, 10);

/* ----------------------------------------------------------------- money */

/** Amounts in any currency as one display currency. Null when there is no
 *  rate for it, and the caller leaves that amount out and says so. */
function exchange() {
  const display = currencyCode((configValue("finance", "display_currency") ?? "").trim() || "USD");
  const typed = parseRates(configValue("finance", "fx"), display).rates;
  const ref = referenceRates();
  return {
    display,
    to(amount: number, currency: string): number | null {
      const code = currencyCode(currency);
      if (code === display) return amount;
      const rate = typed.find((r) => r.from === code)?.rate ?? crossRate(ref, code, display);
      return rate === null ? null : amount * rate;
    },
  };
}
type Exchange = ReturnType<typeof exchange>;

type Charge = { venture: string | null; day: string; kind: ChargeKind; raw: number; currency: string; amount: number; net: number };
/** Whose a Stripe product is: the owner's link, or failing that a product
 *  whose name starts with exactly one business's name ("Example Pro"). */
function productOwner(): (product: string | null) => string | null {
  const links = linkIndex("stripe");
  const plain = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
  const names = ventureRows().map((v) => ({ id: v.id, name: plain(v.name) }));
  return (product) => {
    if (product === null) return null;
    const linked = links.get(normaliseEntity(product));
    if (linked?.length) return linked.length === 1 ? linked[0]! : null;
    const text = plain(product);
    const hits = names.filter((n) => n.name.length > 2 && (text === n.name || text.startsWith(`${n.name} `)));
    return hits.length === 1 ? hits[0]!.id : null;
  };
}
/** Every settled charge since a day, with the business it belongs to. */
function charges(fx: Exchange, from: string): Charge[] {
  const owner = productOwner();
  return all<{ day: string; description: string | null; product: string | null; amount: number; currency: string; refunded: number }>(
    `SELECT substr(created_at, 1, 10) AS day, description, product, amount, currency,
            COALESCE(amount_refunded, CASE WHEN refunded = 1 THEN amount ELSE 0 END) AS refunded
       FROM stripe_charges WHERE status = 'succeeded' AND created_at >= ? ORDER BY created_at`,
    from,
  ).flatMap((r) => {
    const amount = fx.to(r.amount, r.currency);
    if (amount === null) return [];
    return [{
      venture: owner(r.product), day: r.day, kind: kindOf(r.description),
      raw: r.amount, currency: currencyCode(r.currency), amount, net: fx.to(r.amount - r.refunded, r.currency)!,
    }];
  });
}
const sum = <T>(list: T[], of: (t: T) => number) => list.reduce((n, t) => n + of(t), 0);

/* --------------------------------------------------------------- traffic */

/**
 * ONE BUSINESS'S VISITS PER DAY, BY EACH TOOL THAT COUNTED THEM.
 *
 * Two analytics tools count the same people differently, and not by a steady
 * amount, so a comparison across time must not change tool half way. Whoever
 * compares asks `visitsOver` for a span and gets one tool for all of it.
 */
function countersOf(v: VentureRow, from: string): Counter[] {
  const ids = umamiWebsites()
    .filter((s) => ventureForHost(s.domain, [v]) || linkIndex("umami").get(normaliseEntity(s.website_id))?.includes(v.id))
    .map((s) => s.website_id);
  const read = (table: string, key: string, list: string[]) =>
    new Map(list.length
      ? all<{ day: string; n: number }>(
          `SELECT day, SUM(sessions) AS n FROM ${table} WHERE ${key} IN (${list.map(() => "?").join(",")}) AND day >= ? AND day < ? GROUP BY day ORDER BY day`,
          ...list, from, today(),
        ).map((r) => [r.day, r.n])
      : []);
  return counters(read("openpanel_days", "entity", sitesOfVenture(v).filter((s) => s.source === "openpanel").map((s) => s.website_id)), read("umami_days", "website_id", ids));
}

/* -------------------------------------------------------------- checkout */

const span = (days: number, back = 0) => ({ from: addDays(today(), -days - back), to: addDays(today(), -1 - back) });

function checkout(shop: Shop, days: number, money: Charge[]) {
  const asked = span(days);
  const held = db.prepare(
    "SELECT MIN(day) AS first, MAX(day) AS last FROM checkout_days WHERE website_id = ? AND event = ?",
  ).get(shop.websiteId, shop.steps.at(-1)!.event) as { first: string | null; last: string | null };
  const window = { from: held.first && held.first > asked.from ? held.first : asked.from, to: held.last && held.last < asked.to ? held.last : asked.to };
  const length = Math.max(0, daysBetween(window.from, window.to) + 1);
  const before = { from: addDays(window.from, -length), to: addDays(window.from, -1) };
  const people = (event: string, w: { from: string; to: string }) =>
    (db.prepare("SELECT COUNT(DISTINCT session_id) AS n FROM checkout_visits WHERE website_id = ? AND event = ? AND day BETWEEN ? AND ?")
      .get(shop.websiteId, event, w.from, w.to) as { n: number }).n;
  const by = (event: string, column: "country" | "device") =>
    new Map(all<{ k: string | null; n: number }>(
      `SELECT ${column} AS k, COUNT(DISTINCT session_id) AS n FROM checkout_visits WHERE website_id = ? AND event = ? AND day BETWEEN ? AND ? GROUP BY ${column}`,
      shop.websiteId, event, window.from, window.to,
    ).map((r) => [r.k ?? "Unknown", r.n]));

  /* Whole-site counts exist for three window lengths; the nearest is used
     and its own length travels with it. */
  const cutDays = CUT_WINDOWS.find((d) => d >= days) ?? CUT_WINDOWS.at(-1)!;
  const cutRows = (d: number) => all<{ kind: string; value: string; n: number }>(
    "SELECT kind, value, n FROM checkout_cuts WHERE website_id = ? AND window_days = ?", shop.websiteId, d);
  const nearest = [cutDays, ...[...CUT_WINDOWS].reverse().filter((d) => d < cutDays)].find((d) => cutRows(d).length) ?? cutDays;
  const cuts = cutRows(nearest);
  const cut = (kind: string) => new Map(cuts.filter((r) => r.kind === kind).map((r) => [r.value, r.n]));
  const visitors = nearest === days ? (cut("visitors").get("all") ?? null) : null;

  const paidEvent = shop.steps.at(-1)!.event;
  const payEvent = shop.steps.at(-2)!.event;
  const steps = shop.steps.map((s) => ({ ...s, people: people(s.event, window) }));
  const fullBefore = held.first !== null && held.first <= before.from;
  const was = fullBefore ? { reached: people(payEvent, before), paid: people(paidEvent, before) } : null;
  const reached = steps.at(-2)!.people;

  const mine = money.filter((c) => c.venture === shop.ventureId && c.kind !== "renewal");
  const sales = mine.filter((c) => c.day >= window.from && c.day <= window.to);
  const average = sales.length ? sum(sales, (c) => c.amount) / sales.length : null;
  const kindAverage = (kind: ChargeKind) => {
    const list = sales.filter((c) => c.kind === kind);
    return list.length ? cents(sum(list, (c) => c.amount) / list.length) : null;
  };

  const daily = all<{ day: string; event: string; people: number }>(
    "SELECT day, event, people FROM checkout_days WHERE website_id = ? AND event IN (?, ?) AND day BETWEEN ? AND ? ORDER BY day",
    shop.websiteId, payEvent, paidEvent, window.from, window.to,
  );
  const perDay = new Map<string, { reached: number; paid: number }>();
  for (const r of daily) {
    const d = perDay.get(r.day) ?? { reached: 0, paid: 0 };
    d[r.event === paidEvent ? "paid" : "reached"] = r.people;
    perDay.set(r.day, d);
  }

  const planPaid = cut("plan-paid");
  const plans = [...cut("plan-checkout")].map(([plan, n]) => {
    const once = /life|once|one.?time|forever/i.test(plan);
    const repeat = /year|annual|month/i.test(plan);
    return { plan, checkouts: n, paid: planPaid.get(plan) ?? 0, average: once ? kindAverage("once") : repeat ? kindAverage("first") : null };
  }).filter((p) => p.checkouts >= 20).sort((a, b) => b.checkouts - a.checkouts);

  const at = { reached: by(payEvent, "device"), paid: by(paidEvent, "device") };
  const land = { reached: by(payEvent, "country"), paid: by(paidEvent, "country"), visitors: cut("country") };
  const buyers = all<{ source: string | null; first_path: string | null; minutes: number | null }>(
    "SELECT source, first_path, minutes FROM checkout_buyers WHERE website_id = ? AND paid_day BETWEEN ? AND ?",
    shop.websiteId, window.from, window.to,
  );
  const known = buyers.filter((b) => b.minutes !== null);
  const tally = (of: (b: (typeof known)[number]) => string) => {
    const out = new Map<string, number>();
    for (const b of known) out.set(of(b), (out.get(of(b)) ?? 0) + 1);
    return [...out].sort((a, b) => b[1] - a[1]);
  };
  const sourceVisitors = cut("source");
  const minutes = known.map((b) => b.minutes!);

  return {
    venture: shop.venture, ventureId: shop.ventureId, domain: shop.domain,
    stepsFrom: shop.named ? "settings" : "names", countedBy: SOURCE_NAMES[shop.source],
    window: { ...window, days: length, asked: days }, cutDays: nearest,
    visitors, steps, before: was,
    onePoint: average === null || !length ? null : cents((reached * 0.01 * average * 30) / length),
    sales: { count: sales.length, money: cents(sum(sales, (c) => c.amount)), average: average === null ? null : cents(average) },
    daily: [...perDay].map(([day, d]) => ({ day, ...d })),
    devices: [...at.reached].map(([device, n]) => ({ device, reached: n, paid: at.paid.get(device) ?? 0 })).sort((a, b) => b.reached - a.reached),
    plans,
    reasons: [...cut("reason")].map(([reason, n]) => ({ reason, n })).sort((a, b) => b.n - a.n),
    returned: cut("reason").size ? sum([...cut("reason").values()], (n) => n) : 0,
    countries: [...land.visitors].map(([country, n]) => ({
      country, visitors: n, reached: land.reached.get(country) ?? 0, paid: land.paid.get(country) ?? 0,
    })).sort((a, b) => b.visitors - a.visitors).slice(0, 120),
    buyers: {
      people: steps.at(-1)!.people, read: buyers.length, known: known.length,
      sources: tally((b) => b.source!).map(([source, n]) => ({ source, n, visitors: sourceVisitors.get(source) ?? null })),
      pages: tally((b) => b.first_path!).map(([page, n]) => ({ page, n })).slice(0, 12),
      medianMinutes: median(minutes),
      speed: [["Under 5 minutes", 0, 5], ["5 to 60 minutes", 5, 60], ["1 to 24 hours", 60, 1440], ["1 to 7 days", 1440, 10080], ["More than a week", 10080, Infinity]]
        .map(([label, lo, hi]) => ({ label: label as string, n: minutes.filter((m) => m >= (lo as number) && m < (hi as number)).length })),
    },
  };
}

/* -------------------------------------------------------------- renewals */

function renewals(fx: Exchange, money: Charge[]) {
  const names = new Map(ventureRows().map((v) => [v.id, v.name]));
  const owner = productOwner();
  const rows = all<{
    status: string; currency: string; monthly_usd: number; product: string | null; bill_interval: string | null; interval_count: number | null;
    created_at: string; ended_at: string | null; leaving: number; cancel_at: string | null; paid_cents: number | null;
  }>(
    `SELECT status, currency, monthly_usd, product, bill_interval, interval_count, created_at, ended_at,
            cancel_at_period_end AS leaving, cancel_at, paid_cents
       FROM stripe_subscriptions WHERE bill_interval = 'year'`,
  );
  const now = today();
  const nextBirthday = (created: string) => {
    const day = created.slice(5, 10);
    const year = Number(now.slice(0, 4));
    return `${year}-${day}` >= now && `${year}` > created.slice(0, 4) ? `${year}-${day}` : `${Math.max(year, +created.slice(0, 4)) + 1}-${day}`;
  };
  const subs: Sub[] = rows.flatMap((r) => {
    const active = r.status === "active" || r.status === "past_due";
    /* A first payment that never went through was never a customer. */
    if (!active && !(r.status === "canceled" && (r.paid_cents === null || r.paid_cents > 0))) return [];
    const yearly = fx.to(r.monthly_usd * 12, r.currency);
    if (yearly === null) return [];
    return [{
      created: r.created_at.slice(0, 10), due: r.cancel_at && r.cancel_at.slice(0, 10) >= now ? r.cancel_at.slice(0, 10) : nextBirthday(r.created_at),
      yearly, leaving: r.leaving === 1, ended: r.ended_at, active,
    }];
  });
  const active = subs.filter((s) => s.active);
  const staying = active.filter((s) => !s.leaving);
  const months = renewalMonths(subs, now, 13);
  const shares = new Map<string, number>();
  for (const r of rows) if (r.status === "active") {
    const id = owner(r.product);
    const name = (id && names.get(id)) ?? r.product ?? "Other";
    shares.set(name, (shares.get(name) ?? 0) + 1);
  }
  const first = staying.map((s) => s.due).sort()[0] ?? null;
  const split = new Map<string, Record<ChargeKind, number>>();
  for (const c of money) {
    const m = split.get(c.day.slice(0, 7)) ?? { once: 0, first: 0, renewal: 0 };
    m[c.kind] += c.amount;
    split.set(c.day.slice(0, 7), m);
  }
  const yearAgo = addDays(now, -370);
  const due = { customers: sum(months, (m) => m.customers), money: cents(sum(months, (m) => m.money)) };
  return {
    customers: active.length, leaving: active.length - staying.length,
    yearly: cents(sum(active, (s) => s.yearly)), leavingMoney: cents(sum(active.filter((s) => s.leaving), (s) => s.yearly)),
    products: [...shares].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    first, due, months,
    tested: { due: subs.filter((s) => s.created < yearAgo).length, stayed: active.filter((s) => s.created < yearAgo).length },
    forecast: [40, 60, 80].map((stay) => ({ stay, customers: Math.round((due.customers * stay) / 100), money: cents((due.money * stay) / 100) })),
    split: [...split].map(([month, m]) => ({ month, once: cents(m.once), first: cents(m.first), renewal: cents(m.renewal) })).sort((a, b) => a.month.localeCompare(b.month)),
    splitFrom: money[0]?.day ?? null,
    joined: joinMonths(subs).slice(-14),
  };
}

/* -------------------------------------------------------------- products */

/** What the stores paid for one business over a window. Apple is by day.
 *  Google is by month, so its months are spread evenly over their days. */
function storeMoney(fx: Exchange, w: { from: string; to: string }): { byVenture: Map<string, number>; spread: boolean } {
  const byVenture = new Map<string, number>();
  const add = (id: string | undefined, amount: number | null) => { if (id && amount) byVenture.set(id, (byVenture.get(id) ?? 0) + amount); };
  const apple = linkIndex("appstore");
  for (const r of all<{ app_id: string; currency: string; n: number }>(
    "SELECT app_id, currency, SUM(amount) AS n FROM appstore_proceeds WHERE day BETWEEN ? AND ? GROUP BY app_id, currency", w.from, w.to))
    add(apple.get(normaliseEntity(r.app_id))?.[0], fx.to(r.n, r.currency));
  const google = linkIndex("playstore");
  const monthsOf = [...new Set(dayList(w.from, w.to).map((d) => d.slice(0, 7)))];
  let spread = false;
  for (const month of monthsOf) {
    const key = month.replace("-", "");
    const end = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
    const days = dayList(w.from > `${month}-01` ? w.from : `${month}-01`, w.to < end ? w.to : end).length;
    const held = end < today() ? +end.slice(8) : +addDays(today(), -1).slice(8);
    const share = Math.min(1, days / held);
    const paid = all<{ package: string; currency: string; n: number }>("SELECT package, currency, net AS n FROM play_earnings WHERE month IN (?, ?)", key, month);
    /* Google has not paid the newest month yet; until then it is what buyers
       were charged, less tax and Google's usual 15%. */
    const rows = paid.length ? paid
      : all<{ package: string; currency: string; n: number }>("SELECT package, currency, (charged - taxes) * 0.85 AS n FROM play_sales WHERE month IN (?, ?)", key, month);
    for (const r of rows) { add(google.get(normaliseEntity(r.package))?.[0], (fx.to(r.n, r.currency) ?? 0) * share); spread = true; }
  }
  return { byVenture, spread };
}

/** The last day both stores have reported. Google Play is a few days late, and
 *  a window that ran past it would show a fall that did not happen. */
function storeDay(): string {
  const last = [["play_stats", "installs"], ["appstore_sales", "downloads"]]
    .map(([t, c]) => (db.prepare(`SELECT MAX(day) AS d FROM ${t} WHERE ${c} IS NOT NULL`).get() as { d: string | null }).d)
    .filter((d): d is string => !!d && d >= addDays(today(), -14));
  return [...last, addDays(today(), -1)].sort()[0]!;
}

function products(days: number, fx: Exchange, money: Charge[], apps: ReturnType<typeof appsDoc>) {
  const now = span(days);
  const old = span(days, days);
  const shopDay = storeDay();
  const appNow = { from: addDays(shopDay, -days + 1), to: shopDay };
  const appOld = { from: addDays(shopDay, -2 * days + 1), to: addDays(shopDay, -days) };
  const ventures = ventureRows();
  /* Its days end with today, which is not finished, so one more is asked for. */
  const sites = trafficDocument(Math.max(days, 30) + 1).websites;
  const stores = storeMoney(fx, now);
  const userVentures = linkIndex("users");
  const accounts = all<{ id: number; label: string; site: string | null; url: string | null }>(
    `SELECT a.id, a.label, d.site, d.url FROM plugin_accounts a LEFT JOIN activity_user_docs d ON d.account_id = a.id WHERE a.plugin_id = 'users'`);
  const ownerOf = (a: (typeof accounts)[number]) =>
    userVentures.get(normaliseEntity(String(a.id)))?.[0] ?? userVentures.get(normaliseEntity(a.label))?.[0]
    ?? ventureForHost(hostOf(a.site ?? a.url ?? "") ?? null, ventures)?.id
    ?? ventures.find((v) => v.name.toLowerCase().replace(/[^a-z0-9]/g, "") === a.label.toLowerCase().replace(/[^a-z0-9]/g, ""))?.id ?? null;
  const users = new Map<number, { joined: number; before: number; tracked: number; back: number; held: number }>();
  for (const r of all<{ account_id: number; joined: number; before: number; tracked: number; back: number; held: number }>(
    `SELECT account_id,
            COUNT(DISTINCT CASE WHEN substr(created_at,1,10) BETWEEN ? AND ? THEN COALESCE(email_hash, user_id) END) AS joined,
            COUNT(DISTINCT CASE WHEN substr(created_at,1,10) BETWEEN ? AND ? THEN COALESCE(email_hash, user_id) END) AS before,
            SUM(substr(created_at,1,10) BETWEEN ? AND ? AND last_seen IS NOT NULL) AS tracked,
            SUM(substr(created_at,1,10) BETWEEN ? AND ? AND last_seen IS NOT NULL AND julianday(last_seen) >= julianday(created_at) + 1) AS back,
            COUNT(*) AS held
       FROM activity_users WHERE COALESCE(population, 'customer') NOT IN ('admin', 'internal') GROUP BY account_id`,
    now.from, now.to, old.from, old.to, now.from, now.to, now.from, now.to)) users.set(r.account_id, r);
  const bots = all<{ website_id: string; excluded: number | null }>(
    `SELECT website_id, MAX(excluded) AS excluded FROM web_bot_findings
      WHERE heuristic = 'headless-screen' AND last_seen >= ? GROUP BY website_id`, addDays(today(), -4));
  const umamiSites = umamiWebsites();

  /* The days of both windows, oldest first, in whatever this product is judged
     by: sales where it has enough of them, then sign-ups, then installs. */
  const joinedOn = new Map<number, Map<string, number>>();
  for (const r of all<{ account_id: number; day: string; n: number }>(
    `SELECT account_id, substr(created_at,1,10) AS day, COUNT(DISTINCT COALESCE(email_hash, user_id)) AS n FROM activity_users
      WHERE COALESCE(population, 'customer') NOT IN ('admin', 'internal') AND substr(created_at,1,10) BETWEEN ? AND ? GROUP BY account_id, day`, old.from, now.to))
    joinedOn.set(r.account_id, (joinedOn.get(r.account_id) ?? new Map()).set(r.day, r.n));
  const trendOf = (id: string, sells: boolean, joins: boolean, mine: number[], app: typeof apps.apps) => {
    const perDay = new Map<string, number>();
    const put = (day: string, n: number) => perDay.set(day, (perDay.get(day) ?? 0) + n);
    if (sells) for (const c of money) { if (c.venture === id) put(c.day, 1); }
    else if (joins) for (const a of mine) for (const [day, n] of joinedOn.get(a) ?? []) put(day, n);
    else if (app.length) for (const a of app) for (const d of a.daily) put(d.day, d.ios + d.android);
    else return null;
    const installs = !sells && !joins;
    return {
      measure: sells ? "sales" as const : joins ? "sign-ups" as const : "installs" as const,
      points: dayList(...(installs ? [appOld.from, appNow.to] as const : [old.from, now.to] as const)).map((d) => perDay.get(d) ?? 0),
    };
  };

  const rows = ventures.map((v) => {
    const keys = new Set(sitesOfVenture(v).map((s) => `${s.source}:${s.website_id}`));
    const mine = sites.filter((s) => keys.has(`${s.source}:${s.entity}`));
    const dayMap = new Map<string, number>();
    for (const s of mine) for (const d of s.days) if (d.day >= now.from && d.day <= now.to) dayMap.set(d.day, (dayMap.get(d.day) ?? 0) + (d.sessions ?? 0));
    const visits = mine.length ? sum([...dayMap.values()], (n) => n) : null;
    /* Two ways to spot automatic visits, about the same visits, so the larger
       one is taken off and never both. */
    const screen = Math.round((sum(bots.filter((b) => umamiSites.some((s) => s.website_id === b.website_id && ventureForHost(s.domain, [v]))), (b) => b.excluded ?? 0) * Math.min(days, 30)) / 30);
    const likely = visits === null ? 0 : Math.min(visits, Math.max(burst([...dayMap.values()]), screen));
    const held = accounts.filter((a) => ownerOf(a) === v.id).flatMap((a) => users.get(a.id) ?? []);
    const count = (k: "joined" | "before" | "tracked" | "back") => sum(held, (h) => h[k]);
    const app = apps.apps.filter((a) => a.ventureId === v.id);
    const installs = (w: { from: string; to: string }) => sum(app.flatMap((a) => a.daily.filter((d) => d.day >= w.from && d.day <= w.to)), (d) => d.ios + d.android);
    const sold = money.filter((c) => c.venture === v.id && c.day >= now.from && c.day <= now.to);
    const soldOld = money.filter((c) => c.venture === v.id && c.day >= old.from && c.day <= old.to);
    return {
      id: v.id, name: v.name, host: v.host ?? null,
      visits, likelyBots: likely, people: visits === null ? null : visits - likely,
      signups: held.length ? count("joined") : null, signupsBefore: held.length ? count("before") : null,
      tracked: count("tracked"), cameBack: count("tracked") >= 10 ? count("back") : null,
      installs: app.length ? installs(appNow) : null, installsBefore: app.length ? installs(appOld) : null,
      sales: sold.length, salesBefore: soldOld.length,
      money: cents(sum(sold, (c) => c.net) + (stores.byVenture.get(v.id) ?? 0)), storeMoney: cents(stores.byVenture.get(v.id) ?? 0),
      trend: trendOf(v.id, sold.length + soldOld.length >= 30, held.length > 0, accounts.filter((a) => ownerOf(a) === v.id).map((a) => a.id), app),
      steps: [] as { label: string; rate: number; against: number | null }[],
      weakest: null as string | null,
    };
  }).filter((r) => (r.people ?? 0) >= 20 || (r.signups ?? 0) > 0 || (r.installs ?? 0) >= 20 || r.money > 0);

  /* THE WEAKEST STEP is the one furthest below the middle of the other
     products, and only where there are enough people to say it. */
  const RATES = [
    { label: "Visit to sign-up", of: (r: (typeof rows)[number]) => (r.signups !== null && (r.people ?? 0) >= 200 ? r.signups / r.people! : null) },
    { label: "Coming back", of: (r: (typeof rows)[number]) => (r.cameBack !== null && r.tracked >= 30 ? r.cameBack / r.tracked : null) },
    { label: "Paying", of: (r: (typeof rows)[number]) => { const base = r.signups ?? r.installs; return base !== null && base >= 50 ? r.money / base : null; } },
  ];
  const middle = RATES.map((s) => median(rows.map(s.of).filter((x): x is number => x !== null)));
  for (const r of rows) {
    r.steps = RATES.flatMap((s, i) => { const x = s.of(r); return x === null ? [] : [{ label: s.label, rate: x, against: middle[i] ? x / middle[i]! : null }]; });
    if ((r.people ?? 0) < 200 && (r.signups ?? 0) < 50 && (r.installs ?? 0) < 50) { r.weakest = "Too few visitors"; continue; }
    const least = r.steps.filter((s) => s.against !== null).sort((a, b) => a.against! - b.against!)[0];
    r.weakest = least && least.against! <= 1 ? least.label : null;
  }
  rows.sort((a, b) => b.money - a.money || (b.signups ?? 0) - (a.signups ?? 0) || (b.people ?? 0) - (a.people ?? 0));

  const mail = all<{ domain: string; sent: number; lost: number; hard: number }>(
    `SELECT domain, COUNT(*) AS sent, SUM(last_event IN ('bounced','suppressed','failed')) AS lost, SUM(last_event = 'bounced') AS hard
       FROM resend_emails WHERE day BETWEEN ? AND ? GROUP BY domain`, now.from, now.to);
  return {
    window: { ...now, days }, installsTo: shopDay, spread: stores.spread, rows,
    mail: mail.map((m) => ({ ...m, name: ventureForHost(m.domain, ventures)?.name ?? m.domain })).filter((m) => m.sent >= 10).sort((a, b) => b.lost / b.sent - a.lost / a.sent),
  };
}

/* --------------------------------------------------------------- changes */

export type Change = {
  venture: string; kind: "price" | "release"; title: string; from: string; to: string;
  measure: "sales" | "sign-ups" | "installs"; before: Side; after: Side;
  change: number | null; verdict: Verdict; sure: boolean; mixed: boolean; waiting: boolean;
};
/** One bar of a business's row of changes: what was live, from which day to
 *  which, and the comparison at its start where there is one. */
export type Stretch = { lane: "price" | "release"; from: string; to: string; label: string; sale?: boolean; change: Change | null };
export type Track = {
  venture: string; host: string | null; measure: Change["measure"];
  days: { day: string; n: number; visits: number | null }[]; stretches: Stretch[];
};
const LOOK_BACK = 90;
const WEEK = 7;

function changes(fx: Exchange, money: Charge[], apps: ReturnType<typeof appsDoc>) {
  const ventures = ventureRows();
  const start = addDays(today(), -LOOK_BACK);
  const list: Change[] = [];
  const tracks: Track[] = [];
  const cards: { venture: string; rows: (Season & { days: number; visits: number | null; sales: number; money: number })[] }[] = [];
  const priceWord = (s: Season) =>
    s.prices.map((p) => `${fx.display === "USD" ? "$" : ""}${p.low === p.high ? p.low : `${p.low} to ${p.high}`}${p.kind === "first" ? " yearly" : " once"}`).join(", ");
  const shopDay = storeDay();
  const repo = linkIndex("github");
  const store = new Map([...linkIndex("appstore")]);
  const releases = [
    ...all<{ key: string; title: string; day: string }>(
      "SELECT full_name AS key, MIN(tag) AS title, substr(published_at, 1, 10) AS day FROM github_releases WHERE published_at >= ? GROUP BY full_name, tag", start)
      .map((r) => ({ ...r, venture: repo.get(normaliseEntity(r.key))?.[0] })),
    ...all<{ key: string; title: string; day: string }>(
      `SELECT app AS key, version AS title, substr(MIN(created), 1, 10) AS day FROM mobile_versions
        WHERE store_state IN ('READY_FOR_SALE', 'REPLACED_WITH_NEW_VERSION') AND created >= ? GROUP BY app, version`, start)
      .map((r) => ({ ...r, title: `app ${r.title}`, venture: store.get(normaliseEntity(r.key))?.[0] })),
  ];

  for (const v of ventures) {
    const mine = money.filter((c) => c.venture === v.id);
    const fresh = mine.filter((c) => c.kind !== "renewal");
    const out = releases.filter((r) => r.venture === v.id).sort((a, b) => a.day.localeCompare(b.day));
    if (!out.length && fresh.length < 30) continue;
    const counted = countersOf(v, addDays(start, -WEEK));
    const recent = fresh.filter((c) => c.day >= start);

    /* What this business is judged by: sales where it has them, then
       sign-ups, then installs. */
    const joins = all<{ day: string; n: number }>(
      `SELECT substr(u.created_at, 1, 10) AS day, COUNT(DISTINCT COALESCE(u.email_hash, u.user_id)) AS n
         FROM activity_users u JOIN plugin_accounts a ON a.id = u.account_id
        WHERE u.created_at >= ? AND lower(replace(a.label, ' ', '')) = ? GROUP BY day`, start, v.name.toLowerCase().replace(/ /g, ""));
    const app = new Map<string, number>();
    for (const a of apps.apps) if (a.ventureId === v.id) for (const d of a.daily) app.set(d.day, (app.get(d.day) ?? 0) + d.ios + d.android);
    const perDay = new Map<string, { n: number; money: number }>();
    const put = (day: string, n: number, m = 0) => { const d = perDay.get(day) ?? { n: 0, money: 0 }; perDay.set(day, { n: d.n + n, money: d.money + m }); };
    let measure: Change["measure"] | null = null;
    if (recent.length >= 30) { measure = "sales"; for (const c of recent) put(c.day, 1, c.amount); }
    else if (sum(joins, (j) => j.n) >= 30) { measure = "sign-ups"; for (const j of joins) put(j.day, j.n); }
    else if (sum([...app.values()], (n) => n) >= 30) { measure = "installs"; for (const [d, n] of app) put(d, n); }

    const lastDay = measure === "installs" ? shopDay : addDays(today(), -1);
    const stretches: Stretch[] = [];
    /* One tool for the whole picture where one covers it, so the line and
       every comparison on it are on the same scale. */
    const whole = measure === "sales" ? visitsOver(counted, start, addDays(lastDay, -2)) : null;
    const side = (from: string, to: string, visits: Map<string, number> | null): Side => {
      const range = dayList(from, to).filter((d) => d <= lastDay && (!visits || visits.has(d)));
      return {
        events: sum(range, (d) => perDay.get(d)?.n ?? 0), money: cents(sum(range, (d) => perDay.get(d)?.money ?? 0)),
        /* Sales are judged per visit. Sign-ups and installs are judged per day:
           an install never touches the site, and a burst of automatic visits
           would make a good week of sign-ups look bad. */
        visits: visits ? sum(range, (d) => visits.get(d)!) : 0, days: range.length,
      };
    };
    const add = (c: Pick<Change, "kind" | "title" | "from" | "to">, before: [string, string], after: [string, string]): Change | null => {
      if (!measure || before[0] < start) return null;
      const visits = measure === "sales" ? whole ?? visitsOver(counted, before[0], after[1] < lastDay ? after[1] : lastDay) : null;
      const b = side(...before, visits);
      const a = side(...after, visits);
      const r = compare(b, a);
      const waiting = a.days < WEEK;
      /* A week that is not over yet gets its figures and no verdict. */
      if (a.days < 3 || b.days < WEEK) return null;
      const made: Change = { venture: v.name, ...c, measure, before: b, after: a, ...r, ...(waiting ? { verdict: "same" as const, sure: false } : {}), mixed: false, waiting };
      list.push(made);
      return made;
    };

    /* Prices, for a business with enough sales to read one from them. */
    if (fresh.length >= 30) {
      const found = seasons(fresh.map((c): Sale => ({ day: c.day, kind: c.kind, amount: c.raw })));
      found.forEach((s, i) => {
        const title = s.sale ? `Sale on: ${priceWord(s)}` : `Full price: ${priceWord(s)}`;
        const change = i ? add({ kind: "price", title, from: s.from, to: s.from }, [addDays(s.from, -WEEK), addDays(s.from, -1)], [s.from, addDays(s.from, WEEK - 1)]) : null;
        const to = i === found.length - 1 || s.to > lastDay ? lastDay : s.to;
        if (to >= start && found.length > 1) stretches.push({ lane: "price", from: s.from > start ? s.from : start, to, label: s.sale ? "Sale" : "Full price", sale: s.sale, change });
      });
      if (found.length > 1) {
        const last = found.at(-1)!.to;
        const long = countersOf(v, found[0]!.from);
        const visits = visitsOver(long, found[0]!.from, last < today() ? last : addDays(today(), -1))
          ?? [...long].sort((a, b) => b.days.size - a.days.size)[0]?.days ?? new Map<string, number>();
        cards.push({
          venture: v.name,
          rows: found.map((s) => {
            const to = s.to >= today() ? addDays(today(), -1) : s.to;
            const sold = fresh.filter((c) => c.day >= s.from && c.day <= to);
            const range = dayList(s.from, to);
            const seen = range.filter((d) => visits.has(d));
            return {
              ...s, to, days: range.length, sales: sold.length, money: cents(sum(sold, (c) => c.amount)),
              /* A day not read yet is given the average of the others. */
              visits: seen.length >= range.length * 0.9 ? Math.round((sum(seen, (d) => visits.get(d)!) * range.length) / seen.length) : null,
            };
          }).filter((s) => s.days > 0),
        });
      }
    }

    /* A business that ships more than once a week cannot be judged release by
       release, because each one's "after" is the next one's "before". Its
       weeks are compared instead. */
    if (out.length > LOOK_BACK / WEEK) {
      for (let to = addDays(today(), -1); addDays(to, -2 * WEEK + 1) >= start; to = addDays(to, -WEEK)) {
        const from = addDays(to, -WEEK + 1);
        const n = out.filter((r) => r.day >= from && r.day <= to).length;
        if (n) stretches.push({ lane: "release", from, to, label: String(n), change: add({ kind: "release", title: `${n} release${n === 1 ? "" : "s"} in the week`, from, to }, [addDays(from, -WEEK), addDays(from, -1)], [from, to]) });
      }
    } else {
      let last = "";
      let open: Stretch | null = null;
      for (const r of out) {
        const name = r.title.replace(/^app /, "");
        /* A fix a day or two later belongs to the release it fixes. */
        if (open && daysBetween(last, r.day) <= 2) { last = r.day; if (!open.label.endsWith(name)) open.label = `${open.label.split(" to ")[0]} to ${name}`; continue; }
        last = r.day;
        if (open) open.to = addDays(r.day, -1) < lastDay ? addDays(r.day, -1) : lastDay;
        open = {
          lane: "release", from: r.day, to: lastDay, label: name,
          change: add({ kind: "release", title: r.title.startsWith("app ") ? `App ${name}` : `Release ${name}`, from: r.day, to: r.day }, [addDays(r.day, -WEEK), addDays(r.day, -1)], [addDays(r.day, 1), addDays(r.day, WEEK)]),
        };
        if (r.day <= lastDay) stretches.push(open);
      }
    }
    if (measure && stretches.some((s) => s.change)) {
      const visits = measure === "sales" ? whole ?? [...counted].sort((a, b) => b.days.size - a.days.size)[0]?.days ?? null : null;
      tracks.push({
        venture: v.name, host: v.host ?? null, measure,
        days: dayList(start, lastDay).map((day) => ({ day, n: perDay.get(day)?.n ?? 0, visits: visits?.get(day) ?? null })),
        stretches: stretches.sort((a, b) => a.from.localeCompare(b.from)),
      });
    }
  }
  /* A price change inside another change's two weeks may be the real cause. The
     releases of a business that ships every week are on both sides of a price
     change, so they do not blur it. */
  for (const c of list)
    c.mixed = list.some((o) => o !== c && o.venture === c.venture && o.kind !== c.kind && (o.kind === "price" || o.from === o.to)
      && o.from <= addDays(c.to, WEEK) && o.from >= addDays(c.from, -WEEK));
  list.sort((a, b) => b.from.localeCompare(a.from));

  /* Sales first, then whoever has the most to read. */
  const size = (k: Track) => (k.measure === "sales" ? 1e9 : 0) + sum(k.days, (d) => d.n);
  return { lookBack: LOOK_BACK, tracks: tracks.sort((a, b) => size(b) - size(a)), changes: list, scorecards: cards };
}

/* ------------------------------------------------------------------ whole */

function build(days: number) {
  const fx = exchange();
  const money = charges(fx, "2000-01-01");
  /* Two windows, ending at the last day the stores reported. */
  const apps = appsDoc(Math.max(LOOK_BACK, days * 2) + 2 * WEEK);
  return {
    generatedAt: new Date().toISOString(), days, currency: fx.display,
    checkouts: shops().map((s) => checkout(s, days, money)),
    renewals: renewals(fx, money),
    products: products(days, fx, money, apps),
    changes: changes(fx, money, apps),
  };
}
export type GrowthBoards = ReturnType<typeof build>;

const TTL = 10 * 60_000;
const cache = new Map<number, { at: number; doc: GrowthBoards }>();
/** The document, kept for ten minutes or until a read changed its tables:
 *  the figures move once a day and the sums behind them take a second. */
export function growthBoards(days: number): GrowthBoards {
  const held = cache.get(days);
  if (held && Date.now() - held.at < TTL && held.at > lastChange()) return held.doc;
  const doc = build(days);
  cache.set(days, { at: Date.now(), doc });
  if (cache.size > 8) cache.delete(cache.keys().next().value!);
  return doc;
}
export const forgetGrowthBoards = () => cache.clear();
