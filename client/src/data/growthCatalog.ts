import type { DashboardPreset, Widget } from "./widgets.ts";

/** The widgets of the five growth boards. Their builders are in
 *  lib/growthWidgets, and all of them read one document. */
const w = (name: string, kind: Widget["kind"], rest: Partial<Widget> = {}): Widget => ({
  src: "growthboards", name, kind, window: "selected", live: { growthBoards: true }, ...rest,
});

export const GROWTH_WIDGETS: Record<string, Widget> = {
  /* Checkout */
  "growthboards.payRate": w("Pay rate", "metric"),
  "growthboards.onePoint": w("One more in 100 is worth", "metric"),
  "growthboards.sales": w("Sales", "metric"),
  "growthboards.steps": w("From visit to paid", "funnel"),
  "growthboards.payTrend": w("Pay rate by day", "chart"),
  "growthboards.devices": w("Phone against computer", "ranked"),
  "growthboards.plans": w("Plans at checkout", "table", { headers: ["Plan", "Checkouts", "Paid", "Pay rate", "Average sale", "Per 100 checkouts"] }),
  "growthboards.reasons": w("Why people left without paying", "ranked"),
  /* Who buys */
  "growthboards.buyers": w("Buyers", "metric"),
  "growthboards.speedMedian": w("Usual time to pay", "metric"),
  "growthboards.countries": w("Buyers per 1,000 visitors", "ranked"),
  "growthboards.quietCountries": w("Big countries that buy little", "table", { headers: ["Country", "Visitors", "Reached payment", "Buyers", "Per 1,000"] }),
  "growthboards.sources": w("Where buyers came from", "table", { headers: ["Source", "Buyers", "Share", "Visitors", "Per 1,000"] }),
  "growthboards.firstPages": w("First page buyers saw", "ranked"),
  "growthboards.speed": w("First visit to payment", "ranked"),
  /* Renewals */
  "growthboards.due": w("Up for renewal", "metric", { window: "now" }),
  "growthboards.firstDue": w("First renewals", "metric", { window: "now" }),
  "growthboards.leaving": w("Already leaving", "metric", { window: "now", invert: true }),
  "growthboards.renewalMonths": w("Money due by month", "daily", { window: "now" }),
  "growthboards.forecast": w("If this many stay", "ranked", { window: "now" }),
  "growthboards.renewalTable": w("Renewal calendar", "table", { window: "now", headers: ["Month", "Customers due", "Money due", "Leaving", "Money leaving"] }),
  "growthboards.moneySplit": w("One-time against repeat money", "daily", { window: undefined }),
  "growthboards.joined": w("Who leaves, by month joined", "table", { window: "now", headers: ["Joined", "Customers", "Stopped", "Leaving", "Share lost"] }),
  /* Next winner */
  "growthboards.products": w("Every product", "table", { headers: ["Product", "Visits", "Sign-ups", "Installs", "Came back", "Web sales", "Money", "Weakest step"] }),
  "growthboards.growing": w("Growing fastest", "ranked"),
  "growthboards.realVisits": w("Visits without likely bots", "dumbbell"),
  "growthboards.mail": w("Emails that never arrive", "ranked", { invert: true }),
  /* Did it work */
  "growthboards.timeline": w("Income, prices and releases", "daily"),
  "growthboards.saleLift": w("What a sale does", "metric", { window: undefined }),
  "growthboards.scorecard": w("Sale scorecard", "table", { window: undefined, headers: ["Period", "Price", "Days", "Sales per 1,000 visits", "Money per 1,000 visits", "Money a day"] }),
  "growthboards.wins": w("Best changes", "ranked", { window: undefined }),
  "growthboards.losses": w("Worst changes", "ranked", { window: undefined }),
  "growthboards.beforeAfter": w("Before and after each change", "table", { window: undefined, headers: ["Change", "Date", "Counted", "7 days before", "7 days after", "Difference", "Verdict"] }),
};

const at = (type: string, width: 1 | 2 | 4, span: NonNullable<Widget["span"]>) => ({ type: `growthboards.${type}`, w: width, span });

export const GROWTH_PRESETS: DashboardPreset[] = [
  {
    id: "checkout", label: "Checkout", note: "each step from visit to paid, and what is lost at it",
    widgets: [
      at("payRate", 1, 4), at("onePoint", 1, 4), at("sales", 1, 4),
      at("steps", 4, 12), at("payTrend", 4, 12),
      at("devices", 2, 6), at("reasons", 2, 6), at("plans", 4, 12),
    ],
  },
  {
    id: "buyers", label: "Who buys", note: "where buyers come from, what they saw first and how fast they pay",
    widgets: [
      at("buyers", 1, 6), at("speedMedian", 1, 6),
      at("countries", 2, 6), at("quietCountries", 2, 6),
      at("sources", 4, 12), at("firstPages", 2, 6), at("speed", 2, 6),
    ],
  },
  {
    id: "renewals", label: "Renewals", note: "who is due to pay again, when, and how much",
    widgets: [
      at("due", 1, 4), at("firstDue", 1, 4), at("leaving", 1, 4),
      at("renewalMonths", 4, 7), at("forecast", 2, 5),
      at("renewalTable", 4, 12), at("moneySplit", 4, 6), at("joined", 4, 6),
    ],
  },
  {
    id: "next-winner", label: "Next winner", note: "one row per product: who visits, joins, comes back and pays",
    widgets: [at("products", 4, 12), at("growing", 2, 6), at("mail", 2, 6), at("realVisits", 4, 12)],
  },
  {
    id: "did-it-work", label: "Did it work", note: "prices and releases against the money that followed",
    widgets: [
      at("timeline", 4, 12), at("saleLift", 1, 4), at("scorecard", 4, 8),
      at("wins", 2, 6), at("losses", 2, 6), at("beforeAfter", 4, 12),
    ],
  },
];
