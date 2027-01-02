/**
 * WHICH EVENTS ARE THE STEPS TO A SALE.
 *
 * The owner's own list wins: `checkout` on the Web analytics integration, one
 * line per business, in order, the last one being the paid step. Without it
 * the steps are recognised by name, which works for the usual wording
 * (`upgrade-clicked`, `checkout-started`, `purchase-confirmed`) and is only
 * ever a guess, so the document says which of the two it used.
 */
import { configValue } from "../../db.ts";
import { PLUGIN as WEB, parseVentureLists } from "../webanalytics/settings.ts";

export type Step = { event: string; label: string };
export type EventCount = { event: string; people: number };

const LOOK = /(upgrade|premium|pricing|plan|paywall|buy|subscribe).*(click|tap|press|select)|(click|tap).*(upgrade|buy|subscribe)/i;
const CHECKOUT = /(checkout|purchase|payment|paywall).*(redirect|start|open|begin|began|request|tap)/i;
const PAID = /(purchase|payment|order|checkout).*(confirm|complet|succe|paid|done)/i;
/** Sent by a server rather than by a browser on some sites, so it has no
 *  country or device of the buyer. A page the buyer saw is preferred. */
const SEEN_BY_BUYER = /view|confirm|page|thank/i;

/** "checkout-started" as words. */
export const wordsOf = (event: string): string => {
  const text = event.replace(/[-_.]+/g, " ").trim();
  return text ? text[0]!.toUpperCase() + text.slice(1) : event;
};

const labelFor = (event: string, at: number, of: number): string => {
  if (at === of - 1) return "Paid";
  if (/redirect|payment/i.test(event)) return "Reached payment";
  if (CHECKOUT.test(event)) return "Started checkout";
  if (LOOK.test(event)) return "Pressed upgrade";
  return wordsOf(event);
};

const label = (events: string[]): Step[] => {
  const seen = new Set<string>();
  return events.map((event, i) => {
    const name = labelFor(event, i, events.length);
    const unique = seen.has(name) ? wordsOf(event) : name;
    seen.add(unique);
    return { event, label: unique };
  });
};

/** The owner's list for one business, or null. */
export function namedSteps(slug: string, raw = configValue(WEB, "checkout")): Step[] | null {
  const events = parseVentureLists(raw).get(slug.toLowerCase());
  return events && events.length >= 2 ? label([...new Set(events)]) : null;
}

/** The steps by name, from what the site sent. Null without a paid step. */
export function guessSteps(events: EventCount[]): Step[] | null {
  const best = (test: (e: EventCount) => boolean, most = Infinity): EventCount | null =>
    events
      .filter((e) => e.people > 0 && e.people <= most && test(e))
      .sort((a, b) => b.people - a.people)[0] ?? null;
  const paid = best((e) => PAID.test(e.event) && SEEN_BY_BUYER.test(e.event)) ?? best((e) => PAID.test(e.event));
  if (!paid) return null;
  const others = (re: RegExp) => (e: EventCount) => re.test(e.event) && !PAID.test(e.event) && e.people >= paid.people;
  const checkout = best(others(CHECKOUT));
  if (!checkout) return null;
  const look = best((e) => others(LOOK)(e) && e.people >= checkout.people && e.event !== checkout.event);
  return label([look?.event, checkout.event, paid.event].filter((e): e is string => !!e));
}

/* -------------------------------------------------------- where they came from */

const AI = /(^|\.)(chatgpt\.com|openai\.com|claude\.ai|perplexity\.ai|gemini\.google\.com|copilot\.microsoft\.com|deepseek\.com|grok\.com|doubao\.com|kimi\.(com|ai)|poe\.com|mistral\.ai)$/i;
const NAMED: [RegExp, string][] = [
  [/(^|\.)google\.[a-z.]+$/i, "Google"],
  [/(^|\.)github\.(com|io)$/i, "GitHub"],
  [/(^|\.)(youtube\.com|youtu\.be)$/i, "YouTube"],
  [/(^|\.)bing\.com$/i, "Bing"],
  [/(^|\.)brave\.com$/i, "Brave"],
  [/(^|\.)duckduckgo\.com$/i, "DuckDuckGo"],
  [/(^|\.)yahoo\.[a-z.]+$/i, "Yahoo"],
  [/(^|\.)reddit\.com$/i, "Reddit"],
  [/(^|\.)(t\.co|x\.com|twitter\.com)$/i, "X"],
  [/(^|\.)yandex\.[a-z.]+$/i, "Yandex"],
  [/(^|\.)baidu\.com$/i, "Baidu"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/i, "LinkedIn"],
  [/(^|\.)(facebook|instagram|threads)\.(com|net)$/i, "Meta"],
];
/** A payment page is where a buyer came BACK from, never where they came from. */
const PAYMENT = /(^|\.)(stripe\.com|paypal\.com|paddle\.com|lemonsqueezy\.com|polar\.sh|link\.com)$/i;
export const DIRECT = "Direct or unknown";
/** The `utm_source` of a link as a source: a known site by its name or its
 *  address, null for the site's own, and otherwise the tag as it was written. */
export function sourceOfTag(tag: string | null | undefined, own: string | null): string | null {
  const t = (tag ?? "").trim().toLowerCase().slice(0, 40);
  if (!t) return null;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(t)) return sourceOfHost(t, own);
  if (/^(chatgpt|openai|claude|perplexity|gemini|copilot|deepseek|grok)$/.test(t)) return "AI chats";
  return NAMED.find(([, name]) => name.toLowerCase() === t)?.[1] ?? `Tagged link: ${t}`;
}

const bare = (host: string) => host.trim().toLowerCase().replace(/^www\./, "");

/** A referring website as a source, or null when it is the site itself or a
 *  payment page. */
export function sourceOfHost(host: string | null | undefined, own: string | null): string | null {
  const h = bare(host ?? "");
  if (!h || PAYMENT.test(h)) return null;
  const mine = bare(own ?? "");
  if (mine && (h === mine || h.endsWith(`.${mine}`))) return null;
  if (AI.test(h)) return "AI chats";
  return NAMED.find(([re]) => re.test(h))?.[1] ?? h;
}

/** A source an analytics tool has already named: "Google", "chatgpt.com" or a
 *  whole address. */
export function sourceOfName(name: string, own: string | null): string | null {
  const host = /^https?:\/\//i.test(name) ? name.replace(/^https?:\/\//i, "").split("/")[0]! : name;
  return sourceOfTag(host, own)?.replace(/^Tagged link: .*/, host) ?? null;
}

export type Visit = { at: number; event: string | null; path: string | null; query: string | null; referrer: string | null };

/** One buyer's visits, read for how they arrived and how long they took. */
export function arrivalOf(visits: Visit[], paidEvent: string, own: string | null) {
  const list = [...visits].sort((a, b) => a.at - b.at);
  const first = list[0];
  const paid = list.find((v) => v.event === paidEvent);
  if (!first || !paid) return null;
  /* Nothing before the receipt itself: they paid in another browser or on
     another network, so how they arrived is not known. "Zero minutes, first
     page /success" would be an answer, and a wrong one. */
  if (paid.at - first.at < 60_000 && pathOf(first.path) === pathOf(paid.path)) return null;
  const before = list.filter((v) => v.at <= paid.at);
  const from = before.map((v) => sourceOfHost(v.referrer, own)).find((s) => s !== null);
  const tag = sourceOfTag(new URLSearchParams(first.query ?? "").get("utm_source"), own);
  return {
    minutes: Math.round(((paid.at - first.at) / 60_000) * 10) / 10,
    firstPath: pathOf(first.path),
    source: from ?? tag ?? DIRECT,
  };
}

/** A page address with the long random parts taken out, so one page is one row. */
export const pathOf = (path: string | null): string =>
  ((path ?? "/").split("?")[0] || "/").replace(/[A-Za-z0-9_-]{20,}/g, "*").slice(0, 80);
