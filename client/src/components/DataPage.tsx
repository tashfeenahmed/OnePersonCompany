import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { InfoHint } from "@/components/InfoHint";
import { SubTabs, type SubTab } from "@/components/TabStrip";
import { day as dayText } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * THE PARTS A PAGE OF RECORDS IS MADE OF: the scroller under the header, one
 * headline figure, one labelled field, and a table with no rules in it. The
 * ledger, the activity record, the outputs and the snapshots all read the same
 * way because they are all built from these.
 */

/** Everything under a page's header. The header stays; this scrolls. */
export function PageBody({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-16 md:px-7" role={label ? "region" : undefined} aria-label={label}>
      <div className={cn("w-full max-w-[1440px] space-y-4", className)}>{children}</div>
    </div>
  );
}

/** The tabs under a page's title. A strip that runs off a phone's edge is
 *  scrolled to the tab that is open, which is otherwise the one cut in half. */
export function PageTabs({ tabs, activeKey }: { tabs: readonly SubTab[]; activeKey: string | null }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    host.current?.querySelector("[data-selected='true']")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeKey, tabs.length]);
  return <div ref={host}><SubTabs tabs={tabs} activeKey={activeKey} className="mt-1.5 mb-0 -ml-2.5" /></div>;
}

/** One figure, the words for it, and what it leaves out. */
export function Figure({ value, children, info, infoLabel = "About this figure", small = false, className }: { value: ReactNode; children: ReactNode; info?: ReactNode; infoLabel?: string; small?: boolean; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <div className={cn(small ? "type-figure-sm" : "type-figure", "tabular-nums")}>{value}</div>
      <div className="type-small text-muted-foreground mt-0.5 flex items-center gap-0.5">
        <span className="min-w-0">{children}</span>
        {info && <InfoHint label={infoLabel} className="-my-1">{info}</InfoHint>}
      </div>
    </div>
  );
}

/**
 * ONE BAR PER DAY, ACROSS THE WHOLE WIDTH. The bars share the width they have,
 * so ninety days still draw on a phone. The day under the pointer, the finger
 * or the arrow keys is said in words on the line under the chart.
 */
export function DayBars({ days, label, className }: { days: { day: string; n: number; text: string }[]; label: string; className?: string }) {
  const [at, setAt] = useState<number | null>(null);
  const max = Math.max(...days.map((d) => d.n), 1);
  const point = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(days.length - 1, Math.floor(((e.clientX - box.left) / box.width) * days.length))));
  };
  const on = at === null ? null : days[at];
  return (
    <div className={className}>
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={1}
        aria-valuemax={days.length}
        aria-valuenow={(at ?? days.length - 1) + 1}
        aria-valuetext={(on ?? days.at(-1))?.text}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const step = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (!step) return;
          e.preventDefault();
          setAt((was) => Math.max(0, Math.min(days.length - 1, (was ?? (step > 0 ? -1 : days.length)) + step)));
        }}
        className="focus-visible:ring-ring flex h-14 touch-pan-y items-end rounded-md outline-none focus-visible:ring-2"
      >
        {days.map((d, i) => (
          <span key={d.day} className="flex h-full min-w-0 flex-1 items-end justify-center">
            <span
              className="min-h-[2px] w-[72%] max-w-12 rounded-t-[3px] transition-opacity duration-150"
              style={{ height: `${(d.n / max) * 100}%`, background: d.n ? "var(--chart-line-1)" : "var(--control-hover)", opacity: at === null || at === i ? 1 : 0.4 }}
            />
          </span>
        ))}
      </div>
      <div className="type-meta text-muted-foreground relative mt-1.5 flex min-h-4 justify-between gap-3">
        {on ? <span className="text-foreground min-w-0 truncate">{on.text}</span> : (
          <><span>{days.length > 0 && dayText(days[0]!.day)}</span><span>{days.length > 1 && dayText(days.at(-1)!.day)}</span></>
        )}
      </div>
    </div>
  );
}

/** A control with its name over it. */
export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block min-w-0", className)}>
      <span className="type-small text-muted-foreground mb-1 block">{label}</span>
      {children}
    </label>
  );
}

/** One filter of several that can be on together. */
export function FilterChip({ on, onClick, children, count, title }: { on: boolean; onClick: () => void; children: ReactNode; count?: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={cn(
        "type-small focus-visible:ring-ring inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2",
        on ? "bg-primary text-primary-foreground font-medium" : "bg-control hover:bg-control-hover",
      )}
    >
      {children}
      {count !== undefined && <span className={cn("tabular-nums", !on && "text-muted-foreground")}>{count}</span>}
    </button>
  );
}

export type Column = { label: string; right?: boolean; className?: string; hidden?: boolean };

/**
 * A TABLE WITH NO LINES. Rows are told apart by their own height and by the
 * tint under the pointer. Under `md` the head goes and each row becomes a
 * small block of its own: a table that has to be scrolled sideways on a phone
 * hides exactly the columns somebody opened it for.
 */
export function DataTable({ columns, children, label, className }: { columns: Column[]; children: ReactNode; label: string; className?: string }) {
  return (
    <table aria-label={label} className={cn("w-full border-separate border-spacing-0 max-md:block", className)}>
      <thead className="type-meta text-muted-foreground max-md:sr-only">
        <tr>
          {columns.map((c, i) => (
            <th key={c.label || i} scope="col" className={cn("px-2 pb-2 text-left font-normal whitespace-nowrap first:pl-3 last:pr-3", c.right && "text-right", c.className)}>
              {c.hidden ? <span className="sr-only">{c.label}</span> : c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="max-md:block">{children}</tbody>
    </table>
  );
}

export function DataRow({ children, className, ...rest }: React.ComponentProps<"tr">) {
  return (
    <tr
      className={cn(
        "max-md:flex max-md:flex-wrap max-md:items-baseline max-md:gap-x-3 max-md:gap-y-1 max-md:py-2.5",
        "md:[&>td]:transition-colors md:hover:[&>td]:bg-control/60 [&>td:first-child]:md:rounded-l-lg [&>td:last-child]:md:rounded-r-lg",
        className,
      )}
      {...rest}
    >
      {children}
    </tr>
  );
}

/** `name` is what the column is called, drawn beside the value on a phone,
 *  where there is no head to read it from. */
export function DataCell({ children, className, right, name, ...rest }: React.ComponentProps<"td"> & { right?: boolean; name?: string }) {
  return (
    <td className={cn("type-body align-top md:px-2 md:py-1 md:first:pl-3 md:last:pr-3", right && "md:text-right tabular-nums", className)} {...rest}>
      {name && <span className="type-small text-muted-foreground mr-1 md:hidden">{name}</span>}
      {children}
    </td>
  );
}

/** A row that opens: the whole line is the button, and what it opens sits
 *  under it in the same panel. */
export function FoldRow({ open, onToggle, children, detail }: { open: boolean; onToggle: () => void; children: ReactNode; detail: ReactNode }) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          "hover:bg-control/60 focus-visible:ring-ring flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 outline-none focus-visible:ring-2",
          open && "bg-control hover:bg-control",
        )}
      >
        <ChevronRight aria-hidden className={cn("text-muted-foreground mt-[3px] size-3.5 shrink-0 transition-transform duration-150", open && "rotate-90")} strokeWidth={1.8} />
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">{children}</span>
      </button>
      {open && <div className="dashboard-enter px-2.5 pt-3 pb-5 sm:pl-[34px]">{detail}</div>}
    </div>
  );
}
