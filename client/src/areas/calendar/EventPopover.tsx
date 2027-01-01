import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

import { useWide } from "./useWide";
import { CalendarDays, Clock, ExternalLink, MapPin, Pencil, Trash2, Users, Video, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { CalendarEvent } from "@/lib/api/reports";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import {
  dot,
  joinLink,
  locationLink,
  nowStatus,
  responseLabel,
  titleOf,
  whenLabel,
} from "./dates";

/**
 * The event, where it was clicked — Google Calendar's own gesture.
 *
 * Fixed to the viewport rather than absolute in the grid, because the grid
 * scrolls inside its own card and an absolutely placed card would be clipped
 * at that edge. Beside the block when there is room, on the other side when
 * there is not, never past the bottom of the window; below md it is a sheet
 * along the bottom of the screen. Escape, a click outside, or scrolling the
 * grid closes it.
 *
 * On a writable calendar the card can edit or delete the event; delete asks
 * once more in place, because it cannot be taken back from here.
 */
export type OpenedEvent = {
  event: CalendarEvent;
  rect: { x: number; y: number; w: number; h: number };
};

const CARD_W = 336;

function Row({ icon: Icon, children }: { icon: typeof Clock; children: ReactNode }) {
  return (
    <div className="type-small flex items-start gap-2.5">
      <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" strokeWidth={1.7} aria-hidden />
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}

export function EventPopover({
  opened,
  color,
  freeBusyOnly,
  today,
  now,
  onClose,
  onEdit,
  onDelete,
}: {
  opened: OpenedEvent;
  color: string | null;
  /** The calendar is shared as free/busy, so Google sends no words at all. */
  freeBusyOnly: boolean;
  today: Date;
  now: Date;
  onClose: () => void;
  /** Present only when the event's calendar is writable. */
  onEdit?: () => void;
  onDelete?: () => Promise<void>;
}) {
  const { event, rect } = opened;
  const wide = useWide();
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(260);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    if (!onDelete) return;
    setDeleting(true);
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setDeleting(false);
    }
  };

  useLayoutEffect(() => {
    if (card.current) setHeight(card.current.offsetHeight);
  }, [event, confirming, error]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    /* A card pinned to a block that has scrolled away is pointing at nothing. */
    const onScroll = (e: Event) => {
      if (card.current && e.target instanceof Node && card.current.contains(e.target)) return;
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onClose);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onClose);
    };
  }, [onClose]);

  const cancelled = event.status === "cancelled";
  const declined = event.response === "declined";
  const status = nowStatus(event, now);
  const join = joinLink(event);
  const locLink = locationLink(event.location);
  const response = responseLabel(event.response);
  const swatch = dot(color);

  const gap = 8;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const fitsRight = rect.x + rect.w + gap + CARD_W <= vw - gap;
  const left = fitsRight ? rect.x + rect.w + gap : Math.max(gap, rect.x - gap - CARD_W);
  const top = Math.max(gap, Math.min(rect.y, vh - height - gap));

  return (
    <>
      <button
        type="button"
        aria-label="Close event details"
        tabIndex={-1}
        onClick={onClose}
        className={cn("fixed inset-0 z-30 cursor-default", !wide && "bg-foreground/25")}
      />
      <div
        ref={card}
        role="dialog"
        aria-label={titleOf(event)}
        style={wide ? { position: "fixed", left, top, width: CARD_W } : undefined}
        className={cn(
          "bg-popover text-popover-foreground z-40 flex flex-col gap-3.5 p-4.5 text-left shadow-[0_12px_40px_rgb(0_0_0/0.18)] dark:shadow-[0_12px_40px_rgb(0_0_0/0.6)]",
          wide
            ? "rounded-2xl"
            : "fixed inset-x-0 bottom-0 max-h-[80vh] overflow-y-auto rounded-t-[20px] pb-7",
        )}
      >
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            style={swatch ? { backgroundColor: swatch } : undefined}
            className={cn("mt-[7px] size-2.5 shrink-0 rounded-full", !swatch && "bg-muted-foreground/40")}
          />
          <div className="min-w-0 flex-1">
            <div
              className={cn(
                "type-section break-words",
                cancelled && "text-muted-foreground line-through",
              )}
            >
              {titleOf(event)}
            </div>
            <div className="type-small text-muted-foreground mt-0.5">{whenLabel(event, today)}</div>
            {status && status.kind !== "past" && (
              <div
                className={cn(
                  "type-small mt-1 font-medium",
                  status.kind === "now" && "text-bad-ink",
                )}
              >
                {status.text}
              </div>
            )}
          </div>
          <div className="text-muted-foreground -mt-1 -mr-1.5 flex shrink-0">
            {onEdit && (
              <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label="Edit event" title="Edit">
                <Pencil />
              </Button>
            )}
            {onDelete && (
              <Button variant="ghost" size="icon-sm" onClick={() => setConfirming(true)} aria-label="Delete event" title="Delete">
                <Trash2 />
              </Button>
            )}
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
              <X />
            </Button>
          </div>
        </div>

        {(cancelled || declined || event.status === "tentative") && (
          <div className="flex flex-wrap gap-1.5">
            {cancelled && <Badge variant="muted">Cancelled</Badge>}
            {declined && <Badge variant="muted">You declined</Badge>}
            {event.status === "tentative" && <Badge variant="muted">Tentative</Badge>}
          </div>
        )}

        {join && !cancelled && (
          <Button asChild size="sm" className="self-start">
            <a href={join} target="_blank" rel="noreferrer">
              <Video strokeWidth={1.75} />
              {event.meetLink ? "Join Google Meet" : "Join meeting"}
            </a>
          </Button>
        )}

        <div className="flex flex-col gap-2">
          {event.location && !(locLink && locLink === join) && (
            <Row icon={MapPin}>
              {locLink ? (
                <a href={locLink} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                  {event.location}
                </a>
              ) : (
                event.location
              )}
            </Row>
          )}
          {(event.attendees ?? 0) > 0 && (
            <Row icon={Users}>
              {event.attendees} guest{event.attendees === 1 ? "" : "s"}
              {event.organizerSelf ? ", you organised it" : ""}
              {response && <span className="text-muted-foreground">, {response}</span>}
            </Row>
          )}
          <Row icon={CalendarDays}>
            {event.calendar}
            {freeBusyOnly && (
              <span className="type-meta text-muted-foreground block">
                Shared as free/busy only, so Google sends no title or details.
              </span>
            )}
          </Row>
        </div>

        {confirming && (
          <div className="type-small flex flex-col gap-2">
            <span>
              Delete this event from Google Calendar?
              {event.attendees ? " Guests are not notified." : ""}
            </span>
            <div className="flex gap-1.5">
              <Button size="sm" variant="destructive" onClick={remove} disabled={deleting}>
                {deleting ? "Deleting…" : "Delete"}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirming(false)} disabled={deleting}>
                Keep
              </Button>
            </div>
          </div>
        )}
        {error && (
          <p role="alert" className="type-small text-bad-ink">
            {plain(error)}
          </p>
        )}

        {event.link && (
          <a
            href={event.link}
            target="_blank"
            rel="noreferrer"
            className="type-small text-muted-foreground hover:text-foreground focus-visible:ring-ring inline-flex items-center gap-2.5 self-start rounded-md outline-none focus-visible:ring-2"
          >
            <ExternalLink className="size-4" strokeWidth={1.7} aria-hidden />
            Open in Google Calendar
          </a>
        )}
      </div>
    </>
  );
}
