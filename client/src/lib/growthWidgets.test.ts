import assert from "node:assert/strict";
import test from "node:test";
import { GROWTH_BUILDERS } from "./growthWidgets.ts";
import { GROWTH_PRESETS, GROWTH_WIDGETS } from "../data/growthCatalog.ts";
import type { GrowthBoards, GrowthChange } from "./api/growthboards.ts";

const SALE: GrowthChange = { venture: "Shop", kind: "price", title: "Sale on: $15 yearly", from: "2026-05-10", to: "2026-05-10", measure: "sales", before: { events: 50, visits: 20_000, days: 7, money: 900 }, after: { events: 100, visits: 20_000, days: 7, money: 1500 }, change: 1, verdict: "better", sure: true, mixed: false, waiting: false };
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
    rows: [{ id: "shop", name: "Shop", host: "shop.example", visits: 12_000, likelyBots: 2000, people: 10_000, signups: 200, signupsBefore: 100, tracked: 50, cameBack: 5, installs: null, installsBefore: null, sales: 39, salesBefore: 20, money: 1170, storeMoney: 0,
      trend: { measure: "sign-ups", points: [...Array<number>(30).fill(3), ...Array<number>(30).fill(7)] },
      steps: [{ label: "Visit to sign-up", rate: 0.02, against: 1 }, { label: "Coming back", rate: 0.1, against: 0.5 }, { label: "Paying", rate: 5.85, against: 3 }], weakest: "Coming back" }],
    mail: [{ domain: "shop.example", name: "Shop", sent: 100, lost: 9, hard: 8 }],
  },
  changes: {
    lookBack: 90, changes: [SALE],
    tracks: [{
      venture: "Shop", host: "shop.example", measure: "sales",
      days: Array.from({ length: 31 }, (_, i) => ({ day: `2026-05-${String(i + 1).padStart(2, "0")}`, n: i < 9 ? 7 : 14, visits: 2800 })),
      stretches: [
        { lane: "price", from: "2026-05-01", to: "2026-05-09", label: "Full price", sale: false, change: null },
        { lane: "price", from: "2026-05-10", to: "2026-05-31", label: "Sale", sale: true, change: SALE },
      ],
    }],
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

test("rates carry their counts", () => {
  assert.equal(draw("payRate")!.value, "8%");
  assert.match(draw("payRate")!.sub!, /40 of 500 people.*It was 10%/);
  const crowd = draw("steps")!.crowd!;
  assert.deepEqual(crowd.map((s) => [s.n, s.text]), [[900, "9,000 people."], [50, "500 people."], [46, "460 people."], [4, "40 people."]]);
  assert.equal(crowd.reduce((n, s) => n + s.n, 0), 1000, "a thousand dots, whatever the rounding");
  assert.deepEqual(draw("devices")!.waffle!.map((w) => [w.label, w.hit, w.value]), [["Phone", 4, "4 in 100"], ["Laptop", 14, "14 in 100"]]);
  assert.match(draw("devices")!.caption!, /30 more sales/, "300 phones x (14% - 4%)");
  assert.deepEqual(draw("countries")!.ranked!.map((r) => r.text), ["10.0", "1.0"], "too few visitors is no rate");
  assert.equal(draw("leaving")!.sub!.includes("12%"), true);
});

test("the sale figure compares money per visit, and a verdict needs to be sure", () => {
  assert.equal(draw("saleLift")!.value, "+60%");
  const unsure = { ...SALE, sure: false, verdict: "same" as const };
  assert.deepEqual(draw("swing")!.swing!.map((r) => [r.label, r.times, r.text, r.note]), [["Sale on", 2, "2 times", "10 May: 2.5 to 5 per 1,000"]]);
  assert.equal(draw("swing", doc({ changes: { ...doc().changes, changes: [unsure, { ...SALE, kind: "release", title: "App 2.0", mixed: true }] } }))!.swing!.length, 0, "nor a release beside a price change");
});

test("a change is drawn where it happened, with the week on each side", () => {
  const row = draw("story")!.story![0]!;
  assert.deepEqual(row.lanes.map((l) => [l.label, l.bars.map((b) => [b.label, b.tone])]), [["Price", [["Full price", "wait"], ["Sale", "good"]]]]);
  const sale = row.lanes[0]!.bars[1]!;
  assert.deepEqual([sale.before!.from, sale.before!.to, sale.before!.text, sale.after!.from, sale.after!.to, sale.after!.text], ["2026-05-03", "2026-05-09", "2.5", "2026-05-10", "2026-05-16", "5"]);
  assert.equal(`${sale.title} ${sale.note} ${sale.verdict}`, "Sale, 10 May: 2.5 sales in every 1,000 visits before, 5 after. Helped: +100%.");
  assert.equal(row.days[0]!.value, 2.5, "the days are on the same scale as the averages");
  const release: GrowthChange = { ...SALE, kind: "release", title: "App 2.0", measure: "sign-ups" };
  const track = { ...doc().changes.tracks[0]!, measure: "sign-ups" as const, stretches: [{ lane: "release" as const, from: "2026-05-10", to: "2026-05-31", label: "2.0", change: release }] };
  assert.equal(draw("story", doc({ changes: { ...doc().changes, tracks: [track] } }))!.story![0]!.lanes[0]!.bars[0]!.after!.from, "2026-05-11", "the day of a release is on neither side");
});

test("a product's steps are graded against the others, and its window against the one before", () => {
  const grades = draw("products")!.grades![0]!;
  assert.deepEqual(grades.cells, [{ text: "2%", grade: "usual" }, { text: "10%", grade: "weak" }, { text: "$585", grade: "strong" }]);
  assert.equal(grades.worst, 1);
  const tile = draw("growing")!.trends![0]!;
  assert.deepEqual([tile.value, tile.note, tile.move, tile.tone, tile.before.length, tile.now.length], ["210", "sign-ups, was 90", "2.3 times", "good", 10, 10]);
  assert.deepEqual(draw("countryShare")!.versus!.map((r) => [r.label, r.aText, r.bText]), [["United States", "80", "26"], ["Ireland", "20", "65"], ["Malta", "0.3", "10"]]);
});
