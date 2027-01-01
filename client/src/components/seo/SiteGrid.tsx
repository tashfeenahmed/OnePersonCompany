import { HostMark } from "@/components/HostMark";
import { VentureMark } from "@/components/VentureChrome";
import type { SiteCard } from "@/data/widgets";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * EVERY WEBSITE AS A SMALL CARD — the SEO board's picture of the portfolio.
 *
 * The favicon and the name, the audit's letter in a ring, the search clicks
 * with their own line, and three small figures. Read across the grid, not down
 * a table: which site is healthy, which is earning, which is neither. The grid
 * is open: it already stands on a card, so a site is told from the next one by
 * the space between them.
 *
 * THE RING IS A LETTER, NOT A SCORE. It fills by grade (A whole, D a
 * quarter) so the eye finds the bad ones; the rule behind the letter is the
 * builder's and is on the card's caption.
 */
const GRADE_TONE: Record<string, string> = {
  A: "text-ok-ink",
  B: "text-ok-ink",
  C: "text-warn-ink",
  D: "text-bad-ink",
};
const GRADE_FILL: Record<string, number> = { A: 1, B: 0.75, C: 0.5, D: 0.25 };

function Ring({ grade }: { grade: SiteCard["grade"] }) {
  const R = 15;
  const C = 2 * Math.PI * R;
  const fill = grade ? GRADE_FILL[grade]! : 0;
  return (
    <div className={cn("relative size-[38px] shrink-0", grade ? GRADE_TONE[grade] : "text-muted-foreground")}>
      <svg viewBox="0 0 38 38" className="size-full -rotate-90" aria-hidden>
        <circle cx="19" cy="19" r={R} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={4} />
        {fill > 0 && (
          <circle
            cx="19"
            cy="19"
            r={R}
            fill="none"
            stroke="currentColor"
            strokeWidth={4}
            strokeLinecap="round"
            strokeDasharray={`${C * fill} ${C}`}
          />
        )}
      </svg>
      <span className="absolute inset-0 grid place-items-center type-card font-semibold">{grade ?? "-"}</span>
    </div>
  );
}

function Spark({ values }: { values: number[] }) {
  const W = 100;
  const H = 22;
  const max = Math.max(...values, 1);
  const pts = values
    .map((v, i) => `${((i / Math.max(1, values.length - 1)) * W).toFixed(1)},${(H - 1 - (v / max) * (H - 2)).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-[22px] w-full" style={{ color: "var(--chart-line-1)" }} aria-hidden>
      <polygon points={`0,${H} ${pts} ${W},${H}`} fill="currentColor" opacity={0.12} />
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={1.4} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

function Mark({ venture, host, size }: { venture?: string | null; host: string; size: number }) {
  const { state } = useStore();
  const v = venture ? state.ventures.find((x) => x.id === venture) : undefined;
  return v ? <VentureMark venture={v} size={size} /> : <HostMark host={host} size={size} />;
}

export function SiteGrid({
  sites,
  quiet,
  caption,
}: {
  sites: SiteCard[];
  quiet?: { name: string; host: string; venture?: string | null }[];
  caption?: string;
}) {
  if (!sites.length && !quiet?.length) return <p className="type-small text-muted-foreground mt-1">No sites yet.</p>;
  return (
    <div className="mt-1">
      <div className="grid gap-x-8 gap-y-7 [grid-template-columns:repeat(auto-fill,minmax(min(100%,200px),1fr))]">
        {sites.map((s) => (
          <article key={s.host} className="flex min-w-0 flex-col gap-2">
            <div className="flex items-center gap-2">
              <Mark venture={s.venture} host={s.host} size={20} />
              <div className="min-w-0 flex-1">
                <div className="type-card truncate">{s.name}</div>
                <div className="type-meta text-muted-foreground truncate">{s.gradeNote}</div>
              </div>
              <Ring grade={s.grade} />
            </div>
            <div>
              <div className="flex items-baseline gap-1.5">
                <span className="type-figure-sm">{s.clicks}</span>
                <span className="type-meta text-muted-foreground">clicks</span>
                {s.change !== null && (
                  <span
                    className={cn(
                      "type-meta ml-auto font-medium tabular-nums",
                      s.change > 0 ? "text-ok-ink" : s.change < 0 ? "text-bad-ink" : "text-muted-foreground",
                    )}
                  >
                    {s.change > 0 ? "▲" : s.change < 0 ? "▼" : ""} {Math.abs(Math.round(s.change * 100))}%
                  </span>
                )}
              </div>
              <div className="mt-1">{s.spark && s.spark.length > 1 ? <Spark values={s.spark} /> : <div className="h-[22px]" />}</div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {s.stats.map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <div className="type-small truncate font-medium tabular-nums">{value}</div>
                  <div className="type-meta text-muted-foreground truncate">{label}</div>
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
      {!!quiet?.length && (
        <div className="type-small mt-6 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <span className="text-muted-foreground">No search traffic yet:</span>
          {quiet.map((q) => (
            <span key={q.host} className="inline-flex items-center gap-1.5">
              <Mark venture={q.venture} host={q.host} size={14} />
              {q.name}
            </span>
          ))}
        </div>
      )}
      {caption && <p className="type-meta text-muted-foreground mt-3">{caption}</p>}
    </div>
  );
}
