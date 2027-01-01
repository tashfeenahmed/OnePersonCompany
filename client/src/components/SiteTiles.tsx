import { HostMark } from "@/components/HostMark";
import type { SiteTile } from "@/data/widgets";
import { cn } from "@/lib/utils";

/**
 * ONE SMALL CARD PER WEBSITE — the Search board's "how is each site doing"
 * read at a glance: the favicon and the name, one figure large, its days as
 * bars, and three small figures under them. Everything arrives formatted. The
 * tiles have no box of their own: the card they stand on is the box.
 */
export function SiteTiles({ sites, caption }: { sites: SiteTile[]; caption?: string }) {
  return (
    <div className="mt-1">
      <div className="grid gap-x-8 gap-y-7 [grid-template-columns:repeat(auto-fill,minmax(min(100%,172px),1fr))]">
        {sites.map((s) => (
          <div key={s.label} className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <HostMark host={s.host ?? s.label} size={20} fallback />
              <span className="type-card truncate" title={s.label}>
                {s.label}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="type-figure-sm">{s.value}</span>
              <span className="type-meta text-muted-foreground">{s.unit}</span>
              {s.change && (
                <span
                  className={cn(
                    "type-meta ml-auto font-medium tabular-nums",
                    s.change.good === true && "text-ok-ink",
                    s.change.good === false && "text-bad-ink",
                    s.change.good === null && "text-muted-foreground",
                  )}
                >
                  {s.change.text}
                </span>
              )}
            </div>
            {s.bars && s.bars.length > 1 && <TileBars values={s.bars} />}
            {s.figures && s.figures.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {s.figures.slice(0, 3).map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <div className="type-small truncate font-medium tabular-nums">{value}</div>
                    <div className="type-meta text-muted-foreground truncate">{label}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {caption && <p className="type-meta text-muted-foreground mt-3">{caption}</p>}
    </div>
  );
}

/** The site's days as bars, scaled to its own busiest day — a shape, not an
 *  axis: two tiles' bars are not comparable, the figures above them are. */
function TileBars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex h-7 items-end gap-px" aria-hidden>
      {values.map((v, i) => (
        <span
          key={i}
          className="min-h-px flex-1 rounded-t-[1px]"
          style={{ height: `${(v / max) * 100}%`, background: "var(--chart-line-1)", opacity: v ? 0.85 : 0.2 }}
        />
      ))}
    </div>
  );
}
