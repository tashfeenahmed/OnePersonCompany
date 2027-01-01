import { useEffect, useRef, type ReactNode } from "react";
import { Segmented, type SegmentedOption } from "@/components/Segmented";
import { cn } from "@/lib/utils";

/** What sits under a PageHeader: the page's one scroller, on the header's own
 *  left edge, with the lines kept to a length that can be read. */
export function TabBody({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 pt-3 pb-16 md:px-7">
      <div className={cn("w-full max-w-[1040px]", className)}>{children}</div>
    </div>
  );
}

/**
 * THE VIEWS INSIDE ONE TAB. The tabs in the header say where you are; this
 * says which side of it you are looking at, so it is the track and not a
 * second row of tabs. On a narrow screen the track slides sideways, and the
 * chosen view is brought into sight: an address can open the last one.
 */
export function ViewSwitch<K extends string | number>({ className, ...track }: {
  options: readonly SegmentedOption<K>[];
  value: K | null;
  onChange: (key: K) => void;
  label: string;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const seen = useRef<{ value: unknown; width: number }>(undefined);
  useEffect(() => {
    const el = box.current;
    /* Again when the track itself grows, as it does when a count arrives in a
       label, and never just because the page drew once more: that would undo a
       slide made by hand. */
    if (!el || (seen.current?.value === track.value && seen.current.width === el.scrollWidth)) return;
    seen.current = { value: track.value, width: el.scrollWidth };
    const on = el.querySelector<HTMLElement>("[data-selected=true]");
    /* Moved by hand and not with scrollIntoView, which would also scroll the
       page under somebody who is reading further down. */
    if (on) el.scrollLeft = on.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  });
  return (
    <div ref={box} className={cn("no-scrollbar max-w-full min-w-0 overflow-x-auto rounded-lg", className)}>
      <Segmented {...track} className="max-w-none" />
    </div>
  );
}
