import type { MouseEvent } from "react";
import type { CalendarEvent } from "@/lib/api/reports";
import { cn } from "@/lib/utils";
import { clockLabel, dot, eventKey, isoDay, sameDay, tint, titleOf, WEEKDAYS } from "./dates";

/**
 * Month view: is anything on, and roughly when. Up to three entries per day
 * (all-day ones as filled bars, timed ones as a dot, with the clock beside it
 * where there is width for both), then "+2 more", which opens the day. Phones get dots instead of titles — a
 * seventh of a phone is not wide enough for a word.
 */

const SHOWN = 3;

export function MonthGrid({
  days,
  month,
  today,
  byDay,
  isHeld,
  colors,
  dark,
  activeKey,
  onOpen,
  onPickDay,
}: {
  /** The 42 days of the grid. */
  days: Date[];
  /** Any day in the month being shown. */
  month: Date;
  today: Date;
  byDay: Map<string, CalendarEvent[]>;
  isHeld: (day: Date) => boolean;
  colors: Map<string, string | null>;
  dark: boolean;
  activeKey: string | null;
  onOpen: (event: CalendarEvent, e: MouseEvent<HTMLElement>) => void;
  onPickDay: (day: string) => void;
}) {
  return (
    <div className="flex min-h-0 flex-col lg:flex-1 lg:overflow-y-auto">
      <div className="bg-background sticky top-0 z-10 grid grid-cols-7 gap-x-1">
        {WEEKDAYS.map((w) => (
          <div key={w} className="type-small text-muted-foreground px-2.5 pb-1.5 max-sm:px-0 max-sm:text-center">
            {w}
          </div>
        ))}
      </div>
      <div className="grid flex-1 auto-rows-fr grid-cols-7 gap-1">
        {days.map((date) => {
          const day = isoDay(date);
          const events = byDay.get(day) ?? [];
          const inMonth = date.getMonth() === month.getMonth();
          const isToday = sameDay(date, today);
          const held = isHeld(date);
          const more = events.length - SHOWN;
          return (
            <div
              key={day}
              className={cn(
                "flex min-h-[60px] min-w-0 flex-col gap-0.5 rounded-xl p-1 max-sm:items-center sm:min-h-[104px]",
                inMonth ? "bg-card" : "bg-card/45",
              )}
            >
              <button
                type="button"
                onClick={() => onPickDay(day)}
                aria-label={`Open ${day}`}
                className={cn(
                  "type-small hover:bg-control focus-visible:ring-ring grid size-7 place-items-center rounded-full tabular-nums outline-none focus-visible:ring-2 sm:self-start",
                  !inMonth && "text-muted-foreground",
                  isToday && "bg-foreground text-background hover:bg-foreground/85 font-medium",
                )}
              >
                {date.getDate()}
              </button>

              {!held && (
                <span className="type-meta text-muted-foreground hidden px-1.5 sm:block">not read</span>
              )}

              {/* Phones: one dot per entry, up to four. */}
              <span className="flex flex-wrap gap-0.5 px-1 sm:hidden">
                {events.slice(0, 4).map((e) => (
                  <span
                    key={eventKey(e)}
                    className={cn("size-1.5 rounded-full", !dot(colors.get(e.calendarId) ?? null) && "bg-muted-foreground/50")}
                    style={{ backgroundColor: dot(colors.get(e.calendarId) ?? null) }}
                  />
                ))}
              </span>

              <div className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                {events.slice(0, SHOWN).map((e) => {
                  const color = colors.get(e.calendarId) ?? null;
                  const active = activeKey === eventKey(e);
                  const start = e.allDay ? null : e.start ? new Date(e.start) : null;
                  return (
                    <button
                      key={eventKey(e)}
                      type="button"
                      onClick={(ev) => onOpen(e, ev)}
                      title={start ? `${clockLabel(start)} ${titleOf(e)}` : titleOf(e)}
                      style={e.allDay ? { backgroundColor: tint(color, dark) } : undefined}
                      className={cn(
                        "focus-visible:ring-ring flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-[3px] text-left text-[12px] leading-tight outline-none focus-visible:ring-2",
                        !e.allDay && "hover:bg-control",
                        e.allDay && !color && "bg-control",
                        active && "ring-ring ring-2",
                        (e.status === "cancelled" || e.response === "declined") && "text-muted-foreground",
                        e.status === "cancelled" && "line-through",
                      )}
                    >
                      {!e.allDay && (
                        <span
                          className={cn("size-1.5 shrink-0 rounded-full", !dot(color) && "bg-muted-foreground/50")}
                          style={{ backgroundColor: dot(color) }}
                        />
                      )}
                      {start && (
                        <span className="text-muted-foreground shrink-0 tabular-nums max-2xl:hidden">{clockLabel(start)}</span>
                      )}
                      <span className="truncate">{titleOf(e)}</span>
                    </button>
                  );
                })}
                {more > 0 && (
                  <button
                    type="button"
                    onClick={() => onPickDay(day)}
                    className="type-meta text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-md px-1.5 text-left outline-none focus-visible:ring-2"
                  >
                    +{more} more
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
