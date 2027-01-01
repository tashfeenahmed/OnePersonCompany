import { Link } from "react-router-dom";
import { useApi } from "@/hooks/useApi";
import { Badge } from "@/components/ui/badge";
import { Loading } from "@/components/ui/state";
import { DayBars, Figure } from "@/components/DataPage";
import { InfoHint } from "@/components/InfoHint";
import { Panel } from "@/components/Panel";
import { ago, count, day } from "@/lib/format";
import { activityApi, type UserProduct } from "@/lib/api/activity";
import { plain } from "@/lib/plain";
import { readable } from "@/lib/readable";

/**
 * THE USERS ROLL-UP — one card per product.
 *
 * THREE THINGS THIS PAGE REFUSES TO DRAW AS A ZERO, and they are the whole
 * reason it is not a table of numbers:
 *
 *   A COUNTS-ONLY PRODUCT HAS NO SEVEN-DAY WINDOW. It publishes a total and
 *   cannot list anybody, so there are no rows to bucket by day. Those cards
 *   print a dash and the product's OWN window ("12 new in 7 days") in its
 *   own words, because a 0 would read as "nobody signed up".
 *
 *   `paid` IS THREE-VALUED. A product that does not publish the field has an
 *   unknown paid count and its card says so beside the number, so nobody
 *   divides by a denominator that is partly guesswork.
 *
 *   THE TOTAL IS THE PRODUCT'S OWN. Where it is larger than the rows this box
 *   holds — a paged endpoint — the card says "n of N listed" rather than
 *   reporting the smaller figure or reconciling them.
 */

const n = (v: number | null | undefined) => count(v, { nullText: "-" });

function Card({ p }: { p: UserProduct }) {
  const countsOnly = p.shape === "counts";
  const bars = p.days.filter((d) => d.signups !== null);
  const state = p.reachable === false ? <Badge variant="destructive">not answering</Badge>
    : p.reachable === null ? <Badge variant="muted">not read yet</Badge> : null;

  return (
    <Panel as="li">
      <div className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
        <h2 className="type-card min-w-0 truncate">
          {countsOnly ? p.product : <Link to={`/activity/users/${encodeURIComponent(p.product)}`} className="hover:underline">{p.product}</Link>}
        </h2>
        {p.venture && p.venture.name !== p.product && <Link to={`/ventures/${p.venture.slug}`} className="type-small text-muted-foreground hover:underline">{p.venture.name}</Link>}
        {state}
        {countsOnly && <Badge variant="muted">counts only</Badge>}
        <InfoHint label={`About the figures of ${p.product}`} className="-ml-1">
          <p>{p.total !== null
            ? `The user total is the product's own count.${p.partialList ? ` ${n(p.rowsHeld)} of them are listed here.` : ""}`
            : "The product gave no total, so this counts the rows held here. The real total can be higher."}</p>
          {countsOnly
            ? <p>This product gives a total and no list of users, so there is nothing to count by day.</p>
            : <p>The 30 days include the 7 days. Never add the two.</p>}
          {!!p.paidUnknown && <p>The product does not say if {n(p.paidUnknown)} of its users pay.</p>}
          {p.venture && <p>{p.venture.matchedBy === "host"
            ? `Filed under ${p.venture.name} because the addresses look alike, which is a guess. Set the venture in the plugin's settings to fix it.`
            : `Filed under ${p.venture.name} by ${p.venture.matchedBy === "setting" ? "the plugin's setting" : "a link on the venture map"}.`}</p>}
        </InfoHint>
        <span className="type-meta text-muted-foreground ml-auto shrink-0">{p.lastFetchedAt ? ago(p.lastFetchedAt) : ""}</span>
      </div>

      <div className="mt-3 grid grid-cols-4 gap-3 max-sm:grid-cols-2">
        <Figure small value={n(p.total ?? (p.rowsHeld || null))}>{p.total === null && p.rowsHeld > 0 ? "users, at least" : "users"}</Figure>
        <Figure small value={countsOnly ? "-" : n(p.new7d)}>new in 7 days</Figure>
        <Figure small value={countsOnly ? "-" : n(p.new30d)}>new in 30 days</Figure>
        <Figure small value={countsOnly ? "-" : n(p.paid)}>paying{p.paidUnknown ? `, ${n(p.paidUnknown)} not said` : ""}</Figure>
      </div>

      {countsOnly && p.newWindow && (
        <p className="type-small text-muted-foreground mt-3">{n(p.newWindow.n)} new in {p.newWindow.days} days, which is the only window this product gives.</p>
      )}

      {!countsOnly && bars.length > 1 && (
        <DayBars className="mt-3" label={`Signups of ${p.product} per day`}
          days={bars.map((d) => ({ day: d.day, n: d.signups ?? 0, text: `${day(d.day)}: ${d.signups} signup${d.signups === 1 ? "" : "s"}` }))} />
      )}

      {p.error && <p className="type-small text-bad-ink mt-2 break-words">{plain(p.error)}</p>}
      {p.problems.slice(0, 4).map((why, i) => <p key={i} className="type-small text-bad-ink mt-1 break-words">{plain(why)}</p>)}
    </Panel>
  );
}

export function Users() {
  const report = useApi(() => activityApi.users(90), []);

  if (report.error) return <p className="type-body text-muted-foreground">The API is not answering: {report.error}</p>;
  if (!report.data) return <Loading what="the users" />;
  const d = report.data;

  if (!d.products.length)
    return (
      <p className="type-body text-muted-foreground max-w-[68ch]">
        No product reports its users yet. Connect one under Integrations, App users. It needs an address that answers with a list of users or with a count, and that page shows the format.
      </p>
    );

  const s = d.summary;
  return (
    <>
      <div className="flex flex-wrap items-start gap-x-10 gap-y-3 max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-4">
        <Figure value={`${n(s.totalUsers)}${s.complete === false ? "+" : ""}`} infoLabel="About these totals" info={<>
          {s.complete === false && <p>Not every product answered, so the user total is a minimum.</p>}
          {s.windowsMissing > 0 && <p>{s.windowsMissing} product{s.windowsMissing === 1 ? " gives" : "s give"} no list of users, so the new counts leave {s.windowsMissing === 1 ? "it" : "them"} out.</p>}
          {s.countsOnly > 0 && <p>{s.countsOnly} product{s.countsOnly === 1 ? "" : "s"} give counts only.</p>}
          <p>{plain(readable(s.note))}</p>
        </>}>users in {s.configured} product{s.configured === 1 ? "" : "s"}</Figure>
        <Figure value={n(s.new7d)}>new in 7 days</Figure>
        <Figure value={n(s.new30d)}>new in 30 days</Figure>
        <Figure value={`${s.answering} of ${s.configured}`}>products answering</Figure>
      </div>

      <ul className="grid items-start gap-4 lg:grid-cols-2">
        {d.products.map((p) => <Card key={p.accountId} p={p} />)}
      </ul>
    </>
  );
}
