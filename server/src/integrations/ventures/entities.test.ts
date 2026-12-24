/** Matching projects named after a product and a platform to ventures. */
import test from "node:test";
import assert from "node:assert/strict";
import type { VentureRow } from "../../db.ts";
import { suggestFor, type Entity } from "./entities.ts";

const venture = (name: string, host: string | null = null): VentureRow =>
  ({ id: `v-${name}`, slug: name.toLowerCase().replace(/ /g, "-"), name, host, website: host ? `https://${host}` : "" }) as VentureRow;
const project = (label: string, host: string | null = null, plugin = "openpanel"): Entity => ({
  plugin, entity: `id-${label}`, label, host, account: "Main",
}) as Entity;

const roster = [venture("Acme", "acme.example"), venture("Acme Notes", "acmenotes.example"), venture("Bo", "bo.example"), venture("Planfinder", "planfinder.example")];
const offered = (v: VentureRow, entities: Entity[], all = roster) =>
  suggestFor(v, entities, new Set(), all).map((s) => `${s.label}${s.review ? "?" : ""}`).sort();

test("a product's projects are all found by name, whatever the platform", () => {
  const entities = ["Planfinder Web", "Planfinder Mobile", "planfinder-server", "PlanfinderDesktop", "Planfinder iOS App", "Planfinder"].map((l) => project(l, null, "glitchtip"));
  assert.equal(offered(roster[3]!, entities).length, 6);
  assert.ok(offered(roster[3]!, entities).every((l) => !l.endsWith("?")));
});

test("a short name matches itself and nothing longer", () => {
  assert.deepEqual(offered(roster[2]!, [project("Bo Web"), project("Boat Web"), project("Bo Peep Web"), project("Bobo Mobile")]), ["Bo Web"]);
});

test("a similar name goes to the venture it fits, and to no other", () => {
  const entities = [project("Acme Web"), project("Acme Notes Mobile"), project("Acmely Web")];
  assert.deepEqual(offered(roster[0]!, entities), ["Acme Web"]);
  assert.deepEqual(offered(roster[1]!, entities), ["Acme Notes Mobile"]);
});

test("a name that only begins the same is for review", () => {
  assert.deepEqual(offered(roster[3]!, [project("Planfinder Pro Web")]), ["Planfinder Pro Web?"]);
});

test("two ventures with one name are both asked, and neither in bulk", () => {
  const twins = [venture("Acme", "acme.example"), venture("Acme", "acme-two.example")];
  twins[1]!.id = "v-two";
  assert.deepEqual(offered(twins[0]!, [project("Acme Server")], twins), ["Acme Server?"]);
});

test("a domain decides before a name does", () => {
  const theirs = project("Acme Web", "https://planfinder.example");
  assert.deepEqual(offered(roster[0]!, [theirs]), [], "it is Planfinder's site, whatever it is called");
  assert.deepEqual(offered(roster[3]!, [theirs]), ["Acme Web"]);
});
