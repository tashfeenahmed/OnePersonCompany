import { Fragment, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Link } from "react-router-dom";
import { useApi } from "@/hooks/useApi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SelectField, SelectOption } from "@/components/ui/select-field";
import { Loading } from "@/components/ui/state";
import { DataCell, DataRow, DataTable, Figure } from "@/components/DataPage";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader } from "@/components/Panel";
import { finance } from "@/lib/api/finance";
import { count, pct } from "@/lib/format";
import { plain } from "@/lib/plain";
import { readable } from "@/lib/readable";
import { cn } from "@/lib/utils";
import { amount, costName, currencies, monthName } from "./format";

/**
 * PROFIT AND LOSS — the portfolio in one table, and one venture in full.
 *
 * THE ACTUAL / PROJECTED BADGE IS THE FIRST THING ON THE PAGE, because it is
 * the first thing a reader gets wrong. A month in progress is a part-month:
 * its revenue is what has landed so far and its costs are the whole month's
 * bill, so the margin shown mid-month is always worse than the month will be.
 * The badge says which, and the projection panel says the method.
 *
 * A MARGIN IS ONE ROW PER CURRENCY. There is no total column anywhere on this
 * page and there is not going to be one: a venture earning dollars on the App
 * Store and paying euro for a server has two margins.
 *
 * EVERY ALLOCATED COST LINE WEARS ITS SHARE AND ITS BASIS, because "this
 * venture costs €14" and "this venture is charged a quarter of a €57 control
 * plane by a rule you chose in March" are different claims and only the second
 * is true.
 */

function monthOptions(): string[] {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < 13; i++) {
    out.push(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
  }
  return out;
}

const words = (note: string) => plain(readable(note));

function Closed({ actual }: { actual: boolean }) {
  return (
    <InfoHint
      label={actual ? "About an actual month" : "About a part-month"}
      text={<Badge variant={actual ? "ok" : "warn"}>{actual ? "Actual" : "Part-month"}</Badge>}
      className="no-underline"
    >
      <p>{actual
        ? "The month has closed. These figures are measurements of it."
        : "The month is still running. Revenue is the part measured so far. Costs are the bill for the whole month."}</p>
    </InfoHint>
  );
}

/** One money line: what it is on the left, how much on the right. */
function Line({ label, value, note }: { label: ReactNode; value: ReactNode; note?: string | null }) {
  return (
    <li className="flex items-baseline gap-3 py-1">
      <span className="type-body text-muted-foreground flex min-w-0 flex-1 items-center gap-0.5">
        <span className="min-w-0 break-words">{label}</span>
        {note && <InfoHint label="About this line" className="-my-1.5"><p>{words(note)}</p></InfoHint>}
      </span>
      <span className="type-body shrink-0 tabular-nums">{value}</span>
    </li>
  );
}

const COLUMNS = [
  { label: "Venture" },
  { label: "Revenue, net", right: true },
  { label: "Costs", right: true },
  { label: "Model spend", right: true },
  { label: "Margin", right: true },
  { label: "Detail", hidden: true },
];

export function Pnl() {
  const months = monthOptions();
  const [month, setMonth] = useState(months[1] ?? months[0]!);
  const [open, setOpen] = useState<string | null>(null);
  const doc = useApi(() => finance.portfolio(month), [month]);

  if (doc.error) return <p className="type-body text-muted-foreground">The API is not answering: {doc.error}</p>;
  if (!doc.data) return <Loading what="the month" />;
  const d = doc.data;
  const incomplete = d.ventures.some((v) => !v.complete);

  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <SelectField aria-label="Month" value={month} onValueChange={(value) => setMonth(value)} className="h-9 w-44">
          {months.map((m) => <SelectOption key={m} value={m}>{monthName(m)}</SelectOption>)}
        </SelectField>
        <Closed actual={d.actual} />
        <InfoHint label="How these figures are counted" wide>
          <div className="max-h-[50vh] space-y-2 overflow-y-auto">{d.rules.map((r) => <p key={r}>{words(r)}</p>)}</div>
        </InfoHint>
      </div>

      <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
        <Figure value={currencies(d.revenue.total.amounts)}>revenue</Figure>
        <Figure value={currencies(d.ledger.monthly)}>costs a month, from the ledger</Figure>
        <Figure value={currencies(d.ledger.unallocatedShared)}>of those costs, in no venture's margin</Figure>
      </div>

      <Panel>
        <PanelHeader
          className="mb-3"
          title="By venture"
          info={<>
            <p>One margin per currency. Two currencies are never added together.</p>
            <p>A price nobody knows makes a margin look better than it is. “At best” marks those.</p>
          </>}
          meta={incomplete ? "Some costs have no price yet" : undefined}
        />
        {d.ventures.length === 0 && <p className="type-body text-muted-foreground">No ventures yet. Add one, and its money is counted here.</p>}
        {d.ventures.length > 0 && <DataTable label="Profit by venture" columns={COLUMNS} className="md:-mx-3 md:w-[calc(100%+1.5rem)]">
          {d.ventures.map((v) => {
            const isOpen = open === v.venture.slug;
            return (
              <Fragment key={v.venture.id}>
                <DataRow className={cn(isOpen && "md:[&>td]:bg-control/60")}>
                  <DataCell className="leading-7 max-md:flex-1 max-md:basis-3/5">
                    <Link to={`/ventures/${v.venture.slug}`} className="font-medium hover:underline">{v.venture.name}</Link>
                    <span className="type-small text-muted-foreground ml-1.5">{v.venture.stage}</span>
                  </DataCell>
                  <DataCell right name="In" className="leading-7 max-md:order-2">{currencies(v.revenueNet)}</DataCell>
                  <DataCell right name="Out" className="leading-7 max-md:order-2">{currencies(v.costTotal)}</DataCell>
                  <DataCell right name="Model" className="leading-7 max-md:order-2">{amount(v.modelUsd, "USD")}</DataCell>
                  <DataCell right name="Margin" className="leading-7 max-md:order-2">
                    {v.margin.length === 0 ? "-" : v.margin.map((m, i) => (
                      <span key={m.currency} className={cn("font-medium md:block", m.margin < 0 && "text-bad-ink")}>{i > 0 && <span className="md:hidden"> · </span>}{amount(m.margin, m.currency)}</span>
                    ))}
                    {!v.complete && <span className="type-small text-muted-foreground max-md:ml-1.5 md:block md:leading-4" title="A cost of this venture has no price yet.">at best</span>}
                  </DataCell>
                  <DataCell className="max-md:order-1 md:text-right">
                    <Button variant="ghost" size="sm" className="h-7" aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} the detail of ${v.venture.name}`}
                      onClick={() => setOpen(isOpen ? null : v.venture.slug)}>
                      Detail <ChevronDown className={cn("size-3.5 transition-transform duration-150", isOpen && "rotate-180")} strokeWidth={1.8} />
                    </Button>
                  </DataCell>
                </DataRow>
                {isOpen && (
                  <tr className="max-md:block"><td colSpan={6} className="px-3 pt-3 pb-5 max-md:block max-md:px-0"><VentureDetail slug={v.venture.slug} month={month} /></td></tr>
                )}
              </Fragment>
            );
          })}
        </DataTable>}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* THE TABLE ABOVE IS THE ALLOCATED HALF AND THIS IS THE WHOLE. Adding
            up the venture rows gives `revenue.allocated`; a charge whose
            product no venture is linked to, and the fees Stripe takes off the
            account, are in neither. They are here, with the reason, because a
            portfolio figure that quietly drops money is worse than no figure. */}
        <Panel>
          <PanelHeader title="Revenue, all ventures" info={<p>{words(d.revenue.basis)}</p>} />
          <p className="type-figure-sm mt-2 tabular-nums">{currencies(d.revenue.total.amounts)}</p>
          <ul className="mt-2">
            <Line label="Linked to a venture" value={currencies(d.revenue.allocated.amounts)} />
            {d.revenue.unallocated.map((u) => (
              <Line key={u.currency} note={u.note} value={amount(u.amount, u.currency)}
                label={`Linked to no venture${u.charges > 0 ? ` · ${count(u.charges)} charge${u.charges === 1 ? "" : "s"}` : ""}`} />
            ))}
            {d.revenue.unallocated.length === 0 && <li className="type-small text-muted-foreground py-1">{d.revenue.total.amounts.length > 0 ? "All the measured revenue reached a venture." : "No revenue was measured in this month."}</li>}
          </ul>
        </Panel>

        <Panel>
          <PanelHeader title="Stripe, settled" info={<p>The account's own settlement, dated by the ledger and after fees. It does not name products, so it checks the total for all ventures. Each venture's figure comes from its charges, which do name a product and do not show a fee.</p>} />
          {d.stripeSettled.length === 0 ? (
            <p className="type-body text-muted-foreground mt-2">Nothing settled in {monthName(d.month)}, or Stripe is not connected.</p>
          ) : d.stripeSettled.map((s) => (
            <div key={s.currency} className="mt-2">
              <p className="type-figure-sm tabular-nums">{amount(s.net, s.currency)}</p>
              <ul className="mt-2">
                <Line label="Gross" value={amount(s.gross, s.currency)} />
                <Line label="Fees" value={amount(s.fees, s.currency)} />
                <Line label="Tax withheld" value={amount(s.taxWithheld, s.currency)} />
              </ul>
            </div>
          ))}
        </Panel>

        <Panel>
          <PanelHeader title="Costs in no venture's margin" info={<>
            <p>Every margin above is too good by this much, until you split these costs between the ventures.</p>
            <p>Default rule: {d.ledger.defaultRule}. Each line shows the part that is not assigned yet.</p>
          </>} actions={<Button asChild variant="ghost" size="sm" className="-mr-3"><Link to="/finance/allocation">Split costs</Link></Button>} />
          <p className="type-figure-sm mt-2 tabular-nums">{currencies(d.ledger.unallocatedShared)}</p>
          <ul className="mt-2">
            {/* THE REMAINDER, NOT THE WHOLE BILL. The heading's total is the
                unallocated part, so a 90%-allocated €7.09 box printed as
                "€7.09" beside a total of €0.71 read as a contradiction — and
                as a much larger hole than there is. */}
            {d.ledger.unallocatedLines.slice(0, 6).map((l) => (
              <Line key={l.expenseId}
                label={l.allocated > 0 ? `${costName(l.label)} · ${pct(l.allocated)} of ${amount(l.monthly, l.currency)} assigned` : costName(l.label)}
                value={l.monthly === null ? "No price yet" : amount(l.monthly * (1 - l.allocated), l.currency)} />
            ))}
          </ul>
          {d.ledger.unallocatedLines.length > 6 && <p className="type-small text-muted-foreground mt-1">and {d.ledger.unallocatedLines.length - 6} more, on the Allocation tab</p>}
        </Panel>

        {/* MODEL SPEND IS DRAWN WHETHER OR NOT A MACHINE HAS A POWER PROFILE,
            because on a box with no profile, which is the ordinary state, the
            figure would be fetched and never shown. The electricity lines sit
            under it when there are any; the point of the pairing is the
            comparison, and half of it is always available. */}
        <Panel>
          <PanelHeader title="Models and electricity" info={<p>{words(d.modelSpend.note)}</p>} />
          <p className="type-figure-sm mt-2 tabular-nums">{amount(d.modelSpend.usd, "USD")}</p>
          <p className="type-small text-muted-foreground mt-0.5">on models, for {count(d.modelSpend.tokens)} tokens in {count(d.modelSpend.calls)} calls</p>
          <ul className="mt-2">
            {d.power.map((p) => (
              <Line key={p.machineId} note={p.note} value={amount(p.amount, p.currency)}
                label={`${p.label}, electricity${p.confidence ? ` · ${p.confidence} hours` : ""}`} />
            ))}
          </ul>
          {d.power.length === 0 && (
            <p className="type-small text-muted-foreground max-w-[60ch]">
              No machine has a power profile, so there is no electricity figure to compare. Local inference looks free until you add one on the <Link to="/finance/power" className="text-foreground underline underline-offset-[3px]">Power tab</Link>.
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}

function VentureDetail({ slug, month }: { slug: string; month: string }) {
  const doc = useApi(() => finance.venture(slug, month), [slug, month]);
  if (doc.error) return <p role="alert" className="type-body text-bad-ink">{doc.error}</p>;
  if (!doc.data) return <Loading what="the venture" />;
  const d = doc.data;

  return (
    <section aria-label={`${d.venture.name}, ${monthName(d.month)}`} className="dashboard-enter">
      <div className="grid gap-x-10 gap-y-5 lg:grid-cols-3">
        <div className="min-w-0">
          <p className="type-small text-muted-foreground">Revenue, measured</p>
          <p className="type-figure-sm tabular-nums">{currencies(d.revenue.net)}</p>
          <ul className="mt-1.5">
            {d.revenue.lines.map((l, i) => (
              <Line key={i} note={`Source: ${l.source}. ${l.note}`} value={amount(l.net, l.currency)} label={`${l.kind}${l.estimated ? " · estimated" : ""}`} />
            ))}
            {d.revenue.subscriptionRunRate.length > 0 && (
              <Line label="Live MRR, a run rate" value={currencies(d.revenue.subscriptionRunRate)} note="A run rate is not this month's money. It is never added to the revenue above." />
            )}
          </ul>
          {d.revenue.lines.length === 0 && <p className="type-small text-muted-foreground">No measured revenue for this month.</p>}
          {d.revenue.unavailable.length > 0 && (
            <InfoHint className="mt-1" label="What is not split per venture" text="What is not split per venture" wide>
              {d.revenue.unavailable.map((u) => <p key={u}>{words(u)}</p>)}
            </InfoHint>
          )}
        </div>

        <div className="min-w-0">
          <p className="type-small text-muted-foreground">Costs</p>
          <p className="type-figure-sm tabular-nums">{currencies(d.costs.ledgerTotal)}</p>
          <p className="type-small text-muted-foreground mt-0.5">{currencies(d.costs.direct)} direct, {currencies(d.costs.allocated)} allocated</p>
          <ul className="mt-1.5">
            {d.costs.lines.slice(0, 12).map((l) => (
              <Line key={l.expenseId} note={l.note} value={amount(l.monthly, l.currency)}
                label={`${costName(l.label)}${l.direct ? "" : ` · ${pct(l.share)} of it, ${l.basis === "manual" ? "set by hand" : `by ${l.basis}`}`}`} />
            ))}
          </ul>
          {!d.costs.complete && (
            <p className="type-small text-muted-foreground mt-1">No price yet for {d.costs.unpriced.join(", ")}. The margin is at best this.</p>
          )}
        </div>

        <div className="min-w-0">
          <p className="type-small text-muted-foreground flex flex-wrap items-center gap-x-2">Margin <Closed actual={d.actual} /> <span>{Number(d.elapsedDays.toFixed(1))} of {d.daysInMonth} days</span></p>
          {d.margin.length === 0 && <p className="type-body text-muted-foreground mt-1">Nothing measured on either side.</p>}
          {d.margin.map((m) => (
            <div key={m.currency} className="mt-0.5">
              <p className={cn("type-figure-sm tabular-nums", m.margin < 0 && "text-bad-ink")}>{amount(m.margin, m.currency)}</p>
              <p className="type-small text-muted-foreground">{amount(m.revenue, m.currency)} in, {amount(m.cost, m.currency)} out</p>
            </div>
          ))}
          {d.projected && (
            <div className="mt-4">
              <p className="type-small text-muted-foreground flex items-center gap-0.5">
                Projected to the end of the month
                <InfoHint label="About the projection" className="-my-1.5"><p>{words(d.projected.method)}</p><p>Costs: {words(d.projected.costs)}.</p><p>Only revenue and model spend are projected.</p></InfoHint>
              </p>
              <p className="type-body tabular-nums">{d.projected.revenueNet.map((r) => amount(r.amount, r.currency)).join("  ·  ") || "-"}</p>
            </div>
          )}
          <InfoHint className="mt-3" label="How these figures are counted" text="How these figures are counted" wide>
            {d.rules.map((r) => <p key={r}>{words(r)}</p>)}
          </InfoHint>
        </div>
      </div>
    </section>
  );
}
