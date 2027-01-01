import { Link } from "react-router-dom";
import { Check, Undo2 } from "lucide-react";
import { MAIL_ROW, MAIL_ROW_BUTTON } from "@/areas/mailflow/mailRow";
import { Avatar, ToneChip, VentureTag } from "@/areas/mailflow/parts";
import { dueLabel, mailTime, temperatureLabel } from "@/lib/mailText";
import { Chart } from "@/components/charts";
import { Button } from "@/components/ui/button";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/format";
import type {
  Commitment,
  Person,
  PersonDay,
  Temperature,
} from "@/lib/api/people";

/**
 * THE PIECES THE PEOPLE PAGE IS MADE OF.
 *
 * THE RULE EVERY ONE OF THEM FOLLOWS: a figure that was not measured is drawn
 * as not measured. `temperature: null` gets the word "no rhythm yet" and a
 * grey dot, never the cold colour; `cadenceDays: null` is a hyphen with the
 * server's own sentence under it; an open promise with no stated deadline says
 * "no date stated" rather than being sorted into "overdue".
 */

/* ------------------------------------------------------------- temperature */

/**
 * The dot and the word.
 *
 * FOUR STATES AND NOT THREE. "No rhythm yet" is the absence of a measurement
 * and gets its own grey; giving it the cold colour would draw an unmeasured
 * relationship as a broken one, which is the single most likely way for this
 * page to mislead somebody.
 */
export function TempDot({ t }: { t: Temperature }) {
  const look =
    t === "warm"
      ? "bg-ok"
      : t === "cooling"
        ? "bg-warn"
        : t === "cold"
          ? "bg-destructive"
          : "bg-muted-foreground/40";
  return <span className={cn("inline-block size-[7px] shrink-0 rounded-full", look)} />;
}


/* ------------------------------------------------------------ venture badge */

/** The DERIVED link. The whole reason is on the tooltip: this says where their
 *  address is, not who they work for. */
export function VentureBadge({ p }: { p: Person }) {
  if (!p.link) return null;
  return (
    <Link
      to={`/ventures/${p.link.slug}`}
      title={p.link.why}
      className="hover:text-foreground focus-visible:ring-ring inline-flex rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2"
    >
      <VentureTag ventureId={p.link.ventureId} name={p.link.ventureName} />
    </Link>
  );
}

/* ----------------------------------------------------------------- one row */

export function ContactRow({
  p,
  open,
  onToggle,
}: {
  p: Person;
  open: boolean;
  onToggle: () => void;
}) {
  const name = p.name ?? p.address;
  const temp = temperatureLabel(p.temperature);
  return (
    <div className={cn("relative rounded-xl", open && "bg-control")}>
      <button type="button" onClick={onToggle} aria-expanded={open} className={cn(MAIL_ROW_BUTTON, "items-center", open && "hover:bg-transparent")}>
        <Avatar name={name} address={p.address} size={32} />
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className="type-body min-w-0 flex-1 truncate">
              {name}
              {p.name && <span className="type-small text-muted-foreground ml-2">{p.address}</span>}
            </span>
            <span className="type-meta text-muted-foreground shrink-0 tabular-nums">
              {p.lastAt ? mailTime(p.lastAt) : ""}
            </span>
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <ToneChip tone={temp.tone} title={p.why}>
              {temp.label}
            </ToneChip>
            {p.stale && <ToneChip tone="warn">Gone quiet</ToneChip>}
            <span className="type-small text-muted-foreground">
              {p.received} from them, {p.sent} from you
              {p.cadenceDays !== null && `, usually every ${p.cadenceDays} days`}
            </span>
            {p.link && <VentureTag ventureId={p.link.ventureId} name={p.link.ventureName} />}
          </span>
        </span>
      </button>
    </div>
  );
}

/* -------------------------------------------------------------- the panel */

/**
 * One contact, opened.
 *
 * THE CHART IS TWO SERIES AND NOT ONE, because "they write and I do not" is
 * the shape this whole page exists to show, and a single "messages" line
 * hides it completely. Days with no mail are simply absent — the series is
 * the days on which something happened, and drawing a zero for every silent
 * day would turn a correspondence into a picture of a calendar.
 */
export function ContactPanel({
  p,
  days,
  loading,
}: {
  p: Person;
  days: PersonDay[];
  loading: boolean;
}) {
  const series = [
    {
      label: "from them",
      points: days.map((d) => ({ ts: `${d.day}T00:00:00Z`, value: d.received })),
    },
    {
      label: "from you",
      points: days.map((d) => ({ ts: `${d.day}T00:00:00Z`, value: d.sent })),
    },
  ];

  return (
    <div className="px-2.5 pt-3.5 pb-6 sm:pl-[54px]">
      <dl className="mb-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <Figure label="They last wrote" value={p.lastReceived ? ago(p.lastReceived) : "-"} />
        <Figure label="You last wrote" value={p.lastSent ? ago(p.lastSent) : "-"} />
        <Figure
          label="Usually every"
          value={p.cadenceDays === null ? "-" : `${p.cadenceDays} days`}
          note={
            p.cadenceDays === null
              ? "not enough emails yet to tell"
              : `based on ${p.contactDays} days of emails`
          }
        />
        <Figure
          label="Status"
          value={temperatureLabel(p.temperature).label}
          note={p.ratio === null ? undefined : `${p.ratio}× longer than usual`}
        />
      </dl>

      <p className="type-small text-muted-foreground mb-3 max-w-[84ch]">{plain(p.why)}</p>

      {p.link && (
        <p className="type-small text-muted-foreground mb-3 flex items-center gap-2">
          Venture <VentureBadge p={p} />
        </p>
      )}

      {loading ? (
        <p role="status" className="type-small text-muted-foreground">Reading the day series…</p>
      ) : days.length > 1 ? (
        <Chart
          series={series}
          unit="count"
          caption="Emails a day, from them and from you."
        />
      ) : (
        <p className="type-small text-muted-foreground">
          {days.length
            ? "Only one day of emails so far."
            : "No chart for this person yet, they aren't a regular contact."}
        </p>
      )}
    </div>
  );
}

function Figure({
  label,
  value,
  note,
}: {
  label: string;
  value: string;
  note?: string;
}) {
  return (
    <div>
      <dt className="type-meta text-muted-foreground">{label}</dt>
      <dd className="type-body">{value}</dd>
      {note && <dd className="type-meta text-muted-foreground">{note}</dd>}
    </div>
  );
}

/* --------------------------------------------------------- one commitment */

/**
 * A promise, with its evidence.
 *
 * THE SENTENCE IS THE ROW, and `what` is the heading over it. That is the
 * right way round: the summary is a model's shortest span of the sentence and
 * the sentence is what he typed, so a reader who trusts only one of them
 * should be trusting the one underneath.
 */
export function CommitmentRow({
  c,
  busy,
  onDecide,
}: {
  c: Commitment;
  busy: boolean;
  onDecide: (action: "done" | "dismiss" | "reopen") => void;
}) {
  const due = dueLabel(c.due, c.dueText, c.status === "open");
  const who = c.toName ?? c.to;
  return (
    <li className={cn(MAIL_ROW, "max-sm:flex-wrap")}>
      <Avatar name={who} address={c.to} size={32} className="mt-0.5" />
      <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-44px)]">
        <p className={cn("type-card", c.status !== "open" && "text-muted-foreground line-through decoration-1")}>
          {c.what}
        </p>
        <blockquote className="type-small text-muted-foreground mt-0.5 max-w-[84ch]">"{c.sentence}"</blockquote>
        <div className="type-small text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <ToneChip tone={due.overdue ? "bad" : c.due ? "warn" : "muted"}>{due.label}</ToneChip>
          <span>
            to {who}, {c.sentAt ? mailTime(c.sentAt) : "undated"}
          </span>
          {c.subject && (
            <Link
              className="hover:text-foreground min-w-0 truncate underline underline-offset-2"
              to={`/mail/inbox?thread=${encodeURIComponent(c.threadId)}`}
              title="Open the email"
            >
              {c.subject}
            </Link>
          )}
          {c.status !== "open" && <ToneChip tone="muted">{c.status === "done" ? "Done" : "Dismissed"}</ToneChip>}
        </div>
      </div>
      <div className="flex shrink-0 gap-1 max-sm:w-full max-sm:pl-11">
        {c.status === "open" ? (
          <>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onDecide("done")}>
              <Check /> Done
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => onDecide("dismiss")} title="Not really a promise">
              Dismiss
            </Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onDecide("reopen")}>
            <Undo2 /> Reopen
          </Button>
        )}
      </div>
    </li>
  );
}
