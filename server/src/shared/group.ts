/** Rows by a key, in the order they came. */
export function groupBy<T, K>(rows: readonly T[], keyOf: (row: T) => K): Map<K, T[]> {
  const out = new Map<K, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const held = out.get(key);
    if (held) held.push(row);
    else out.set(key, [row]);
  }
  return out;
}
