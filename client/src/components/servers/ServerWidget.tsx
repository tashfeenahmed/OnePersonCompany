import { useState, type HTMLAttributes } from "react";
import { Link } from "react-router-dom";
import { Activity, AlertTriangle, ArrowLeft, ArrowRight, Banknote, Check, Copy, Globe2, Search, Server, Trash2, UnfoldHorizontal } from "lucide-react";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { Segmented } from "@/components/Segmented";
import { InspectButton } from "@/components/interactions/InspectButton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { Widget } from "@/data/widgets";
import type { PlacedWidget } from "@/lib/store";
import type { ServerCardData, ServerFleetData, ServerMeter, ServerStatus } from "@/lib/serverWidgets";
import { hiddenHostCount, visibleHosts } from "@/lib/serverWidgets";
import { ago } from "@/lib/format";
import { countryFlag, countryName } from "@/lib/serverRegions";
import { widgetSpan, widgetSpanClass } from "@/lib/widgetLayout";
import { cn } from "@/lib/utils";
import { ServerLoadChart } from "./ServerLoadChart";
import "./servers.css";

const statusBadge: Record<ServerStatus, "ok" | "warn" | "destructive" | "muted"> = { healthy: "ok", degraded: "warn", down: "destructive", unknown: "muted" };
const statusInk: Record<ServerStatus, string> = { healthy: "text-ok-ink", degraded: "text-warn-ink", down: "text-bad-ink", unknown: "text-muted-foreground" };
const statusDot: Record<ServerStatus, string> = { healthy: "bg-ok", degraded: "bg-warn", down: "bg-destructive", unknown: "bg-muted-foreground" };
const statIcons = { "servers.cpu": Activity, "servers.worst": AlertTriangle, "servers.containers": Server, "servers.cost": Banknote };
const pct = (value: number | null) => (value === null ? "-" : `${Math.round(value)}%`);

/** How full one thing is, against the two lines it is judged by. */
function Meter({ meter }: { meter: ServerMeter }) {
  const { value, warn, critical } = meter;
  const tone = value === null ? "var(--muted-foreground)" : value >= critical ? "var(--destructive)" : value >= warn ? "var(--warn)" : "var(--ok)";
  return (
    <div className="min-w-0" title={meter.detail}>
      <dt className="type-meta text-muted-foreground truncate">{meter.label}</dt>
      <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5">
        <span className="type-figure-sm">{pct(value)}</span>
        {meter.change !== null && (
          <span className="type-meta text-muted-foreground tabular-nums" title="Change between first and last available samples, in percentage points">
            {Math.abs(meter.change) < 0.5 ? "flat" : `${meter.change > 0 ? "+" : "−"}${Math.round(Math.abs(meter.change))} pts`}
          </span>
        )}
      </dd>
      <div className="bg-control-hover relative mt-1.5 h-1.5 overflow-hidden rounded-full" role="img" aria-label={`${meter.label}: ${pct(value)} used, watch at ${warn}%, act at ${critical}%`}>
        {value !== null && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: tone }} />}
        {[warn, critical].map((n) => <span key={n} className="bg-foreground/45 absolute inset-y-0 w-px" style={{ left: `${n}%` }} />)}
      </div>
      <p className="type-meta text-muted-foreground mt-1.5 line-clamp-2">{meter.detail}</p>
    </div>
  );
}

/**
 * ONE BOX, AND IN EDIT MODE THE ONE CONTROL THAT TAKES IT OFF THIS BOARD.
 *
 * The fleet card is a single placed widget drawing every host, so the widget's
 * own Remove button can only take the whole wall down. `onHide` is the missing
 * per-card control: it drops this box from THIS dashboard (see
 * `PlacedWidget.hidden`) and nothing else — the box is still collected, still
 * in the portfolio-wide figures, still on other boards. A hidden card stays on
 * screen while editing, dimmed and with Restore, so the removal is undone with
 * one click instead of from memory.
 */
function HostCard({ card, inspection = false, editing = false, hidden = false, onHide, onRestore }: {
  card: ServerCardData; inspection?: boolean; editing?: boolean; hidden?: boolean;
  onHide?: () => void; onRestore?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const flag = countryFlag(card.country);
  const regionLabel = [countryName(card.country), card.location].filter(Boolean).join(" · ") || "Region not reported";
  async function copy() {
    if (!card.address) return;
    try { await navigator.clipboard.writeText(card.address); setCopied(true); setCopyError(false); }
    catch { setCopyError(true); }
  }
  const hideControl = editing && !inspection && (hidden
    ? <Button variant="ghost" size="sm" onClick={onRestore} onPointerDown={(e) => e.stopPropagation()} aria-label={`Restore ${card.name} to this dashboard`} title={`Restore ${card.name} to this dashboard`}>Restore</Button>
    : <Button variant="ghost" size="icon-sm" onClick={onHide} onPointerDown={(e) => e.stopPropagation()} aria-label={`Remove ${card.name} from this dashboard`} title={`Remove ${card.name} from this dashboard`}><Trash2 /></Button>);
  const containers = card.docker?.installed ? `${card.docker.running} container${card.docker.running === 1 ? "" : "s"}` : card.docker ? "Docker not installed" : "Docker not measured";
  return (
    <article className={cn("group relative min-w-0", !inspection && "surface p-4 sm:p-5", hidden && "opacity-45")} aria-label={card.name}>
      <div className="flex items-start gap-3">
        <span role="img" aria-label={regionLabel} title={regionLabel} data-server-region={card.country ?? "unknown"} className="text-muted-foreground flex size-8 shrink-0 items-center justify-center text-[24px] leading-none">
          {flag ?? <Globe2 aria-hidden="true" className="size-5" strokeWidth={1.6} />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="type-section min-w-0 [overflow-wrap:anywhere]">{card.name}</h3>
            <Badge variant={statusBadge[card.status]}>{card.statusLabel}</Badge>
          </div>
          <div className="type-small text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-1.5">
            {card.address && (
              <button type="button" onClick={() => void copy()} aria-label={`Copy IP address for ${card.name}`} className="hover:text-foreground focus-visible:ring-ring inline-flex min-h-6 items-center gap-1 rounded-sm tabular-nums outline-none focus-visible:ring-2">
                {card.address}{copied ? <Check className="size-3.5" aria-hidden /> : <Copy className="size-3.5" aria-hidden />}
              </button>
            )}
            {card.hostname && <span className="min-w-0 truncate">· {card.hostname}</span>}
          </div>
          {copied && <span role="status" className="sr-only">Address copied</span>}
          {copyError && <p role="status" className="type-small text-warn-ink">Could not copy. Select the address above.</p>}
        </div>
        {!inspection && (
          <div className="-mt-1 -mr-1.5 flex shrink-0 items-center gap-0.5">
            {hideControl}
            <InspectButton title={card.name} description={`Last probe ${ago(card.seenAt)} · ${card.loadSpan}`}><HostCard card={card} inspection /></InspectButton>
          </div>
        )}
      </div>
      <p className="type-small text-muted-foreground mt-2">
        Up {card.uptime} · {containers} · {card.cost}
        {[card.location, card.provider, card.specs].some(Boolean) && <span className="block">{[card.location, card.provider, card.specs].filter(Boolean).join(" · ")}</span>}
      </p>
      {card.note && <p className={cn("type-small mt-2", statusInk[card.status])}>{card.note}</p>}
      <dl className="mt-4 grid grid-cols-3 gap-x-4 gap-y-4">
        {card.meters.filter((m, i) => i < 3 || !m.label.startsWith("/boot") || (m.value !== null && m.value >= m.warn)).map((m) => <Meter key={m.label} meter={m} />)}
      </dl>
      <div className="mt-5">
        <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="type-card">CPU over time</span>
          <span className="type-meta text-muted-foreground">{card.loadSpan}</span>
        </div>
        <ServerLoadChart points={card.load} label={`${card.name} CPU`} />
        <p className="type-meta text-muted-foreground mt-1.5">{card.loadSource} · last probe {ago(card.seenAt)}</p>
      </div>
      <Disclosure
        className="mt-4"
        defaultOpen={inspection}
        summary={<>Containers<span className="text-muted-foreground">· {card.docker?.installed ? `${card.docker.running} running` : card.docker ? "not installed" : "not measured"}</span></>}
      >
        <div className="space-y-3">
          {card.containers.map((c) => (
            <div key={c.name} className="min-w-0">
              <div className="type-small flex flex-wrap justify-between gap-x-3">
                <span className="font-medium break-all">{c.name}</span>
                <span className={/unhealthy|restarting/i.test(c.status ?? "") ? "text-warn-ink" : "text-muted-foreground"}>{c.status ?? "unknown"}</span>
              </div>
              <p className="type-meta text-muted-foreground break-all">{c.image}{c.since ? ` · ${c.since}` : ""}</p>
            </div>
          ))}
          <p className="type-meta text-muted-foreground">
            {card.docker?.installed ? "Running Docker containers only. Stopped containers and host processes are not included." : card.docker ? "This box does not have Docker installed. Host processes are not measured here." : "The probe has not reported whether Docker is installed."}
          </p>
        </div>
      </Disclosure>
      <Disclosure className="mt-1" defaultOpen={inspection} summary="System details and counters">
        <dl className="space-y-2">
          {[...card.facts, ...card.counters.map((c) => [c.label, c.value === null ? c.note ?? "Not measured" : String(c.value)])].map(([label, value]) => (
            <div key={label} className="type-small flex flex-wrap justify-between gap-x-3">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-right break-all tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Disclosure>
    </article>
  );
}

const FILTERS: readonly (readonly [ServerStatus | "all", string])[] = [["all", "All"], ["healthy", "Healthy"], ["degraded", "Degraded"], ["down", "Not reporting"], ["unknown", "Unknown"]];

function FleetCards({fleet,editing=false,hidden,onHideHost,onRestoreHost}:{
  fleet:ServerFleetData; editing?:boolean; hidden?:string[];
  onHideHost?:(id:string)=>void; onRestoreHost?:(id:string)=>void;
}) {
  const [filter,setFilter]=useState<ServerStatus|"all">("all");
  const [query,setQuery]=useState("");
  /* EVERY FIGURE ON THIS WIDGET COUNTS THE SAME LIST THE OWNER CAN SEE. The
     status tallies, "N shown" and the "N servers" footer all read `pool`, so
     a board with a box hidden never says four servers over three cards. Only
     the fleet-wide summaries elsewhere — the mean-CPU chart and the figures
     table — stay portfolio-wide, because those are statements about the fleet
     rather than a wall of cards. */
  const off=new Set(hidden ?? []);
  const pool=visibleHosts(fleet.cards,hidden,editing);
  const hiddenCount=hiddenHostCount(fleet.cards,hidden);
  const counts=(status:ServerStatus)=>pool.filter(c=>c.status===status).length;
  const needle=query.trim().toLowerCase();
  const visible=pool.filter(c=>(filter==="all"||c.status===filter) && (!needle || [c.name,c.address,c.hostname,c.location,c.country,countryName(c.country),c.provider,...c.containers.map(x=>`${x.name} ${x.image ?? ""}`),...c.counters.map(x=>x.label)].some(s=>s?.toLowerCase().includes(needle))));
  const shownFilters = FILTERS.filter(([s]) => s !== "unknown" || counts("unknown") > 0);
  const t = fleet.thresholds;
  return <>
    <div className="mb-2.5 flex flex-wrap items-center gap-2">
      {/* The whole set when there is room for it, two rows of it on a phone. */}
      <Segmented
        className="max-sm:h-auto max-sm:w-full max-sm:flex-wrap"
        label="Filter servers by status"
        value={filter}
        onChange={setFilter}
        options={shownFilters.map(([key, label]) => ({
          key,
          label: <span className="inline-flex items-center gap-1.5">{key !== "all" && <span aria-hidden className={cn("size-1.5 rounded-full", statusDot[key])} />}{label}<span className="tabular-nums opacity-80">{key === "all" ? pool.length : counts(key)}</span></span>,
        }))}
      />
      <div className="relative w-full sm:w-64">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" aria-hidden />
        <Input type="search" aria-label="Filter servers" placeholder="Name, region, IP or container" value={query} onChange={(e) => setQuery(e.target.value)} className="h-8 pl-8" />
      </div>
      <span role="status" className="type-small text-muted-foreground sm:ml-auto">{visible.length} shown</span>
    </div>
    <div className="type-meta text-muted-foreground mb-3 flex flex-wrap items-center gap-x-4 gap-y-1">
      {[["var(--ok)", "Fine"], ["var(--warn)", "Watch"], ["var(--destructive)", "Act now"]].map(([color, label]) => (
        <span key={label} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: color }} />{label}</span>
      ))}
      <span className="inline-flex items-center gap-0.5">
        Latest probe
        <InfoHint label="How to read these cards" wide>
          <p>Watch and act are at these levels. CPU {t.cpu.warn}% and {t.cpu.critical}%, memory {t.memory.warn}% and {t.memory.critical}%, disk {t.disk.warn}% and {t.disk.critical}%.</p>
          <p className="mt-1.5">Meters show the latest probe. Changes are percentage points between available samples; disks have no stored trend. CPU charts show evenly spaced readings; point at one for its exact time.</p>
        </InfoHint>
      </span>
    </div>
    {visible.length ? (
      <div className="server-host-grid">
        {visible.map((c) => <HostCard key={c.id} card={c} editing={editing} hidden={off.has(c.id)} onHide={onHideHost && (() => onHideHost(c.id))} onRestore={onRestoreHost && (() => onRestoreHost(c.id))} />)}
      </div>
    /* A BOARD WITH EVERY BOX HIDDEN IS NOT A BOARD WITH NO FILTER MATCHES.
       Clearing the filters would do nothing here, so the empty panel says
       what actually happened and where the boxes went. */
    ) : !pool.length && hiddenCount > 0 ? (
      <div className="surface px-4 py-12 text-center">
        <p className="type-card">Every server is hidden on this dashboard</p>
        <p className="type-small text-muted-foreground mt-1">They are still collected and still on other boards. Edit this dashboard to restore them.</p>
      </div>
    ) : (
      <div className="surface px-4 py-12 text-center">
        <p className="type-card">No servers match</p>
        <Button size="sm" variant="outline" className="mt-3" onClick={() => { setQuery(""); setFilter("all"); }}>Clear filters</Button>
      </div>
    )}
    <div className="type-small text-muted-foreground mt-3 flex flex-wrap items-center justify-between gap-2">
      <span>
        {pool.length} servers · probed every {fleet.cadenceMinutes} minutes
        {/* WHY THE NOTE: a box removed from this board is still in the fleet,
            and a footer that quietly counted one fewer would read as a box
            that had vanished. The count says the boxes are hidden, and where
            to get them back. */}
        {hiddenCount > 0 && ` · ${hiddenCount} hidden, ${editing ? "dimmed here, press Restore" : "edit to restore"}`}
      </span>
      <Button asChild size="sm" variant="ghost"><Link to="/ops?tab=snapshots">Open diagnostic snapshots</Link></Button>
    </div>
  </>;
}

export function ServerWidget({def,placed,empty,stale,error,editing,onCycleWidth,onRemove,onMove,onToggleDetail,onSetHidden,dragHandlers,dragging,dropSide,portfolioWide}: {
  def:Widget;placed:PlacedWidget;empty:string|null;stale:boolean;error?:string|null;editing:boolean;
  onCycleWidth:()=>void;onRemove:()=>void;onMove?:(direction:-1|1)=>void;
  onToggleDetail?:()=>void;
  /** The new `PlacedWidget.hidden` for this board's fleet card — the per-card
   *  Remove and Restore controls both go through here, so the board keeps one
   *  way of writing a widget and this file keeps none. */
  onSetHidden?:(ids:string[])=>void;
  portfolioWide?:boolean;
  dragHandlers?:HTMLAttributes<HTMLDivElement>;dragging?:boolean;dropSide?:"before"|"after"|null;
}) {
  const Icon=statIcons[placed.type as keyof typeof statIcons] ?? Server;
  const cards=def.presentation==="server-fleet";
  const hidden=placed.hidden;
  const hideHost=onSetHidden && ((id:string)=>onSetHidden([...new Set([...(hidden ?? []),id])]));
  const restoreHost=onSetHidden && ((id:string)=>onSetHidden((hidden ?? []).filter(x=>x!==id)));
  const actions: [typeof ArrowLeft, () => void, string][] = [
    [ArrowLeft, () => onMove?.(-1), "Move earlier"],
    [ArrowRight, () => onMove?.(1), "Move later"],
    [UnfoldHorizontal, onCycleWidth, "Resize"],
    [Trash2, onRemove, "Remove"],
  ];
  const controls = editing && (
    <div className="widget-action ml-auto flex shrink-0 gap-0.5">
      {actions.map(([Glyph, action, label]) => (
        <Button key={label} variant="ghost" size="icon-sm" aria-label={`${label} ${def.name}`} title={`${label} ${def.name}`} onClick={action} onPointerDown={(e) => e.stopPropagation()}><Glyph /></Button>
      ))}
    </div>
  );
  const stat = def.presentation === "server-stat", load = def.presentation === "server-load";
  return (
    <section
      {...dragHandlers}
      aria-label={def.name}
      data-span={widgetSpan(placed, def)}
      className={cn(
        "group server-widget min-w-0",
        widgetSpanClass(placed, def),
        cards ? "server-fleet-widget" : "surface flex flex-col p-4 sm:p-5",
        editing && "cursor-grab touch-none select-none",
        dragging && "opacity-35",
        dropSide && "drag-destination",
      )}
    >
      {editing && onToggleDetail && (
        <Button variant="ghost" size="sm" className="mb-1.5 -ml-2 self-start" aria-label={`${placed.detail ? "Show on main dashboard" : "Move to details"}: ${def.name}`} onClick={onToggleDetail}>
          {placed.detail ? "Show on main dashboard" : "Move to details"}
        </Button>
      )}
      {(!cards || editing) && (
        <div className="flex min-h-7 flex-wrap items-center gap-x-2">
          {stat && <Icon className="text-muted-foreground size-4 shrink-0" strokeWidth={1.7} aria-hidden />}
          <h2 className={cn("min-w-0", stat ? "type-small text-muted-foreground" : "type-card")}>{def.name}</h2>
          {load && <span className="type-meta text-muted-foreground ml-auto">{def.serverFleet?.span}</span>}
          {controls}
        </div>
      )}
      {portfolioWide && <p className="type-meta text-muted-foreground mb-1.5">All servers · portfolio-wide</p>}
      {empty ? (
        <p className="type-small text-muted-foreground py-5">{empty}</p>
      ) : cards && def.serverFleet ? (
        <FleetCards fleet={def.serverFleet} editing={editing} hidden={hidden} onHideHost={hideHost} onRestoreHost={restoreHost} />
      ) : load && def.serverFleet ? (
        <>
          <div className="mt-2"><ServerLoadChart points={def.serverFleet.points} label="Fleet mean CPU" height={104} /></div>
          <p className="type-meta text-muted-foreground mt-2.5">{def.caption}</p>
          <Disclosure className="mt-2" summary="Figures">
            <div className="overflow-x-auto">
              <table className="type-small w-full min-w-[520px] text-left">
                <thead><tr>{["Server", "CPU now", "Memory", "Root disk", "Mean CPU", "Peak"].map((h, i) => <th key={h} className={cn("type-meta text-muted-foreground pr-3 pb-1.5 font-normal", i > 0 && "text-right")}>{h}</th>)}</tr></thead>
                <tbody>
                  {def.serverFleet.cards.map((c) => (
                    <tr key={c.id}>
                      <td className="py-1.5 pr-3 font-medium">{c.name}</td>
                      {[c.meters[0]?.value ?? null, c.meters[1]?.value ?? null, c.meters[2]?.value ?? null, c.load.length ? c.load.reduce((n, p) => n + p.value, 0) / c.load.length : null, c.load.length ? Math.max(...c.load.map((p) => p.value)) : null].map((v, i) => <td key={i} className="py-1.5 pr-3 text-right tabular-nums">{pct(v)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Disclosure>
        </>
      ) : (
        <>
          <p className="type-figure mt-1 break-words">{def.value ?? "-"}</p>
          <p className="type-small text-muted-foreground mt-0.5">{def.sub}</p>
          <Disclosure className="mt-auto pt-2" summary="Details">
            <p className="type-small text-muted-foreground">{def.caption}</p>
            {def.rows?.map(([k, v]) => <div key={k} className="type-small mt-2 flex flex-wrap justify-between gap-x-3"><span className="text-muted-foreground">{k}</span><span>{v}</span></div>)}
          </Disclosure>
        </>
      )}
      {stale && <p role="status" title={error ?? undefined} className="type-small text-warn-ink mt-2">Refresh failed · showing the last reading</p>}
    </section>
  );
}
