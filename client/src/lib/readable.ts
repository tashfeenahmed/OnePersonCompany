import { money } from "./format.ts";

/**
 * THE SERVER'S NOTES, FOR A READER. A note is written for whoever reads the
 * document, so it names fields, tables and sums; a person reading the page has
 * no `revenue.unallocated` to look at. The known names become words, and any
 * other keeps its name and loses its backticks.
 */
const WORDS: Record<string, string> = {
  "revenue.unallocated": "the revenue with no venture",
  "revenue.total": "the total revenue",
  stripeSettled: "The settled Stripe figure",
  margin: "the margin",
  disputeCases: "the count of dispute cases",
  declined: "declined",
  blocked: "blocked",
  total: "total",
  rowsHeld: "the rows held here",
  active: "the active count",
  exact: "the time shown",
  "totals.window": "the amount that left",
  "totals.perMonth": "the amount per month",
  "totals.combined": "one combined total",
};

const SOURCES: [RegExp, string][] = [
  [/\bSUM\((\w+)\)/g, "the sum of $1"],
  [/\bdispute_fees\b/g, "dispute fees"],
  [/\bstripe_charge_days\b/g, "Stripe's daily charges"],
  [/\bstripe_ledger_days\b/g, "Stripe's daily ledger"],
  [/\bstripe_disputes\b/g, "Stripe's disputes"],
  [/\bstripe_subscriptions\b/g, "Stripe's subscriptions"],
  [/\bopenNow\b/g, "The open count"],
  [/\bnew7d\b/g, "New in 7 days"],
  [/\bnew30d\b/g, "new in 30 days"],
  [/\btotalUsers\b/g, "the total"],
  [/\blastSeenAt\b/g, "a last-seen date"],
  [/\bcreatedAt\b/g, "the date joined"],
  [/\bon \/api\/costs\b/g, "on the Costs dashboard"],
];

/** Short names the server writes in small letters. */
const INITIALS = /^(aso|seo|serp|ugc|ux|ai|llm)\b/;

/**
 * ONE LINE OF THE ACTIVITY FEED. The server starts a line with the field it
 * came from, so the first letter is raised, short names are written the way
 * people write them, and an amount reads the way it does on every other page.
 * A line that starts with an address keeps it: "site.example", not "Site.example".
 */
export function eventTitle(line: string): string {
  const out = line.replace(/\b(\d[\d,]*\.\d{2}) ([A-Z]{3})\b/g, (_, n: string, code: string) => money(Number(n.replace(/,/g, "")), code));
  if (INITIALS.test(out)) return out.replace(INITIALS, (w) => w.toUpperCase());
  return /^[\w-]+\.\w/.test(out) ? out : out.replace(/^[a-z]/, (c) => c.toUpperCase());
}

export function readable(note: string): string {
  let out = note.replace(/`([^`]+)`/g, (_, name: string) => WORDS[name] ?? name);
  for (const [from, to] of SOURCES) out = out.replace(from, to);
  /* A name that became a word can now start a sentence. An address keeps its
     small letter, and "e.g." does not end one. */
  return out.replace(/(^|(?<!\b(?:e\.g|i\.e|etc|vs))[.!?] )([a-z])(?![\w-]*\.\w)/g, (_, before: string, c: string) => before + c.toUpperCase());
}
