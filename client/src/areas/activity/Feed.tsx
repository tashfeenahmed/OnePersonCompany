import { useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/state";
import { DayBars, Figure, FilterChip } from "@/components/DataPage";
import { InfoHint } from "@/components/InfoHint";
import { Panel } from "@/components/Panel";
import { ago, clock, count, day } from "@/lib/format";
import { activityApi, type ActivityEvent } from "@/lib/api/activity";
import { plain } from "@/lib/plain";
import { eventTitle, readable } from "@/lib/readable";
import { cn } from "@/lib/utils";

/**
 * THE FEED.
 *
 * ONE VISUAL DECISION RUNS THROUGH THIS WHOLE COMPONENT: an event whose
 * timestamp was DERIVED from a daily row must never be drawn as if somebody had
 * observed a clock time. Stripe's charge and ledger tables are one row per UTC
 * day, so a refund's time is the start of its day and nothing more — those rows
 * say "all day" where the exact ones print a time. Drawing
 * "00:00" would be the dashboard inventing a moment, which is the one thing the
 * feed exists to avoid.
 *
 * THE BARS COUNT EVENTS AND NOT MONEY. Four refunds is four bars' worth whether
 * they were four dollars or four thousand — a chart that scaled with currency
 * would be a revenue chart with the currencies added together.
 *
 * THE KIND CHIPS COME FROM WHAT IS ACTUALLY IN THE WINDOW, not from a fixed
 * list, so a box with no Stripe account does not offer a "refund" filter that
 * can only ever return nothing.
 */

const KIND_LABEL: Record<string, string> = {
  infrastructure: "Infrastructure",
  signup: "Signups",
  charge: "Payments",
  payment_failed: "Declines",
  refund: "Refunds",
  dispute: "Disputes",
  run: "Runs",
  card: "Cards done",
  push: "Pushes",
  alert: "Alerts",
};

/** Colour is reserved for something being judged, the same rule the charts
 *  keep. Only the kinds that are something going the wrong way get a tone. */
const KIND_TONE: Record<string, "warn" | "destructive"> = {
  payment_failed: "warn",
  refund: "warn",
  dispute: "destructive",
  alert: "destructive",
};

/** One event reads in the singular: a row is one signup, a filter is many. */
const ONE: Record<string, string> = {
  infrastructure: "Infrastructure", signup: "Signup", charge: "Payment", payment_failed: "Decline", refund: "Refund",
  dispute: "Dispute", run: "Run", card: "Card done", push: "Push", alert: "Alert",
};

const names = (kinds: string[]) => kinds.map((k) => (KIND_LABEL[k] ?? k).toLowerCase()).join(", ");

/** The day an event belongs under. An exact one is filed by the reader's own
 *  clock; a day-resolution one by the day its source named, which is UTC. */
function dayKey(e: ActivityEvent): string {
  if (!e.exact) return e.ts.slice(0, 10);
  const d = new Date(e.ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function dayName(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  const at = new Date(y!, m! - 1, d!);
  const today = new Date();
  const back = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - at.getTime()) / 86_400_000);
  return back === 0 ? "Today" : back === 1 ? "Yesterday" : day(key, { long: true });
}

function EventRow({ e }: { e: ActivityEvent }) {
  const tone = KIND_TONE[e.kind];
  const label = ONE[e.kind] ?? e.kind;
  /* A card's title is the owner's own words and is not touched. */
  const title = e.kind === "card" ? e.title : eventTitle(plain(e.title));
  const mark = tone ? <Badge variant={tone}>{label}</Badge> : label;
  const note = typeof e.detail.note === "string" ? e.detail.note : null;
  return (
    <li className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-baseline gap-x-3 py-1.5 sm:grid-cols-[4rem_minmax(0,1fr)_auto]">
      {/* THE WHOLE POINT. An exact event gets a clock; a day-resolution one
          does not, because there is no clock to print. */}
      <span className="type-small text-muted-foreground tabular-nums"
        title={e.exact ? "The source gave this time." : "The source gives a day, not a time. Nobody saw a time for this."}>
        {e.exact ? clock(e.ts) : "all day"}
      </span>
      <div className="min-w-0">
        <p className="type-body break-words sm:mr-2 sm:inline">{title}</p>
        {/* What kind it is stands at the end of a wide row, and under the
            sentence on a phone. */}
        <span className={cn("type-small text-muted-foreground inline-flex min-w-0 items-center gap-x-2", !e.product && !note && "sm:hidden")}>
          <span className="sm:hidden">{mark}</span>
          {e.product && !title.includes(e.product) && <span className="min-w-0 truncate">{e.product}</span>}
          {note && <InfoHint label="About this event" className="-my-1 -ml-1"><p>{plain(readable(note))}</p></InfoHint>}
        </span>
        {e.kind === "payment_failed" && typeof e.detail.blocked === "number" && (
          <p className="type-small text-muted-foreground flex items-center gap-0.5">
            {e.detail.blocked} more blocked by Radar
            <InfoHint label="About the blocked cards" className="-my-1"><p>These are card tests that Radar stopped before a bank saw them. They are not counted with the declines.</p></InfoHint>
          </p>
        )}
      </div>
      <span className="type-small text-muted-foreground max-sm:hidden">{mark}</span>
    </li>
  );
}

export function Feed({ days, onlyKind }: { days: number; onlyKind?: string }) {
  const [kinds, setKinds] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const report = useApi(
    () => activityApi.activity({ days, kind: onlyKind || kinds.join(",") || undefined }),
    [days, onlyKind, kinds.join(",")],
  );
  const all = useApi(() => activityApi.activity({ days, kind: onlyKind, limit: 1 }), [days, onlyKind]);

  const groups = useMemo(() => {
    const by = new Map<string, ActivityEvent[]>();
    for (const e of report.data?.events ?? []) {
      const key = dayKey(e);
      by.set(key, [...(by.get(key) ?? []), e]);
    }
    return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [report.data]);

  async function refresh() {
    setRefreshing(true);
    try {
      await activityApi.refreshActivity();
      report.reload();
      all.reload();
    } finally {
      setRefreshing(false);
    }
  }

  if (report.error) return <p className="type-body text-muted-foreground">The API is not answering: {report.error}</p>;
  if (!report.data || !all.data) return <Loading what="the activity" />;

  const d = report.data;
  /* The chips are built from the UNFILTERED window, so choosing "refunds" does
     not make every other chip disappear and strand the reader. */
  const available = all.data.counts.byKind;

  return (
    <>
      {!onlyKind && available.length > 0 && (
        <div role="group" aria-label="Kinds of event" className="flex flex-wrap items-center gap-1.5">
          {available.map((k) => {
            const on = kinds.includes(k.kind);
            return (
              <FilterChip key={k.kind} on={on} count={k.n}
                onClick={() => setKinds((was) => (on ? was.filter((x) => x !== k.kind) : [...was, k.kind]))}>
                {KIND_LABEL[k.kind] ?? k.kind}
              </FilterChip>
            );
          })}
          {!!kinds.length && <Button variant="ghost" size="sm" onClick={() => setKinds([])}>Clear</Button>}
        </div>
      )}

      <Panel>
        <div className="mb-3 flex items-start gap-3">
          <Figure small value={count(d.counts.matching)} infoLabel="About these events" info={<>
            <p>The chart counts events and never money. Four refunds are four, for any amount.</p>
            <p>{plain(readable(d.coverage.note))}</p>
            <p>With an exact time: {names(d.coverage.exactKinds)}. With a day only: {names(d.coverage.dayResolutionKinds)}.</p>
            <p>The first update only reaches back {d.coverage.derivesBackDays} days.</p>
          </>}>
            event{d.counts.matching === 1 ? "" : "s"} in {d.window.days} days
          </Figure>
          <div className="ml-auto flex items-center gap-2">
            <span className="type-small text-muted-foreground max-sm:hidden">{d.coverage.lastPassAt ? `Updated ${ago(d.coverage.lastPassAt)}` : "Never updated"}</span>
            <Button variant="outline" size="sm" onClick={() => void refresh()} disabled={refreshing}
              title={`Read the connected services again and add any new event. Last updated ${ago(d.coverage.lastPassAt)}.`}>
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin motion-reduce:animate-none")} strokeWidth={1.8} />
              {refreshing ? "Updating…" : "Update now"}
            </Button>
          </div>
        </div>
        <DayBars
          label="Events per day"
          days={d.counts.byDay.map((b) => ({
            day: b.day,
            n: b.n,
            text: `${day(b.day)}: ${b.n} event${b.n === 1 ? "" : "s"}${
              Object.keys(b.kinds).length
                ? ` (${Object.entries(b.kinds).map(([k, n]) => `${n} ${(KIND_LABEL[k] ?? k).toLowerCase()}`).join(", ")})`
                : ""
            }`,
          }))}
        />
      </Panel>

      {!d.events.length && (
        <p className="type-body text-muted-foreground max-w-[68ch]">
          {d.coverage.lastPassAt
            ? "Nothing happened in this window that the connected services can date."
            : "No update has run yet. Press “Update now”, or wait for the next collection."}
        </p>
      )}

      {!!d.events.length && (
        <Panel className="space-y-4">
          {groups.map(([key, events]) => (
            <section key={key} aria-label={dayName(key)}>
              <h2 className="type-card mb-1 flex items-baseline gap-2">{dayName(key)}<span className="type-small text-muted-foreground font-normal">{events.length}</span></h2>
              <ul>{events.map((e) => <EventRow key={e.key} e={e} />)}</ul>
            </section>
          ))}
        </Panel>
      )}

      {d.counts.truncated && (
        <p className="type-small text-muted-foreground">
          This list shows the newest {d.counts.returned} of {count(d.counts.matching)} events. The chart counts all of them.
        </p>
      )}
    </>
  );
}
