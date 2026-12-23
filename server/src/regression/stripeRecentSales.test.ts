import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate } from "node:timers/promises";
import { create, writeCredentials } from "../accounts.ts";
import { setConfig, stripeRecentCharges, upsertPlugin, writeStripeCharges } from "../db.ts";
import { startRecentStripeCharges } from "../providers/stripe-recent.ts";
import { stripeRoutes } from "../routes/stripe.ts";

test("recent payments reach the sales API before the full sync and reconcile by charge ID", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: new Date("2026-11-15T12:00:00Z") });
  upsertPlugin("stripe", true, null);
  const account = create("stripe", "Fixture");
  writeCredentials(account, "test-stripe", ["key"], { key: "test-only" });

  const paid = { id: "ch_fixture_paid", created: Date.now() / 1000, amount: 1500,
    currency: "usd", status: "succeeded", paid: true, captured: true };
  let refund = 0;
  const requests: URL[] = [];
  t.mock.method(globalThis, "fetch", async (input: string, options: RequestInit) => {
    const url = new URL(input);
    requests.push(url);
    assert.equal(url.pathname, "/v1/charges");
    assert.equal(options.method, "GET");
    return Response.json({ data: [
      { ...paid, amount_refunded: refund },
      { ...paid, id: "ch_fixture_authorised", captured: false },
      { ...paid, id: "ch_fixture_declined", paid: false, status: "failed" },
    ], has_more: false });
  });
  const readSales = async () => {
    const response = await stripeRoutes.request("/?days=30");
    assert.equal(response.status, 200);
    const data = await response.json() as { recent: { id: string; paid: boolean; refunded: boolean; product: string | null }[] };
    return data.recent.filter(r => r.paid && !r.refunded);
  };
  startRecentStripeCharges(30);
  const tick = async () => { t.mock.timers.tick(30_000); await setImmediate(); };

  assert.deepEqual(await readSales(), []);
  await tick();
  assert.equal(requests.length, 1);
  assert.equal(Number(requests[0]!.searchParams.get("created[lte]")), Date.now() / 1000);
  const [sale] = await readSales();
  assert.equal(sale?.id, paid.id);
  assert.equal(sale?.product, null);

  // A slower full scan may finish with an older status but the product name.
  const full = { id: paid.id, accountId: account.id, amount: 15, currency: "usd", status: "pending",
    paid: false, refunded: false, createdAt: new Date(paid.created * 1000).toISOString(), product: "Example",
    description: null, emailMasked: null, failureCode: null, failureMessage: null, outcomeType: null };
  writeStripeCharges([full], "2026-11-15T11:59:59.000Z");
  await tick();
  assert.deepEqual((await readSales()).map(r => [r.id, r.product]), [[paid.id, "Example"]]);
  refund = 1500;
  await tick();
  writeStripeCharges([{ ...full, paid: true, status: "succeeded" }], "2026-11-15T12:01:05.000Z");
  assert.deepEqual(await readSales(), []);
  assert.equal(stripeRecentCharges(10).total, 1);

  setConfig("stripe", "collect_interval_minutes", "0");
  await tick();
  assert.equal(requests.length, 3);
});
