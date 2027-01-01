import { count, money } from "@/lib/format";
import { useApi } from "@/hooks/useApi";
import { Figure } from "@/components/DataPage";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader } from "@/components/Panel";
import { Loading } from "@/components/ui/state";
import { activityApi, type LeakageBucket, type LeakageCurrency } from "@/lib/api/activity";
import { plain } from "@/lib/plain";
import { readable } from "@/lib/readable";

/**
 * TODAY — money on the floor, with the arithmetic one press from every figure.
 *
 * THE ARITHMETIC IS THE FEATURE. A figure like "€2,311 lost to disputes" gets
 * quoted, and a quoted figure whose derivation lives in a server file is one
 * nobody can check. So every card carries the sentence the route sent with it:
 * which records, which window.
 *
 * A MISSING AMOUNT IS NOT A ZERO, and two of these buckets always have one. A
 * decline has no amount because the charge-day table records attempts as
 * counts; an abandoned checkout has none because nothing was ever invoiced.
 * Drawing either as €0 would read as "cost us nothing" rather than "cannot
 * say", so they lead with their count — and the totals say they are a floor.
 *
 * THERE ARE TWO TOTALS AND NEVER ONE. Money that left in the window, and
 * dollars per month for as long as a condition lasts, are different units. The
 * page prints both with their units and refuses to add them, which is the same
 * refusal `combined: null` makes on the wire.
 */

const words = (note: string) => plain(readable(note));

/** What a bucket's count is a count of. */
const NOUN: Record<string, [string, string]> = {
  declined: ["decline", "declines"], refunds: ["refund", "refunds"], disputes: ["dispute", "disputes"],
  past_due: ["subscription", "subscriptions"], coupons: ["subscription", "subscriptions"], abandoned: ["checkout", "checkouts"],
};
const counted = (id: string, n: number) => `${count(n)}${NOUN[id] ? ` ${NOUN[id][n === 1 ? 0 : 1]}` : ""}`;
/** "30d" is a label for a small card; a sentence says "30 days". */
const days = (label: string) => label.replace(/^(\d+)d$/, "$1 days");

/* THE COUNTS SIT ON THE CARD THEY BELONG TO. They were a strip of five under
   the cards, and three of the five were already on a card above it. */
function Bucket({ b, currency, counts }: { b: LeakageBucket; currency: string; counts: LeakageCurrency["counts"] }) {
  return (
    <Panel as="li">
      <PanelHeader title={b.label} infoLabel={`How “${b.label}” is counted`} info={<p>{words(b.arithmetic)}</p>} meta={days(b.window)} />
      <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
        {b.amount !== null
          ? <><span className="type-figure-sm tabular-nums">{money(b.amount, currency)}</span>{b.count !== null && b.count > 0 && <span className="type-small text-muted-foreground tabular-nums">{counted(b.id, b.count)}</span>}</>
          : <><span className="type-figure-sm tabular-nums">{b.count !== null ? count(b.count) : "-"}</span><span className="type-small text-muted-foreground">{NOUN[b.id]?.[1] ? `${NOUN[b.id]![1]}, ` : ""}no amount on record</span></>}
      </p>
      <p className="type-small text-muted-foreground mt-1">{words(b.why)}</p>
      {b.id === "declined" && (
        <p className="type-small text-muted-foreground mt-2 flex items-center gap-0.5">{count(counts.blocked)} more blocked by Radar
          <InfoHint label="About the blocked cards" className="-my-1"><p>These are card tests that Radar stopped before a bank saw them. They are never added to the declines.</p></InfoHint></p>
      )}
      {b.id === "abandoned" && (
        <p className="type-small text-muted-foreground mt-2 flex items-center gap-0.5">{money(counts.listedIfBilled, currency)} a month at list price, had they paid
          <InfoHint label="About the list price" className="-my-1"><p>What these checkouts would be worth if every one had paid. It did not happen, so no total on this page includes it.</p></InfoHint></p>
      )}
    </Panel>
  );
}

export function Today({ days: window }: { days: number }) {
  const report = useApi(() => activityApi.leakage(window), [window]);

  if (report.error) return <p className="type-body text-muted-foreground">The API is not answering: {report.error}</p>;
  if (!report.data) return <Loading what="the payments" />;
  const d = report.data;

  if (!d.currencies.length) return <p className="type-body text-muted-foreground max-w-[68ch]">{words(d.coverage.note)}</p>;

  return (
    <>
      {d.currencies.map((c) => (
        <section key={c.currency} aria-label={`Money lost in ${c.currency}`} className="space-y-4">
          <div className="flex flex-wrap items-start gap-x-10 gap-y-3">
            <Figure value={money(c.totals.window, c.currency)} infoLabel="About the amount that left" info={<>
              <p>{words(c.totals.windowIs)}.</p>
              <p>{words(c.totals.note)}</p>
              {c.noAmount.length > 0 && <p>The real cost is higher: {c.noAmount.join(" and ")} have no amount, so neither total includes them.</p>}
              <p>{words(d.coverage.note)} The charges start on {d.coverage.chargeDaysFrom ?? "-"}, with {count(d.coverage.subscriptions)} subscriptions on record.</p>
            </>}>left in the last {days(c.totals.windowLabel)}</Figure>
            <Figure value={money(c.totals.perMonth, c.currency)} infoLabel="About the amount per month" info={<><p>{words(c.totals.perMonthIs)}.</p><p>{words(c.totals.note)}</p></>}>lost each month, for as long as it lasts</Figure>
          </div>

          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {c.buckets.map((b) => <Bucket key={b.id} b={b} currency={c.currency} counts={c.counts} />)}
          </ul>
        </section>
      ))}

      {d.wrongFigures.length > 0 && (
        <Panel>
          <PanelHeader title="Figures this page does not show" info={<p>Each of these can be computed, and each would be wrong. Select one to read why.</p>} />
          <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5">
            {d.wrongFigures.map((w) => (
              <li key={w.figure}><InfoHint wide label={`Why there is no ${w.figure.toLowerCase()}`} text={plain(w.figure).replace("RATE", "rate")} className="type-small"><p>{words(w.why)}</p></InfoHint></li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
