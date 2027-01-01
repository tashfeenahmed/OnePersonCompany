import { useLayoutEffect, useRef, type MouseEvent } from "react";
import type { CalendarEvent } from "@/lib/api/reports";
import { cn } from "@/lib/utils";
import {
  clockLabel,
  daysBetween,
  durationLabel,
  eventDays,
  eventEnd,
  eventKey,
  eventStart,
  lanes,
  minutesInto,
  minutesLabel,
  sameDay,
  tint,
  titleOf,
  WEEKDAYS,
} from "./dates";

/**
 * Day and Week views: a clock down the side, one column per day.
 *
 * The whole 24 hours is drawn at a fixed scale inside its own scroller, the
 * way Google and Notion do it. Days are columns of shade with a gap between
 * them and every second hour is a tone darker, so nothing here needs a ruled
 * line to be read. The scroller opens on the working morning
 * (or just before now, on a view with today in it) — so a 02:30 flight is
 * there when you scroll up, and a normal day is not squashed to make room
 * for it.
 *
 * Overlapping events sit side by side (`lanes` in dates.ts) — a block that
 * hides another hides exactly the clash you opened the page to find. All-day
 * entries get a strip above the clock and span the columns they cover. Days
 * outside what the collector holds are hatched: a day nobody read is not a
 * free day.
 */

export type DayColumn = {
  day: string;
  date: Date;
  timed: CalendarEvent[];
  allDay: CalendarEvent[];
  busyMinutes: number;
  /** Inside the window the collector reads. */
  held: boolean;
};

const HOUR_PX = 48;
const MIN_BLOCK_MIN = 20;
/** Below this a seven-column week scrolls sideways. */
const MIN_WEEK_PX = 680;

const bands = {
  backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${HOUR_PX}px, color-mix(in oklab, var(--foreground) 3.5%, transparent) ${HOUR_PX}px ${HOUR_PX * 2}px)`,
};

const hatch = {
  backgroundImage:
    "repeating-linear-gradient(135deg, transparent 0 7px, color-mix(in oklch, var(--muted-foreground) 14%, transparent) 7px 8px)",
};

/** "2h 15m" of busy time, for the width a day of a week has. The full words
 *  are in the tooltip and on the day itself. */
const hoursShort = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return [h ? `${h}h` : "", m ? `${m}m` : ""].filter(Boolean).join(" ");
};

type OnOpen = (event: CalendarEvent, e: MouseEvent<HTMLElement>) => void;

function Block({
  event,
  lane,
  of,
  color,
  dark,
  now,
  active,
  single,
  onOpen,
}: {
  event: CalendarEvent;
  lane: number;
  of: number;
  color: string | null;
  dark: boolean;
  now: Date;
  active: boolean;
  single: boolean;
  onOpen: OnOpen;
}) {
  const start = eventStart(event)!;
  const end = eventEnd(event);
  const startMin = minutesInto(start);
  const endMin = end && sameDay(end, start) ? minutesInto(end) : 24 * 60;
  const mins = Math.max(endMin - startMin, MIN_BLOCK_MIN);
  const heightPx = (mins / 60) * HOUR_PX;
  const cancelled = event.status === "cancelled";
  const declined = event.response === "declined";
  const past = end ? end.getTime() < now.getTime() : false;
  const roomy = heightPx >= 38;
  const time = `${clockLabel(start)}${end ? ` to ${clockLabel(end)}` : ""}`;
  const quiet = past || cancelled || declined;

  return (
    <button
      type="button"
      onClick={(e) => onOpen(event, e)}
      aria-label={`${titleOf(event)}, ${time}, ${event.calendar}`}
      style={{
        top: (startMin / 60) * HOUR_PX,
        height: heightPx - 2,
        left: `calc(${(lane / of) * 100}% + 2px)`,
        width: `calc(${100 / of}% - 4px)`,
        backgroundColor: tint(color, dark, quiet),
      }}
      className={cn(
        "absolute overflow-hidden rounded-lg px-2 text-left",
        roomy ? "flex flex-col items-stretch justify-start py-1" : "flex items-center",
        "hover:ring-ring focus-visible:ring-ring hover:z-10 hover:ring-1 focus-visible:z-10 focus-visible:ring-2 focus-visible:outline-none",
        !color && "bg-control",
        active && "ring-ring z-10 ring-2",
        quiet && "text-muted-foreground",
      )}
    >
      {roomy ? (
        <>
          <span
            className={cn(
              "block truncate leading-[1.3] font-medium",
              single ? "text-[13px]" : "text-[12px]",
              cancelled && "line-through",
            )}
          >
            {titleOf(event)}
          </span>
          <span className={cn("block truncate text-[12px] leading-[1.3] tabular-nums", !quiet && "text-foreground/80")}>
            {single ? time : clockLabel(start)}
            {single && event.location ? `, ${event.location}` : ""}
          </span>
        </>
      ) : (
        <span className={cn("flex min-w-0 items-baseline gap-1.5 text-[12px] leading-none", cancelled && "line-through")}>
          <span className="truncate leading-[1.3] font-medium">{titleOf(event)}</span>
          {single && <span className="shrink-0 tabular-nums">{clockLabel(start)}</span>}
        </span>
      )}
    </button>
  );
}

/** All-day entries laid out as bars across the columns they cover, each in
 *  the first row where it fits. */
function allDayBars(columns: DayColumn[]) {
  const first = columns[0]?.date;
  if (!first) return { bars: [], rows: 0 };
  const seen = new Set<string>();
  const bars: { event: CalendarEvent; from: number; to: number; row: number }[] = [];
  const rowEnds: number[] = [];
  const all = columns.flatMap((c) => c.allDay);
  for (const e of all) {
    const key = eventKey(e);
    if (seen.has(key)) continue;
    seen.add(key);
    const days = eventDays(e);
    const startDay = eventStart(e);
    if (!startDay || !days.length) continue;
    const from = Math.max(0, daysBetween(first, startDay));
    const to = Math.min(columns.length - 1, daysBetween(first, startDay) + days.length - 1);
    if (to < from) continue;
    let row = rowEnds.findIndex((end) => end < from);
    if (row === -1) {
      row = rowEnds.length;
      rowEnds.push(to);
    } else rowEnds[row] = to;
    bars.push({ event: e, from, to, row });
  }
  return { bars, rows: rowEnds.length };
}

export function TimeGrid({
  columns,
  today,
  now,
  colors,
  dark,
  activeKey,
  onOpen,
  onPickDay,
  onCreateAt,
}: {
  columns: DayColumn[];
  today: Date;
  now: Date;
  colors: Map<string, string | null>;
  dark: boolean;
  /** The event whose card is open, drawn with a ring. */
  activeKey: string | null;
  onOpen: OnOpen;
  /** A click on an empty slot starts a new event there, half-hour snapped.
   *  Absent when no calendar can be written to. */
  onCreateAt?: (at: Date) => void;
  /** A click on a day's heading opens that day. */
  onPickDay: (day: string) => void;
}) {
  const single = columns.length === 1;
  const scroller = useRef<HTMLDivElement>(null);
  const todayIndex = columns.findIndex((c) => sameDay(c.date, today));
  const nowMin = minutesInto(now);
  const cols = `44px repeat(${columns.length}, minmax(0, 1fr))`;
  const { bars, rows } = allDayBars(columns);
  const viewKey = columns.map((c) => c.day).join();

  /* Open on the working morning, or an hour and a half before now when
     today is on screen. Only when the days change — never while reading. */
  const hasToday = todayIndex >= 0;
  useLayoutEffect(() => {
    if (!scroller.current) return;
    const n = new Date();
    const target = hasToday ? Math.max(0, n.getHours() * 60 + n.getMinutes() - 90) : 7.5 * 60;
    scroller.current.scrollTop = (target / 60) * HOUR_PX;
  }, [viewKey, hasToday]);

  const hours = Array.from({ length: 24 }, (_, h) => h);

  return (
    <div className="flex min-h-0 flex-col lg:flex-1">
      <div ref={scroller} tabIndex={0} role="region" aria-label="Hours of the day" className="focus-visible:ring-ring overflow-auto rounded-xl outline-none focus-visible:ring-2 max-lg:max-h-[max(440px,68dvh)] lg:min-h-0 lg:flex-1">
        <div style={{ minWidth: single ? undefined : MIN_WEEK_PX }}>
          {/* Day headings and the all-day strip stay put while the clock scrolls. */}
          <div className="bg-background after:from-background sticky top-0 z-20 pb-1.5 after:pointer-events-none after:absolute after:inset-x-0 after:top-full after:h-3 after:bg-linear-to-b after:to-transparent after:content-['']">
            <div className="grid gap-x-1" style={{ gridTemplateColumns: cols }}>
              <div />
              {columns.map((col) => {
                const isToday = sameDay(col.date, today);
                return (
                  <button
                    key={col.day}
                    type="button"
                    onClick={() => onPickDay(col.day)}
                    title={single ? undefined : "Open this day"}
                    aria-current={isToday ? "date" : undefined}
                    className={cn(
                      "focus-visible:ring-ring flex min-w-0 items-center gap-2 rounded-lg px-1.5 py-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
                      single ? "cursor-default" : "hover:bg-control",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-8 shrink-0 place-items-center rounded-full text-[16px] tabular-nums",
                        isToday && "bg-foreground text-background font-medium",
                      )}
                    >
                      {col.date.getDate()}
                    </span>
                    <span className="min-w-0 leading-tight">
                      <span className={cn("type-small block", isToday && "font-medium")}>
                        {WEEKDAYS[(col.date.getDay() + 6) % 7]}
                      </span>
                      <span className="type-meta text-muted-foreground block truncate tabular-nums" title={col.held && col.busyMinutes > 0 ? `${durationLabel(col.busyMinutes)} busy` : undefined}>
                        {!col.held ? "not read" : col.busyMinutes > 0 ? (single ? `${durationLabel(col.busyMinutes)} busy` : hoursShort(col.busyMinutes)) : "free"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {rows > 0 && (
              <div
                className="grid gap-x-1 pt-1"
                style={{
                  gridTemplateColumns: cols,
                  gridTemplateRows: `repeat(${rows}, 24px)`,
                  rowGap: 2,
                }}
              >
                <div
                  className="type-meta text-muted-foreground self-center pr-2 text-right leading-none"
                  style={{ gridColumn: 1, gridRow: `1 / span ${rows}` }}
                >
                  all day
                </div>
                {bars.map(({ event, from, to, row }) => {
                  const color = colors.get(event.calendarId) ?? null;
                  return (
                    <button
                      key={eventKey(event)}
                      type="button"
                      onClick={(e) => onOpen(event, e)}
                      style={{
                        gridColumn: `${from + 2} / ${to + 3}`,
                        gridRow: row + 1,
                        backgroundColor: tint(color, dark, event.status === "cancelled"),
                      }}
                      className={cn(
                        "mx-0.5 truncate rounded-md px-2 text-left text-[12px] leading-6 font-medium",
                        "hover:ring-ring focus-visible:ring-ring hover:ring-1 focus-visible:ring-2 focus-visible:outline-none",
                        !color && "bg-control",
                        activeKey === eventKey(event) && "ring-ring ring-2",
                        event.status === "cancelled" && "text-muted-foreground line-through",
                      )}
                    >
                      {titleOf(event)}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="relative grid gap-x-1" style={{ gridTemplateColumns: cols, height: 24 * HOUR_PX }}>
            <div className="relative">
              {hours.slice(1).map((h) => (
                <span
                  key={h}
                  style={{ top: h * HOUR_PX }}
                  className={cn(
                    "text-muted-foreground absolute right-2 -translate-y-1/2 text-[12px] tabular-nums",
                    /* The clock label of this minute takes the place of an
                       hour it would sit on top of. */
                    todayIndex >= 0 && Math.abs(h * 60 - nowMin) < 18 && "invisible",
                  )}
                >
                  {minutesLabel(h * 60)}
                </span>
              ))}
              {todayIndex >= 0 && (
                <span
                  style={{ top: (nowMin / 60) * HOUR_PX }}
                  className="bg-bad-ink text-background absolute right-1 z-10 -translate-y-1/2 rounded-[5px] px-1 text-[12px] leading-[18px] font-medium tabular-nums"
                >
                  {clockLabel(now)}
                </span>
              )}
            </div>
            {columns.map((col, i) => {
              const placed = col.timed.filter((e) => eventStart(e) !== null);
              const seats = lanes(
                placed.map((e) => {
                  const s = eventStart(e)!;
                  const en = eventEnd(e);
                  const a = minutesInto(s);
                  const b = en && sameDay(en, s) ? minutesInto(en) : 24 * 60;
                  return { start: a, end: Math.max(b, a + MIN_BLOCK_MIN) };
                }),
              );
              return (
                <div
                  key={col.day}
                  className="bg-card relative rounded-xl"
                  style={col.held ? bands : hatch}
                  title={col.held ? undefined : "Outside the days the calendar collector reads"}
                  onClick={
                    onCreateAt && col.held
                      ? (e) => {
                          if (e.target !== e.currentTarget) return;
                          const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
                          const mins = Math.min(23 * 60 + 30, Math.max(0, Math.floor((y / HOUR_PX) * 2) * 30));
                          const at = new Date(col.date);
                          at.setHours(Math.floor(mins / 60), mins % 60, 0, 0);
                          onCreateAt(at);
                        }
                      : undefined
                  }
                >
                  {placed.map((e, j) => (
                    <Block
                      key={eventKey(e)}
                      event={e}
                      lane={seats[j]!.lane}
                      of={seats[j]!.of}
                      color={colors.get(e.calendarId) ?? null}
                      dark={dark}
                      now={now}
                      active={activeKey === eventKey(e)}
                      single={single}
                      onOpen={onOpen}
                    />
                  ))}
                  {i === todayIndex && (
                    <div
                      style={{ top: (nowMin / 60) * HOUR_PX }}
                      className="bg-bad-ink pointer-events-none absolute inset-x-0 z-10 h-[2px] -translate-y-1/2 rounded-full"
                    >
                      <span className="bg-bad-ink absolute -top-[3px] -left-[3px] size-2 rounded-full" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
