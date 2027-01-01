import type { ReactNode } from "react";
import { Disclosure } from "@/components/Disclosure";
import { cn } from "@/lib/utils";

/**
 * THE PARTS EVERY "INSTALL IT HERE" PANEL SHARES. Three integrations can run a
 * copy of their service on this machine, and each has the same three things to
 * say about it: what it is doing, what is on disk, and what it printed.
 */

export type Tone = "ok" | "warn" | "bad" | "idle";

const DOT: Record<Tone, string> = {
  ok: "bg-ok",
  warn: "bg-warn",
  bad: "bg-destructive",
  idle: "bg-muted-foreground/50",
};
const INK: Record<Tone, string> = {
  ok: "text-ok-ink",
  warn: "text-warn-ink",
  bad: "text-bad-ink",
  idle: "text-muted-foreground",
};

/** A dot and a word. The word carries it; the dot is for finding it. */
export function StateWord({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("type-small inline-flex shrink-0 items-center gap-1.5", INK[tone], className)}>
      <span className={cn("size-1.5 shrink-0 rounded-full", DOT[tone])} aria-hidden />
      {children}
    </span>
  );
}

/** Small facts, each with its name. Empty ones are left out by the caller. */
export function Facts({ items, className }: { items: [label: string, value: ReactNode][]; className?: string }) {
  if (!items.length) return null;
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 [grid-template-columns:repeat(auto-fill,minmax(136px,1fr))]", className)}>
      {items.map(([label, value]) => (
        // A long address takes the whole line rather than breaking mid-word.
        <div
          key={label}
          className={cn("min-w-0", typeof value === "string" && value.length > 24 && value.includes("://") && "col-span-full")}
        >
          <dt className="type-meta text-muted-foreground">{label}</dt>
          <dd className="type-small wrap-anywhere">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The last lines of an install or a process, as it printed them. In a
 *  scroller of its own, so a thousand lines never push the buttons away. */
export function LogLines({ lines, open = false }: { lines: string[]; open?: boolean }) {
  if (!lines.length) return null;
  return (
    <Disclosure key={String(open)} summary="Log" defaultOpen={open} className="mt-3">
      <pre
        tabIndex={0}
        aria-label="Log"
        className="type-meta text-muted-foreground max-h-64 overflow-auto font-mono whitespace-pre-wrap"
      >
        {lines.join("\n")}
      </pre>
    </Disclosure>
  );
}
