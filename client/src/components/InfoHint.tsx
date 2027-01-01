import type { ReactNode } from "react";
import { Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * THE SECOND SENTENCE, ONE PRESS AWAY.
 *
 * Where a figure came from, what a tab is for, what a number leaves out: all
 * of it is worth having and none of it is worth reading twice, so it does not
 * sit on the page. It is a popover and not a tooltip because a tooltip cannot
 * be opened with a finger, and a caveat that only a mouse can reach is a
 * caveat that is not there.
 *
 * Two shapes of the same thing: the small "i" beside a title, or, with
 * `text`, a quiet underlined phrase for a notice that should be noticed.
 */
export function InfoHint({
  label,
  text,
  children,
  className,
  align = "start",
  wide = false,
}: {
  /** What it explains. Read out as the button's name. */
  label: string;
  /** Draw a text link with these words instead of the icon. */
  text?: ReactNode;
  children: ReactNode;
  className?: string;
  align?: "start" | "center" | "end";
  wide?: boolean;
}) {
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        aria-label={text ? undefined : label}
        className={cn(
          "text-muted-foreground hover:text-foreground data-[state=open]:text-foreground focus-visible:ring-ring outline-none focus-visible:ring-2",
          text
            ? "type-meta decoration-foreground/25 hover:decoration-foreground/60 rounded-sm underline underline-offset-[3px]"
            : "hover:bg-control data-[state=open]:bg-control relative grid size-6 shrink-0 place-items-center rounded-full transition-colors before:absolute before:-inset-1.5 before:content-['']",
          className,
        )}
      >
        {text ?? <Info className="size-3.5" strokeWidth={1.7} aria-hidden />}
      </PopoverTrigger>
      <PopoverContent align={align} aria-label={label} className={cn("space-y-2", wide && "w-96")}>
        {children}
      </PopoverContent>
    </Popover>
  );
}
