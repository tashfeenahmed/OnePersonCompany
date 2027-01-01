import { plain } from "@/lib/plain";

/**
 * A SETTING'S OWN EXPLANATION, IN TWO PARTS.
 *
 * The server describes each setting in one long string: what it is, then
 * everything that can surprise you about it. The first sentence belongs under
 * the field. The rest belongs behind the "i" beside its label, where it is
 * still one press away. Nothing is dropped.
 *
 * Some of those strings stress a clause with capitals. A run of capital words
 * is set in sentence case here; names of settings, acronyms and anything with
 * a digit or an underscore are left exactly as they are. Code marks become
 * quotes, since nothing on these pages draws them as code.
 */
const KEEP = new Set([
  "AI", "API", "CDN", "CI", "CPU", "CSS", "CSV", "DNS", "EUR", "GPU", "GBP", "HTML", "HTTP", "HTTPS", "ID", "IDS", "IP",
  "JSON", "LAN", "MAC", "MCP", "MRR", "OPC", "PATH", "PDF", "RSS", "SEO", "SQL", "SSH", "TLS", "TTS", "UGC", "UI", "URL", "URLS", "USD", "UTC", "UTM", "VPS",
]);
/** Single words these strings stress. Listed rather than guessed, because one
 *  capital word on its own is far more often a name. */
const STRESSED = /(?<![\w./-])(?:ABSENT|ALL|ALWAYS|ANY|BOTH|COMPLETE|EVERY|EXCLUDED|FILESYSTEM|FIRST|FORWARD|IS|MERGE|NAME|NEVER|NO|NOT|NOW|ONE|ONLY|OWNER'S|SAME|SUM|THIS|WHAT|WHICH)(?![\w/=-])/g;
const SHOUT = /(?<![\w./-])[A-Z][A-Z'\u2019]*(?:[,:]? [A-Z][A-Z'\u2019]*)+(?![\w/=-])/g;

export function calm(text: string): string {
  return plain(text).replace(SHOUT, (run, at: number, all: string) => {
    const words = run.split(" ");
    const loud = words.filter(w => !KEEP.has(w.replace(/[^A-Z]/g, "")) && w.length > 1);
    if (loud.length < 2) return run;
    const before = all.slice(0, at).trimEnd();
    const starts = before === "" || /[.!?:]$/.test(before);
    return words
      .map((w, i) => {
        if (KEEP.has(w.replace(/[^A-Z]/g, "")) || w === "I") return w;
        const low = w.toLowerCase();
        return i === 0 && starts ? low[0].toUpperCase() + low.slice(1) : low;
      })
      .join(" ");
  })
    .replace(STRESSED, (word, at: number, all: string) => {
      const before = all.slice(0, at).trimEnd();
      const low = word.toLowerCase();
      return before === "" || /[.!?]$/.test(before) ? low[0].toUpperCase() + low.slice(1) : low;
    })
    .replace(/`([^`\n]+)`/g, "\u201c$1\u201d");
}

/** The first sentence, and everything after it. */
export function splitHint(text: string): { lead: string; rest: string } {
  const t = calm(text).trim();
  const end = /^(.{13,}?[.!?])\s+(?=[A-Z0-9"'\u201c`(])/.exec(t);
  if (!end || t.length < 140) return { lead: t, rest: "" };
  return { lead: end[1], rest: t.slice(end[0].length) };
}
