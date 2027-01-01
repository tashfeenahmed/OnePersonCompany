import { day } from "@/lib/format";
import { plain } from "@/lib/plain";

/** A stored state word the way a label prints it: "too early" is "Too early".
 *  Only the first letter moves, so a name inside it keeps its own capitals. */
export function sentence(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** A line the server wrote for its own log, said the way the rest of the page
 *  is: its bare dates as dates and its dots as commas. */
export function logLine(text: string): string {
  return plain(text)
    .replace(/\b\d{4}-\d{2}-\d{2}\b(?!T)/g, (d) => day(d, { year: true }))
    .replace(/ · /g, ", ");
}
