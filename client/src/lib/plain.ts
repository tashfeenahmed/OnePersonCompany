/**
 * THE APP'S OWN WORDS WITHOUT LONG DASHES.
 *
 * Many figures arrive with a sentence built somewhere else: a collector, a
 * server route, a widget builder. Those join their clauses with an em dash and
 * write a missing value as one. On screen a clause is joined with a comma, a
 * range says "to", and a missing value is a hyphen. This is done where the
 * words are drawn, so the thousands of places that write them need not agree.
 *
 * For text the app wrote. Never for somebody's mail, chat or notes: those are
 * quoted, and a quotation is not tidied.
 */
export function plain(text: string, join = ", "): string {
  if (!/[—–]/.test(text)) return text;
  const t = text.trim();
  if (t === "—" || t === "–") return "-";
  return text
    .replace(/\s+—\s+/g, join)
    .replace(/\s+–\s+/g, " to ")
    .replace(/(\d)–(\d)/g, "$1 to $2")
    .replace(/[—–]/g, "-");
}

const seen = new WeakMap<object, unknown>();

/** The same for everything inside a widget definition. Kept per object, since
 *  a board draws the same definitions on every render. */
export function plainDeep<T>(value: T): T {
  if (typeof value === "string") return plain(value) as T;
  if (value === null || typeof value !== "object") return value;
  const known = seen.get(value);
  if (known) return known as T;
  let changed = false;
  const copy: unknown = Array.isArray(value)
    ? value.map(v => { const next = plainDeep(v); if (next !== v) changed = true; return next; })
    : Object.getPrototypeOf(value) === Object.prototype
      ? Object.fromEntries(Object.entries(value).map(([k, v]) => {
          const next = k === "href" || k === "image" || k === "id" || k === "key" ? v : plainDeep(v);
          if (next !== v) changed = true;
          return [k, next];
        }))
      : value;
  const out = changed ? copy : value;
  seen.set(value, out);
  return out as T;
}
