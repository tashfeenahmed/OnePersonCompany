import test from "node:test";
import assert from "node:assert/strict";
import { inBackground } from "./background.ts";

test("a slow collection answers early, runs once, and takes in what was added meanwhile", async () => {
  let runs = 0;
  let release = () => {};
  const collect = inBackground(async () => {
    runs++;
    if (runs === 1) await new Promise<void>((r) => (release = r));
    return { ok: true, note: `run ${runs}` };
  }, 20);
  assert.match((await collect()).note!, /Still reading/);
  assert.match((await collect()).note!, /Still reading/);
  assert.equal(runs, 1, "the second call started nothing");
  release();
  await new Promise((r) => setImmediate(r));
  assert.equal(runs, 2, "but it is given a pass of its own");
  assert.equal((await collect()).note, "run 3");
});

test("a collector that throws is a failed result and does not block the next one", async () => {
  let n = 0;
  const collect = inBackground(async () => {
    if (++n === 1) throw new Error("no");
    return { ok: true };
  });
  assert.deepEqual(await collect(), { ok: false, error: "no" });
  assert.deepEqual(await collect(), { ok: true });
});
