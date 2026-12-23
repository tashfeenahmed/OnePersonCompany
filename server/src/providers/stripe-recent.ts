import { getPlugin, writeStripeCharges } from "../db.ts";
import { intervalMinutes } from "../integrations/deploy/cadence.ts";
import { keyAccounts, recentPaidCharges } from "./stripe.ts";

/** The regular collector owns revenue, attribution and history. This timer
 * only refreshes recent paid charges, which OPC and the Frame both list. */
export function startRecentStripeCharges(defaultMinutes: number) {
  if (defaultMinutes <= 0) return;
  let running = false;
  async function poll() {
    if (running) return;
    running = true;
    try {
      if (!getPlugin("stripe")?.connected || intervalMinutes("stripe", defaultMinutes) === null) return;
      const accounts = keyAccounts("collect_recent_stripe_charges");
      await Promise.all(accounts.map(async ({ account, key }) => {
        try {
          const observedAt = new Date().toISOString();
          const charges = await recentPaidCharges(key, account.id, observedAt);
          writeStripeCharges(charges, observedAt, "recent");
        } catch (error) {
          console.warn("[stripe] Recent charge check failed for account", account.id, error instanceof Error ? error.name : "Error");
        }
      }));
    } catch (error) {
      console.warn("[stripe] Recent charge check unavailable", error instanceof Error ? error.name : "Error");
    } finally {
      running = false;
    }
  }
  setInterval(poll, 30_000).unref();
}
