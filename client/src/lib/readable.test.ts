import assert from "node:assert/strict";
import { test } from "node:test";
import { eventTitle, readable } from "./readable.ts";

test("a feed line reads like a sentence and its amount like every other amount", () => {
  assert.equal(eventTitle("38 payments taken · 1,126.00 USD"), "38 payments taken · $1,126.00");
  assert.equal(eventTitle("15.20 EUR refunded"), "€15.20 refunded");
  assert.equal(eventTitle("new signup"), "New signup");
  assert.equal(eventTitle("seo run done: SEO review"), "SEO run done: SEO review");
});

test("a dollar that is not the US one keeps its letters", () => {
  assert.equal(eventTitle("10.00 AUD refunded"), "A$10.00 refunded");
});

test("an address at the start of a line is left as it is", () => {
  assert.equal(eventTitle("site.example: site check failed"), "site.example: site check failed");
});

test("a note's field names become words", () => {
  assert.equal(readable("`declined` and `new30d` are not added"), "Declined and new in 30 days are not added");
});

test("a word that replaced a field name starts its sentence with a capital", () => {
  assert.equal(readable("Half are exact. `exact` says which."), "Half are exact. The time shown says which.");
  assert.equal(readable("Ask the host, e.g. site.example. site.example answers."), "Ask the host, e.g. site.example. site.example answers.");
});
