import { useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { dayShort } from "@/components/overview/charts/scale";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { plain } from "@/lib/plain";
import { finance } from "@/lib/api/finance";
import { journeyApi } from "@/lib/api/ventureJourney";
import type { Venture } from "@/lib/api";
import { useApi } from "@/hooks/useApi";
import { SignalChart } from "./SignalChart";
import { ErrorNotice } from "./JourneyForms";
const amounts = (rows: { currency: string; amount: number }[]) => rows.length ? rows.map(r => `${r.currency} ${r.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(" · ") : "No recorded amount";
export function JourneyPerformance({ venture }: { venture: Venture }) {
  const money = useApi(() => finance.venture(venture.id), [venture.id]);
  const signals = useApi(() => journeyApi.signals(venture.id), [venture.id]);
  const [showAll, setShowAll] = useState(false);
  const doc = money.data, series = signals.data?.series ?? [];
  const anomalies = series.filter(s => s.anomaly.state === "anomaly");
  const unmeasured = series.filter(s => s.anomaly.state === "warming" || s.anomaly.state === "unavailable").length;
  const number = (n: number | null | undefined, digits = 2) => n?.toLocaleString(undefined, { maximumFractionDigits: digits });
  /* On its own page a series does not need the venture's name in front of it. */
  const short = (label: string) => { const own = `${venture.name} · `, name = label.startsWith(own) ? label.slice(own.length) : label; return name.charAt(0).toUpperCase() + name.slice(1); };
  const gaps = doc ? [...doc.revenue.unavailable, ...doc.costs.unpriced] : [];
  return <section className="mb-9" aria-label="Venture performance">
    <SectionHeading className="mb-3" info={<p>Recorded figures for {venture.name}. Currencies and source coverage stay separate.</p>}
      actions={<Button variant="ghost" size="icon-sm" title="Refresh" aria-label="Refresh venture performance" disabled={money.loading || signals.loading} onClick={() => { money.reload(); signals.reload(); }}><RefreshCw className="size-4" strokeWidth={1.7} /></Button>}
      meta={<span className="flex flex-wrap gap-x-4">
        {gaps.length > 0 && <InfoHint wide label="What these figures cannot tell us yet" text="What these figures cannot tell us yet"><ul className="list-disc space-y-1.5 pl-4">{gaps.map((n, i) => <li key={i}>{plain(n)}</li>)}</ul><Link className="inline-block underline underline-offset-2" to="/finance">Review revenue attribution and costs</Link></InfoHint>}
        {!!signals.data?.notes.length && <InfoHint wide label="Some sources could not be read" text="Some sources could not be read">{signals.data.notes.map(n => <p key={n}>{plain(n)}</p>)}</InfoHint>}
      </span>}>At a glance</SectionHeading>
    <ErrorNotice error={money.error} /><ErrorNotice error={signals.error} />
    <div className="journey-stats">
      <div className="journey-stat"><p className="type-small text-muted-foreground">Net revenue · {doc?.month ?? "this month"}</p><div className="journey-stat-value">{doc ? amounts(doc.revenue.net.amounts) : money.loading ? "Reading…" : "Unavailable"}</div><p className="type-meta text-muted-foreground">{doc?.actual ? "Closed month" : "Month to date"} · {doc?.revenue.unavailable.length ? "Incomplete source coverage" : "From attributed revenue sources"}</p></div>
      <div className="journey-stat"><p className="type-small text-muted-foreground">Monthly costs</p><div className="journey-stat-value">{doc ? amounts(doc.costs.ledgerTotal.amounts) : money.loading ? "Reading…" : "Unavailable"}</div><p className="type-meta text-muted-foreground">Direct + allocated · {doc?.costs.complete ? "Ledger priced" : "Coverage incomplete"}{doc?.modelSpend.usd != null ? ` · Model use separately: USD ${doc.modelSpend.usd.toFixed(2)}` : ""}</p></div>
      <div className="journey-stat"><p className="type-small text-muted-foreground">Signals needing a look</p><div className="journey-stat-value">{signals.loading && !signals.data ? "Reading…" : signals.error && !signals.data ? "Unavailable" : anomalies.length || (series.length && !unmeasured ? "No deviations" : "Not measured")}</div><p className="type-meta text-muted-foreground">{series.length ? `${series.length} linked daily series${unmeasured ? ` · ${unmeasured} need more or fresher data` : ""}. This is not an uptime check.` : "Connect a source or import your business metrics."}</p></div>
    </div>
    <div className="grid gap-4 lg:grid-cols-2">{(showAll ? series : series.slice(0, 4)).map(({ source, pace, anomaly }) => <Panel as="article" key={source.id}>
      <PanelHeader title={short(source.label)} meta={`Last measured ${pace.through ? dayShort(pace.through) : "never"}`} infoLabel={`Source and measured days: ${short(source.label)}`} info={<>
        <p>{pace.projected === null ? pace.reason && plain(pace.reason) : `At this pace, the daily reading would be ${number(pace.projected, 1)} ${source.unit} in ${pace.horizonDays} days. This assumes the recent trend continues.`}</p>
        <p className="text-muted-foreground">Source: {source.source}. Collected {source.observedAt ?? "at an unknown time"}.</p>
        <div className="max-h-52 overflow-y-auto"><table className="w-full text-left"><thead><tr className="text-muted-foreground"><th scope="col" className="font-normal">Day</th><th scope="col" className="text-right font-normal">{source.unit}</th></tr></thead><tbody className="tabular-nums">{pace.points.map(p => <tr key={p.day}><td>{p.day}</td><td className="text-right">{p.value.toLocaleString()}</td></tr>)}</tbody></table></div>
      </>} />
      <div className="mt-1 flex flex-wrap items-baseline gap-x-2"><span className="type-figure-sm">{number(pace.current) ?? "Not measured"}</span><span className="type-small text-muted-foreground">{pace.current === null ? "" : source.unit}{pace.projected !== null && ` · ${number(pace.projected, 1)} in ${pace.horizonDays} days at this pace`}</span></div>
      {anomaly.state === "anomaly" && <p className="type-small mt-2 flex items-center gap-2"><Badge variant="warn">Outside its baseline</Badge><span className="text-muted-foreground">Review the source and customer context before acting.</span></p>}
      <SignalChart points={pace.points} label={source.label} unit={source.unit} />
    </Panel>)}</div>
    {series.length > 4 && <button className="type-small text-muted-foreground hover:text-foreground mt-3 underline underline-offset-2" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer signals" : `Show all ${series.length} signals`}</button>}
    {!series.length && !signals.loading && <Panel className="flex flex-wrap items-center justify-between gap-4"><div><h3 className="type-card">No daily figures yet</h3><p className="type-small text-muted-foreground mt-1">Link an app or website, or import daily sales, orders, bookings or another measure with this venture’s ID.</p></div><div className="flex gap-2"><Button asChild size="sm"><Link to={`/ventures/${venture.slug}/connections`}>Link sources</Link></Button><Button asChild size="sm" variant="outline"><Link to="/insights">Import metrics</Link></Button></div></Panel>}
  </section>;
}
