import { call } from "@/lib/api";

/**
 * THE FIVE GROWTH BOARDS IN ONE DOCUMENT: checkout, who buys, renewals, next
 * winner, did it work. See server integrations/growthboards/docs.ts, which
 * says where each figure comes from. Every rate travels with its counts.
 */
export type GrowthCheckout = {
  venture: string; ventureId: string | null; domain: string | null;
  stepsFrom: "settings" | "names";
  window: { from: string; to: string; days: number; asked: number };
  /** Which whole-site window the visitor counts are for: 7, 30 or 90 days. */
  cutDays: number;
  visitors: number | null;
  /** The analytics tool this checkout is read from. */
  countedBy: string;
  steps: { event: string; label: string; people: number }[];
  before: { reached: number; paid: number } | null;
  onePoint: number | null;
  sales: { count: number; money: number; average: number | null };
  daily: { day: string; reached: number; paid: number }[];
  devices: { device: string; reached: number; paid: number }[];
  plans: { plan: string; checkouts: number; paid: number; average: number | null }[];
  reasons: { reason: string; n: number }[];
  returned: number;
  countries: { country: string; visitors: number; reached: number; paid: number }[];
  buyers: {
    /** Paid, read so far, and read with a first visit that is known. */
    people: number; read: number; known: number;
    sources: { source: string; n: number; visitors: number | null }[];
    pages: { page: string; n: number }[];
    medianMinutes: number | null;
    speed: { label: string; n: number }[];
  };
};

export type GrowthRenewals = {
  customers: number; leaving: number; yearly: number; leavingMoney: number;
  products: { name: string; n: number }[];
  first: string | null;
  due: { customers: number; money: number };
  /** Customers who already came up for renewal, and how many stayed. */
  tested: { due: number; stayed: number };
  months: { month: string; customers: number; money: number; leaving: number; leavingMoney: number }[];
  forecast: { stay: number; customers: number; money: number }[];
  split: { month: string; once: number; first: number; renewal: number }[];
  splitFrom: string | null;
  joined: { month: string; joined: number; gone: number; leaving: number }[];
};

export type GrowthProduct = {
  id: string; name: string; host: string | null;
  visits: number | null; likelyBots: number; people: number | null;
  signups: number | null; signupsBefore: number | null;
  tracked: number; cameBack: number | null;
  installs: number | null; installsBefore: number | null;
  sales: number; salesBefore: number; money: number; storeMoney: number;
  /** The days of the window before and this one, in what it is judged by. */
  trend: { measure: "sales" | "sign-ups" | "installs"; points: number[] } | null;
  /** Each step with enough people, and that rate over the middle product's. */
  steps: { label: string; rate: number; against: number | null }[];
  weakest: string | null;
};

export type GrowthSide = { events: number; visits: number; days: number; money: number };
export type GrowthChange = {
  venture: string; kind: "price" | "release"; title: string; from: string; to: string;
  measure: "sales" | "sign-ups" | "installs"; before: GrowthSide; after: GrowthSide;
  change: number | null; verdict: "better" | "worse" | "same"; sure: boolean; mixed: boolean; waiting: boolean;
};
export type GrowthSeason = {
  from: string; to: string; sale: boolean; prices: { kind: string; low: number; high: number }[];
  days: number; visits: number | null; sales: number; money: number;
};

/** What was live, from which day to which, and the comparison at its start. */
export type GrowthStretch = { lane: "price" | "release"; from: string; to: string; label: string; sale?: boolean; change: GrowthChange | null };
export type GrowthTrack = {
  venture: string; host: string | null; measure: GrowthChange["measure"];
  days: { day: string; n: number; visits: number | null }[]; stretches: GrowthStretch[];
};

export type GrowthBoards = {
  generatedAt: string; days: number; currency: string;
  checkouts: GrowthCheckout[];
  renewals: GrowthRenewals;
  products: {
    window: { from: string; to: string; days: number }; installsTo: string; spread: boolean;
    rows: GrowthProduct[];
    mail: { domain: string; name: string; sent: number; lost: number; hard: number }[];
  };
  changes: {
    lookBack: number; tracks: GrowthTrack[];
    changes: GrowthChange[];
    scorecards: { venture: string; rows: GrowthSeason[] }[];
  };
};

export const growthBoardsApi = { doc: (days: number) => call<GrowthBoards>(`/growthboards?days=${days}`) };
