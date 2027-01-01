import { strict as assert } from "node:assert";
import { test } from "node:test";
import { plain, plainDeep } from "./plain.ts";

test("joins, ranges and missing values lose their long dashes", () => {
  assert.equal(plain("—"), "-");
  assert.equal(plain("MRR $5/mo — this × 12"), "MRR $5/mo, this × 12");
  assert.equal(plain("SEO review — Ledgerly", ": "), "SEO review: Ledgerly");
  assert.equal(plain("3 Dec – 1 Jan"), "3 Dec to 1 Jan");
  assert.equal(plain("9–5"), "9 to 5");
});

test("text without one is returned as it was, and objects keep their identity", () => {
  const def = { name: "Views", rows: [["a", "b"]], href: "https://x.test/a—b" };
  assert.equal(plain("a-b"), "a-b");
  assert.equal(plainDeep(def), def);
  const dashed = { value: "—", href: "https://x.test/a—b" };
  assert.deepEqual(plainDeep(dashed), { value: "-", href: "https://x.test/a—b" });
  assert.equal(plainDeep(dashed), plainDeep(dashed));
});
