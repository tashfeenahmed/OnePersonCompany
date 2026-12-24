/**
 * A collector that answers soon and finishes later.
 *
 * Saving a credential and pressing Collect both wait for the collector, and so
 * does the scheduler's queue. Reading a large organisation at a polite pace
 * takes minutes, which is longer than a browser or a proxy will wait. So the
 * caller gets the result when it is quick, and "still reading" when it is not.
 *
 * ONE RUN AT A TIME. A call during a run does not start another against the same
 * instance; it asks for one more pass when this one ends, because an account
 * added a moment ago is not in it. A pass with nothing due is one request.
 */
import type { CollectResult } from "../integrations/manifest.ts";

export function inBackground(run: () => Promise<CollectResult>, answerAfterMs = 12_000): () => Promise<CollectResult> {
  let running: Promise<CollectResult> | null = null;
  let again = false;
  const work = async (): Promise<CollectResult> => {
    let last: CollectResult;
    do {
      again = false;
      last = await run().catch((err) => ({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    } while (again);
    return last;
  };
  return async () => {
    if (running) again = true;
    else
      running = work().finally(() => {
        running = null;
      });
    let timer: NodeJS.Timeout | undefined;
    const later = new Promise<CollectResult>((resolve) => {
      timer = setTimeout(
        () => resolve({ ok: true, note: "Still reading. The rest arrives in the next few minutes." }),
        answerAfterMs,
      );
    });
    try {
      return await Promise.race([running, later]);
    } finally {
      clearTimeout(timer);
    }
  };
}
