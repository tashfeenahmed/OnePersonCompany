/**
 * THE BUILDERS OF THE FIVE GROWTH BOARDS.
 *
 * Each takes the one document and says what a card draws. A rate is always
 * printed with the counts behind it, and a card with too few people to read
 * says so instead of drawing a percentage of nine.
 */
import type { Widget } from "@/data/widgets";
import type { Grade, PictureTone, StoryBar, StoryLevel, StoryRow } from "@/data/pictures";
import type { GrowthBoards, GrowthChange, GrowthCheckout, GrowthSeason, GrowthStretch, GrowthTrack } from "@/lib/api/growthboards";
import type { LiveInputs } from "./liveWidgets.ts";
import { DASH, count, money, pct } from "./format.ts";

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
/** Shares as whole dots that add up to `of`, and never none for somebody. */
function dots(parts: number[], of: number): number[] {
  const total = parts.reduce((n, p) => n + p, 0);
  if (!total) return parts.map(() => 0);
  const out = parts.map((p) => (p > 0 ? Math.max(1, Math.round((p / total) * of)) : 0));
  const big = out.indexOf(Math.max(...out));
  out[big]! += of - out.reduce((n, d) => n + d, 0);
  return out;
}
/** "15 in 100", or "4.5 in 100" where a whole number would hide a third of it. */
const inHundred = (n: number, of: number) => { const v = of > 0 ? (n / of) * 100 : 0; return `${v >= 10 || v === 0 ? Math.round(v) : Math.round(v * 10) / 10} in 100`; };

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
    const list = [...(c.visitors !== null ? [{ label: "Only looked", people: c.visitors }] : []), ...c.steps];
    const stopped = list.map((s, i) => Math.max(0, s.people - (list[i + 1]?.people ?? 0)));
    const n = dots(stopped, 1000);
    const last = list.length - 1;
    return {
      crowd: list.map((s, i) => ({
        label: i === last ? s.label : i === 0 && c.visitors !== null ? s.label : `${s.label}, then left`, n: n[i]!, text: `${count(stopped[i]!)} people.`,
        tone: i === last ? "won" as const : i === last - 1 ? "lost" as const : i === 0 ? "grey" as const : "dark" as const,
        ...(i === last - 1 ? { note: "The ones to win back." } : {}),
      })),
      caption: join(
        `${c.venture}, counted by ${c.countedBy}. ${c.visitors === null ? "Each dot is one in a thousand of those who pressed something." : ""}`.trim(),
        c.stepsFrom === "names" ? "The steps were recognised by their names." : "",
        `Stripe counted ${count(c.sales.count)} sales in the same days.`, held(c)),
    };
  }),
  payTrend: (g) => shop(g, (c) => {
    const days = c.daily.map((d) => ({ ...d, sale: false }));
    const prices = (g.changes.tracks.find((k) => k.venture === c.venture)?.stretches ?? []).filter((s) => s.lane === "price" && s.to >= c.window.from && s.from <= c.window.to);
    const level = (from: string, to: string, tone?: PictureTone): StoryLevel | null => {
      const mine = days.filter((d) => d.day >= from && d.day <= to);
      const reached = mine.reduce((n, d) => n + d.reached, 0);
      const paid = mine.reduce((n, d) => n + d.paid, 0);
      return reached ? { from: mine[0]!.day, to: mine.at(-1)!.day, value: paid / reached, text: share(paid, reached), ...(tone ? { tone } : {}) } : null;
    };
    const levels = prices.length ? prices.map((s) => level(s.from, s.to, s.sale ? "sale" : "flat")) : [level(c.window.from, c.window.to)];
    const on = new Set(prices.filter((s) => s.sale).flatMap((s) => days.filter((d) => d.day >= s.from && d.day <= s.to).map((d) => d.day)));
    return {
      story: [{
        name: c.venture, measure: "Share of people at the payment page who paid",
        days: days.map((d) => ({ day: d.day, value: d.reached >= 20 ? d.paid / d.reached : null, text: share(d.paid, d.reached), more: `, ${count(d.paid)} of ${count(d.reached)}`, tone: on.has(d.day) ? "sale" as const : "flat" as const })),
        levels: levels.filter((l) => l !== null),
        note: "Of the people who reached the payment page each day, the share who paid. The lines are averages.",
        lanes: prices.length ? [{
          label: "Price",
          bars: prices.map((s) => ({ from: s.from > c.window.from ? s.from : c.window.from, to: s.to < c.window.to ? s.to : c.window.to, label: s.label, tone: s.sale ? "sale" as const : "flat" as const, title: "", note: "", verdict: "" })),
        }] : [],
      }],
      caption: held(c) || undefined,
    };
  }),
  devices: (g) => shop(g, (c) => {
    const rows = c.devices.filter((d) => d.reached >= 50 && d.device in DEVICES).sort((a, b) => a.paid / a.reached - b.paid / b.reached);
    const phone = c.devices.find((d) => d.device === "mobile");
    const pcs = c.devices.filter((d) => d.device === "laptop" || d.device === "desktop");
    const reached = pcs.reduce((n, d) => n + d.reached, 0);
    const paid = pcs.reduce((n, d) => n + d.paid, 0);
    const gap = phone && phone.reached >= 50 && reached >= 50 && c.sales.average !== null
      ? Math.round(phone.reached * (paid / reached - phone.paid / phone.reached)) : 0;
    return {
      waffle: rows.map((d) => ({
        label: DEVICES[d.device]!, icon: d.device === "mobile" ? "phone" as const : d.device as "tablet" | "laptop" | "desktop",
        hit: Math.round((d.paid / d.reached) * 100), value: inHundred(d.paid, d.reached), note: `${count(d.paid)} of ${count(d.reached)} paid`,
      })),
      caption: gap > 0 ? `If phones paid like computers, that is ${count(gap)} more sales, about ${cash(g)(gap * c.sales.average!)}.` : undefined,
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
    waffle: c.plans.filter((p) => p.checkouts >= 50).slice(0, 4).map((p) => ({
      label: word(p.plan), hit: Math.round((p.paid / p.checkouts) * 100), value: inHundred(p.paid, p.checkouts),
      note: `${count(p.paid)} of ${count(p.checkouts)} paid${p.average === null ? "" : `. 100 checkouts bring ${cash(g)((p.paid / p.checkouts) * p.average * 100)}`}`,
    })),
    caption: c.plans.length ? join("Someone who tried twice is counted twice.", cutNote(c).replace("Visitors are", "This is")) : "The checkout events carry no plan, so the plans cannot be told apart.",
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
/** A share as "31", and never "0" for somebody who did come. */
const ofHundred = (v: number) => (v >= 0.095 ? String(Math.round(v * 100)) : v >= 0.0005 ? (v * 100).toFixed(1) : v > 0 ? "under 0.1" : "0");
/** The biggest on either side, so neither a crowd that does not pay nor a small
 *  group that does is left out. */
function versus(rows: { label: string; flag?: string; icon?: string | null; a: number; b: number }[]) {
  const top = (k: "a" | "b", n: number) => [...rows].sort((x, y) => y[k] - x[k]).slice(0, n);
  return [...new Set([...top("a", 8), ...top("b", 8)])].sort((x, y) => y.a - x.a).map((r) => ({ ...r, aText: ofHundred(r.a), bText: ofHundred(r.b) }));
}
const ICONS: Record<string, string> = {
  "Direct or unknown": "direct", Google: "google", GitHub: "github", Bing: "microsoftbing", DuckDuckGo: "duckduckgo", Brave: "brave", YouTube: "youtube", Reddit: "reddit", "AI chats": "chat",
};
const SIDES: [string, string] = ["Of 100 visitors", "Of 100 buyers"];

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
  countryShare: (g) => shop(g, (c) => {
    const all = c.countries.reduce((n, x) => ({ v: n.v + x.visitors, p: n.p + x.paid }), { v: 0, p: 0 });
    return {
      names: SIDES,
      versus: versus(c.countries.map((x) => { const [flag, ...name] = country(x.country).split(" "); return { label: name.join(" ") || flag!, ...(name.length ? { flag: flag! } : {}), a: x.visitors / (all.v || 1), b: x.paid / (all.p || 1) }; })),
      caption: join("A long grey bar with a short green one is a crowd that looks and does not buy.", cutNote(c)),
    };
  }),
  sources: (g) => shop(g, (c) => ({
    names: SIDES,
    versus: c.visitors ? versus(c.buyers.sources.filter((s) => s.visitors !== null).map((s) => ({
      label: s.source.replace(/^Tagged link: (.*)$/, "$1 link").replace("Direct or unknown", "Direct").replace(/^[a-z]/, (l) => l.toUpperCase()),
      icon: ICONS[s.source] ?? (s.source.startsWith("Tagged link") ? "link" : null), a: s.visitors! / c.visitors!, b: s.n / (c.buyers.known || 1),
    }))) : [],
    caption: join("The first place each person came from. Direct means no site sent them.", partly(c), cutNote(c)),
  })),
  countries: (g) => shop(g, (c) => ({
    ranked: c.countries.filter((x) => x.visitors >= MIN_VISITORS && x.paid >= 5)
      .sort((a, b) => b.paid / b.visitors - a.paid / a.visitors).slice(0, 8)
      .map((x) => ({ label: country(x.country), value: per1000(x.paid, x.visitors), text: per1000(x.paid, x.visitors).toFixed(1), sub: `${count(x.paid)} of ${count(x.visitors)}` })),
    caption: join(`Countries with ${count(MIN_VISITORS)} visitors and 5 buyers or more.`, cutNote(c)),
  })),
  firstPages: (g) => shop(g, (c) => ({
    ranked: c.buyers.pages.slice(0, 6).map((p) => ({ label: PAGES[p.page] ?? p.page, value: p.n, text: count(p.n), sub: share(p.n, c.buyers.known, 0) })),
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
    unit: g.currency === "USD" ? "usd" : "count", dailySplit: "Staying and leaving", dailyOpen: "split",
    daily: g.renewals.months.filter((m, i, all) => m.customers + m.leaving > 0 || all.slice(0, i).some((x) => x.customers)).map((m) => ({
      day: `${m.month}-01`, total: m.money + m.leavingMoney, text: cash(g)(m.money),
      label: `${monthName(m.month)}: ${count(m.customers)} due, ${count(m.leaving)} leaving`, tick: MONTHS[+m.month.slice(5, 7) - 1],
      parts: [{ label: "Due to pay again", value: m.money }, { label: "Already leaving", value: m.leavingMoney, tone: "bad" as const }],
    })),
    caption: g.renewals.customers ? "Yearly customers, by the month their year ends. The figure on each bar is its green part: those who have not asked to leave." : "No yearly customer yet.",
  }),
  forecast: (g) => ({
    ranked: [...g.renewals.forecast].reverse().map((f) => ({ label: `${f.stay} in 100 stay`, value: f.money, text: cash(g)(f.money), sub: `${count(f.customers)} customers` })),
    caption: g.renewals.tested.due >= 10
      ? `Three guesses. So far ${count(g.renewals.tested.stayed)} of ${count(g.renewals.tested.due)} customers who reached a renewal stayed.`
      : "Three guesses, not a prediction. Too few customers have reached a renewal to know the real share.",
  }),
  moneySplit: (g) => ({
    unit: g.currency === "USD" ? "usd" : "count", dailySplit: "By kind", dailyOpen: "split",
    daily: g.renewals.split.map((m) => ({
      day: `${m.month}-01`, total: m.once + m.first + m.renewal, text: cash(g)(m.once + m.first + m.renewal), label: monthName(m.month), tick: MONTHS[+m.month.slice(5, 7) - 1],
      parts: [{ label: "One-time", value: m.once }, { label: "First year of a plan", value: m.first }, { label: "Renewals", value: m.renewal }],
    })),
    caption: g.renewals.splitFrom ? `Stripe charges, held since ${dayName(g.renewals.splitFrom)} ${g.renewals.splitFrom.slice(0, 4)}. The first and last month are not whole.` : "No charge yet.",
  }),
  joined: (g) => ({
    ranked: g.renewals.joined.filter((j) => j.joined >= 10).map((j) => ({
      label: monthName(j.month), value: (j.gone + j.leaving) / j.joined, text: inHundred(j.gone + j.leaving, j.joined), sub: `${count(j.gone + j.leaving)} of ${count(j.joined)}`, tone: "bad" as const,
    })),
    caption: "Yearly customers who stopped or asked to. Newer months have had less time to leave.",
  }),
};

/* ---------------------------------------------------------- next winner */

/** The steps the server grades, by its own names. */
const STEPS: { label: string; head: string; text: (rate: number, cash: (n: number, digits?: number) => string) => string }[] = [
  { label: "Visit to sign-up", head: "Join", text: (r) => pct(r, { digits: r < 0.1 ? 1 : 0 }) },
  { label: "Coming back", head: "Come back", text: (r) => pct(r, { digits: 0 }) },
  { label: "Paying", head: "Pay, per 100", text: (r, money) => money(r * 100, r < 0.1 ? 2 : 0) },
];
/** Ten bars for a window, whatever its length: a day is noise at this size. */
function bunch(points: number[], into = 10): number[] {
  const size = points.length / into;
  return size <= 1 ? points : Array.from({ length: into }, (_, i) => points.slice(Math.round(i * size), Math.round((i + 1) * size)).reduce((n, v) => n + v, 0));
}
/** "+57%" up to double, and "2.7 times" from there, which is easier to picture. */
const timesText = (times: number) => (times >= 2 ? `${times >= 10 ? Math.round(times) : Math.round(times * 10) / 10} times` : `${times > 1 ? "+" : ""}${Math.round((times - 1) * 100)}%`);

/** Where mail services start to act against a sender. */
const LOST = 0.05;

const products: Record<string, Make> = {
  products: (g) => {
    const rows = g.products.rows.filter((p) => p.steps.length);
    const grade = (against: number | null): Grade | null => (against === null ? null : against >= 1.5 ? "strong" : against <= 0.67 ? "weak" : "usual");
    return {
      gradeHeads: ["Visits", STEPS.map((s) => s.head), "Money"],
      grades: rows.map((p) => {
        const cells = STEPS.map((s) => { const x = p.steps.find((y) => y.label === s.label); return { text: x ? s.text(x.rate, cash(g)) : DASH, grade: x ? grade(x.against) : null, against: x?.against ?? null }; });
        const weak = cells.flatMap((c, i) => (c.grade === "weak" ? [{ i, against: c.against! }] : [])).sort((a, b) => a.against - b.against)[0];
        return { name: p.name, host: p.host, lead: p.people === null ? DASH : count(p.people), cells: cells.map(({ text, grade: of }) => ({ text, grade: of })), end: p.money ? cash(g)(p.money) : DASH, worst: weak?.i ?? null };
      }),
      caption: join(
        "Each step against the middle of your apps. Join: visitors who sign up. Come back: a day or more after joining. Pay per 100: the money from every 100 sign-ups or installs. A dash has too few people to say.",
        g.products.spread ? "Google Play pays by month, so its part is spread over the days." : ""),
    };
  },
  growing: (g) => ({
    trends: g.products.rows.flatMap((p) => {
      if (!p.trend) return [];
      const half = p.trend.points.length / 2;
      const was = p.trend.points.slice(0, half);
      const now = p.trend.points.slice(half);
      const [a, b] = [was, now].map((l) => l.reduce((n, v) => n + v, 0)) as [number, number];
      if (b < 20 && a < 20 || a < 5) return [];
      const times = b / a;
      return [{ times, name: p.name, host: p.host, before: bunch(was), now: bunch(now), value: count(b), note: `${p.trend.measure}, was ${count(a)}`, move: timesText(times), tone: times >= 1.1 ? "good" as const : times <= 0.9 ? "bad" as const : "flat" as const }];
    }).sort((a, b) => b.times - a.times).map(({ times: _times, ...t }) => t),
    caption: `Grey is the ${g.days} days before, colour is the last ${g.days} days. Each app has its own scale. Installs run to ${dayName(g.products.installsTo)}, the last day the stores reported.`,
  }),
  realVisits: (g) => {
    const rows = g.products.rows.filter((p) => p.visits !== null && p.likelyBots > 0).sort((a, b) => b.likelyBots - a.likelyBots).slice(0, 12);
    return {
      names: ["Likely people", "All visits"], log: true,
      dumbbell: rows.map((p) => ({ label: p.name, host: p.host, a: Math.max(1, p.people!), b: p.visits!, text: `${count(p.people!)} of ${count(p.visits!)}`, sub: `${share(p.likelyBots, p.visits!, 0)} likely bots` })),
      caption: rows.length ? "Takes off sudden bursts and screens only automatic browsers use. Steady bots stay in, so the real number can be lower." : "No sign of bots in this window.",
    };
  },
  mail: (g) => ({
    ranked: g.products.mail.filter((m) => m.lost).slice(0, 10).map((m) => ({ label: m.name, host: m.domain, ...(m.lost / m.sent > LOST ? { tone: "bad" as const } : {}), value: m.lost / m.sent, text: share(m.lost, m.sent, 0), sub: `${count(m.lost)} of ${count(m.sent)}` })),
    rankedLimit: LOST,
    caption: g.products.mail.length ? "Bounced or blocked, of all emails sent. The line is 5%: past it, mail services start to distrust the sender." : "No email was sent in this window.",
  }),
};

/* ---------------------------------------------------------- did it work */

const priceText = (g: GrowthBoards, s: GrowthSeason) =>
  s.prices.map((p) => `${cash(g)(p.low, p.low % 1 ? 2 : 0)}${p.kind === "first" ? " yearly" : " once"}`).join(", ");
const toneOf = (c: GrowthChange | null): PictureTone => (!c || c.waiting ? "wait" : !c.sure ? "flat" : c.verdict === "better" ? "good" : "bad");
const moved = (c: GrowthChange) => (c.change === null ? "" : `${c.change > 0 ? "+" : ""}${Math.round(c.change * 100)}%`);
/** A side as one level: sales in every 1,000 visits, or so many a day. */
const levelOf = (c: GrowthChange, s: GrowthChange["before"]) => (c.measure === "sales" && c.before.visits && c.after.visits ? per1000(s.events, s.visits) : s.events / (s.days || 1));
const levelText = (v: number) => (v >= 10 ? count(Math.round(v)) : String(Math.round(v * 10) / 10));
const PER: Record<GrowthChange["measure"], string> = { sales: "Sales in every 1,000 visits", "sign-ups": "Sign-ups a day", installs: "Installs a day" };
const dayAfter = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

function bar(s: GrowthStretch, k: GrowthTrack): StoryBar {
  const c = s.change;
  const weekly = s.lane === "release" && !!c && c.from !== c.to;
  const label = s.lane === "price" ? s.label : weekly ? `${s.label} update${s.label === "1" ? "" : "s"}` : s.label;
  const title = weekly ? `${label} in the week from ${dayName(s.from)}:` : `${label}, ${dayName(s.from)}:`;
  const tone = toneOf(c);
  if (!c) return { from: s.from, to: s.to, label, tone, title, note: s.from === k.days[0]?.day ? "already running when these days start." : "there is no full week on each side to compare.", verdict: "" };
  const before = levelOf(c, c.before);
  const after = levelOf(c, c.after);
  const unit = c.measure === "sales" ? "sales in every 1,000 visits" : `${c.measure} a day`;
  /* The server compares from the day after a release, and from the day itself
     for a price and for a week of releases. */
  const start = c.kind === "release" && !weekly ? dayAfter(c.from, 1) : c.from;
  return {
    from: s.from, to: s.to, label, tone, title, ...(weekly ? { minor: true as const } : {}), ...(moved(c) ? { move: moved(c) } : {}),
    note: `${levelText(before)} ${unit} before, ${levelText(after)} after.`,
    verdict: [
      c.waiting ? `Too early to say: ${c.after.days} days so far.` : !c.sure ? "No clear change: this could be luck." : `${c.verdict === "better" ? "Helped" : "Hurt"}: ${moved(c)}.`,
      c.sure && c.mixed ? (c.kind === "price" ? "An update came out in the same days." : "The price changed in the same days.") : "",
    ].filter(Boolean).join(" "),
    before: { from: dayAfter(c.from, -7), to: dayAfter(c.from, -1), value: before, text: levelText(before) },
    after: { from: start, to: dayAfter(start, Math.max(0, c.after.days - 1)), value: after, text: levelText(after) },
  };
}

const changes: Record<string, Make> = {
  story: (g) => ({
    story: g.changes.tracks.map((k): StoryRow => {
      const perVisit = k.measure === "sales" && k.days.some((d) => d.visits);
      const lane = (id: GrowthStretch["lane"], label: string) => ({ label, bars: k.stretches.filter((s) => s.lane === id).map((s) => bar(s, k)) });
      return {
        name: k.venture, host: k.host, measure: perVisit || k.measure !== "sales" ? PER[k.measure] : "Sales a day",
        days: k.days.map((d) => {
          const value = perVisit ? (d.visits ? per1000(d.n, d.visits) : null) : d.n;
          return { day: d.day, value, text: value === null ? "not read yet" : perVisit ? levelText(value) : count(d.n), ...(value === null ? {} : { more: perVisit ? ` per 1,000, ${count(d.n)} sales` : ` ${k.measure}` }) };
        }),
        lanes: [lane("price", "Price"), lane("release", "Updates")].filter((l) => l.bars.length),
      };
    }),
    caption: g.changes.tracks.length
      ? "Last 90 days. Pick a bar: the dark days are the week before it, the coloured days are the week after. Green and orange are only for changes too big to be luck."
      : "No release or price change with a full week on each side.",
  }),
  swing: (g) => {
    /* A release beside a price change is left out: the price is the likelier cause. */
    const clear = g.changes.changes.filter((c) => c.sure && c.change !== null && !(c.mixed && c.kind === "release")).sort((a, b) => b.change! - a.change!);
    const rows = clear.length > 16 ? [...clear.slice(0, 8), ...clear.slice(-8)] : clear;
    const host = new Map(g.changes.tracks.map((k) => [k.venture, k.host]));
    return {
      swing: rows.map((c) => ({
        name: c.venture, host: host.get(c.venture) ?? null, times: 1 + c.change!, text: c.change! >= 1 ? timesText(1 + c.change!) : moved(c),
        label: c.kind === "price" ? c.title.replace(/:.*/, "") : c.title.replace(/^(App|Release) /, "").replace(/ releases? in the week/, (m) => (m.includes("releases") ? " updates" : " update")),
        note: `${dayName(c.from)}: ${levelText(levelOf(c, c.before))} to ${levelText(levelOf(c, c.after))} ${c.measure === "sales" ? "per 1,000" : "a day"}`,
      })),
      caption: rows.length ? `Last 90 days${clear.length > rows.length ? ", the 8 biggest each way" : ""}. The week after each change against the week before. Only changes too big to be luck, and no update from a week when the price changed too. Bars stop at 4 times.` : "Nothing in the last 90 days was clear enough to call.",
    };
  },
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
    const many = g.changes.scorecards.length > 1;
    const rows = g.changes.scorecards.flatMap((s) => s.rows.map((r) => ({ ...r, venture: s.venture }))).filter((r) => r.visits).slice(0, 12);
    return {
      ranked: rows.map((r) => ({
        label: `${many ? `${r.venture}, ` : ""}${dayName(r.from)} to ${dayName(r.to)}`, value: per1000(r.money, r.visits!), text: `${cash(g)(per1000(r.money, r.visits!))}${r.sale ? " on sale" : ""}`,
        sub: priceText(g, r), tone: r.sale ? "sale" as const : "flat" as const,
      })),
      caption: rows.length ? "Blue is a sale, grey is the full price. Found from what people paid." : "The price has not changed yet, or there are too few sales to see it.",
    };
  },
};

export const GROWTH_BUILDERS: Record<string, (d: LiveInputs) => Built> = Object.fromEntries(
  Object.entries({ ...checkout, ...buyers, ...renewals, ...products, ...changes })
    .map(([id, make]) => [`growthboards.${id}`, ({ growthBoards: g }: LiveInputs): Built => (g ? make(g) : null)]),
);
