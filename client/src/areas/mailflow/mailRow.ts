import { cn } from "@/lib/utils";

/** A list row, the same shape and the same shade on every tab. Lists carry
 *  `-mx-2.5` so the words in a row line up with the words above them. */
export const MAIL_ROW = "flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left";
export const MAIL_ROW_BUTTON = cn(MAIL_ROW, "hover:bg-control/60 focus-visible:ring-ring outline-none focus-visible:ring-2");
