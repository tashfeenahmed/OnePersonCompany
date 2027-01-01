import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import type { Dormancy, Pace } from "../../../../shared/insights";
import { shiftDay } from "../../../../shared/workJournal";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { dayShort } from "@/components/overview/charts/scale";
import { when } from "@/lib/format";
import { insightNumber } from "@/lib/insightFormat";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";

const windowEnd = (pace: Pace) => {
  const last = pace.points.at(-1)!;
  return pace.projected === null ? last.day : shiftDay(last.day, pace.horizonDays);
};

/** The measured line and, dashed, where the same slope would take it. Small in
 *  the row; the same drawing at full size once the row is opened. */
function PaceChart({ pace, small = false }: { pace: Pace; small?: boolean }) {
  const points = pace.points;
  if (points.length < 2) return null;
  const W = small ? 180 : 640, H = small ? 28 : 130, pad = small ? 3 : 6;
  const first = Date.parse(points[0]!.day), last = points.at(-1)!;
  const end = Date.parse(windowEnd(pace));
  const values = [...points.map(p => p.value), ...(pace.projected === null ? [] : [pace.projected])];
  const lo = Math.min(...values), hi = Math.max(...values), spread = Math.max(hi - lo, 1);
  const x = (day: string) => pad + (Date.parse(day) - first) / Math.max(end - first, 1) * (W - pad * 2);
  const y = (n: number) => H - pad - (n - lo) / spread * (H - pad * 2);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.day).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  return <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn("block w-full overflow-visible", small ? "h-7" : "h-32")} role="img" aria-label={`${pace.label}: measured trend${pace.projected === null ? "" : " with a dashed 30-day projection"}`}>
    <path d={path} fill="none" stroke="var(--chart-line-1)" strokeWidth={small ? 1.75 : 2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    {pace.projected !== null && <path d={`M${x(last.day).toFixed(1)},${y(last.value).toFixed(1)} L${W - pad},${y(pace.projected).toFixed(1)}`} fill="none" stroke="var(--chart-line-2)" strokeWidth={small ? 1.75 : 2} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />}
  </svg>;
}

/** The row's name already says what is counted, so its figures do not. */
const figure = (n: number, p: Pace) => p.label.toLowerCase().endsWith(p.unit.toLowerCase()) ? insightNumber(n, p.unit).replace(new RegExp(` ${p.unit}$`), "") : insightNumber(n, p.unit);
const perWeek = (p: Pace) => p.perWeek === null ? null : `${p.perWeek >= 0 ? "+" : ""}${figure(p.perWeek, p)}`;

/* ONE ROW PER SERIES. Each used to be a card of its own inside the card, with
   the same sentence under every chart; seven of them were three screens of
   scrolling to compare seven numbers. In rows they can be read down. */
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1.3fr)_minmax(64px,.7fr)_minmax(72px,.7fr)_minmax(90px,1.4fr)_minmax(80px,.8fr)] items-center gap-x-4";

function PaceRow({ pace: p }: { pace: Pace }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const now = p.current === null ? "-" : figure(p.current, p);
  const soon = figure(p.projected!, p);
  return <div>
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(v => !v)}
      className={cn(COLUMNS, "hover:bg-control focus-visible:ring-ring -mx-2 w-[calc(100%+16px)] rounded-lg px-2 py-2 text-left outline-none focus-visible:ring-2")}>
      <span className="type-small flex min-w-0 items-center gap-1.5"><ChevronRight aria-hidden className={cn("text-muted-foreground size-3.5 shrink-0 transition-transform duration-150", open && "rotate-90")} strokeWidth={1.8}/><span className="truncate">{plain(p.label, ": ")}</span></span>
      <span className="type-small hidden text-right tabular-nums sm:block">{now}</span>
      <span className="type-small text-muted-foreground hidden text-right tabular-nums sm:block">{perWeek(p) ?? "-"}</span>
      <span className="hidden sm:block"><PaceChart pace={p} small /></span>
      <span className="type-card text-right tabular-nums">{soon}</span>
      <span className="type-meta text-muted-foreground col-span-2 pl-5 tabular-nums sm:hidden">Now {now}, {perWeek(p) ?? "-"} a week</span>
    </button>
    {open && <div id={id} className="px-5 pt-2 pb-4">
      <PaceChart pace={p} />
      <div className="type-meta text-muted-foreground mt-1.5 flex justify-between"><span>{dayShort(p.points[0]!.day)}</span><span>{dayShort(windowEnd(p))}</span></div>
      <p className="type-meta text-muted-foreground mt-1.5">{p.samples} measured days. {insightNumber(p.projected!, p.unit)} in {p.horizonDays} days from {p.through ?? "the last reading"}, at the recent pace.</p>
    </div>}
  </div>;
}

export function PacePanel({ pace }: { pace: Pace[] }) {
  const ready = pace.filter(p => p.projected !== null), waiting = pace.filter(p => p.projected === null);
  if (!pace.length) return <p className="type-small text-muted-foreground">Connect a revenue or user data source, or <Link className="underline underline-offset-2" to="/insights">import daily measurements</Link>, to see projections.</p>;
  return <div>
    {ready.length > 0 && <>
      <div className={cn(COLUMNS, "type-meta text-muted-foreground pb-1")}>
        <span className="flex items-center gap-1">Measure <InfoHint label="How to read the trend"><p>The solid line is what was measured. The dashed line is where it goes if the recent trend continues.</p><p className="text-muted-foreground">Open a row for the full chart and its dates.</p></InfoHint></span>
        <span className="hidden text-right sm:block">Now</span><span className="hidden text-right sm:block">A week</span><span className="hidden sm:block">Trend</span><span className="text-right">In {ready[0]!.horizonDays} days</span>
      </div>
      {ready.map(p => <PaceRow key={p.id} pace={p} />)}
    </>}
    {waiting.length > 0 && <Disclosure className="mt-2" summary={`${waiting.length} series waiting for enough reliable history`}><p className="type-small text-muted-foreground">Projections appear after at least 14 measured days. Missing or stale data never becomes a forecast.</p><div className="mt-3 space-y-2.5">{waiting.map(p => <div key={p.id} className="type-small"><p>{plain(p.label, ": ")} <span className="text-muted-foreground">· {p.samples} measured days</span></p><p className="type-meta text-muted-foreground">{p.reason && plain(p.reason)}</p></div>)}</div></Disclosure>}
  </div>;
}

export function DormantPanel({ ventures, costs, complete }: { ventures: Dormancy[]; costs: { currency: string; amount: number }[]; complete: boolean }) {
  const dormant = ventures.filter(v => v.status === "dormant"), unknown = ventures.filter(v => v.status === "unknown");
  return <div>
    <p className="type-body">{dormant.length} dormant {dormant.length === 1 ? "venture" : "ventures"} · {costs.length ? `${costs.map(c => insightNumber(c.amount, c.currency)).join(" + ")}/month` : "No priced running costs"}{!complete && " · some costs are unpriced"}</p>
    <div className="mt-2 flex flex-col items-start gap-0.5">
      <Disclosure summary="Show dormant ventures"><div className="space-y-3">{dormant.map(v => <div key={v.id}><p className="type-card">{v.name}</p><p className="type-meta text-muted-foreground">{v.reasons.map(r => plain(r)).join(" · ")}</p><p className="type-meta">{v.costs.map(c => insightNumber(c.amount, c.currency)).join(" + ") || "No priced costs"}</p></div>)}{!dormant.length && <p className="type-small text-muted-foreground">No ventures meet the dormancy criteria.</p>}</div></Disclosure>
      {unknown.length > 0 && <Disclosure summary={`${unknown.length} ${unknown.length === 1 ? "venture needs" : "ventures need"} more data`}>{unknown.map(v => <p className="type-small text-muted-foreground mt-1.5" key={v.id}>{v.name}: {v.reasons.map(r => plain(r)).join(" · ")}</p>)}</Disclosure>}
    </div>
    <Link className="type-small text-muted-foreground hover:text-foreground mt-2 inline-block underline underline-offset-2" to="/insights">Activity limits and data sources</Link>
  </div>;
}

export type InfrastructureEvent = { key: string; ts: string; title: string; source: string };
export function InfrastructurePanel({ events }: { events: InfrastructureEvent[] }) {
  return <div className="space-y-3"><div className="max-h-96 space-y-3 overflow-y-auto" role="region" aria-label="Recent infrastructure transitions" tabIndex={0}>{events.map(e => <div key={e.key}><p className="type-small">{plain(e.title)}</p><p className="type-meta text-muted-foreground">{when(e.ts)}, {e.source}</p></div>)}{!events.length && <p className="type-small text-muted-foreground">No infrastructure transitions recorded yet. Connected server, site and workstation collectors record changes automatically.</p>}</div><Link className="type-small text-muted-foreground hover:text-foreground inline-block underline underline-offset-2" to="/activity/infrastructure">Open infrastructure timeline</Link></div>;
}
