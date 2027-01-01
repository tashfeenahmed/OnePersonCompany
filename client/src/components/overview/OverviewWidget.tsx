import { InspectButton } from "@/components/interactions/InspectButton";
import { useDetailDrawer } from "@/components/interactions/DetailDrawer";
import { InboxItems } from "@/components/interactions/InboxItems";
import { useLive } from "@/lib/live";
import { useStore } from "@/lib/store";
import type { InboxItem } from "@/lib/api/inbox";
import { Link } from "react-router-dom";
import { windowWords } from "@/lib/window";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { PacePanel, DormantPanel, InfrastructurePanel } from "@/components/insights/InsightPanels";
import { Activity, BarChart3, Globe2, ChevronDown, ArrowLeft, ArrowRight, UnfoldHorizontal, Trash2 } from "lucide-react";
import { useState, type HTMLAttributes } from "react";
import type { Widget } from "@/data/widgets";
import type { PlacedWidget } from "@/lib/store";
import { widgetSpanClass } from "@/lib/widgetLayout";
import { cn } from "@/lib/utils";
import { AreaChart } from "./charts/AreaChart";
import { Donut } from "./charts/Donut";
import { Dumbbell } from "./charts/Dumbbell";
import { Meters } from "./charts/Meters";
import { ProportionBar } from "./charts/ProportionBar";
import { RankedBars } from "./charts/RankedBars";
import { Sparkline } from "./charts/Sparkline";
import { Waterfall, type WaterfallBar } from "./charts/Waterfall";
import "./overview.css";

const colors = ["var(--chart-line-1)", "var(--chart-line-2)", "var(--chart-line-3)", "var(--chart-line-4)", "var(--chart-3)",
  "color-mix(in oklab, var(--chart-line-1), var(--chart-line-2))", "color-mix(in oklab, var(--chart-line-3), var(--chart-line-4))"];
// Stable identity colors, independent of a source's revenue/traffic rank.
const known: Record<string, number> = { Stripe:0, "Google Play":1, "App Store":2, AdSense:3, Servers:0, Domains:1, Services:2, Other:3, Electricity:4 };
function color(label: string) {
  const index = known[label] ?? Array.from(label).reduce((n,c)=>(n*31+c.charCodeAt(0)) >>> 0,0)%5;
  return colors[index]!;
}
/** The same identities, but never the same colour twice in one chart: two
 *  groups can share a name (two hosts, both "Servers"), and two slices in one
 *  green read as one group. */
function sliceColors(labels: string[]): string[] {
  const used = new Set<string>();
  const first = labels.map(label => { const c = known[label] === undefined ? null : color(label); if (!c || used.has(c)) return null; used.add(c); return c; });
  return first.map(c => { if (c) return c; const free = colors.find(x => !used.has(x)) ?? colors[4]!; used.add(free); return free; });
}
const shortMoney = (s: string) => s.replaceAll("US$", "$");
const compact = (n: number) => Intl.NumberFormat("en", {notation:"compact",maximumFractionDigits:1}).format(n);
function formatNumber(def: Widget) {
  const unit = def.currency ?? (def.unit === "usd" ? "USD" : "count");
  if (/^[a-z]{3}$/i.test(unit)) {
    try { const f = new Intl.NumberFormat("en",{style:"currency",currency:unit.toUpperCase(),maximumFractionDigits:0}); return (n:number)=>f.format(n); } catch { /* A non-currency unit uses plain numbers. */ }
  }
  return compact;
}
/** The caption and the full rows, behind the "i" beside the card's name. */
function Notes({def, sub}:{def:Widget; sub?: string}) {
  return <>
    {sub && <p>{shortMoney(sub)}</p>}
    {def.caption && <p className="text-muted-foreground">{def.caption}</p>}
    {!!def.rows?.length && <dl className="space-y-1.5 pt-1">{def.rows.map(([k,v],i)=><div key={`${k}-${i}`} className="flex flex-wrap justify-between gap-x-4"><dt className="text-muted-foreground">{k}</dt><dd className="text-right tabular-nums">{shortMoney(v)}</dd></div>)}</dl>}
  </>;
}
function Table({def}:{def:Widget}) {
  return <div className="-mx-2 overflow-x-auto"><table className="type-small w-full border-separate border-spacing-0 text-left"><thead><tr>{def.headers?.map((h,j)=><th key={h} className={cn("type-meta px-2 pb-1.5 font-normal text-muted-foreground",j>0 && typeof def.table?.[0]?.[j]==="string" && /^[\W]*\d/.test(def.table[0][j]) && "text-right")}>{h}</th>)}</tr></thead>
    <tbody>{def.table?.map((row,i)=><tr key={i} className="group/row">{row.map((v,j)=><td key={j} className={cn("group-hover/row:bg-control px-2 py-1.5 align-top first:rounded-l-md last:rounded-r-md",j>0 && "tabular-nums text-muted-foreground",j>0 && /^[\W]*\d/.test(String(v)) && "text-right")}>
      {j===0 && def.rowTones?.[i] && <span className={cn("mr-2 inline-block size-1.5 rounded-full",def.rowTones[i]==="bad"?"bg-destructive":"bg-ok")} />}{v}</td>)}</tr>)}</tbody></table>
    {!def.table?.length && <p className="type-small px-2 py-4 text-muted-foreground">{def.caption ?? "No rows reported."}</p>}
  </div>;
}
function Key({items}:{items:{label:string;color:string}[]}) {
  return <div className="type-meta mb-2 flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">{items.map(x=><span key={x.label} className="flex items-center gap-1.5"><span aria-hidden className="size-2 rounded-full" style={{background:x.color}}/>{x.label}</span>)}</div>;
}
function WebsiteImage({src, title}: {src?: string | null; title: string}) {
  const [failed, setFailed] = useState(false);
  return <div className="aspect-[16/10] overflow-hidden rounded-xl bg-control">
    {src && !failed ? <img src={src} alt={`${title} website`} loading="lazy" className="h-full w-full object-cover object-top" onError={()=>setFailed(true)}/> :
      <div className="flex h-full items-center justify-center gap-2 type-meta px-4 text-center text-muted-foreground"><Globe2 className="size-4 shrink-0"/>{failed ? "Preview unavailable · capture will retry" : "No capture yet"}</div>}
  </div>;
}
function Body({def, items}:{def:Widget; items?: InboxItem[]}) {
  const open = useDetailDrawer();
  const { state } = useStore();
  if (def.live?.inbox && items) return <InboxItems items={items}/>;
  if (def.figures) return <Figures def={def}/>;
  if (def.presentation === "insight") return <p className="type-body">{def.sub}</p>;
  if (def.insightData && def.insightView === "pace") return <PacePanel pace={def.insightData.pace} />;
  if (def.insightData && def.insightView === "dormant") return <DormantPanel ventures={def.insightData.dormancy} costs={def.insightData.dormantCosts} complete={def.insightData.dormantCostsComplete} />;
  if (def.insightData && def.insightView === "infrastructure") return <InfrastructurePanel events={def.insightData.infrastructure} />;
  const format=formatNumber(def);
  if (def.presentation==="arr" || def.presentation==="summary" || def.kind==="proportion") {
    const parts=def.parts ?? [];
    const shades=parts.length ? Object.fromEntries(sliceColors(parts.map(p=>p.label)).map((c,i)=>[parts[i]!.label,parts[i]!.tone==="ok"?"var(--ok)":c])) : {};
    const rows=(def.presentation==="arr" ? def.rows ?? parts.map(p=>[p.label,p.text ?? compact(p.value)] as [string,string]) : parts.slice(0,4).map(p=>[p.label,p.text ?? compact(p.value)] as [string,string]));
    return <>
      <div className="type-figure [overflow-wrap:anywhere]">
        {shortMoney(def.value ?? "-")}{def.presentation==="arr" && <span className="type-body ml-1 font-normal tracking-normal text-muted-foreground">/yr</span>}
      </div>
      {def.sub && !quietSub(def) && <p className="type-small mt-1 text-muted-foreground">{shortMoney(def.sub)}</p>}
      {parts.length>0 && <div className="mt-4">
        <ProportionBar label={def.partsLabel ?? def.name} height={6} minLabelPct={101} parts={parts.map(p=>({key:p.label,label:p.label,value:p.value,color:shades[p.label]!}))}/>
        <div className="type-small mt-3 space-y-1">{rows.map(([label,value])=><div key={label} className="flex items-center gap-2" title={shortMoney(value)}>
          <span aria-hidden className="size-2 shrink-0 rounded-full" style={{background:shades[label] ?? color(label)}}/>
          <span className="min-w-0 flex-1 truncate text-muted-foreground">{label}</span><span className="tabular-nums">{shortMoney(lead(value))}</span>
        </div>)}</div>
      </div>}
    </>;
  }
  if (def.kind==="chart") return <>
    <AreaChart label={def.name} data={(def.chart?.[0]?.points ?? []).map(p=>({date:p.ts.slice(0,10),value:p.value}))} height={240} format={format} axisFormat={format} color="var(--chart-line-1)" mean/>
    <Disclosure className="mt-2" summary="Daily figures"><Table def={{...def,headers:["Date",def.chart?.[0]?.label ?? "Amount"],table:def.chart?.[0]?.points.map(p=>[p.ts.slice(0,10),format(p.value)])}}/></Disclosure>
  </>;
  if (def.kind==="waterfall") {
    const {bars}=(def.steps ?? []).reduce<{running:number;bars:WaterfallBar[]}>((state,p,i)=>{
      const from=p.total?0:state.running;
      const to=p.total?p.value:state.running+p.value;
      return {running:to,bars:[...state.bars,{key:String(i),label:p.label,sub:p.sub,from,to,value:p.value,
        color:p.total?"var(--chart-line-1)":p.value<0?"var(--destructive)":"var(--ok)",connect:!p.total}]};
    },{running:0,bars:[]});
    return <Waterfall bars={bars} label={def.name} height={236} format={format} axisFormat={format}/>;
  }
  if (def.kind==="donut") {
    const shades=sliceColors((def.slices ?? []).map(x=>x.label));
    return <div className="grid items-center gap-x-7 gap-y-5 sm:grid-cols-[minmax(150px,0.8fr)_1.2fr]">
      <Donut slices={(def.slices ?? []).map((x,i)=>({...x,key:String(i),color:shades[i]!}))} label={def.name} height={208} centerFormat={()=>def.center?.value ?? "-"} centerNote={def.center?.note ?? "per month"} format={n=>def.slices?.find(x=>x.value===n)?.text ?? compact(n)}/>
      <div className="space-y-2">{def.slices?.map((x,i)=><div key={i} className="type-small grid grid-cols-[auto_1fr_auto] items-baseline gap-x-2"><span aria-hidden className="size-2 rounded-full" style={{background:shades[i]}}/><span className="min-w-0">{x.label} <span className="type-meta text-muted-foreground">{x.sub}</span></span><span className="tabular-nums">{x.text}</span></div>)}</div>
    </div>;
  }
  if (def.kind==="dumbbell") { const names=def.names ?? ["Visitors","Page views"]; return <><Key items={[{label:names[0]!,color:"var(--chart-line-1)"},{label:names[1]!,color:"var(--chart-line-2)"}]}/><Dumbbell label={def.name} rows={(def.dumbbell ?? []).map((r,i)=>({...r,key:String(i)}))} names={names} log={def.log} colorA="var(--chart-line-1)" colorB="var(--chart-line-2)"/></>; }
  if (def.kind==="meters") return <Meters hosts={(def.hosts ?? []).map((h,i)=>({key:String(i),name:h.name,metrics:h.metrics}))} thresholds={def.thresholds} colors={{ok:"var(--ok)",warn:"var(--warn)",crit:"var(--destructive)"}}/>;
  if (def.kind==="ranked") return def.ranked?.length ? <RankedBars label={def.name} bars={def.ranked.map((r,i)=>({...r,key:String(i)}))} format={n=>def.ranked?.find(r=>r.value===n)?.text ?? compact(n)}/> : def.rows?.length ? <Table def={{...def,headers:["App · currency","Payout"],table:def.rows}}/> : <p className="type-small py-6 text-muted-foreground">No payouts reported yet.</p>;
  if (def.kind==="table") return <Table def={def}/>;
  if (def.kind==="feed") return <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2 xl:grid-cols-3">{def.feed?.map((item,i)=><button key={i} type="button" aria-label={`Inspect ${item.title}`} onClick={() => {
    const venture = state.ventures.find(v => v.name === item.title || (v.website && v.website === item.href));
    open({ title: item.title, description: item.at ? `Website capture · ${item.at}` : "Venture details", content: <div className="space-y-5">
      <WebsiteImage src={item.image} title={item.title}/>
      <p className="break-words text-sm text-muted-foreground">{item.text}</p>
      <dl className="grid grid-cols-2 gap-4">{item.meta?.map(([k,v])=><div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-1 font-medium tabular-nums">{v}</dd></div>)}</dl>
      <div className="flex flex-wrap gap-4 text-sm">{venture && <Link className="underline underline-offset-4" to={`/ventures/${venture.slug}`}>Open venture</Link>}{item.href && <a className="underline underline-offset-4" href={item.href} target="_blank" rel="noreferrer">Visit website ↗</a>}</div>
    </div> });
  }} className="group/tile min-w-0 rounded-xl text-left">
    <div className="transition-opacity group-hover/tile:opacity-85"><WebsiteImage key={item.image} src={item.image} title={item.title}/></div>
    <div className="pt-2.5"><div className="flex items-baseline justify-between gap-2"><span className="type-card truncate">{item.title}</span><span className="type-meta shrink-0 text-muted-foreground" title={item.at ? `Website capture, ${item.at}` : undefined}>{item.at}</span></div><p className="type-meta truncate text-muted-foreground" title={item.text ?? undefined}>{item.text?.replace(/^https?:\/\//,"")}</p><div className="type-small mt-1.5 flex flex-wrap gap-x-3.5">{item.meta?.map(([k,v])=><span key={k} className="tabular-nums">{shortMoney(v)} <span className="text-muted-foreground">{k}</span></span>)}</div></div>
  </button>)}</div>;
  return null;
}
/** The nine small figures: one grid on one surface, not nine cards. */
function Figures({def}:{def:Widget}) {
  return <dl className="grid gap-x-7 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">{def.figures?.map(f=><div key={f.label} className="min-w-0"><dt className="type-small text-muted-foreground">{f.label}</dt><dd className="type-figure-sm mt-0.5">{f.value}</dd><dd className="type-meta mt-0.5 text-muted-foreground">{f.sub}</dd></div>)}</dl>;
}
/** "$37,926/mo · $455,112/yr · January 2027" leads with what is compared; the
 *  rest is in the row's title and behind the card's "i". */
const lead = (value: string) => value.split(" · ")[0]!;
/** A sentence about how a figure was made rather than what it says. */
const quietSub = (def: Widget) => def.presentation === "arr";
export function OverviewWidget({def,title,placed,empty,stale,error,editing,onCycleWidth,onRemove,onMove,onToggleDetail,dragHandlers,dragging,dropSide}: {
  def:Widget; title:string; placed:PlacedWidget; empty:string|null; stale:boolean; error?:string|null; editing:boolean;
  onCycleWidth:()=>void; onRemove:()=>void; onMove?:(direction:-1|1)=>void;
  onToggleDetail?:()=>void;
  dragHandlers?:HTMLAttributes<HTMLDivElement>; dragging?:boolean; dropSide?:"before"|"after"|null;
}) {
  const live = useLive();
  /* "Views · 30d" is a name and a window; the window is said quietly. */
  const cut=title.lastIndexOf(" · "), name=cut>0?title.slice(0,cut):title, when=cut>0?title.slice(cut+3):null;
  const insight=def.presentation==="insight";
  const figures=def.presentation==="figures";
  const Icon=placed.type==="brief.paceInsight"?BarChart3:placed.type==="brief.trafficInsight"?Globe2:Activity;
  const controls=editing ? <div className="widget-action ml-auto flex shrink-0 gap-0.5" style={{opacity:1}}>
    {onToggleDetail && <button type="button" className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-control hover:text-foreground" title={placed.detail ? "Show on main dashboard" : "Move to details"} aria-label={`${placed.detail ? "Show on main dashboard" : "Move to details"}: ${title}`} onClick={onToggleDetail}><ChevronDown className={cn("size-3.5",placed.detail && "rotate-180")}/></button>}
    {[[ArrowLeft,()=>onMove?.(-1),`Move ${title} earlier`],[ArrowRight,()=>onMove?.(1),`Move ${title} later`],[UnfoldHorizontal,onCycleWidth,`Resize ${title}`],[Trash2,onRemove,`Remove ${title}`]].map(([Glyph,action,label])=>{
      const G=Glyph as typeof ArrowLeft;return <button key={String(label)} type="button" aria-label={String(label)} title={String(label)} onClick={action as ()=>void} onPointerDown={e=>e.stopPropagation()} className="grid size-7 place-items-center rounded-md text-muted-foreground hover:bg-control hover:text-foreground"><G className="size-3.5"/></button>;
    })}
  </div> : <InspectButton title={title} description={`${windowWords(live.window)} · reading at time of opening`}><div className="space-y-5">{empty ? <p className="type-small text-muted-foreground">{empty}</p> : <Body def={def} items={live.inbox?.items}/>}<p className="type-small text-muted-foreground">{def.caption}</p>{def.rows && <Table def={{...def,headers:["Measure","Value"],table:def.rows}}/>}</div></InspectButton>;
  return <article {...dragHandlers} className={cn("group workdash-widget min-w-0",widgetSpanClass(placed,def),insight?"brief-insight":figures?"brief-figures":"brief-card",editing&&"cursor-grab touch-none select-none",dragging&&"opacity-35",dropSide&&"drag-destination")}>
    {/* Five tools do not fit beside a title, so they get the line above it. */}
    {editing && <div className="-mt-1 mb-1 flex">{controls}</div>}
    {figures ? <><Disclosure className="min-w-0" summary={`${def.figures?.length ?? 9} more numbers: audience, search, rates`}><div className="surface p-4 sm:p-5">{empty ? <p className="type-small text-muted-foreground">{empty}</p> : <Figures def={def}/>}</div></Disclosure></> : insight ? <><div className="flex items-start gap-2.5"><Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.7} aria-hidden/><div className="min-w-0 flex-1 pr-5"><p className="type-card">{empty ? title : shortMoney(def.value ?? "-")}</p><p className="type-small mt-0.5 text-muted-foreground">{shortMoney(empty ?? def.sub ?? "")}</p></div></div>{!editing && controls}</> : <>
      <div className="mb-3 flex min-h-7 items-center gap-1.5"><h2 className="type-card min-w-0 truncate" title={title}>{name}{when && <span className="font-normal text-muted-foreground"> · {when}</span>}</h2>
        {!empty && (def.caption || !!def.rows?.length || quietSub(def) || (def.kind==="chart" && def.sub)) && <InfoHint label={`About ${name}`}><Notes def={def} sub={quietSub(def) || def.kind==="chart" ? def.sub : undefined}/></InfoHint>}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {!editing && controls}
          {def.kind==="chart" && def.value && <span className="type-card tabular-nums">{shortMoney(def.value)}</span>}
          {def.series && def.series.length>1 && <Sparkline label={`${title} trend`} data={def.series.map(value=>({value}))} color="var(--chart-line-1)" width={64} height={20}/>}
        </span>
      </div>
      {empty ? <p className="type-small py-4 text-muted-foreground">{empty}</p> : <Body def={def} items={live.inbox?.items}/>}
    </>}
    {stale && !empty && <p role="status" title={error ?? undefined} className="type-meta mt-2 text-warn-ink">Refresh failed · showing the last reading</p>}
  </article>;
}
