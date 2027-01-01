import { useState, type MouseEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Video } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { CalendarEvent, CalendarReport } from "@/lib/api/reports";
import { cn } from "@/lib/utils";
import {
  addMonths,
  clockLabel,
  dot,
  durationLabel,
  eventEnd,
  eventKey,
  eventStart,
  freeWindows,
  isBusy,
  isoDay,
  joinLink,
  minutesInto,
  minutesLabel,
  monthGrid,
  monthHeading,
  relativeDay,
  sameDay,
  startOfMonth,
  startOfWeek,
  titleOf,
  untilText,
  type View,
} from "./dates";

type OnOpen = (event: CalendarEvent, e: MouseEvent<HTMLElement>) => void;

/** One part of the rail. The grid beside it is the only surface here, so a
 *  part is set off by its name and the gap above it. */
function Panel({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="type-card mb-1.5">{title}</h2>}
      {children}
    </section>
  );
}

/* ------------------------------------------------------------ mini month */

export function MiniMonth({
  anchor,
  today,
  view,
  hasEvents,
  isHeld,
  onPick,
}: {
  anchor: Date;
  today: Date;
  view: View;
  hasEvents: (day: string) => boolean;
  isHeld: (day: Date) => boolean;
  onPick: (day: Date) => void;
}) {
  const [shown, setShown] = useState(() => startOfMonth(anchor));
  /* Follow the main view when it moves to another month — adjusted during
     render, React's pattern for state derived from a prop. */
  const anchorMonth = startOfMonth(anchor).getTime();
  const [followed, setFollowed] = useState(anchorMonth);
  if (followed !== anchorMonth) {
    setFollowed(anchorMonth);
    setShown(new Date(anchorMonth));
  }

  const weekStart = startOfWeek(anchor).getTime();
  const inSelection = (d: Date) => {
    if (view === "week") {
      const t = startOfWeek(d).getTime();
      return t === weekStart;
    }
    if (view === "month") return false;
    return sameDay(d, anchor);
  };

  return (
    <Panel>
      <div className="mb-1.5 flex items-center justify-between">
        <h2 className="type-card">{monthHeading(shown)}</h2>
        <span className="flex">
          <Button variant="ghost" size="icon-sm" aria-label="Previous month" onClick={() => setShown(addMonths(shown, -1))}>
            <ChevronLeft />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Next month" onClick={() => setShown(addMonths(shown, 1))}>
            <ChevronRight />
          </Button>
        </span>
      </div>
      <div aria-hidden className="type-meta text-muted-foreground grid grid-cols-7 text-center">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} className="py-0.5">
            {d}
          </span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5 text-center">
        {monthGrid(shown).map((d) => {
          const key = isoDay(d);
          const inMonth = d.getMonth() === shown.getMonth();
          const sel = inSelection(d);
          const isToday = sameDay(d, today);
          const held = isHeld(d);
          return (
            <button
              key={key}
              type="button"
              onClick={() => onPick(d)}
              aria-label={relativeDay(d, today)}
              aria-pressed={sel}
              className={cn(
                "focus-visible:ring-ring relative mx-auto grid size-8 place-items-center rounded-full text-[12px] tabular-nums outline-none focus-visible:ring-2",
                "hover:bg-control",
                (!inMonth || !held) && "text-muted-foreground",
                sel && "bg-control-hover",
                isToday && "bg-foreground text-background hover:bg-foreground/85 font-medium",
              )}
            >
              {d.getDate()}
              {hasEvents(key) && (
                <span className={cn("absolute bottom-[4px] left-1/2 size-[3px] -translate-x-1/2 rounded-full", isToday ? "bg-background" : "bg-muted-foreground")} />
              )}
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

/* --------------------------------------------------------------- up next */

function MiniRow({
  event,
  color,
  label,
  strong,
  onOpen,
}: {
  event: CalendarEvent;
  color: string | null;
  label: string;
  strong?: boolean;
  onOpen: OnOpen;
}) {
  const swatch = dot(color);
  return (
    <button
      type="button"
      onClick={(e) => onOpen(event, e)}
      className="hover:bg-control/60 focus-visible:ring-ring -mx-2 flex w-[calc(100%+16px)] items-start gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none focus-visible:ring-2"
    >
      <span
        aria-hidden="true"
        style={swatch ? { backgroundColor: swatch } : undefined}
        className={cn("mt-[6px] size-2 shrink-0 rounded-full", !swatch && "bg-muted-foreground/40")}
      />
      <span className="min-w-0 flex-1">
        <span className={cn("type-small block", strong ? "font-medium" : "truncate")}>
          {titleOf(event)}
        </span>
        <span className="type-meta text-muted-foreground block tabular-nums">{label}</span>
      </span>
    </button>
  );
}

function JoinButton({ href }: { href: string }) {
  return (
    <Button asChild size="sm" className="mt-1">
      <a href={href} target="_blank" rel="noreferrer">
        <Video />
        Join
      </a>
    </Button>
  );
}

/** What is on now, what is next, and the rest of today — measured against
 *  this minute, whatever the grid is showing. */
export function UpNext({
  events,
  today,
  now,
  colors,
  onOpen,
}: {
  /** Every visible occurrence, once each. */
  events: CalendarEvent[];
  today: Date;
  now: Date;
  colors: Map<string, string | null>;
  onOpen: OnOpen;
}) {
  const t = now.getTime();
  const live = events.filter((e) => e.status !== "cancelled" && e.response !== "declined" && !e.allDay);
  const ongoing = live.filter((e) => {
    const s = eventStart(e);
    const en = eventEnd(e);
    return s && en && s.getTime() <= t && en.getTime() > t;
  });
  const upcoming = live
    .filter((e) => (eventStart(e)?.getTime() ?? 0) > t)
    .sort((a, b) => eventStart(a)!.getTime() - eventStart(b)!.getTime());
  const next = upcoming[0];
  const laterToday = upcoming.slice(1).filter((e) => sameDay(eventStart(e)!, today)).slice(0, 4);

  return (
    <Panel title="Up next">
      {ongoing.map((e) => {
        const left = Math.max(1, Math.round((eventEnd(e)!.getTime() - t) / 60_000));
        const join = joinLink(e);
        return (
          <div key={eventKey(e)} className="mb-2">
            <p className="type-meta text-bad-ink font-medium">Happening now</p>
            <MiniRow
              event={e}
              color={colors.get(e.calendarId) ?? null}
              label={`ends in ${durationLabel(left)}`}
              strong
              onOpen={onOpen}
            />
            {join && <JoinButton href={join} />}
          </div>
        );
      })}
      {next ? (
        <div>
          <MiniRow
            event={next}
            color={colors.get(next.calendarId) ?? null}
            label={`${untilText(eventStart(next)!, now)}, ${relativeDay(eventStart(next)!, today)} ${clockLabel(eventStart(next)!)}${eventEnd(next) ? ` to ${clockLabel(eventEnd(next)!)}` : ""}, ${next.calendar}`}
            strong
            onOpen={onOpen}
          />
          {joinLink(next) && <JoinButton href={joinLink(next)!} />}
          {laterToday.length > 0 && (
            <div className="mt-2.5">
              <p className="type-meta text-muted-foreground">Later today</p>
              {laterToday.map((e) => (
                <MiniRow
                  key={eventKey(e)}
                  event={e}
                  color={colors.get(e.calendarId) ?? null}
                  label={`${clockLabel(eventStart(e)!)}, ${untilText(eventStart(e)!, now)}`}
                  onOpen={onOpen}
                />
              ))}
            </div>
          )}
        </div>
      ) : (
        !ongoing.length && (
          <p className="type-small text-muted-foreground">Nothing else coming up. Enjoy the quiet.</p>
        )
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------ busy / free */

/** How much of a day is spoken for, as words and a bar from 08:00 to 20:00. */
export function DaySummary({
  date,
  events,
  busy,
  held,
  today,
  now,
  colors,
}: {
  date: Date;
  events: CalendarEvent[];
  busy: number;
  held: boolean;
  today: Date;
  now: Date;
  colors: Map<string, string | null>;
}) {
  const isToday = sameDay(date, today);
  const isPast = date.getTime() < today.getTime();
  const count = events.length;
  const from = 8 * 60;
  const to = 20 * 60;
  const workFrom = isToday ? Math.max(9 * 60, Math.ceil(minutesInto(now) / 15) * 15) : 9 * 60;
  const free = held && !isPast ? freeWindows(events, date, workFrom, 18 * 60) : [];
  const segs = events.filter(isBusy).flatMap((e) => {
    const s = eventStart(e);
    const en = eventEnd(e);
    if (!s || !en || !sameDay(s, date)) return [];
    const a = Math.max(from, minutesInto(s));
    const b = Math.min(to, sameDay(en, s) ? minutesInto(en) : 24 * 60);
    return b > a ? [{ e, a, b }] : [];
  });

  return (
    <Panel title={relativeDay(date, today)}>
      {!held ? (
        <p className="type-small text-muted-foreground">
          This day is outside what the calendar collector reads, so it isn't known whether it's free.
        </p>
      ) : (
        <>
          <p className="type-small">
            {count === 0
              ? "Nothing scheduled"
              : `${count} event${count === 1 ? "" : "s"}, ${busy > 0 ? `${durationLabel(busy)} busy` : "no busy time"}`}
          </p>
          <div className="bg-control relative mt-2 h-2.5 overflow-hidden rounded-[3px]" aria-hidden="true">
            {segs.map(({ e, a, b }) => (
              <span
                key={eventKey(e)}
                className={cn("absolute inset-y-0", !dot(colors.get(e.calendarId) ?? null) && "bg-muted-foreground/50")}
                style={{
                  left: `${((a - from) / (to - from)) * 100}%`,
                  width: `${((b - a) / (to - from)) * 100}%`,
                  backgroundColor: dot(colors.get(e.calendarId) ?? null),
                }}
              />
            ))}
            {isToday && minutesInto(now) >= from && minutesInto(now) <= to && (
              <span
                className="bg-bad-ink absolute inset-y-0 w-[2px]"
                style={{ left: `${((minutesInto(now) - from) / (to - from)) * 100}%` }}
              />
            )}
          </div>
          <div className="type-meta text-muted-foreground mt-0.5 flex justify-between tabular-nums">
            <span>08:00</span>
            <span>14:00</span>
            <span>20:00</span>
          </div>
          {!isPast && (
            <p className="type-small text-muted-foreground mt-1">
              {free.length === 0
                ? isToday && workFrom >= 18 * 60
                  ? "The working day is over."
                  : "No free half-hour between 09:00 and 18:00."
                : `Free ${free
                    .slice(0, 3)
                    .map((w) => `${minutesLabel(w.start)} to ${minutesLabel(w.end)}`)
                    .join(", ")}${free.length > 3 ? " and more" : ""}`}
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

/* ----------------------------------------------------------------- legend */

export function CalendarLegend({
  calendars,
  colors,
  hidden,
  counts,
  onToggle,
  onShowAll,
}: {
  calendars: CalendarReport["calendars"];
  colors: Map<string, string | null>;
  hidden: Set<string>;
  counts: Map<string, number>;
  onToggle: (id: string) => void;
  onShowAll: () => void;
}) {
  const anyHidden = calendars.some((k) => hidden.has(k.calendarId));
  return (
    <Panel title="My calendars">
      <ul className="-mx-2 flex flex-col">
        {calendars.map((k) => {
          const off = hidden.has(k.calendarId);
          const swatch = dot(colors.get(k.calendarId) ?? null);
          return (
            <li key={k.calendarId}>
              <button
                type="button"
                role="switch"
                aria-checked={!off}
                onClick={() => onToggle(k.calendarId)}
                title={off ? "Show this calendar" : "Hide this calendar"}
                className="type-small hover:bg-control/60 focus-visible:ring-ring flex min-h-8 w-full items-center gap-2.5 rounded-lg px-2 text-left outline-none focus-visible:ring-2"
              >
                <span
                  aria-hidden="true"
                  className="grid size-3.5 shrink-0 place-items-center rounded-[4px] border-2"
                  style={{
                    borderColor: swatch ?? "var(--muted-foreground)",
                    backgroundColor: off ? "transparent" : (swatch ?? "var(--muted-foreground)"),
                  }}
                />
                <span className={cn("min-w-0 flex-1 truncate", off && "text-muted-foreground")}>
                  {k.summary ?? k.calendarId}
                  {k.accessRole === "freeBusyReader" && (
                    <span className="type-meta text-muted-foreground">, free/busy</span>
                  )}
                </span>
                <span className="type-meta text-muted-foreground tabular-nums">
                  {off ? "hidden" : (counts.get(k.calendarId) ?? 0)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {anyHidden && (
        <Button variant="ghost" size="sm" className="-ml-2 mt-1" onClick={onShowAll}>
          Show all
        </Button>
      )}
    </Panel>
  );
}
