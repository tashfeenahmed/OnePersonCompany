import { useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * ONE WAY TO FOLD SOMETHING AWAY: a chevron, the words, and nothing round
 * them. It replaces the native triangle, the bordered strip and the mono row
 * that four screens had each drawn for the same idea.
 */
export function Disclosure({
  summary,
  children,
  defaultOpen = false,
  className,
  bodyClassName,
  lazy = false,
  id,
}: {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  bodyClassName?: string;
  /** Mount the contents only once opened, for a fold that fetches. */
  lazy?: boolean;
  id?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <details
      id={id}
      open={open}
      onToggle={e => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open); }}
      className={cn("group/fold", className)}
    >
      <summary className="type-small text-muted-foreground hover:text-foreground focus-visible:ring-ring -mx-1.5 inline-flex cursor-pointer list-none items-center gap-1.5 rounded-md px-1.5 py-1 outline-none select-none focus-visible:ring-2 [&::-webkit-details-marker]:hidden">
        <ChevronRight className="size-3.5 shrink-0 transition-transform duration-150 group-open/fold:rotate-90" strokeWidth={1.8} aria-hidden />
        {summary}
      </summary>
      {(!lazy || open) && <div className={cn("pt-2.5", bodyClassName)}>{children}</div>}
    </details>
  );
}
