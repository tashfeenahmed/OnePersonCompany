import type { MouseEvent } from "react";
import { CalendarCheck, Video } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { CalendarEvent } from "@/lib/api/reports";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/areas/mailflow/parts";
import {
  clockLabel,
  dayHeading,
  dot,
  durationLabel,
  eventEnd,
  eventKey,
  eventStart,
  isOngoing,
  joinLink,
  relativeDay,
  sameDay,
  titleOf,
} from "./dates";

/**
 * Agenda view: a plain list, day by day, from the day in view to the end of
 * what the collector holds. It is the default on a phone, where a seven-column
 * clock does not fit. A multi-day entry is listed once, on its first day.
 */

export function AgendaRow({
  event,
  color,
  now,
  active,
  onOpen,
}: {
  event: CalendarEvent;
  color: string | null;
  now: Date;
  active: boolean;
  onOpen: (event: CalendarEvent, e: MouseEvent<HTMLElement>) => void;
}) {
  const start = eventStart(event);
  const end = eventEnd(event);
  const cancelled = event.status === "cancelled";
  const declined = event.response === "declined";
  const past = !event.allDay && end ? end.getTime() < now.getTime() : false;
  const live = isOngoing(event, now);
  const join = joinLink(event);
  const swatch = dot(color);

  return (
    <li className="flex items-center gap-1">
      <button
        type="button"
        onClick={(e) => onOpen(event, e)}
        className={cn(
          "hover:bg-control/60 focus-visible:ring-ring flex min-w-0 flex-1 items-start gap-3 rounded-xl px-2.5 py-2 text-left outline-none focus-visible:ring-2",
          active && "bg-control",
        )}
      >
        <span className="type-small text-muted-foreground w-[98px] shrink-0 pt-px tabular-nums">
          {event.allDay || !start ? (
            "All day"
          ) : (
            <>
              {clockLabel(start)}
              {end && ` to ${clockLabel(end)}`}
            </>
          )}
        </span>
        <span
          aria-hidden="true"
          style={swatch ? { backgroundColor: swatch } : undefined}
          className={cn("mt-[6px] size-2.5 shrink-0 rounded-full", !swatch && "bg-muted-foreground/40", (past || cancelled || declined) && "opacity-50")}
        />
        <span className="min-w-0 flex-1">
          <span className={cn("type-card block truncate", (past || cancelled || declined) && "text-muted-foreground", cancelled && "line-through")}>
            {titleOf(event)}
          </span>
          <span className="type-meta text-muted-foreground block truncate">
            {live && <span className="text-bad-ink font-medium">Now, </span>}
            {[
              !event.allDay && event.minutes ? durationLabel(event.minutes) : "",
              event.location ?? "",
              event.calendar,
              cancelled ? "cancelled" : declined ? "you declined" : "",
            ].filter(Boolean).join(", ")}
          </span>
        </span>
      </button>
      {join && !cancelled && !past && (
        <Button asChild size="sm" variant={live ? "default" : "outline"} className="mr-2 shrink-0">
          <a href={join} target="_blank" rel="noreferrer">
            <Video />
            Join
          </a>
        </Button>
      )}
    </li>
  );
}

export function Agenda({
  days,
  today,
  now,
  colors,
  activeKey,
  heldTo,
  onOpen,
}: {
  days: { day: string; date: Date; events: CalendarEvent[] }[];
  today: Date;
  now: Date;
  colors: Map<string, string | null>;
  activeKey: string | null;
  heldTo: Date;
  onOpen: (event: CalendarEvent, e: MouseEvent<HTMLElement>) => void;
}) {
  const seen = new Set<string>();
  const withSomething: typeof days = [];
  for (const d of days) {
    const fresh = d.events.filter((e) => !seen.has(eventKey(e)));
    for (const e of fresh) seen.add(eventKey(e));
    if (fresh.length) withSomething.push({ ...d, events: fresh });
  }

  if (!withSomething.length)
    return (
      <EmptyState
        icon={CalendarCheck}
        title="Nothing scheduled"
        body={<>Your calendars are clear through {dayHeading(heldTo)}.</>}
      />
    );

  return (
    <div className="-mx-2.5 min-h-0 lg:flex-1 lg:overflow-y-auto lg:pb-10">
      {withSomething.map((d) => {
        const isToday = sameDay(d.date, today);
        return (
          <section key={d.day} className="pb-5">
            <h3 className="type-card px-2.5 pb-1">
              {relativeDay(d.date, today)}
              {isToday || relativeDay(d.date, today) === "Tomorrow" ? (
                <span className="text-muted-foreground font-normal">
                  {", "}
                  {d.date.getDate()} {d.date.toLocaleString("en-GB", { month: "long" })}
                </span>
              ) : null}
            </h3>
            <ul className="flex flex-col">
              {d.events.map((e) => (
                <AgendaRow
                  key={eventKey(e)}
                  event={e}
                  color={colors.get(e.calendarId) ?? null}
                  now={now}
                  active={activeKey === eventKey(e)}
                  onOpen={onOpen}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
