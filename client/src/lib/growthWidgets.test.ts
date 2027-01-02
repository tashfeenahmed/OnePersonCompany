import assert from "node:assert/strict";
import test from "node:test";
import { GROWTH_BUILDERS } from "./growthWidgets.ts";
import { GROWTH_PRESETS, GROWTH_WIDGETS } from "../data/growthCatalog.ts";
import type { GrowthBoards } from "./api/growthboards.ts";

const doc = (o: Partial<GrowthBoards> = {}): GrowthBoards => ({
  generatedAt: "2026-06-01T00:00:00Z", days: 30, currency: "USD",
  checkouts: [{
    venture: "Shop", ventureId: "shop", domain: "shop.example", stepsFrom: "settings", countedBy: "Umami",
    window: { from: "2026-05-02", to: "2026-05-31", days: 30, asked: 30 }, cutDays: 30, visitors: 10_000,
    steps: [{ event: "a", label: "Pressed upgrade", people: 1000 }, { event: "b", label: "Reached payment", people: 500 }, { event: "c", label: "Paid", people: 40 }],
    before: { reached: 400, paid: 40 }, onePoint: 150, sales: { count: 39, money: 1170, average: 30 },
    daily: [{ day: "2026-05-30", reached: 50, paid: 4 }, { day: "2026-05-31", reached: 5, paid: 1 }],
    devices: [{ device: "mobile", reached: 300, paid: 12 }, { device: "laptop", reached: 200, paid: 28 }],
    plans: [{ plan: "annual", checkouts: 400, paid: 20, average: 19 }], reasons: [{ reason: "later", n: 9 }], returned: 9,
    countries: [{ country: "IE", visitors: 2000, reached: 100, paid: 20 }, { country: "US", visitors: 8000, reached: 400, paid: 8 }, { country: "MT", visitors: 30, reached: 3, paid: 3 }],
    buyers: { people: 40, read: 40, known: 38, sources: [{ source: "Google", n: 20, visitors: 4000 }], pages: [{ page: "/", n: 30 }], medianMinutes: 4, speed: [{ label: "Under 5 minutes", n: 20 }, { label: "5 to 60 minutes", n: 10 }] },
  }],
  renewals: {
    customers: 100, leaving: 12, yearly: 1900, leavingMoney: 228, products: [], first: "2027-03-04", due: { customers: 88, money: 1672 }, tested: { due: 0, stayed: 0 },
    months: [{ month: "2027-03", customers: 88, money: 1672, leaving: 12, leavingMoney: 228 }],
    forecast: [{ stay: 40, customers: 35, money: 669 }], split: [{ month: "2026-05", once: 700, first: 400, renewal: 0 }], splitFrom: "2026-05-01",
    joined: [{ month: "2026-03", joined: 100, gone: 3, leaving: 12 }],
  },
  products: {
    window: { from: "2026-05-02", to: "2026-05-31", days: 30 }, installsTo: "2026-05-29", spread: false,
    rows: [{ id: "shop", name: "Shop", host: "shop.example", visits: 12_000, likelyBots: 2000, people: 10_000, signups: 200, signupsBefore: 100, tracked: 50, cameBack: 5, installs: null, installsBefore: null, sales: 39, salesBefore: 20, money: 1170, storeMoney: 0, weakest: "Coming back" }],
    mail: [{ domain: "shop.example", name: "Shop", sent: 100, lost: 9, hard: 8 }],
  },
  changes: {
    window: { from: "2026-05-02", to: "2026-05-31", days: 30 }, lookBack: 90,
    daily: [{ day: "2026-05-31", total: 60, parts: [{ label: "Shop", value: 60 }], marks: [{ venture: "Shop", kind: "price", title: "Sale on", n: 1 }] }],
    changes: [{ venture: "Shop", kind: "price", title: "Sale on: $15 yearly", from: "2026-05-10", to: "2026-05-10", measure: "sales", before: { events: 50, visits: 20_000, days: 7, money: 900 }, after: { events: 100, visits: 20_000, days: 7, money: 1500 }, change: 1, verdict: "better", sure: true, mixed: false, waiting: false }],
    scorecards: [{ venture: "Shop", rows: [
      { from: "2026-04-01", to: "2026-05-09", sale: false, prices: [{ kind: "first", low: 19, high: 19 }], days: 39, visits: 100_000, sales: 200, money: 5000 },
      { from: "2026-05-10", to: "2026-05-31", sale: true, prices: [{ kind: "first", low: 15, high: 15 }], days: 22, visits: 50_000, sales: 250, money: 4000 },
    ] }],
  },
  ...o,
});
const draw = (id: string, g: GrowthBoards | null = doc()) => GROWTH_BUILDERS[`growthboards.${id}`]!({ growthBoards: g } as never);

test("every widget has a builder, every builder a widget, and every widget is on a board", () => {
  assert.deepEqual(Object.keys(GROWTH_BUILDERS).sort(), Object.keys(GROWTH_WIDGETS).sort());
  const placed = new Set(GROWTH_PRESETS.flatMap((p) => p.widgets.map((w) => (typeof w === "string" ? w : w.type))));
  assert.deepEqual([...placed].sort(), Object.keys(GROWTH_WIDGETS).sort());
  assert.equal(GROWTH_PRESETS.length, 5);
});

test("nothing is drawn without the document, and an empty one draws words and not zeros", () => {
  for (const id of Object.keys(GROWTH_WIDGETS)) assert.equal(GROWTH_BUILDERS[id]!({ growthBoards: null } as never), null);
  const none = doc({ checkouts: [] });
  assert.equal(draw("payRate", none)!.value, "-");
  assert.match(draw("steps", none)!.caption!, /No checkout is followed/);
});

test("the tables have as many cells as headers and a phone line for every row", () => {
  for (const [id, widget] of Object.entries(GROWTH_WIDGETS)) {
    const built = GROWTH_BUILDERS[id]!({ growthBoards: doc() } as never)!;
    if (widget.kind !== "table") continue;
    assert.deepEqual(built.headers, widget.headers, id);
    for (const row of built.table!) assert.equal(row.length, widget.headers!.length, id);
    assert.equal(built.rowLines!.length, built.table!.length, id);
  }
});

test("rates carry their counts", () => {
  assert.equal(draw("payRate")!.value, "8%");
  assert.match(draw("payRate")!.sub!, /40 of 500 people.*It was 10%/);
  assert.deepEqual(draw("steps")!.funnel!.map((s) => s.kept), [1, 0.1, 0.5, 0.08]);
  assert.match(draw("devices")!.caption!, /30 more sales/, "300 phones x (14% - 4%)");
  assert.deepEqual(draw("countries")!.ranked!.map((r) => r.text), ["10.0", "1.0"], "too few visitors is no rate");
  assert.equal(draw("leaving")!.sub!.includes("12%"), true);
});

test("the sale figure compares money per visit, and a verdict needs to be sure", () => {
  assert.equal(draw("saleLift")!.value, "+60%");
  const c = doc().changes.changes[0]!;
  const unsure = doc({ changes: { ...doc().changes, changes: [{ ...c, sure: false, verdict: "same" }] } });
  assert.equal(draw("wins")!.ranked!.length, 1);
  assert.equal(draw("wins", unsure)!.ranked!.length, 0);
  assert.equal(draw("beforeAfter", unsure)!.table![0]!.at(-1), "Could be chance");
});
