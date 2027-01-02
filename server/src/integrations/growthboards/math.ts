/** The arithmetic of the five growth boards, with no database in it. */

export const DAY_MS = 86_400_000;
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
export const dayList = (from: string, to: string): string[] =>
  from > to ? [] : Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
export const median = (list: number[]): number | null => {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
/** One tool's visits per day, and the days between which it can be trusted. */
export type Counter = { days: Map<string, number>; from: string; to: string };
/**
 * The tools that counted one site, the preferred one first.
 *
 * A business that moves from one to the other sends to both for a while, and
 * the new one's first days and the old one's last are only part of the visits.
 * The new one counts from the first day it saw half of what the old one did;
 * the old one until the last day it still saw a fifth of the new one's.
 */
export function counters(next: Map<string, number>, old: Map<string, number>): Counter[] {
  const sorted = (m: Map<string, number>) => [...m.keys()].filter((d) => m.get(d)! > 0).sort();
  const a = sorted(next);
  const b = sorted(old);
  const from = a.find((d) => next.get(d)! >= (old.get(d) ?? 0) / 2);
  const to = [...b].reverse().find((d) => old.get(d)! >= (next.get(d) ?? 0) / 5);
  return [
    ...(from ? [{ days: next, from, to: a.at(-1)! }] : []),
    ...(to ? [{ days: old, from: b[0]!, to }] : []),
  ];
}
/** The first tool that covers a whole span, give or take its last day. */
export const visitsOver = (list: Counter[], from: string, to: string): Map<string, number> | null =>
  list.find((c) => c.from <= from && c.to >= addDays(to, -1))?.days ?? null;

export const cents = (n: number) => Math.round(n * 100) / 100;

/* --------------------------------------------------------------- charges */

export type ChargeKind = "once" | "first" | "renewal";
/** Stripe's own description says which a charge was: an invoice that created a
 *  subscription, a later invoice, or no subscription at all. */
export const kindOf = (description: string | null): ChargeKind =>
  /^subscription creation/i.test(description ?? "") ? "first" : /^subscription/i.test(description ?? "") ? "renewal" : "once";

export type Sale = { day: string; kind: ChargeKind; amount: number };
export type Season = { from: string; to: string; sale: boolean; prices: { kind: ChargeKind; low: number; high: number }[] };

/**
 * WHEN A SALE WAS ON, READ FROM WHAT PEOPLE PAID.
 *
 * The full price of each kind is the highest amount at least one sale in
 * twenty was made at. A day is a sale day when most of its sales were below
 * that. One odd day between two alike is folded into them: a handful of
 * coupon sales on a quiet day is not a sale.
 */
export function seasons(sales: Sale[]): Season[] {
  const full = new Map<ChargeKind, number>();
  for (const kind of ["once", "first"] as const) {
    const mine = sales.filter((s) => s.kind === kind);
    const counts = new Map<number, number>();
    for (const s of mine) counts.set(s.amount, (counts.get(s.amount) ?? 0) + 1);
    const common = [...counts].filter(([, n]) => n >= mine.length / 20).map(([a]) => a);
    if (common.length) full.set(kind, Math.max(...common));
  }
  const byDay = new Map<string, Sale[]>();
  for (const s of sales) if (full.has(s.kind)) byDay.set(s.day, [...(byDay.get(s.day) ?? []), s]);
  const days = [...byDay.keys()].sort();
  const flags = days.map((d) => {
    const list = byDay.get(d)!;
    return list.filter((s) => s.amount < full.get(s.kind)! * 0.97).length * 2 > list.length;
  });
  for (let i = 1; i < flags.length - 1; i++) if (flags[i] !== flags[i - 1] && flags[i] !== flags[i + 1]) flags[i] = flags[i - 1]!;
  const out: Season[] = [];
  days.forEach((d, i) => {
    const last = out.at(-1);
    if (last && last.sale === flags[i]) last.to = d;
    else out.push({ from: last ? addDays(last.to, 1) : d, to: d, sale: flags[i]!, prices: [] });
  });
  for (const s of out)
    for (const kind of ["first", "once"] as const) {
      const list = sales
        .filter((x) => x.kind === kind && x.day >= s.from && x.day <= s.to && (x.amount < (full.get(kind) ?? 0) * 0.97) === s.sale)
        .map((x) => x.amount);
      if (list.length) s.prices.push({ kind, low: s.sale ? Math.min(...common(list)) : full.get(kind)!, high: s.sale ? Math.max(...common(list)) : full.get(kind)! });
    }
  return out;
}
/** The amounts that were really on offer: one coupon is not a price. */
const common = (list: number[]): number[] => {
  const n = new Map<number, number>();
  for (const a of list) n.set(a, (n.get(a) ?? 0) + 1);
  const kept = [...n].filter(([, c]) => c >= Math.max(2, list.length / 50)).map(([a]) => a);
  return kept.length ? kept : list;
};

/* ------------------------------------------------------ before and after */

export type Side = { events: number; visits: number; days: number; money: number };
export type Verdict = "better" | "worse" | "same";
/**
 * Two stretches of days compared per visit, and whether the difference is
 * bigger than luck. Sales arrive at random, so with few of them a swing of a
 * quarter means nothing; two standard errors is the line.
 */
export function compare(before: Side, after: Side): { change: number | null; verdict: Verdict; sure: boolean } {
  const base = (s: Side) => (before.visits > 0 && after.visits > 0 ? s.visits : s.days);
  const b = base(before) > 0 ? before.events / base(before) : null;
  const a = base(after) > 0 ? after.events / base(after) : null;
  if (!b || a === null) return { change: null, verdict: "same", sure: false };
  const pooled = (before.events + after.events) / (base(before) + base(after));
  const z = (a - b) / Math.sqrt(pooled * (1 / base(before) + 1 / base(after)));
  const sure = Math.abs(z) >= 2;
  return { change: a / b - 1, verdict: !sure ? "same" : a > b ? "better" : "worse", sure };
}

/* -------------------------------------------------------------- renewals */

export type Sub = {
  created: string; due: string; yearly: number; leaving: boolean; ended: string | null; active: boolean;
};
export type MonthDue = { month: string; customers: number; money: number; leaving: number; leavingMoney: number };
/** Who is due to pay again, by month, with the people already leaving apart. */
export function renewalMonths(subs: Sub[], from: string, months = 12): MonthDue[] {
  const start = from.slice(0, 7);
  const list = Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(+start.slice(0, 4), +start.slice(5, 7) - 1 + i, 1));
    return { month: d.toISOString().slice(0, 7), customers: 0, money: 0, leaving: 0, leavingMoney: 0 };
  });
  const at = new Map(list.map((m) => [m.month, m]));
  for (const s of subs) {
    const m = s.active ? at.get(s.due.slice(0, 7)) : undefined;
    if (!m) continue;
    if (s.leaving) { m.leaving++; m.leavingMoney += s.yearly; }
    else { m.customers++; m.money += s.yearly; }
  }
  return list.map((m) => ({ ...m, money: cents(m.money), leavingMoney: cents(m.leavingMoney) }));
}

/** People by the month they joined: how many stopped or have asked to stop. */
export function joinMonths(subs: Sub[]): { month: string; joined: number; gone: number; leaving: number }[] {
  const out = new Map<string, { month: string; joined: number; gone: number; leaving: number }>();
  for (const s of subs) {
    const month = s.created.slice(0, 7);
    const row = out.get(month) ?? { month, joined: 0, gone: 0, leaving: 0 };
    row.joined++;
    if (!s.active) row.gone++;
    else if (s.leaving) row.leaving++;
    out.set(month, row);
  }
  return [...out.values()].sort((a, b) => a.month.localeCompare(b.month));
}

/* ------------------------------------------------------------ likely bots */

/**
 * VISITS THAT CAME IN A BURST. A day above three times the usual day keeps
 * three times the usual and the rest is set aside as likely automatic. It is a
 * floor: bots that come evenly every day look like people and stay in.
 */
export function burst(days: number[]): number {
  const usual = median(days);
  if (!usual || days.length < 7) return 0;
  const limit = Math.max(usual * 3, 100);
  return Math.round(days.reduce((n, d) => n + Math.max(0, d - limit), 0));
}
