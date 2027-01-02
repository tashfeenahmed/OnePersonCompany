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
  "growthboards.steps": w("Out of every 1,000 visitors", "crowd"),
  "growthboards.payTrend": w("How many pay, day by day", "story"),
  "growthboards.devices": w("Of 100 people at the payment page", "waffle"),
  "growthboards.plans": w("Of 100 checkouts for each plan", "waffle"),
  "growthboards.reasons": w("Why people left without paying", "ranked"),
  /* Who buys */
  "growthboards.buyers": w("Buyers", "metric"),
  "growthboards.speedMedian": w("Usual time to pay", "metric"),
  "growthboards.countryShare": w("Who looks and who buys, by country", "versus"),
  "growthboards.sources": w("Who looks and who buys, by source", "versus"),
  "growthboards.countries": w("Buyers in every 1,000 visitors", "ranked"),
  "growthboards.firstPages": w("First page buyers saw", "ranked"),
  "growthboards.speed": w("First visit to payment", "ranked"),
  /* Renewals */
  "growthboards.due": w("Up for renewal", "metric", { window: "now" }),
  "growthboards.firstDue": w("First renewals", "metric", { window: "now" }),
  "growthboards.leaving": w("Already leaving", "metric", { window: "now", invert: true }),
  "growthboards.renewalMonths": w("Money due each month", "daily", { window: "now" }),
  "growthboards.forecast": w("If this many stay", "ranked", { window: "now" }),
  "growthboards.moneySplit": w("One-time against repeat money", "daily", { window: undefined }),
  "growthboards.joined": w("Customers lost, by month they joined", "ranked", { window: "now", invert: true }),
  /* Next winner */
  "growthboards.products": w("Where each app is weak", "grades"),
  "growthboards.growing": w("Growing and shrinking", "trends"),
  "growthboards.realVisits": w("Visits without likely bots", "dumbbell"),
  "growthboards.mail": w("Emails that never arrive", "ranked", { invert: true }),
  /* Did it work */
  "growthboards.story": w("What each change did", "story", { window: undefined }),
  "growthboards.swing": w("Changes that helped, changes that hurt", "swing", { window: undefined }),
  "growthboards.saleLift": w("What a sale does", "metric", { window: undefined }),
  "growthboards.scorecard": w("Money from every 1,000 visits", "ranked", { window: undefined }),
};

const at = (type: string, width: 1 | 2 | 4, span: NonNullable<Widget["span"]>) => ({ type: `growthboards.${type}`, w: width, span });

export const GROWTH_PRESETS: DashboardPreset[] = [
  {
    id: "checkout", label: "Checkout", note: "each step from visit to paid, and what is lost at it",
    widgets: [
      at("payRate", 1, 4), at("onePoint", 1, 4), at("sales", 1, 4),
      at("steps", 4, 12), at("payTrend", 4, 12),
      at("devices", 4, 12), at("plans", 2, 6), at("reasons", 2, 6),
    ],
  },
  {
    id: "buyers", label: "Who buys", note: "where buyers come from, what they saw first and how fast they pay",
    widgets: [
      at("buyers", 1, 6), at("speedMedian", 1, 6),
      at("countryShare", 2, 6), at("sources", 2, 6),
      at("countries", 2, 4), at("firstPages", 2, 4), at("speed", 2, 4),
    ],
  },
  {
    id: "renewals", label: "Renewals", note: "who is due to pay again, when, and how much",
    widgets: [
      at("due", 1, 4), at("firstDue", 1, 4), at("leaving", 1, 4),
      at("renewalMonths", 4, 7), at("forecast", 2, 5),
      at("moneySplit", 4, 7), at("joined", 2, 5),
    ],
  },
  {
    id: "next-winner", label: "Next winner", note: "which product grows, and where each one loses people",
    widgets: [at("growing", 4, 12), at("products", 4, 12), at("realVisits", 4, 7), at("mail", 2, 5)],
  },
  {
    id: "did-it-work", label: "Did it work", note: "each price and release, and what happened in the week after",
    widgets: [
      at("story", 4, 12), at("swing", 4, 12), at("saleLift", 1, 4), at("scorecard", 4, 8),
    ],
  },
];
