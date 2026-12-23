import assert from "node:assert/strict";
import { test } from "node:test";

/* Read by config.ts at import time, so they are set before anything loads it. */
process.env.OPC_PLAY_RETIRED_PACKAGES = "com.example.retired";
process.env.OPC_APPSTORE_RETIRED_APPS = "900";
const { db, now, insertAccount, upsertPlugin } = await import("../../db.ts");
await import("../index.ts");
const { appsDoc } = await import("./apps.ts");

for (const id of ["appstore", "playstore"]) upsertPlugin(id, true, null);
const account = { appstore_apps: insertAccount("appstore", "a"), play_stats: insertAccount("playstore", "p") };

/* A fresh listing keeps the read from asking either store. */
db.prepare("INSERT INTO mobile_listings (store, app, fetched_at) VALUES ('play', 'fresh', ?)").run(now());

const insert = (table: string, row: Record<string, string | number | null>) => {
  const keys = Object.keys(row);
  db.prepare(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...Object.values(row));
};
/** Only the columns this read needs; the rest of the NOT NULL ones get a zero. */
const fill = (table: string, row: Record<string, string | number | null>) => {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as { name: string; type: string; notnull: number; dflt_value: string | null }[];
  const full: typeof row = cols.some((c) => c.name === "account_id") ? { account_id: account[table as keyof typeof account], ...row } : { ...row };
  for (const c of cols)
    if (c.notnull && c.dflt_value === null && !(c.name in full)) full[c.name] = /INT|REAL/i.test(c.type) ? 0 : "";
  insert(table, full);
};
const venture = (id: string) =>
  insert("ventures", { id, slug: id, name: id, stage: "launched", color: "#334455", color_source: "owner", created_at: now(), updated_at: now(), position: 0 });
const link = (v: string, plugin: string, entity: string) =>
  insert("venture_links", { venture_id: v, plugin, entity, label: null, source: "owner", created_at: now() });
const ios = (app_id: string, bundle_id: string) => fill("appstore_apps", { app_id, bundle_id, name: bundle_id });
const stats = (pkg: string) => fill("play_stats", { package: pkg, day: now().slice(0, 10), installs: 3 });
const cards = () => appsDoc(30).apps.map((a) => [a.appstore?.id ?? null, a.play?.package ?? null]);

test("a linked Play app shows before its first report and joins its venture's only iOS app", () => {
  venture("one");
  ios("101", "com.example.one");
  link("one", "appstore", "101");
  link("one", "playstore", "com.example.one.paid");
  assert.deepEqual(cards(), [["101", "com.example.one.paid"]]);
});

test("a venture with two Play apps keeps both; neither is guessed onto the iOS card", () => {
  venture("two");
  ios("201", "com.example.two");
  stats("com.example.alpha");
  stats("com.example.two");
  link("two", "appstore", "201");
  link("two", "playstore", "com.example.alpha");
  link("two", "playstore", "com.example.two");
  const got = cards();
  assert.ok(got.some(([a, p]) => a === "201" && p === "com.example.two"), JSON.stringify(got));
  assert.ok(got.some(([a, p]) => a === null && p === "com.example.alpha"), JSON.stringify(got));
});

test("a retired app stays off the board even with old stats and a link", () => {
  venture("gone");
  stats("com.example.retired");
  link("gone", "playstore", "com.example.retired");
  ios("900", "com.example.never");
  const got = JSON.stringify(cards());
  assert.ok(!got.includes("com.example.retired"), got);
  assert.ok(!got.includes("900"), got);
});
