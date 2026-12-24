/**
 * Work through a list a few at a time, and stop when told to.
 *
 * `work` returns false to stop the pass: nothing new is started and what is
 * already running finishes. It must not throw; a caller that wants one item's
 * failure to be that item's own catches it inside.
 */
export async function pool<T>(items: T[], width: number, work: (item: T) => Promise<boolean | void>): Promise<void> {
  let next = 0;
  let stopped = false;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (!stopped && next < items.length) {
        const item = items[next++]!;
        if ((await work(item)) === false) stopped = true;
      }
    }),
  );
}

/**
 * When to stop asking one instance about the rest of its projects.
 *
 * A refusal of the credential is every project's answer, so it stops at once.
 * A failure of the server is not: one heavy project can time out or answer 500
 * on its own while the others are fine. Only three of those in a row, with
 * nothing read in between, are the instance.
 */
export function breaker(limit = 3) {
  let strikes = 0;
  let why: unknown = null;
  return {
    /** The error that stopped it, or null while it is worth going on. */
    get stopped() {
      return why;
    },
    ok() {
      strikes = 0;
    },
    /** Tell it about a failure. `status` 0 is "no answer at all". */
    failed(err: unknown, status: number | null) {
      if (status === 401 || status === 429) why ??= err;
      else if (status === 0 || (status !== null && status >= 500)) {
        if (++strikes >= limit) why ??= err;
      } else strikes = 0;
    },
  };
}
