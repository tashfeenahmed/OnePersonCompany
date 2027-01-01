import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * ONE ANSWER OUT OF SEVERAL, where each answer needs a sentence. A round mark,
 * the name and what it means. It saves on press, so
 * it is a button that says whether it is pressed and not a form field.
 */
export function Choice({
  selected,
  title,
  note,
  aside,
  children,
  className,
  ...rest
}: {
  selected: boolean;
  title: ReactNode;
  note?: ReactNode;
  /** A short state on the right of the name. */
  aside?: ReactNode;
  children?: ReactNode;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "title">) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "focus-visible:ring-ring flex w-full min-w-0 items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors outline-none focus-visible:ring-2 disabled:cursor-default",
        !selected && "enabled:hover:bg-control",
        className,
      )}
      {...rest}
    >
      <span
        aria-hidden
        className={cn(
          "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full",
          selected ? "bg-foreground" : "bg-control-hover",
        )}
      >
        {selected && <span className="bg-background size-1.5 rounded-full" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className="type-card">{title}</span>
          {aside}
        </span>
        {note && <span className="type-small text-muted-foreground mt-0.5 block">{note}</span>}
        {children}
      </span>
    </button>
  );
}
