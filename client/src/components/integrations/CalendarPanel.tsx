import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { integrations, type CalendarEvent } from "@/lib/api/integrations";
import { ago, clock, dayLabel } from "./format";
import { Note, PanelEmpty, PanelSection, Row, Rows, Tiles } from "./Panel";

/** One line of a day. Times are Google's own strings in the offset the event
 *  was created in — nothing here is normalised to UTC. */
function EventLine({ e }: { e: CalendarEvent }) {
  return (
    <div className="type-small flex flex-wrap items-baseline gap-x-3">
      <span className="text-muted-foreground w-[148px] shrink-0 tabular-nums max-sm:w-full">
        {clock(e.start)} to {clock(e.end)}
      </span>
      <span className="min-w-0 flex-1 wrap-anywhere">{e.summary ?? "(no title)"}</span>
      {e.attendees !== null && e.attendees > 1 && (
        <span className="text-muted-foreground type-meta">
          {e.attendees} people
        </span>
      )}
      {e.response === "tentative" && (
        <Badge variant="muted">Tentative</Badge>
      )}
      <span className="text-muted-foreground shrink-0 type-meta">
        {e.calendar}
      </span>
    </div>
  );
}

/**
 * TODAY, THE NEXT WEEK, AND WHAT AN HOUR OF IT ACTUALLY MEANS.
 *
 * BUSY HOURS MERGE, THEY DO NOT ADD. Two calls booked over the same hour are
 * one busy hour, because that is how many hours of the day they take. Adding
 * them would report a fourteen-hour Tuesday to somebody who had six. The
 * server does the merging; this panel just refuses to re-add anything.
 *
 * AN ALL-DAY EVENT CONTRIBUTES NO HOURS. "Conference" across three days is not
 * seventy-two hours and it is not eight either — there is no honest number, so
 * they are listed separately and counted separately, never folded into the
 * busy figure.
 *
 * AND THE PRIVACY LINE, which is the reason this integration is safe to have
 * at all: no event description is stored or even fetched, and no attendee is
 * ever named. `attendees` is a count and `response` is the owner's own answer.
 * Nothing behind this panel could name a guest if it were asked to.
 */
export function CalendarPanel({ onCollected }: { onCollected?: () => void }) {
  const report = useApi(() => integrations.calendar(7), []);
  const [collecting, setCollecting] = useState(false);

  async function collect() {
    setCollecting(true);
    try {
      await api.collect("calendar");
      report.reload();
      onCollected?.();
    } finally {
      setCollecting(false);
    }
  }

  if (report.error || !report.data) return null;
  const d = report.data;

  if (!d.calendars.length)
    return (
      <PanelEmpty>
        Connected, and no calendar has been read. Only the calendars ticked in
        Google are collected, so an account with everything unticked reads exactly
        like this.
      </PanelEmpty>
    );

  const selected = d.calendars.filter((c) => c.selected);
  const rest = d.days.slice(1);

  return (
    <PanelSection
      title="What it reads"
      meta={`read ${ago(d.accounts[0]?.lastReadAt ?? d.calendars[0]?.seenAt ?? null)}`}
      onCollect={() => void collect()}
      collecting={collecting}
    >
      <Tiles
        items={[
          { v: `${d.today.busyHours}h`, k: "busy today, overlaps merged" },
          { v: String(d.today.events.length), k: "events today" },
          { v: `${d.summary.busyHours}h`, k: `busy over ${d.summary.window.days} days` },
          {
            v: d.today.next ? clock(d.today.next.start) : "-",
            k: d.today.next ? "next, today" : "nothing left today",
          },
        ]}
      />

      <Rows>
        <Row first>
          <div className="mb-1.5 flex items-baseline gap-2">
            <span className="type-card">Today</span>
            <span className="text-muted-foreground type-meta">
              {dayLabel(d.today.day)}
            </span>
            <span className="text-muted-foreground ml-auto type-meta tabular-nums">
              {d.today.busyHours}h busy
            </span>
          </div>
          {d.today.events.length || d.today.allDay.length ? (
            <div className="flex flex-col gap-1 max-sm:gap-2">
              {d.today.events.map((e) => (
                <EventLine key={e.eventId} e={e} />
              ))}
              {d.today.allDay.map((e) => (
                <div
                  key={e.eventId}
                  className="type-small flex flex-wrap items-baseline gap-x-3"
                >
                  <span className="text-muted-foreground w-[148px] shrink-0 max-sm:w-full">
                    all day
                  </span>
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {e.summary ?? "(no title)"}
                  </span>
                  <span className="text-muted-foreground shrink-0 type-meta">
                    no hours counted
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground type-small">Nothing booked.</p>
          )}
        </Row>

        {rest.map((day) => (
          <Row key={day.day}>
            <div className="flex items-baseline gap-2">
              <span className="w-[84px] shrink-0 sm:w-[110px]">
                {dayLabel(day.day)}
              </span>
              <div className="bg-control h-[5px] min-w-[40px] flex-1 overflow-hidden rounded-[3px]">
                <div
                  className="bg-ok h-full rounded-[3px]"
                  style={{ width: `${Math.min(100, (day.busyHours / 8) * 100)}%` }}
                />
              </div>
              <span className="w-[72px] shrink-0 text-right tabular-nums sm:w-[92px]">
                {day.busyHours ? `${day.busyHours}h busy` : "clear"}
              </span>
              <span
                className="text-muted-foreground type-meta w-5 shrink-0 text-right sm:w-[64px]"
                aria-label={`${day.events.length + day.allDay.length} events`}
              >
                {day.events.length + day.allDay.length || "-"}
              </span>
            </div>
            {!!day.allDay.length && (
              <p className="text-muted-foreground mt-1 type-meta">
                {day.allDay.map((e) => e.summary ?? "(no title)").join(", ")}: all day, no hours
                counted
              </p>
            )}
          </Row>
        ))}
      </Rows>

      <Note>
        The bar is against an eight-hour day, which is a drawing convention and
        not a target. {d.notes.busy}
      </Note>

      <div className="mt-5">
        <div className="type-card mb-2">
          Calendars
        </div>
        <div className="flex flex-wrap gap-1.5">
          {d.calendars.map((c) => (
            <Badge
              key={`${c.accountId}:${c.calendarId}`}
              variant="secondary"
              className={c.selected ? undefined : "text-muted-foreground"}
              title={
                c.selected
                  ? `${c.accessRole ?? "read"} · ${c.timezone ?? "no timezone"}`
                  : "Not ticked in Google, so it is not read at all"
              }
            >
              {c.summary ?? c.calendarId}
              {c.primary && " (main)"}
              {!c.selected && " (not read)"}
            </Badge>
          ))}
        </div>
        <Note>
          {selected.length} of {d.calendars.length} are ticked in Google and
          therefore read. {d.notes.window}
        </Note>
      </div>

      <Note>
        <b className="text-foreground font-medium">Nothing private is held.</b>{" "}
        {d.notes.privacy}
      </Note>
    </PanelSection>
  );
}
