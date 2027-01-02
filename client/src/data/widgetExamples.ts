import type { Widget } from "./widgets.ts";

/** Entirely synthetic catalog previews. Live builders supply account data. */
export function widgetExample(widget: Widget): Partial<Widget> {
  const series = [10, 15, 12, 20, 18, 25, 30];
  const parts = [{ label: "Example A", value: 60, text: "60" }, { label: "Example B", value: 40, text: "40" }];
  const base = { sub: "Illustrative example", caption: "Synthetic preview data" };
  switch (widget.kind) {
    case "heading": return {};
    case "appfilter": case "appgrid": case "reviews": return {};
    case "threads": return { threads: [] };
    case "adgallery": return { adCards: [] };
    case "sitegrid": return { siteCards: [] };
    case "sitetiles": return { ...base, sites: [{ label: "example.com", value: "100", unit: "clicks", bars: series, figures: [["Impr.", "2k"], ["CTR", "5%"], ["Pos.", "8.1"]] }] };
    case "daily": return { ...base, daily: series.map((total, i) => ({ day: `2025-01-0${i + 1}`, total })) };
    case "domain-search": return { sub: "Search across TLDs or check domains in bulk." };
    case "metric": return { ...base, value: "100", series };
    case "bars": return { ...base, bars: series, labels: "Example observations" };
    case "rows": return { ...base, rows: [["Example A", "60"], ["Example B", "40"]] };
    case "statuses": return { ...base, statuses: [["Example service", "ok"]] };
    case "chart": return { ...base, chart: [{ label: "Example observations", points: series.map((value, i) => ({ ts: `2025-01-0${i + 1}T00:00:00Z`, value })) }] };
    case "meters": return { ...base, meters: [{ label: "Example utilisation", value: 40, warn: 80, crit: 90 }] };
    case "table": return { ...base, table: [(widget.headers ?? ["Example", "Value"]).map((_, i) => i ? "10" : "Example item")] };
    case "runway": return { ...base, runway: [{ label: "Example deadline", days: 30 }] };
    case "donut": return { ...base, slices: parts, center: { value: "100", note: "Example total" } };
    case "ranked": return { ...base, ranked: parts };
    case "dumbbell": return { ...base, names: ["Before", "After"], dumbbell: [{ label: "Example item", a: 20, b: 30, text: "20 → 30" }] };
    case "profile": return { ...base, figures: [{ label: "Example total", value: "100" }], series };
    case "proportion": return { ...base, value: "100", parts };
    case "waterfall": return { ...base, steps: [{ label: "Added", value: 30, text: "30" }, { label: "Removed", value: -10, text: "10" }, { label: "Net", value: 20, text: "20", total: true }] };
    case "story": return { ...base, story: [{
      name: "Example app", measure: "Sign-ups a day",
      days: Array.from({ length: 28 }, (_, i) => ({ day: `2025-01-${String(i + 1).padStart(2, "0")}`, value: i < 14 ? 10 : 18, text: i < 14 ? "10" : "18" })),
      lanes: [{ label: "Updates", bars: [{
        from: "2025-01-15", to: "2025-01-28", label: "1.1", tone: "good", move: "+80%", title: "1.1, 15 Jan:", note: "10 a day before, 18 after.", verdict: "Helped, +80%",
        before: { from: "2025-01-08", to: "2025-01-14", value: 10, text: "10" }, after: { from: "2025-01-15", to: "2025-01-21", value: 18, text: "18" },
      }] }],
    }] };
    case "swing": return { ...base, swing: [{ name: "Example A", label: "1.1", times: 1.8, text: "+80%", note: "10 to 18" }, { name: "Example B", label: "2.0", times: 0.6, text: "-40%", note: "20 to 12" }] };
    case "crowd": return { ...base, crowd: [{ label: "Only looked", n: 950, text: "95,000", tone: "grey" }, { label: "Paid", n: 50, text: "5,000", tone: "won" }] };
    case "waffle": return { ...base, waffle: [{ label: "Example A", hit: 12, value: "12 in 100", note: "12 of 100" }, { label: "Example B", hit: 5, value: "5 in 100", note: "5 of 100" }] };
    case "versus": return { ...base, names: ["Of 100 visitors", "Of 100 buyers"], versus: [{ label: "Example A", a: 0.6, b: 0.2, aText: "60", bText: "20" }, { label: "Example B", a: 0.4, b: 0.8, aText: "40", bText: "80" }] };
    case "trends": return { ...base, trends: [{ name: "Example app", before: series, now: series.map((v) => v * 2), value: "260", note: "sign-ups, was 130", move: "Double", tone: "good" }] };
    case "grades": return { ...base, gradeHeads: ["Visits", ["Join", "Come back", "Pay"], "Money"], grades: [{ name: "Example app", lead: "1,000", cells: [{ text: "10%", grade: "strong" }, { text: "5%", grade: "weak" }, { text: "-", grade: null }], end: "$100", worst: 1 }] };
    case "feed": return { ...base, feed: [{ title: "Example update", text: "An illustrative item for this widget." }] };
    case "gallery": return { ...base, gallery: [{ image: null, value: "100", unit: "example", title: "Example item" }] };
  }
}
