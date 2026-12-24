/**
 * The SearXNG fallback's own limits, through the real collector. `fetch` and
 * the clock are stand-ins: a wait moves the clock and takes no time.
 */
import { afterEach, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { db, configValue, demandQueries, setConfig, upsertPlugin } from "../db.ts";
import * as accounts from "../accounts.ts";
import { collectReddit } from "../collector.ts";
import { FALLBACK_GAP_MS, FALLBACK_MAX } from "./demand.ts";

const HOUR = 3_600_000;
const TERMS = Array.from({ length: 25 }, (_, i) => `phrase${i + 1}`);
const real = { fetch: globalThis.fetch, setTimeout: globalThis.setTimeout };

let feedStatus = 404;
let nodeWorks = true;
let feed: string[] = [];
let searches: { term: string; at: number }[] = [];

const atom = '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"></feed>';
const hours = (n: number) => mock.timers.tick(n * HOUR);
const state = (term: string) => demandQueries("reddit").find((q) => q.term === term)!;

beforeEach(() => {
  db.exec("DELETE FROM demand_queries; DELETE FROM demand_items; DELETE FROM plugin_accounts; DELETE FROM plugin_config");
  for (const id of ["reddit", "searxng"]) upsertPlugin(id, true, null);
  setConfig("reddit", "terms", TERMS.join(", "));
  setConfig("searxng", "url", "http://127.0.0.1:8888/search");
  setConfig("searxng", "mode", "managed");
  accounts.writeCredentials(accounts.create("searxng", "Local"), "searxng-key", ["key"], {});
  /* A feed token, so that Reddit is asked at the fast pace. */
  accounts.writeCredentials(accounts.create("reddit", "Feed"), "reddit-feed", ["feed"], {
    feed: JSON.stringify({ user: "example", feed: "0000" }),
  });
  [feedStatus, nodeWorks, feed, searches] = [404, true, [], []];

  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-01-01T00:00:00Z") });
  globalThis.setTimeout = ((fn: () => void, ms = 0) => {
    mock.timers.tick(ms);
    queueMicrotask(fn);
  }) as unknown as typeof setTimeout;
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.hostname === "www.reddit.com") {
      feed.push(url.searchParams.get("q")!);
      return new Response(atom, { status: feedStatus });
    }
    assert.equal(url.hostname, "127.0.0.1", `unexpected request to ${url.hostname}`);
    const term = url.searchParams.get("q")!.replace("site:reddit.com ", "");
    searches.push({ term, at: Date.now() });
    const results = [{ url: `https://www.reddit.com/r/example/comments/abc${term.slice(6)}/x/`, title: `About ${term}`, engines: ["e"] }];
    return Response.json({ results: nodeWorks ? results : [], unresponsive_engines: [] });
  }) as typeof fetch;
});

afterEach(() => {
  mock.timers.reset();
  Object.assign(globalThis, real);
});

test("a dead feed costs one batch of searches per six hours, however many phrases wait", async () => {
  const first = await collectReddit();
  assert.equal(first.ok, true);
  assert.equal(searches.length, FALLBACK_MAX);
  assert.equal(feed.length, 2, "two errors in a row are enough to stop asking Reddit");

  for (let i = 0; i < 11; i++) {
    hours(0.5);
    const quiet = await collectReddit();
    assert.deepEqual([quiet.ok, quiet.skipped], [true, true]);
  }
  assert.equal(searches.length, FALLBACK_MAX);
  assert.equal(state("phrase1").status, "ok", "a quiet run keeps the last answer");

  hours(1);
  await collectReddit();
  assert.equal(searches.length, 2 * FALLBACK_MAX);
});

test("every phrase gets its turn, oldest first, also when the search finds nothing", async () => {
  nodeWorks = false;
  for (let i = 0; i < 12; i++) {
    await collectReddit();
    hours(2);
  }
  const asked = searches.map((s) => s.term);
  assert.deepEqual(asked.slice(0, 25), TERMS);
  assert.deepEqual(asked.slice(25, 40), TERMS.slice(0, 15), "and then round again");
});

test("searches keep their gap when Reddit refuses on rate grounds", async () => {
  feedStatus = 429;
  await collectReddit();
  assert.equal(feed.length, 1);
  assert.equal(searches.length, FALLBACK_MAX);
  for (let i = 1; i < searches.length; i++)
    assert.ok(searches[i]!.at - searches[i - 1]!.at >= FALLBACK_GAP_MS);
});

test("a feed that works is asked every run and never touches the fallback or its clock", async () => {
  feedStatus = 200;
  await collectReddit();
  const perRun = feed.length;
  assert.ok(perRun >= 10);
  hours(0.5);
  await collectReddit();
  assert.equal(feed.length, 2 * perRun);
  assert.equal(new Set(feed).size, 2 * perRun, "the second run asks other phrases");
  assert.equal(searches.length, 0);
  assert.equal(configValue("reddit", "fallback_at"), null);
});
