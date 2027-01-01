import type { ComponentProps, ReactNode } from "react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/**
 * WHAT SITS UNDER A PAGE HEADER: the one scroller, on the header's gutters, so
 * the first line of a page starts under its title and not somewhere in the
 * middle. The parts inside are separated by space, never by a line.
 */
export function PageBody({ children, className, width = "wide" }: {
  children: ReactNode;
  className?: string;
  /** `text` for a page that is read rather than scanned. */
  width?: "wide" | "text";
}) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-16 md:px-7">
      <div className={cn("flex w-full flex-col gap-8", width === "wide" ? "max-w-[1440px]" : "max-w-[760px]", className)}>
        {children}
      </div>
    </div>
  );
}

/** A refusal or a failure, in the words it came with. */
export function Problem({ children, className }: { children: ReactNode; className?: string }) {
  return <p role="alert" className={cn("bg-bad-bg text-bad-ink type-small rounded-lg px-3 py-2", className)}>{children}</p>;
}

/** What a page says while it has nothing to draw yet, or nothing at all. */
export function Quiet({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("type-small text-muted-foreground", className)}>{children}</p>;
}

/** The state of one thing. Never the only way the state is said. */
export function StateDot({ state, className }: { state: "ok" | "warn" | "bad" | "off"; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-1.5 shrink-0 rounded-full",
        state === "ok" && "bg-ok",
        state === "warn" && "bg-warn",
        state === "bad" && "bg-destructive",
        state === "off" && "bg-line-strong",
        className,
      )}
    />
  );
}

/** One figure on a tint of its own. */
export function Stat({ label, value, note, tone, small }: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: "bad" | "warn";
  small?: boolean;
}) {
  return (
    <div className={cn("surface min-w-0 p-4", !small && "sm:p-5")}>
      <p className="type-small text-muted-foreground truncate">{label}</p>
      <p className={cn(small ? "type-figure-sm mt-0.5" : "type-figure mt-1", tone === "bad" && "text-bad-ink", tone === "warn" && "text-warn-ink")}>
        {value}
      </p>
      {note && <p className="type-meta text-muted-foreground mt-0.5">{note}</p>}
    </div>
  );
}

/** One of a few, or several of a few. The chosen one is a shade darker AND
 *  carries a tick of its own, so the state never rests on shade alone. */
export function Choice({ on, className, ...props }: { on: boolean } & ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-pressed={on}
      className={cn(
        "focus-visible:ring-ring flex text-left outline-none transition-colors focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50",
        on
          ? "bg-secondary in-[.surface]:bg-control-hover text-foreground"
          : "bg-card in-[.surface]:bg-control text-muted-foreground hover:bg-card-hover in-[.surface]:hover:bg-control-hover hover:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

/** A label, its control, and at most one line about it. */
export function Field({ label, optional, htmlFor, id, hint, children }: {
  label: string;
  optional?: boolean;
  htmlFor?: string;
  id?: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid content-start gap-2">
      <Label htmlFor={htmlFor} id={id}>
        {label}
        {optional && <span className="type-meta text-muted-foreground font-normal">Optional</span>}
      </Label>
      {children}
      {hint && <p className="type-meta text-muted-foreground">{hint}</p>}
    </div>
  );
}
