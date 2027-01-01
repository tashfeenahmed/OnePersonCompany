import type { ReactNode } from "react";
import { SelectionPill } from "@/components/interactions/SelectionPill";
import { cn } from "@/lib/utils";

export type SegmentedOption<K extends string | number> = {
  key: K;
  label: ReactNode;
  /** The full words, when the label is an abbreviation. */
  name?: string;
  title?: string;
  /** Extra classes for the chosen state, for an option that carries a tone. */
  tone?: string;
};

/**
 * ONE OF A FEW, ON A TRACK. For a range, a mode or a level; never for
 * navigation, which is the tab strip's job. The two are drawn differently on
 * purpose: a tab changes where you are, this changes what you are looking at.
 */
export function Segmented<K extends string | number>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly SegmentedOption<K>[];
  value: K | null;
  onChange: (key: K) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("bg-control relative inline-flex h-8 max-w-full items-center rounded-lg p-0.5", className)}>
      <SelectionPill value={value} className="bg-background dark:bg-[color-mix(in_oklab,var(--foreground)_17%,transparent)]" />
      {options.map(o => {
        const selected = o.key === value;
        return (
          <button
            key={String(o.key)}
            type="button"
            data-selected={selected}
            aria-pressed={selected}
            aria-label={o.name}
            title={o.title}
            onClick={() => onChange(o.key)}
            className={cn(
              "selection-control type-small text-muted-foreground hover:text-foreground focus-visible:ring-ring h-7 min-w-8 rounded-[7px] px-2.5 whitespace-nowrap outline-none focus-visible:ring-2",
              selected && "text-foreground font-medium",
              selected && o.tone,
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
