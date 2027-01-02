/**
 * THE BUILDERS OF THE FIVE GROWTH BOARDS.
 *
 * Each takes the one document and says what a card draws. A rate is always
 * printed with the counts behind it, and a card with too few people to read
 * says so instead of drawing a percentage of nine.
 */
import type { RankedRow, StatusTone, Widget } from "@/data/widgets";
import type { GrowthBoards, GrowthChange, GrowthCheckout, GrowthSeason } from "@/lib/api/growthboards";
import type { LiveInputs } from "./liveWidgets.ts";
import { DASH, count, money, pct } from "./format.ts";
import { GROWTH_WIDGETS } from "../data/growthCatalog.ts";

type Built = Partial<Widget> | null;
type Make = (g: GrowthBoards) => Built;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const monthName = (m: string) => `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`;
const dayName = (d: string) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]}`;
const share = (n: number, of: number, digits = 1) => (of > 0 ? pct(n / of, { digits }) : DASH);
const per1000 = (n: number, of: number) => (of > 0 ? (n / of) * 1000 : 0);
const word = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1).replace(/[-_]+/g, " ") : s);
const cash = (g: GrowthBoards) => (n: number, digits = 0) => money(n, g.currency, { digits });

const REGIONS = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "region" }) : null;
function country(code: string): string {
  const c = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return code;
  let name = c;
  try { name = REGIONS?.of(c) ?? c; } catch { /* not a region */ }
  return `${String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65))} ${name}`;
}

/* ------------------------------------------------------------- checkout */

const NO_SHOP = "No checkout is followed yet. Name its steps on the Web analytics integration.";
/** The busiest checkout. Others are named in the card that has room. */
const shop = (g: GrowthBoards, make: (c: GrowthCheckout) => Built, empty: Partial<Widget> = { caption: NO_SHOP }): Built => {
  const c = g.checkouts[0];
  if (!c) return empty;
  if (!c.window.days || !c.steps.some((s) => s.people)) return { ...empty, caption: "The visits are still being read. Look again in an hour." };
  return make(c);
};
const pair = (c: GrowthCheckout) => ({ reached: c.steps.at(-2)!, paid: c.steps.at(-1)! });
/** Said only when the days read are fewer than the days asked for. */
const held = (c: GrowthCheckout) => (c.window.days < c.window.asked ? `${c.window.days} days read so far.` : "");
const cutNote = (c: GrowthCheckout) => (c.cutDays === c.window.asked ? "" : `Visitors are for ${c.cutDays} days.`);
const join = (...parts: string[]) => parts.filter(Boolean).join(" ");

const DEVICES: Record<string, string> = { mobile: "Phone", tablet: "Tablet", laptop: "Laptop", desktop: "Desktop" };

const checkout: Record<string, Make> = {
  payRate: (g) => shop(g, (c) => {
    const { reached, paid } = pair(c);
    const was = c.before && c.before.reached >= 100 ? ` It was ${share(c.before.paid, c.before.reached)} in the ${c.window.days} days before.` : "";
    return { value: share(paid.people, reached.people), sub: `${count(paid.people)} of ${count(reached.people)} people who reached payment on ${c.venture}.${was}` };
  }, { value: DASH, sub: NO_SHOP }),
  onePoint: (g) => shop(g, (c) => c.onePoint === null
    ? { value: DASH, sub: "No sale in this window to take an average from." }
    : { value: cash(g)(c.onePoint), sub: `a month, if one more person in 100 at the payment step paid. An average sale is ${cash(g)(c.sales.average!, 2)}.` },
  { value: DASH, sub: NO_SHOP }),
  sales: (g) => shop(g, (c) => ({ value: count(c.sales.count), sub: `${cash(g)(c.sales.money)} charged, by Stripe's count. Renewals are not in it.` }), { value: DASH, sub: NO_SHOP }),
  steps: (g) => shop(g, (c) => {
    const list = [...(c.visitors !== null ? [{ label: "Visited", people: c.visitors }] : []), ...c.steps];
    const kept = list.map((s, i) => (i ? s.people / (list[i - 1]!.people || 1) : 1));
    return {
      funnel: list.map((s, i) => ({
        label: s.label, text: count(s.people), kept: kept[i]!,
        note: i ? `${pct(kept[i]!, { digits: 1 })} went on. ${count(list[i - 1]!.people - s.people)} stopped.` : "Everyone who opened the site",
      })),
      caption: join(
        `${c.venture}, counted by ${c.countedBy}. Each bar is the share of the step above it.`,
        c.stepsFrom === "names" ? "The steps were recognised by their names." : "",
        `Stripe counted ${count(c.sales.count)} sales in the same days.`, held(c)),
    };
  }),
  payTrend: (g) => shop(g, (c) => ({
    unit: "percent",
    chart: [{ label: "Pay rate", points: c.daily.filter((d) => d.reached >= 20).map((d) => ({ ts: `${d.day}T00:00:00Z`, value: Math.round((d.paid / d.reached) * 1000) / 10 })) }],
    caption: join("People who paid, of the people who reached payment that day.", held(c)),
  })),
  devices: (g) => shop(g, (c) => {
    const rows = c.devices.filter((d) => d.reached >= 50).sort((a, b) => b.paid / b.reached - a.paid / a.reached);
    const phone = c.devices.find((d) => d.device === "mobile");
    const pcs = c.devices.filter((d) => d.device === "laptop" || d.device === "desktop");
    const reached = pcs.reduce((n, d) => n + d.reached, 0);
    const paid = pcs.reduce((n, d) => n + d.paid, 0);
    const gap = phone && phone.reached >= 50 && reached >= 50 && c.sales.average !== null
      ? Math.round(phone.reached * (paid / reached - phone.paid / phone.reached)) : 0;
    return {
      ranked: rows.map((d) => ({ label: DEVICES[d.device] ?? word(d.device), value: d.paid / d.reached, text: share(d.paid, d.reached), sub: `${count(d.paid)} of ${count(d.reached)}` })),
      caption: gap > 0 ? `If phones paid like computers, that is ${count(gap)} more sales, about ${cash(g)(gap * c.sales.average!)}.` : "People who paid, of those who reached payment.",
    };
  }),
  reasons: (g) => shop(g, (c) => {
    const { reached, paid } = pair(c);
    const total = c.reasons.reduce((n, r) => n + r.n, 0);
    if (!total) return { ranked: [], caption: "Nobody has given a reason. The site has to ask for one and send it as an event." };
    return {
      ranked: c.reasons.slice(0, 8).map((r) => ({ label: word(r.reason), value: r.n, text: count(r.n), sub: share(r.n, total, 0) })),
      caption: join(`${count(total)} answers from the ${count(reached.people - paid.people)} who did not pay, so this is a hint, not a count.`, cutNote(c).replace("Visitors", "Answers")),
    };
  }),
  plans: (g) => shop(g, (c) => ({
    table: c.plans.map((p) => [
      word(p.plan), count(p.checkouts), count(p.paid), share(p.paid, p.checkouts), p.average === null ? DASH : cash(g)(p.average, 2),
      p.average === null ? DASH : cash(g)((p.paid / p.checkouts) * p.average * 100),
    ]),
    rowLines: c.plans.map((p) => `${share(p.paid, p.checkouts)} paid, ${count(p.paid)} of ${count(p.checkouts)}${p.average === null ? "" : `, ${cash(g)(p.average, 2)} each`}`),
    caption: c.plans.length ? join("Counts checkouts, so one person who tried twice is two.", cutNote(c).replace("Visitors are", "This table is")) : "The checkout events carry no plan, so the plans cannot be told apart.",
  })),
};

/* ------------------------------------------------------------- who buys */

const minutes = (m: number) => (m < 1 ? "Under a minute" : m < 90 ? `${Math.round(m)} min` : m < 2880 ? `${Math.round(m / 60)} hours` : `${Math.round(m / 1440)} days`);
const PAGES: Record<string, string> = { "/": "Home page" };
/** Enough visitors for a rate: with fewer, one buyer moves it by whole points. */
const MIN_VISITORS = 500;
/** Buyers not read yet, and those who paid in another browser than they came in. */
const partly = (c: GrowthCheckout) => {
  const unknown = c.buyers.read - c.buyers.known;
  return join(
    /* One or two are always short: they paid before this window as well. */
    c.buyers.read < c.buyers.people * 0.98 ? `Read for ${count(c.buyers.read)} of ${count(c.buyers.people)} buyers so far.` : "",
    unknown > 0 ? `${count(unknown)} who paid in another browser are left out.` : "");
};
/** Too few on either side and one buyer moves the rate by whole points. */
const sourceRate = (s: { n: number; visitors: number | null }) => (s.visitors !== null && s.visitors >= MIN_VISITORS && s.n >= 5 ? per1000(s.n, s.visitors).toFixed(1) : null);

const buyers: Record<string, Make> = {
  buyers: (g) => shop(g, (c) => {
    const visitors = c.visitors ?? c.countries.reduce((n, x) => n + x.visitors, 0);
    const { paid } = pair(c);
    return { value: count(paid.people), sub: c.visitors === null ? `people paid on ${c.venture}` : `people paid on ${c.venture}: ${per1000(paid.people, visitors).toFixed(1)} of every 1,000 visitors.` };
  }, { value: DASH, sub: NO_SHOP }),
  speedMedian: (g) => shop(g, (c) => {
    const quick = c.buyers.speed.slice(0, 2).reduce((n, s) => n + s.n, 0);
    return c.buyers.medianMinutes === null ? { value: DASH, sub: "No buyer's visits have been read yet." }
      : { value: minutes(c.buyers.medianMinutes), sub: `from first visit to payment for the middle buyer. ${share(quick, c.buyers.known, 0)} paid within an hour.` };
  }, { value: DASH, sub: NO_SHOP }),
  countries: (g) => shop(g, (c) => ({
    ranked: c.countries.filter((x) => x.visitors >= MIN_VISITORS && x.paid >= 5)
      .sort((a, b) => b.paid / b.visitors - a.paid / a.visitors).slice(0, 12)
      .map((x) => ({ label: country(x.country), value: per1000(x.paid, x.visitors), text: per1000(x.paid, x.visitors).toFixed(1), sub: `${count(x.paid)} of ${count(x.visitors)}` })),
    caption: join(`Countries with ${count(MIN_VISITORS)} visitors and 5 buyers or more.`, cutNote(c)),
  })),
  quietCountries: (g) => shop(g, (c) => {
    const all = c.countries.reduce((n, x) => ({ v: n.v + x.visitors, p: n.p + x.paid }), { v: 0, p: 0 });
    const rows = [...c.countries].sort((a, b) => b.visitors - a.visitors).slice(0, 25).filter((x) => x.paid * all.v < all.p * x.visitors * 0.5).slice(0, 8);
    return {
      table: rows.map((x) => [country(x.country), count(x.visitors), count(x.reached), count(x.paid), per1000(x.paid, x.visitors).toFixed(1)]),
      rowLines: rows.map((x) => `${count(x.paid)} buyers from ${count(x.visitors)} visitors, ${per1000(x.paid, x.visitors).toFixed(1)} per 1,000`),
      caption: join(`Among the 25 biggest, those that buy less than half as often as the site's ${per1000(all.p, all.v).toFixed(1)} per 1,000.`, cutNote(c)),
    };
  }),
  sources: (g) => shop(g, (c) => {
    const rows = c.buyers.sources.slice(0, 20);
    return {
      table: rows.map((s) => [s.source, count(s.n), share(s.n, c.buyers.known, 0), s.visitors === null ? DASH : count(s.visitors), sourceRate(s) ?? DASH]),
      rowLines: rows.map((s) => `${count(s.n)} buyers, ${share(s.n, c.buyers.known, 0)}${sourceRate(s) ? `, ${sourceRate(s)} per 1,000 visitors` : ""}`),
      caption: join("The first place each buyer came from. Someone who returned in a new month counts as new.", partly(c), cutNote(c)),
    };
  }),
  firstPages: (g) => shop(g, (c) => ({
    ranked: c.buyers.pages.slice(0, 10).map((p) => ({ label: PAGES[p.page] ?? p.page, value: p.n, text: count(p.n), sub: share(p.n, c.buyers.known, 0) })),
    caption: join("The page each buyer opened first.", partly(c)),
  })),
  speed: (g) => shop(g, (c) => ({
    ranked: c.buyers.speed.map((s) => ({ label: s.label, value: s.n, text: count(s.n), sub: share(s.n, c.buyers.known, 0) })),
    caption: join("How long each buyer took, from their first visit to paying.", partly(c)),
  })),
};

/* ------------------------------------------------------------- renewals */

const renewals: Record<string, Make> = {
  due: (g) => ({ value: cash(g)(g.renewals.due.money), sub: `from ${count(g.renewals.due.customers)} yearly customers over the next 12 months. People already leaving are not in it.` }),
  firstDue: ({ renewals: r }) => {
    const m = r.first ? r.months.find((x) => x.month === r.first!.slice(0, 7)) : undefined;
    return r.first ? { value: `${dayName(r.first)} ${r.first.slice(0, 4)}`, sub: m ? `${count(m.customers)} customers are due that month.` : "" } : { value: DASH, sub: "No yearly customer yet." };
  },
  leaving: (g) => ({ value: count(g.renewals.leaving), sub: `of ${count(g.renewals.customers)} yearly customers asked to stop: ${share(g.renewals.leaving, g.renewals.customers)}, or ${cash(g)(g.renewals.leavingMoney)} a year.` }),
  renewalMonths: (g) => ({
    unit: g.currency === "USD" ? "usd" : "count",
    daily: g.renewals.months.map((m) => ({ day: `${m.month}-01`, total: m.money, label: `${monthName(m.month)}: ${count(m.customers)} customers`, tick: MONTHS[+m.month.slice(5, 7) - 1] })),
    caption: "What comes in if everyone who has not asked to leave pays again.",
  }),
  forecast: (g) => ({
    ranked: [...g.renewals.forecast].reverse().map((f) => ({ label: `${f.stay} in 100 stay`, value: f.money, text: cash(g)(f.money), sub: `${count(f.customers)} customers` })),
    caption: g.renewals.tested.due >= 10
      ? `Three guesses. So far ${count(g.renewals.tested.stayed)} of ${count(g.renewals.tested.due)} customers who reached a renewal stayed.`
      : "Three guesses, not a prediction. Too few customers have reached a renewal to know the real share.",
  }),
  renewalTable: (g) => {
    const rows = g.renewals.months.filter((m) => m.customers || m.leaving);
    return {
      table: rows.map((m) => [monthName(m.month), count(m.customers), cash(g)(m.money), count(m.leaving), cash(g)(m.leavingMoney)]),
      rowLines: rows.map((m) => `${count(m.customers)} due, ${cash(g)(m.money)}. ${count(m.leaving)} leaving.`),
      caption: rows.length ? "Customers due are those who have not asked to leave." : "No yearly customer yet.",
    };
  },
  moneySplit: (g) => ({
    unit: g.currency === "USD" ? "usd" : "count", dailySplit: "By kind", dailyOpen: "split",
    daily: g.renewals.split.map((m) => ({
      day: `${m.month}-01`, total: m.once + m.first + m.renewal, label: monthName(m.month), tick: MONTHS[+m.month.slice(5, 7) - 1],
      parts: [{ label: "One-time", value: m.once }, { label: "First year of a plan", value: m.first }, { label: "Renewals", value: m.renewal }],
    })),
    caption: g.renewals.splitFrom ? `Stripe charges, held since ${dayName(g.renewals.splitFrom)} ${g.renewals.splitFrom.slice(0, 4)}. The first and last month are not whole.` : "No charge yet.",
  }),
  joined: (g) => {
    const rows = g.renewals.joined.filter((j) => j.joined >= 10);
    return {
      table: rows.map((j) => [monthName(j.month), count(j.joined), count(j.gone), count(j.leaving), share(j.gone + j.leaving, j.joined)]),
      rowLines: rows.map((j) => `${count(j.gone + j.leaving)} of ${count(j.joined)} stopped or leaving, ${share(j.gone + j.leaving, j.joined)}`),
      caption: "Yearly customers. Months with fewer than 10 are left out. Newer months have had less time to leave.",
    };
  },
};

/* ---------------------------------------------------------- next winner */

const products: Record<string, Make> = {
  products: (g) => {
    const rows = g.products.rows;
    const back = (p: (typeof rows)[number]) => (p.cameBack === null ? DASH : share(p.cameBack, p.tracked, 0));
    const n = (v: number | null) => (v === null ? DASH : count(v));
    return {
      rowHosts: rows.map((p) => p.host),
      table: rows.map((p) => [p.name, n(p.people), n(p.signups), n(p.installs), back(p), p.sales ? count(p.sales) : DASH, p.money ? cash(g)(p.money) : DASH, p.weakest ?? DASH]),
      rowLines: rows.map((p) => [
        p.people === null ? "" : `${count(p.people)} visits`, p.signups === null ? "" : `${count(p.signups)} sign-ups`, p.installs === null ? "" : `${count(p.installs)} installs`,
        p.cameBack === null ? "" : `${back(p)} came back`, p.money ? cash(g)(p.money) : "", p.weakest ? `weakest: ${p.weakest.toLowerCase()}` : "",
      ].filter(Boolean).join(" · ")),
      caption: join(
        "Visits leave out likely bots. Came back means a day or more after joining. Weakest is the step furthest below your other products.",
        g.products.spread ? "Google Play pays by month, so its part is spread over the days." : "",
        `Installs run to ${dayName(g.products.installsTo)}, the last day the stores reported.`),
    };
  },
  growing: (g) => {
    const rows = g.products.rows.flatMap((p): (RankedRow & { grow: number })[] => {
      const [now, was, what] = p.sales + p.salesBefore >= 30 ? [p.sales, p.salesBefore, "sales"]
        : p.signups !== null ? [p.signups, p.signupsBefore ?? 0, "sign-ups"] : [p.installs ?? 0, p.installsBefore ?? 0, "installs"];
      if (now < 20 || was < 5) return [];
      const grow = now / was - 1;
      return [{ grow, label: p.name, host: p.host, value: Math.max(0, grow), text: `${grow > 0 ? "+" : ""}${Math.round(grow * 100)}%`, sub: `${count(was)} to ${count(now)} ${what}` }];
    }).sort((a, b) => b.grow - a.grow);
    return {
      ranked: rows.slice(0, 10).map(({ grow: _grow, ...r }) => r),
      caption: `Against the ${g.days} days before. Products with fewer than 20 now or 5 before are left out.`,
    };
  },
  realVisits: (g) => {
    const rows = g.products.rows.filter((p) => p.visits !== null && p.likelyBots > 0).sort((a, b) => b.likelyBots - a.likelyBots).slice(0, 12);
    return {
      names: ["Likely people", "All visits"], log: true,
      dumbbell: rows.map((p) => ({ label: p.name, a: Math.max(1, p.people!), b: p.visits!, text: `${count(p.people!)} of ${count(p.visits!)}`, sub: `${share(p.likelyBots, p.visits!, 0)} likely bots` })),
      caption: rows.length ? "Takes off sudden bursts and screens only automatic browsers use. Steady bots stay in, so the real number can be lower." : "No sign of bots in this window.",
    };
  },
  mail: (g) => ({
    ranked: g.products.mail.filter((m) => m.lost).slice(0, 10).map((m) => ({ label: m.name, value: m.lost / m.sent, text: share(m.lost, m.sent, 0), sub: `${count(m.lost)} of ${count(m.sent)}` })),
    caption: g.products.mail.length ? "Bounced or blocked, of all emails sent. Above 5% mail services start to distrust the sender." : "No email was sent in this window.",
  }),
};

/* ---------------------------------------------------------- did it work */

const priceText = (g: GrowthBoards, s: GrowthSeason) =>
  s.prices.map((p) => `${p.low === p.high ? cash(g)(p.low, p.low % 1 ? 2 : 0) : `${cash(g)(p.low, 2)} to ${cash(g)(p.high, 2)}`}${p.kind === "first" ? " yearly" : " once"}`).join(", ");
const MEASURES: Record<string, string> = { sales: "Sales", "sign-ups": "Sign-ups", installs: "Installs" };
const moved = (c: GrowthChange) => (c.change === null ? DASH : `${c.change > 0 ? "+" : ""}${Math.round(c.change * 100)}%`);
const sideText = (c: GrowthChange, s: GrowthChange["before"]) =>
  c.measure === "sales" && s.visits ? `${per1000(s.events, s.visits).toFixed(1)} per 1,000 visits` : `${(s.events / (s.days || 1)).toFixed(1)} a day`;
/** "1 to 26 sign-ups", or for sales the rate, because visits move too. */
const fromTo = (c: GrowthChange) => (c.measure === "sales" && c.before.visits && c.after.visits
  ? `${per1000(c.before.events, c.before.visits).toFixed(1)} to ${per1000(c.after.events, c.after.visits).toFixed(1)} sales per 1,000`
  : `${count(c.before.events)} to ${count(c.after.events)} ${c.measure}`);
const verdictText = (c: GrowthChange) => (c.waiting ? "Too early" : !c.sure ? "Could be chance" : `${c.verdict === "better" ? "Better" : "Worse"}${c.mixed ? ", mixed" : ""}`);
const verdictTone = (c: GrowthChange): StatusTone | null => (c.waiting || !c.sure ? null : c.verdict === "better" ? "ok" : "bad");
const titled = (c: GrowthChange) => `${c.venture}: ${c.title.replace(/:.*/, "").toLowerCase()}`;

function best(g: GrowthBoards, verdict: "better" | "worse"): Built {
  const rows = g.changes.changes.filter((c) => c.sure && c.verdict === verdict && c.change !== null)
    .sort((a, b) => Math.abs(b.change!) - Math.abs(a.change!)).slice(0, 8);
  return {
    ranked: rows.map((c) => ({ label: titled(c), value: Math.abs(c.change!), text: moved(c), sub: `${dayName(c.from)} · ${fromTo(c)}${c.mixed ? " · mixed" : ""}` })),
    caption: rows.length
      ? `Last ${g.changes.lookBack} days. Only changes too big to be luck. ${rows.some((c) => c.mixed) ? "Mixed means a price and a release moved together." : ""}`.trim()
      : `Nothing in the last ${g.changes.lookBack} days was clear enough to call ${verdict}.`,
  };
}

const changes: Record<string, Make> = {
  timeline: (g) => ({
    unit: g.currency === "USD" ? "usd" : "count", dailySplit: "By product",
    daily: g.changes.daily.map((d) => ({
      day: d.day, total: d.total, parts: d.parts,
      marks: d.marks.map((m) => ({ kind: m.kind, label: `${m.venture}: ${m.title}` })),
    })),
    caption: "Stripe charges each day. A diamond is a price change, a dot is a release.",
  }),
  saleLift: (g) => {
    const card = g.changes.scorecards[0];
    const rows = (card?.rows ?? []).filter((r) => r.visits);
    const rate = (sale: boolean) => {
      const list = rows.filter((r) => r.sale === sale);
      const visits = list.reduce((n, r) => n + r.visits!, 0);
      return visits ? (list.reduce((n, r) => n + r.money, 0) / visits) * 1000 : null;
    };
    const on = rate(true);
    const off = rate(false);
    if (on === null || off === null || !off) return { value: DASH, sub: "There has not been both a sale and a full price to compare." };
    const change = Math.round((on / off - 1) * 100);
    return { value: `${change > 0 ? "+" : ""}${change}%`, sub: `money per visit on ${card!.venture}: ${cash(g)(on, 2)} per 1,000 visits on sale, ${cash(g)(off, 2)} at full price.` };
  },
  scorecard: (g) => {
    const rows = g.changes.scorecards.flatMap((s) => s.rows.map((r) => ({ ...r, venture: s.venture }))).slice(0, 20);
    const top = Math.max(...rows.map((r) => (r.visits ? r.money / r.visits : 0)));
    const many = g.changes.scorecards.length > 1;
    return {
      rowTones: rows.map((r) => (r.visits && r.money / r.visits === top ? "ok" as const : null)),
      table: rows.map((r) => [
        `${many ? `${r.venture}, ` : ""}${dayName(r.from)} to ${dayName(r.to)}${r.sale ? ", sale" : ""}`, priceText(g, r), count(r.days),
        r.visits ? per1000(r.sales, r.visits).toFixed(2) : DASH, r.visits ? cash(g)(per1000(r.money, r.visits), 2) : DASH, cash(g)(r.money / r.days),
      ]),
      rowLines: rows.map((r) => `${priceText(g, r)}. ${r.visits ? `${cash(g)(per1000(r.money, r.visits), 2)} per 1,000 visits, ` : ""}${cash(g)(r.money / r.days)} a day for ${count(r.days)} days.`),
      caption: rows.length ? "Found from what people paid. The green dot earned the most per visit." : "The price has not changed yet, or there are too few sales to see it.",
    };
  },
  wins: (g) => best(g, "better"),
  losses: (g) => best(g, "worse"),
  beforeAfter: (g) => {
    const rows = g.changes.changes.slice(0, 40);
    return {
      rowTones: rows.map(verdictTone),
      table: rows.map((c) => [`${c.venture}: ${c.title}`, dayName(c.from), MEASURES[c.measure] ?? c.measure, sideText(c, c.before), sideText(c, c.after), moved(c), verdictText(c)]),
      rowLines: rows.map((c) => `${dayName(c.from)} · ${c.measure} ${moved(c)} · ${verdictText(c).toLowerCase()}`),
      caption: rows.length
        ? `Last ${g.changes.lookBack} days. A product that ships more than once a week is compared week by week.`
        : "No release or price change with a full week on each side.",
    };
  },
};

export const GROWTH_BUILDERS: Record<string, (d: LiveInputs) => Built> = Object.fromEntries(
  Object.entries({ ...checkout, ...buyers, ...renewals, ...products, ...changes })
    .map(([id, make]) => [`growthboards.${id}`, ({ growthBoards: g }: LiveInputs): Built => {
      const built = g ? make(g) : null;
      /* A live table brings its own headings: the catalogue's are example data. */
      return built?.table ? { ...built, headers: GROWTH_WIDGETS[`growthboards.${id}`]!.headers } : built;
    }]),
);
