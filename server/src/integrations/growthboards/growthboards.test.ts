import assert from "node:assert/strict";
import { test } from "node:test";
import { arrivalOf, guessSteps, namedSteps, sourceOfHost, sourceOfName, sourceOfTag, DIRECT } from "./steps.ts";
import { burst, compare, counters, joinMonths, kindOf, renewalMonths, seasons, visitsOver, type Sale, type Sub } from "./math.ts";

const { db, insertAccount, now, setConfig, upsertPlugin } = await import("../../db.ts");
await import("../index.ts");
const { growthBoards, forgetGrowthBoards } = await import("./docs.ts");
const { shops } = await import("./collect.ts");
const { conversionSteps } = await import("../webanalytics/attribution.ts");
const { ventureRows } = await import("../../db.ts");
const { addDays } = await import("./math.ts");

/* ------------------------------------------------------------- the steps */

test("the owner's list wins, and needs at least two steps", () => {
  const raw = "my-shop = upgrade-clicked, checkout-started, purchase-confirmed\nother = one";
  assert.deepEqual(namedSteps("My-Shop", raw)?.map((s) => s.label), ["Pressed upgrade", "Started checkout", "Paid"]);
  assert.equal(namedSteps("other", raw), null);
  assert.equal(namedSteps("absent", raw), null);
});

test("steps are recognised by name, and a page the buyer saw beats a server's event", () => {
  const steps = guessSteps([
    { event: "upgrade-clicked", people: 900 }, { event: "checkout-started", people: 400 },
    { event: "payment-completed", people: 60 }, { event: "purchase-confirmation-viewed", people: 58 }, { event: "signup", people: 5000 },
  ]);
  assert.deepEqual(steps?.map((s) => s.event), ["upgrade-clicked", "checkout-started", "purchase-confirmation-viewed"]);
  assert.equal(guessSteps([{ event: "checkout-started", people: 40 }]), null, "no paid step, no funnel");
});

test("a source is the outside site, never the shop itself or its payment page", () => {
  assert.equal(sourceOfHost("www.google.co.uk", "shop.example"), "Google");
  assert.equal(sourceOfHost("chatgpt.com", "shop.example"), "AI chats");
  assert.equal(sourceOfHost("app.shop.example", "shop.example"), null);
  assert.equal(sourceOfHost("checkout.stripe.com", "shop.example"), null);
  assert.equal(sourceOfHost("blog.example.org", "shop.example"), "blog.example.org");
});

test("an arrival reads the first page, the first outside source and the time to the payment", () => {
  const at = Date.parse("2026-05-01T10:00:00Z");
  const visit = (min: number, event: string | null, referrer: string | null, path = "/", query: string | null = null) => ({ at: at + min * 60_000, event, path, query, referrer });
  const a = arrivalOf([visit(12, "paid", "checkout.stripe.com", "/success"), visit(0, null, null, "/pricing?x=1"), visit(3, null, "google.com")], "paid", "shop.example");
  assert.deepEqual(a, { minutes: 12, firstPath: "/pricing", source: "Google" });
  assert.equal(arrivalOf([visit(0, null, null, "/", "utm_source=GitHub"), visit(1, "paid", null)], "paid", null)?.source, "GitHub");
  assert.equal(arrivalOf([visit(0, null, null), visit(2, "paid", null, "/success")], "paid", null)?.source, DIRECT);
  assert.equal(arrivalOf([visit(0, null, null, "/success"), visit(0.1, "paid", null, "/success")], "paid", null), null, "only the receipt was seen");
  assert.deepEqual(["chatgpt.com", "github", "shop.example", "newsletter", ""].map((t) => sourceOfTag(t, "shop.example")), ["AI chats", "GitHub", null, "Tagged link: newsletter", null]);
  assert.equal(arrivalOf([visit(0, null, null)], "paid", null), null, "no payment, no buyer");
});

test("a name an analytics tool gives is read like an address", () => {
  assert.deepEqual(["Google", "https://cn.bing.com", "Chatgpt", "Some Blog", "https://shop.example/a"].map((n) => sourceOfName(n, "shop.example")),
    ["Google", "Bing", "AI chats", "Some Blog", null]);
});

/* --------------------------------------------------------- the arithmetic */

const days = (from: string, n: number) => Array.from({ length: n }, (_, i) => addDays(from, i));

test("a sale is found from what people paid, and one odd day is not a sale", () => {
  const sales: Sale[] = days("2026-03-01", 30).flatMap((day, i) => {
    const on = i >= 20;
    const list: Sale[] = Array.from({ length: 6 }, (_, k) => ({ day, kind: k % 2 ? "once" : "first", amount: on ? (k % 2 ? 39 : 15) : k % 2 ? 49 : 19 }));
    return i === 8 ? list.map((s) => ({ ...s, amount: s.amount - 5 })) : list;
  });
  const found = seasons(sales);
  assert.deepEqual(found.map((s) => [s.from, s.to, s.sale]), [["2026-03-01", "2026-03-20", false], ["2026-03-21", "2026-03-30", true]]);
  assert.deepEqual(found[1]!.prices, [{ kind: "first", low: 15, high: 15 }, { kind: "once", low: 39, high: 39 }]);
});

test("a difference that luck would give is not called better", () => {
  const side = (events: number, visits = 1000) => ({ events, visits, days: 7, money: 0 });
  assert.equal(compare(side(10), side(14)).verdict, "same");
  assert.equal(compare(side(100), side(160)).verdict, "better");
  assert.equal(compare(side(160), side(100)).verdict, "worse");
  assert.equal(compare(side(0), side(9)).change, null);
});

test("renewals leave out whoever is leaving, and joined months count both kinds of loss", () => {
  const sub = (o: Partial<Sub>): Sub => ({ created: "2026-02-10", due: "2027-02-10", yearly: 20, leaving: false, ended: null, active: true, ...o });
  const subs = [sub({}), sub({}), sub({ leaving: true }), sub({ active: false, ended: "2026-03-01" })];
  const feb = renewalMonths(subs, "2026-06-01").find((m) => m.month === "2027-02")!;
  assert.deepEqual(feb, { month: "2027-02", customers: 2, money: 40, leaving: 1, leavingMoney: 20 });
  assert.deepEqual(joinMonths(subs), [{ month: "2026-02", joined: 4, gone: 1, leaving: 1 }]);
});

test("a burst is what stands above three usual days; charges are told apart by Stripe's words", () => {
  assert.equal(burst([100, 100, 100, 100, 100, 100, 1000]), 700);
  assert.equal(burst([100, 120, 90, 110, 100, 95, 130]), 0);
  assert.deepEqual([null, "Subscription creation", "Subscription update", "Payment for Invoice"].map(kindOf), ["once", "first", "renewal", "once"]);
});

test("a comparison over time uses one tool, the new one once it covers both sides", () => {
  const old = new Map(days("2026-01-01", 40).map((d) => [d, 100]));
  for (const d of days("2026-02-05", 5)) old.set(d, 1);
  /* The new tool is put on the site on 20 January and sees a few visits first. */
  const next = new Map(days("2026-01-19", 30).map((d, i) => [d, i ? 120 : 3]));
  const list = counters(next, old);
  assert.deepEqual(list.map((c) => [c.from, c.to]), [["2026-01-20", "2026-02-17"], ["2026-01-01", "2026-02-04"]]);
  assert.equal(visitsOver(list, "2026-01-22", "2026-02-10"), next);
  assert.equal(visitsOver(list, "2026-01-10", "2026-01-30"), old, "the old one covers both sides");
  assert.equal(visitsOver(list, "2026-01-10", "2026-02-12"), null, "neither does");
});

/* ----------------------------------------------------------- the document */

const row = (table: string, values: Record<string, string | number | null>) => {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; type: string; notnull: number; dflt_value: string | null }[];
  const full: typeof values = { ...values };
  for (const c of cols) if (c.notnull && c.dflt_value === null && !(c.name in full)) full[c.name] = /INT|REAL/i.test(c.type) ? 0 : "";
  db.prepare(`INSERT INTO ${table} (${Object.keys(full).join(",")}) VALUES (${Object.keys(full).map(() => "?").join(",")})`).run(...Object.values(full));
};

test("the document counts people once, money by Stripe, and rates by device and country", () => {
  for (const id of ["umami", "stripe", "webanalytics"]) upsertPlugin(id, true, null);
  const site = insertAccount("umami", "site");
  const pay = insertAccount("stripe", "pay");
  row("ventures", { id: "shop", slug: "shop", name: "Shop", host: "shop.example", stage: "launched", color: "#334455", color_source: "owner", created_at: now(), updated_at: now(), position: 0 });
  row("umami_websites", { website_id: "w1", account_id: site, name: "Shop", domain: "shop.example", seen_at: now() });
  row("web_events", { account_id: site, website_id: "w1", event_name: "pay-opened", occurrences: 90, participants: 60, window_days: 30, seen_at: now() });
  row("web_events", { account_id: site, website_id: "w1", event_name: "paid-page", occurrences: 40, participants: 38, window_days: 30, seen_at: now() });
  setConfig("webanalytics", "checkout", "shop = pay-opened, paid-page");
  const yesterday = addDays(now().slice(0, 10), -1);
  for (const day of days(addDays(yesterday, -30), 32)) row("umami_days", { account_id: site, website_id: "w1", day, pageviews: 20, sessions: 10 });
  const before = addDays(yesterday, -1);
  const put = (event: string, day: string, id: string, device: string) => row("checkout_visits", { website_id: "w1", event, day, session_id: id, country: "IE", device });
  for (let i = 0; i < 40; i++) put("pay-opened", yesterday, `s${i}`, i < 30 ? "mobile" : "laptop");
  /* The same person again on another day is still one person. */
  put("pay-opened", before, "s1", "mobile");
  for (const id of ["s1", "s35", "s36"]) put("paid-page", yesterday, id, id === "s1" ? "mobile" : "laptop");
  for (const event of ["pay-opened", "paid-page"]) for (const day of days(addDays(yesterday, -29), 30)) row("checkout_days", { website_id: "w1", event, day, people: 0, read_at: now() });
  row("checkout_cuts", { website_id: "w1", window_days: 30, kind: "visitors", value: "all", n: 1000, end_day: yesterday });
  row("checkout_cuts", { website_id: "w1", window_days: 30, kind: "country", value: "IE", n: 800, end_day: yesterday });
  row("checkout_buyers", { website_id: "w1", session_id: "s1", paid_day: yesterday, minutes: 4, first_path: "/", source: "Google", read_at: now() });
  const charge = (id: string, amount: number, description: string | null) =>
    row("stripe_charges", { id, account_id: pay, amount, currency: "usd", status: "succeeded", paid: 1, refunded: 0, created_at: `${yesterday}T10:00:00.000Z`, description, product: "Shop Pro", seen_at: now() });
  charge("c1", 40, null); charge("c2", 20, "Subscription creation"); charge("c3", 20, "Subscription update");

  forgetGrowthBoards();
  const doc = growthBoards(30);
  const c = doc.checkouts[0]!;
  assert.deepEqual(c.steps.map((s) => s.people), [40, 3]);
  assert.equal(c.visitors, 1000);
  assert.deepEqual(c.devices, [{ device: "mobile", reached: 30, paid: 1 }, { device: "laptop", reached: 10, paid: 2 }]);
  assert.deepEqual(c.countries, [{ country: "IE", visitors: 800, reached: 40, paid: 3 }]);
  assert.deepEqual(c.sales, { count: 2, money: 60, average: 30 }, "a renewal is not a checkout sale");
  assert.equal(c.onePoint, 12, "40 people x 1% x $30");
  assert.deepEqual(c.buyers.sources, [{ source: "Google", n: 1, visitors: null }]);
  const shop = doc.products.rows.find((r) => r.id === "shop")!;
  assert.deepEqual([shop.sales, shop.money], [3, 80], "Shop Pro is Shop's, by its name");
  assert.equal(shop.visits, 300, "thirty finished days: not today, and not one short");
  assert.equal(shop.trend, null, "three sales are no trend, and it has no sign-ups or app");
});

test("a business has one row of changes, each bar until the next one, on the scale of its own days", () => {
  for (const id of ["users", "appstore"]) upsertPlugin(id, true, null);
  const users = insertAccount("users", "Shop");
  const yesterday = addDays(now().slice(0, 10), -1);
  let id = 0;
  /* Two sign-ups a day, and six from the day after the second release. */
  const second = addDays(yesterday, -20);
  for (const day of days(addDays(yesterday, -60), 61)) for (let i = 0; i < (day > second ? 6 : 2); i++)
    row("activity_users", { account_id: users, product: "Shop", user_id: `u${++id}`, created_at: `${day}T09:00:00.000Z`, seen_at: now() });
  const store = insertAccount("appstore", "store");
  row("venture_links", { venture_id: "shop", plugin: "appstore", entity: "app1", source: "owner", created_at: now() });
  const ship = (version: string, day: string) => row("mobile_versions", { account_id: store, app: "app1", version, store_state: "READY_FOR_SALE", created: `${day}T08:00:00Z`, seen_at: now() });
  ship("1.0", addDays(yesterday, -40)); ship("1.1", second); ship("1.1.1", addDays(second, 1));
  forgetGrowthBoards();
  const doc = growthBoards(30);
  const track = doc.changes.tracks.find((k) => k.venture === "Shop")!;
  assert.equal(track.measure, "sign-ups");
  assert.equal(track.days.length, 90);
  assert.deepEqual(track.stretches.map((s) => [s.lane, s.from, s.to, s.label]), [
    ["release", addDays(yesterday, -40), addDays(second, -1), "1.0"],
    ["release", second, yesterday, "1.1 to 1.1.1"],
  ], "a fix the day after belongs to the release it fixes");
  const c = track.stretches[1]!.change!;
  assert.deepEqual([c.before.events, c.after.events, c.change, c.verdict], [14, 42, 2, "better"]);
  const trend = doc.products.rows.find((r) => r.id === "shop")!.trend!;
  assert.deepEqual([trend.measure, trend.points.length, trend.points.at(-1)], ["sign-ups", 60, 6]);
});

test("OpenPanel is read once it knows who paid, and Umami until then", () => {
  upsertPlugin("openpanel", true, null);
  const account = insertAccount("openpanel", "panel");
  db.prepare("UPDATE plugin_accounts SET connected = 1 WHERE id = ?").run(account);
  row("openpanel_projects", { account_id: account, entity: "shop-web", project_id: "shop-web", base_url: "https://panel.example", name: "Shop Web", domain: "https://shop.example", kind: "web", first_day: null, error: null, missing: null, seen_at: now() });
  row("openpanel_windows", { account_id: account, entity: "shop-web", window_days: 30, seen_at: now() });
  const event = (name: string, participants: number | null) =>
    row("web_events", { account_id: account, website_id: "shop-web", event_name: name, occurrences: 99, participants, window_days: 30, seen_at: now() });
  event("checkout_started", 70);
  /* Sent by the server: how many, and never who. */
  event("purchase_confirmed", null);
  assert.deepEqual(shops().map((s) => [s.source, s.site]), [["umami", "w1"]]);

  /* The owner's list has Umami's names; the site is measured by OpenPanel. */
  setConfig("webanalytics", "conversions", "shop = pay-opened, checkout_started, never-sent");
  const steps = conversionSteps(ventureRows()[0]!).steps.filter((s) => s.named || s.missing);
  assert.deepEqual(steps.map((s) => [s.event, s.websiteId, s.participants]).sort(), [["checkout_started", "shop-web", 70], ["never-sent", "shop-web", null], ["pay-opened", "w1", 60]]);

  db.prepare("UPDATE web_events SET participants = 31 WHERE event_name = 'purchase_confirmed'").run();
  assert.deepEqual(shops().map((s) => [s.source, s.site, s.steps.map((x) => x.event)]), [["openpanel", "shop-web", ["checkout_started", "purchase_confirmed"]]]);
});
