import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
/* THE AXIS AND THE HOVER ARE THE SAME NUMBERS AS THE TILES BESIDE THEM.
   `usd` here used to write a bare `$`, which also reads as Canadian and
   Australian dollars on a board that carries all three; bytes were divided
   by 1000 while the panels divided by 1024, so one disk read 5.0 GB and 5.4
   GB on adjacent cards. The `/s` stays local — it is part of the claim, not
   part of the number. */
import { bytes, count, money, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ModelMark } from "@/components/ModelMark";
import { RoleIcon } from "@/components/org/RoleIcon";
import { AppIcon } from "@/components/apps/AppsWidgets";
import { HostMark } from "@/components/HostMark";
import { VentureMark } from "@/components/VentureChrome";
import { useStore } from "@/lib/store";
import type {
  ChartSeries,
  DailyBar,
  FunnelRow,
  DonutSlice,
  DumbbellRow,
  FeedItem,
  GalleryItem,
  Meter,
  ProfileFigure,
  ProportionPart,
  RankedRow,
  RunwayRow,
  StatusTone,
  WaterfallStep,
} from "@/data/widgets";

/**
 * EVERY PICTURE A WIDGET CAN DRAW, AND THE HOVER THAT MAKES IT READABLE.
 *
 * These were all inside WidgetCard until the day they grew a pointer. A card
 * shell that decides which of eight kinds to render is a switch statement and
 * should read like one; a chart that has to measure itself, snap a pointer to
 * the nearest sample and place a tooltip that does not hang off the card is
 * three hundred lines of geometry, and mixing the two made the file impossible
 * to scan for either.
 *
 * The table lives here too even though it is not a chart. It is the FIGURES
 * BEHIND the pictures — the thing a reader falls back to when a hover is not
 * enough — and it has exactly as much to do with the card shell as the rest of
 * this file does, which is nothing.
 *
 * THE ONE RULE THAT RUNS THROUGH ALL OF IT: colour is reserved for a reading
 * that is past a limit, or for telling one series from another. Bars and
 * sparklines are drawn in `currentColor` and inherit the card's ink, so every
 * one of them is correct in both themes for free and none of them can
 * accidentally shout. The hues here are the three status tokens, which only
 * appear where something is being judged, and the four series tokens, which
 * only appear where two lines share a plot or four groups share a whole — the
 * donut and the ranked bars below, which are the cost board's forms and are
 * drawn the way the money pages they are modelled on draw them.
 */

/* ------------------------------------------------------------ primitives */

type TipState = {
  /** Pixels from the left of the HOST box — the nearest positioned ancestor
   *  the tooltip is rendered into — at the mark being described. */
  x: number;
  /** Pixels from the top of that same box. */
  y: number;
  title: ReactNode;
  rows: ReactNode;
  /**
   * Put the tooltip UNDER the mark instead of over it.
   *
   * The caller decides, because only the caller knows what is above the mark:
   * a point at the top of a 108px plot has the chart's own axis label there
   * and wants the flip, while a bar sits at the bottom of its card with the
   * whole title row above it and would rather cover that than cover the bars
   * it is describing.
   */
  below?: boolean;
} | null;

/**
 * The tooltip's state and the two callbacks every mark wires to a pointer.
 *
 * A hook rather than a component prop so a chart with several hoverable marks
 * (fourteen runway rows, ten bars) shares one tooltip instead of mounting one
 * per mark and fighting over which is visible.
 */
function useTip() {
  const [tip, setTip] = useState<TipState>(null);
  const hide = useCallback(() => setTip(null), []);
  return { tip, show: setTip, hide };
}

/**
 * The width the chart is ACTUALLY drawn at, in CSS pixels.
 *
 * The charts here used to stretch one fixed `viewBox` to whatever width the
 * card had, which is why none of them could grow a hover: a stretched
 * coordinate space scales the STROKES with the box — the same 1.4px line is a
 * hairline on a four-column card and fat on a one-column one — and a circle
 * drawn in it renders as an oval, so a hover marker or a peak dot was never
 * going to look right. Measure once, redraw on resize, and 2px is 2px
 * everywhere.
 *
 * useLayoutEffect rather than useEffect: the first paint should already have
 * the real width rather than flashing an empty box and then jumping. Callers
 * still reserve the plot's height with a style so the card does not resize on
 * the frame the measurement lands.
 */
function useMeasuredWidth<T extends HTMLElement = HTMLDivElement>(): [
  RefObject<T | null>,
  number,
] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const read = () => setWidth(Math.round(node.getBoundingClientRect().width));
    read();
    // A ResizeObserver rather than a window listener: a widget also changes
    // width when it is dragged into a different column, when the sidebar
    // collapses, or when its own span is cycled from 1 to 4 — and none of
    // those is a window resize.
    const ro = new ResizeObserver(read);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  return [ref, width];
}

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

/**
 * The one tooltip, shared by every picture in the file.
 *
 * A plain absolutely-positioned div and not the app's Radix tooltip: the thing
 * it points at is a coordinate inside an SVG rather than an element, it moves
 * on every pointer move, and it must never take a hover of ITS own — a tooltip
 * that can be hovered steals the pointer from the mark underneath it and the
 * pair flicker at each other. `pointer-events-none` is the whole reason this is
 * not a popover.
 *
 * IT MEASURES ITSELF BECAUSE THE CARD HAS AN EDGE. Clamping against a guessed
 * half-width — the cheap version — either lets "Fleet mean CPU 12.8%" hang off
 * a one-column card or wastes a third of a four-column one on a tooltip that
 * says "4". The read happens in a layout effect, so the corrected position is
 * in the same frame as the first one and there is nothing to see.
 *
 * IT SITS ABOVE THE MARK UNLESS THE CALLER SAYS OTHERWISE. Pushing a tooltip
 * down to a floor when its mark is near the top of the plot lands it on top of
 * the reading it is quoting, so the flip is a decision and not a fallback —
 * see `below`.
 */
function ChartTip({ tip, width }: { tip: TipState; width: number }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [half, setHalf] = useState(0);

  // Keyed on the tip itself — every `show` builds a new object, so the width
  // is re-read exactly when the content that sets it changes, and not on the
  // frames where only the anchor moved. The guard is what stops a sub-pixel
  // difference setting state forever.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !tip) return;
    const next = node.offsetWidth / 2;
    setHalf((prev) => (Math.abs(prev - next) < 0.5 ? prev : next));
  }, [tip]);

  if (!tip) return null;

  // On a card narrower than the tooltip the two bounds cross; centring is the
  // least-bad answer and it keeps the overflow symmetrical rather than dumping
  // all of it over one edge.
  const lo = Math.min(half, width / 2);
  const hi = Math.max(width - half, width / 2);
  const below = tip.below ?? false;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className={cn(
        "bg-foreground text-background pointer-events-none absolute z-20 w-max -translate-x-1/2 rounded-md px-2 py-1.5 text-[12px] leading-[1.45] whitespace-nowrap shadow-lg",
        !below && "-translate-y-full",
      )}
      style={{ left: clamp(tip.x, lo, hi), top: below ? tip.y + 14 : tip.y - 12 }}
    >
      <div className="font-medium">{tip.title}</div>
      {/* A tip whose whole answer fits in its title — one bar, one figure —
          has no second block and must not reserve a line of air for one. */}
      {tip.rows != null && (
        <div className="text-background/70">{tip.rows}</div>
      )}
    </div>
  );
}

/** One "Label 1,234" line inside a tooltip. */
function TipRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      {label} <b className="text-background font-medium tabular-nums">{value}</b>
    </div>
  );
}

/* ------------------------------------------------------------- formatting */

const TONE_COLOR: Record<StatusTone, string> = {
  ok: "var(--ok)",
  warn: "var(--warn)",
  bad: "var(--destructive)",
};

function toneOf(m: Meter): StatusTone {
  if (m.value >= m.crit) return "bad";
  if (m.value >= m.warn) return "warn";
  return "ok";
}

/** Bytes per second at human size, for a chart's own axis label. Kept here
 *  rather than imported from the builders: this one formats an axis maximum,
 *  which is a rounder number than a reading. */
/**
 * What a number on a chart IS.
 *
 * Declared once and shared by the axis and the tooltip, because the two must
 * never disagree about the unit — an axis reading "25000%" over a tooltip
 * reading "24,999 requests" is worse than either alone. `count` exists because
 * not every series is a rate or a proportion: a remaining request allowance is
 * a plain quantity, and rendering it as a percentage was the bug that added
 * this. `usd` exists so a spend series can be drawn as a line rather than
 * pushed into bars for want of a currency axis.
 */
export type ChartUnit = "percent" | "bytes" | "count" | "usd";

function axisLabel(v: number, unit: ChartUnit): string {
  if (unit === "percent") return pct(v / 100, { digits: 0 });
  if (unit === "usd") return money(v, "USD", { digits: v < 10 ? 2 : 0 });
  if (unit === "count") return count(v);
  return `${bytes(v, { base: 1000 })}/s`;
}

/**
 * ONE reading, at the precision a person hovering actually asked for.
 *
 * The axis label rounds because an axis is a scale; a tooltip is the answer to
 * "what was it at four this morning" and rounding 12.8% to 13% there throws
 * away the only thing the hover was for. The trailing ".0" still goes: "12.0%"
 * reads as false precision, not as more of it.
 */
function reading(v: number, unit: ChartUnit | undefined): string {
  if (unit === "bytes") return `${bytes(v, { base: 1000 })}/s`;
  if (unit === "percent") return pct(v / 100);
  // Money keeps its cents at hover size: a spend card's whole reason for a
  // tooltip is the figure the axis rounded away.
  if (unit === "usd") return money(v, "USD");
  if (unit === "count") return count(v);
  // No unit declared — a sample widget from the catalog. Say the number and
  // nothing about what it is, rather than guessing a unit onto it.
  return v.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/**
 * A window longer than a day and a half is labelled by DAY, not by clock. The
 * fleet's windows are a day long at a fifteen-minute grain, so "18:15" is the
 * right end label there; a fortnight of daily pageviews in a chat answer is
 * not, and "01:00 AM" at both ends of it is the engine parsing `2026-08-23` as
 * UTC midnight and this file reading it back in local time. Day-grained points
 * are calendar days, so they are read back in UTC — dateLong's reasoning.
 */
const DAY_GRAIN_MS = 36 * 3600 * 1000;
const dayShort = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
const endLabel = (ms: number, domain: number) => (domain >= DAY_GRAIN_MS ? dayShort(ms) : clock(ms));
const stampFor = (iso: string, domain: number) =>
  domain >= DAY_GRAIN_MS
    ? new Date(iso).toLocaleDateString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      })
    : stamp(iso);

/**
 * The moment a sample was taken, weekday included.
 *
 * These windows are a day long and the grain is fifteen minutes, so "18:15" on
 * its own is ambiguous the moment the window crosses midnight — which it does
 * for every one of them.
 */
const stamp = (iso: string) =>
  new Date(iso).toLocaleString([], {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** "31 May 2027". A bare `yyyy-mm-dd` is parsed as UTC midnight by the engine
 *  and would print as the day before west of Greenwich, so it is read back in
 *  UTC too — a registrar's expiry date is a calendar day, not an instant. */
function dateLong(iso: string): string {
  const utcDay = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const d = new Date(utcDay ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(utcDay ? { timeZone: "UTC" } : {}),
  });
}

/** The index of the point nearest a moment. A linear scan: these series are
 *  ninety-five points long and the alternative is a binary search that has to
 *  be right, which is a worse trade at this size. */
function nearestIndex(stamps: number[], ms: number): number {
  let best = 0;
  let bestGap = Infinity;
  for (let i = 0; i < stamps.length; i += 1) {
    const gap = Math.abs(stamps[i]! - ms);
    if (gap < bestGap) {
      bestGap = gap;
      best = i;
    }
  }
  return best;
}

/** The unit of time a mean is quoted per, from the sampling grain — daily
 *  lines say "/day", hourly ones "/hour", and anything else says nothing
 *  rather than the wrong thing. */
function perWord(ms: number): string {
  const hour = 3_600_000;
  const day = 24 * hour;
  if (Math.abs(ms - day) < day * 0.2) return "/day";
  if (Math.abs(ms - 7 * day) < day) return "/week";
  if (Math.abs(ms - hour) < hour * 0.2) return "/hour";
  if (ms < hour) return "/sample";
  return "";
}

/** The typical spacing between samples, as a median rather than a mean: one
 *  gap left by a collector that was down for an hour must not widen the idea
 *  of "a grain" for the whole series. */
function grain(stamps: number[]): number {
  if (stamps.length < 2) return 0;
  const gaps = stamps.slice(1).map((v, i) => v - stamps[i]!);
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)] ?? 0;
}

/* ------------------------------------------------------------------ chart */

/** Room for the hover marker's ring at the top, and half a stroke at the
 *  sides so the first and last points are not sliced in half by the viewport. */
const PLOT = { t: 8, r: 5, b: 4, l: 5 };
const PLOT_H = 108;

/**
 * One or two lines over time, drawn against a shared scale.
 *
 * BOTH SERIES SHARE ONE Y-AXIS AND IT STARTS AT ZERO. Two lines on two scales
 * in one box is a picture that can show traffic in exceeding traffic out when
 * it is a tenth of it, and a y-axis that starts at its own minimum turns a
 * fleet idling between 8% and 11% into a mountain range. The zero is the whole
 * reason the picture is worth more than the number beside it.
 *
 * X IS TIME, NOT POSITION IN THE ARRAY. The old version spread each line
 * evenly across the box, which is the same picture only while every series has
 * the same number of points at the same instants. It also made the hover
 * impossible to state honestly: a crosshair at 60% of the width has to mean a
 * MOMENT before it can ask the second series what it read then.
 *
 * THE AREA IS A GRADIENT AND THE FILL IS `currentColor`. A flat wash at one
 * opacity fights the line for attention and reads as a solid shape; a fade to
 * nothing at the baseline lets the line stay the mark and the fill stay the
 * magnitude. Drawn in the card's own ink, it is a dark veil on paper and a
 * light one on near-black without a second palette or a media query — and it
 * is deliberately NOT the source's brand hue: Hetzner's mark is a strong red,
 * and a red line climbing across a load chart says "something is wrong" before
 * anybody has read the axis.
 *
 * The axis figures and the times sit in HTML around the SVG rather than inside
 * it, so they are set at the card's own type size and are selectable.
 */
/** The hue of the nth series — green, blue, purple, then round again. */
/* Four theme lines, then two fixed hues, so a five- or six-part ring or split
   does not repeat its first colour. */
const PALETTE = ["var(--chart-line-1)", "var(--chart-line-2)", "var(--chart-line-3)", "var(--chart-line-4)", "#c084fc", "#f59e0b"];
const seriesColour = (i: number) => PALETTE[i % PALETTE.length]!;

/** A figure written on the plot: small, in the ink, with a halo of the card
 *  colour so it stays legible over the line it labels. */
function PlotLabel({ x, y, anchor, children }: { x: number; y: number; anchor: "start" | "middle" | "end"; children: string }) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      fontSize={10.5}
      fill="var(--foreground)"
      stroke="var(--card)"
      strokeWidth={3}
      paintOrder="stroke"
      style={{ fontVariantNumeric: "tabular-nums" }}
    >
      {children}
    </text>
  );
}

export function Chart({
  series,
  unit,
  caption,
}: {
  series: ChartSeries[];
  unit: ChartUnit;
  caption?: string;
}) {
  const [host, w] = useMeasuredWidth<HTMLDivElement>();
  // The hovered index on the PRIMARY series, which is what defines the moment
  // every other series is then read at. Storing an index rather than a pixel
  // means the crosshair is always on a real sample: a guide line hovering
  // between two readings invites a reader to interpolate a number that was
  // never measured.
  const [at, setAt] = useState<number | null>(null);
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");

  const lines = series.filter((s) => s.points.length > 1);
  if (!lines.length)
    return (
      <p className="text-muted-foreground mt-2 text-[12.5px]">
        {caption ?? "Nothing measured yet."}
      </p>
    );

  const stamps = lines.map((l) => l.points.map((p) => Date.parse(p.ts)));
  const prim = lines[0]!;
  const primStamps = stamps[0]!;
  const t0 = Math.min(...stamps.map((s) => s[0]!));
  const t1 = Math.max(...stamps.map((s) => s[s.length - 1]!));
  const domain = t1 - t0 || 1;
  const max = Math.max(...lines.flatMap((l) => l.points.map((p) => p.value)), 1);

  const iw = Math.max(1, w - PLOT.l - PLOT.r);
  const ih = PLOT_H - PLOT.t - PLOT.b;
  const X = (ms: number) => PLOT.l + ((ms - t0) / domain) * iw;
  const Y = (v: number) => PLOT.t + ih - (v / max) * ih;
  const baseline = PLOT.t + ih;

  // The series can be replaced under a live refresh while a pointer is resting
  // on it, and the new one may be shorter than the index we are holding.
  const cursor =
    at === null ? null : Math.min(at, primStamps.length - 1);
  const cursorMs = cursor === null ? null : primStamps[cursor]!;

  /** What a line read at the hovered MOMENT, or null if it has nothing within
   *  a grain of it. A series that stopped reporting an hour ago must not have
   *  its last reading quietly paired with a timestamp from now. */
  const readAt = (i: number): number | null => {
    if (cursorMs === null) return null;
    const s = stamps[i]!;
    const j = nearestIndex(s, cursorMs);
    const tol = Math.max(grain(s) * 0.75, 60_000);
    return Math.abs(s[j]! - cursorMs) <= tol ? j : null;
  };

  const peak = prim.points.reduce(
    (best, p, i) => (p.value > prim.points[best]!.value ? i : best),
    0,
  );
  const last = prim.points.length - 1;

  /*
    THE THREE FIGURES EVERY LINE IS READ FOR — where it spiked, where it
    bottomed, and what a typical sample was — said in words under the plot and
    drawn as a dashed line across it, on every chart rather than on the ones
    whose builder thought of it. The mean is per SAMPLE, and the word after it
    is the sampling grain the series actually has ("/day" for a daily line,
    "/hour" for an hourly one), because "mean 19k" with no unit of time is a
    number that invites the wrong denominator.
  */
  const primValues = prim.points.map((p) => p.value);
  const low = primValues.reduce((best, v, i) => (v < primValues[best]! ? i : best), 0);
  const mean = primValues.reduce((n, v) => n + v, 0) / primValues.length;
  /* A rate is not so much a day: 8.5% is 8.5% of that day's people. */
  const per = unit === "percent" ? "" : perWord(grain(primStamps));
  /*
    WHICH END OF THE MEAN LINE IS CLEAR OF THE OTHER TWO LABELS. Each label's
    footprint is estimated from its text — six and a bit pixels a character
    at this size — and anchored the way it will be drawn; the mean label goes
    left unless that box crosses the peak's or the low's, and right when the
    right end is the clearer one. A figure that lands on another figure says
    neither, which is worse than a label on the less obvious side.
  */
  const CH = 6.3;
  const meanText = `mean ${reading(mean, unit)}${per}`;
  const anchorFor = (x: number): "start" | "middle" | "end" =>
    x < PLOT.l + 40 ? "start" : x > PLOT.l + iw - 40 ? "end" : "middle";
  const box = (x: number, text: string, anchor: "start" | "middle" | "end"): [number, number] => {
    const wd = text.length * CH;
    return anchor === "start" ? [x, x + wd] : anchor === "end" ? [x - wd, x] : [x - wd / 2, x + wd / 2];
  };
  /* Where each label's baseline will be drawn — above its dot unless the dot
     is at the top, below the low unless it is on the baseline — because the
     clash that matters is between the LABELS, not between the dots. */
  const peakLabelY = Y(prim.points[peak]!.value) < PLOT.t + 14 ? Y(prim.points[peak]!.value) + 14 : Y(prim.points[peak]!.value) - 6;
  const lowLabelY = Y(prim.points[low]!.value) > baseline - 14 ? Y(prim.points[low]!.value) - 6 : Y(prim.points[low]!.value) + 13;
  const others = [
    { box: box(X(primStamps[peak]!), `peak ${reading(prim.points[peak]!.value, unit)}`, anchorFor(X(primStamps[peak]!))), y: peakLabelY },
    { box: box(X(primStamps[low]!), `low ${reading(prim.points[low]!.value, unit)}`, anchorFor(X(primStamps[low]!))), y: lowLabelY },
  ];
  const meanLabelY = Y(mean) - 4;
  const clashes = ([a, b]: [number, number]) =>
    // Fourteen, not the label's own eleven: two baselines twelve apart at this
    // size leave the ascenders of one touching the descenders of the other.
    // And eight pixels of side room, because two labels on one baseline that
    // merely do not overlap read as one sentence — "mean $1.50/day low $0.16".
    others.some(
      (o) => a < o.box[1] + 8 && b + 8 > o.box[0] && Math.abs(o.y - meanLabelY) < 14,
    );
  const meanAtRight = clashes(box(PLOT.l + 2, meanText, "start")) && !clashes(box(PLOT.l + iw - 2, meanText, "end"));

  /** The top of the hover's own marks — the y the tooltip hangs off. Falls to
   *  the baseline when nothing on the crosshair has a reading to show. */
  const crest =
    cursorMs === null
      ? 0
      : Math.min(
          ...lines.map((l, i) => {
            const j = readAt(i);
            return j === null ? baseline : Y(l.points[j]!.value);
          }),
        );

  const move = (clientX: number, box: DOMRect) => {
    const ms = t0 + clamp((clientX - box.left - PLOT.l) / iw, 0, 1) * domain;
    setAt(nearestIndex(primStamps, ms));
  };

  const key = (e: React.KeyboardEvent) => {
    // Arrow keys walk the same cursor the pointer moves, so the reading is
    // reachable without one. Home and End are the two a reader actually wants
    // on a time series: the start of the window and now.
    const step =
      e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (step) {
      e.preventDefault();
      setAt((prev) => clamp((prev ?? last) + step, 0, last));
    } else if (e.key === "Home") {
      e.preventDefault();
      setAt(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setAt(last);
    }
  };

  return (
    <div className="mt-1">
      <div className="text-muted-foreground flex items-baseline justify-between text-[11.5px] tabular-nums">
        <span>{axisLabel(max, unit)}</span>
        {lines.length > 1 && (
          <span className="flex items-center gap-2.5">
            {lines.map((l, i) => (
              <span key={l.label} className="flex items-center gap-1">
                <i className="h-[2px] w-3 rounded" style={{ background: seriesColour(i) }} />
                {l.label}
              </span>
            ))}
          </span>
        )}
      </div>

      {/* The plot's own box: the tooltip is positioned against THIS, so its
          coordinates are the SVG's coordinates and no offset arithmetic has to
          agree with a layout. The height is reserved so the card does not
          resize on the frame the width measurement lands. */}
      {/* `color` here is what every `currentColor` below resolves to, and it is
          a TOKEN rather than an inherited ink so an alternate palette can tint
          the series. `--chart-1` is the foreground in the default palette, so
          this changes nothing about how the chart has always looked; it just
          stops the plot being the only colour on the page a palette cannot
          reach. See lib/palettes.ts for why the rest of the ramp stays grey. */}
      <div
        ref={host}
        className="relative mt-1"
        style={{ height: PLOT_H, color: "var(--chart-line-1)" }}
      >
        {w > 0 && (
          <svg
            width={w}
            height={PLOT_H}
            viewBox={`0 0 ${w} ${PLOT_H}`}
            role="img"
            tabIndex={0}
            aria-label={`${lines
              .map(
                (l) =>
                  `${l.label}: ${reading(l.points[l.points.length - 1]!.value, unit)} latest`,
              )
              .join(", ")}. ${prim.label} peaked at ${reading(
              prim.points[peak]!.value,
              unit,
            )} on ${stampFor(prim.points[peak]!.ts, domain)}, across ${
              prim.points.length
            } samples. Use the arrow keys to read a point.`}
            className="focus-visible:ring-ring block touch-pan-y rounded-[8px] outline-none focus-visible:ring-1"
            onPointerMove={(e) =>
              move(e.clientX, e.currentTarget.getBoundingClientRect())
            }
            onPointerLeave={() => setAt(null)}
            onFocus={() => setAt((prev) => prev ?? last)}
            onBlur={() => setAt(null)}
            onKeyDown={key}
          >
            <defs>
              <linearGradient id={`fade-${gid}`} x1="0" y1="0" x2="0" y2="1">
                {/* Three stops, not two: a straight fade from 22% to 0 spends
                    most of its length in the middle greys and reads as a
                    smudge. Falling faster at the top leaves the ink near the
                    line, where it is describing something. */}
                <stop offset="0%" stopColor="currentColor" stopOpacity={0.22} />
                <stop offset="55%" stopColor="currentColor" stopOpacity={0.07} />
                <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
              </linearGradient>
            </defs>

            {/* The zero line, so the scale is visibly anchored rather than
                implied. Nothing else: at this height a grid is noise. */}
            <line
              x1={PLOT.l}
              x2={PLOT.l + iw}
              y1={baseline}
              y2={baseline}
              stroke="currentColor"
              strokeWidth={1}
              opacity={0.16}
              shapeRendering="crispEdges"
            />

            {lines.map((l, i) => {
              const s = stamps[i]!;
              const xy = l.points.map(
                (p, j) => `${X(s[j]!).toFixed(1)},${Y(p.value).toFixed(1)}`,
              );
              const d = `M${xy.join("L")}`;
              return (
                <g key={l.label}>
                  {/* The fill is the same run of points, dropped to the
                      baseline at each end and closed. Only the FIRST series
                      gets one: two overlapping washes make a third value out
                      of their intersection that stands for nothing. */}
                  {i === 0 && (
                    <path
                      d={
                        `M${X(s[0]!).toFixed(1)},${baseline}` +
                        `L${xy.join("L")}` +
                        `L${X(s[s.length - 1]!).toFixed(1)},${baseline}Z`
                      }
                      fill={`url(#fade-${gid})`}
                    />
                  )}
                  <path
                    d={d}
                    fill="none"
                    stroke={seriesColour(i)}
                    strokeWidth={i === 0 ? 1.75 : 1.4}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={0.95}
                  />
                </g>
              );
            })}

            {/* The mean, as a dashed rule the eye can hold the line against,
                with its figure written at the left end. Drawn under the
                series so a flat run along it stays legible. */}
            {mean > 0 && (
              <g>
                <line
                  x1={PLOT.l}
                  x2={PLOT.l + iw}
                  y1={Y(mean)}
                  y2={Y(mean)}
                  stroke="currentColor"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  opacity={0.45}
                />
                {/* At whichever end is clear of the peak and low labels: a
                    figure that lands on another figure says neither. */}
                <PlotLabel x={meanAtRight ? PLOT.l + iw - 2 : PLOT.l + 2} y={meanLabelY} anchor={meanAtRight ? "end" : "start"}>
                  {meanText}
                </PlotLabel>
              </g>
            )}

            {/* Two direct labels rather than a number on every point: when it
                was worst, and where it is now. The card-coloured ring is the
                spacer that keeps a dot legible on top of its own line. */}
            {peak !== last && (
              <circle
                cx={X(primStamps[peak]!)}
                cy={Y(prim.points[peak]!.value)}
                r={2.2}
                fill="currentColor"
                opacity={0.45}
              />
            )}
            {/*
              THE PEAK AND THE LOW, WRITTEN WHERE THEY HAPPENED. A figure on
              the plot is read in the same glance as the shape; one under it
              has to be matched back to a point by eye. Each label sits on
              the side of its dot that has room — above the peak unless the
              peak is at the top, below the low unless the low is on the
              baseline — and leans away from whichever edge it is near.
            */}
            {(() => {
              const px = X(primStamps[peak]!);
              const lx = X(primStamps[low]!);
              return (
                <g>
                  <PlotLabel x={px} y={peakLabelY} anchor={anchorFor(px)}>
                    {`peak ${reading(prim.points[peak]!.value, unit)}`}
                  </PlotLabel>
                  {low !== peak && (
                    <PlotLabel x={lx} y={lowLabelY} anchor={anchorFor(lx)}>
                      {`low ${reading(prim.points[low]!.value, unit)}`}
                    </PlotLabel>
                  )}
                </g>
              );
            })()}
            <circle
              cx={X(primStamps[last]!)}
              cy={Y(prim.points[last]!.value)}
              r={2.6}
              fill="currentColor"
              stroke="var(--card)"
              strokeWidth={1.5}
            />

            {cursorMs !== null && (
              <g>
                <line
                  x1={X(cursorMs)}
                  x2={X(cursorMs)}
                  y1={PLOT.t}
                  y2={baseline}
                  stroke="currentColor"
                  strokeWidth={1}
                  opacity={0.28}
                  shapeRendering="crispEdges"
                />
                {lines.map((l, i) => {
                  const j = readAt(i);
                  if (j === null) return null;
                  return (
                    <circle
                      key={l.label}
                      cx={X(cursorMs)}
                      cy={Y(l.points[j]!.value)}
                      r={3.2}
                      fill={seriesColour(i)}
                      stroke="var(--card)"
                      strokeWidth={2}
                    />
                  );
                })}
              </g>
            )}
          </svg>
        )}

        <ChartTip
          tip={
            cursorMs === null
              ? null
              : {
                  x: X(cursorMs),
                  // Anchored to the HIGHEST mark on the crosshair, so with two
                  // series the tooltip clears both rather than sitting on the
                  // one it happens to list second.
                  y: crest,
                  // And flipped under the crosshair when that mark is high
                  // enough in the plot that a tooltip above it would cover the
                  // axis figure and the legend.
                  below: crest < 52,
                  title: stampFor(prim.points[cursor!]!.ts, domain),
                  rows: lines.map((l, i) => {
                    const j = readAt(i);
                    return (
                      <TipRow
                        key={l.label}
                        label={l.label}
                        // A series with nothing within a grain of this moment
                        // says so. It did not read zero.
                        value={j === null ? "no sample" : reading(l.points[j]!.value, unit)}
                      />
                    );
                  }),
                }
          }
          width={w}
        />
      </div>

      <div className="text-muted-foreground mt-1 flex justify-between text-[11.5px] tabular-nums">
        <span>{endLabel(t0, domain)}</span>
        <span>{endLabel(t1, domain)}</span>
      </div>

      {caption && (
        <p className="text-muted-foreground mt-1.5 text-[12px] leading-snug">
          {caption}
        </p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------- sparkline */

const SPARK = { t: 4, r: 3, b: 3, l: 3 };
const SPARK_H = 34;

/**
 * The shape of the window the figure above it is quoting.
 *
 * DELIBERATELY NOT A FILLED AREA, unlike the chart above. A sparkline is scaled
 * from its own minimum to its own maximum — that is what makes it able to show
 * the shape of a fleet idling between 8% and 11% in thirty-four pixels — and an
 * area under a line whose baseline is not zero draws a quantity of ink that
 * stands for nothing. The line alone is honest at this size; the gradient is
 * for the chart, which is anchored at zero and has earned it.
 *
 * The hover gives it what the figure above cannot: not "the mean was 11.9%"
 * but "and at four this morning it was 21%".
 */
export function Sparkline({
  series,
  at,
  unit,
}: {
  series: number[];
  /** When each value was taken, if the builder knew. Sample widgets from the
   *  catalog have no timestamps and the hover says which sample instead. */
  at?: string[];
  unit?: ChartUnit;
}) {
  const [host, w] = useMeasuredWidth<HTMLDivElement>();
  const [i, setI] = useState<number | null>(null);

  if (series.length < 2) return null;

  const min = Math.min(...series);
  const max = Math.max(...series);
  const span = max - min || 1;
  const iw = Math.max(1, w - SPARK.l - SPARK.r);
  const ih = SPARK_H - SPARK.t - SPARK.b;
  const X = (j: number) => SPARK.l + (j / (series.length - 1)) * iw;
  const Y = (v: number) => SPARK.t + ih - ((v - min) / span) * ih;

  const cursor = i === null ? null : Math.min(i, series.length - 1);

  return (
    <div
      ref={host}
      className="relative mt-2"
      style={{ height: SPARK_H }}
      onPointerLeave={() => setI(null)}
    >
      {w > 0 && (
        <svg
          width={w}
          height={SPARK_H}
          viewBox={`0 0 ${w} ${SPARK_H}`}
          role="img"
          style={{ color: "var(--chart-line-1)" }}
          aria-label={`${series.length} samples, from ${reading(series[0]!, unit)} to ${reading(
            series[series.length - 1]!,
            unit,
          )}, low ${reading(min, unit)}, high ${reading(max, unit)}`}
          className="block touch-pan-y"
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            const t = clamp((e.clientX - box.left - SPARK.l) / iw, 0, 1);
            setI(Math.round(t * (series.length - 1)));
          }}
        >
          <polyline
            points={series.map((v, j) => `${X(j).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.4}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.5}
          />
          {cursor !== null && (
            <g>
              <line
                x1={X(cursor)}
                x2={X(cursor)}
                y1={SPARK.t - 2}
                y2={SPARK_H - SPARK.b + 2}
                stroke="currentColor"
                strokeWidth={1}
                opacity={0.25}
                shapeRendering="crispEdges"
              />
              <circle
                cx={X(cursor)}
                cy={Y(series[cursor]!)}
                r={2.6}
                fill="currentColor"
                stroke="var(--card)"
                strokeWidth={1.5}
              />
            </g>
          )}
        </svg>
      )}

      <ChartTip
        tip={
          cursor === null
            ? null
            : {
                x: X(cursor),
                y: Y(series[cursor]!),
                title: reading(series[cursor]!, unit),
                rows: at?.[cursor]
                  ? stamp(at[cursor]!)
                  : `sample ${cursor + 1} of ${series.length}`,
              }
        }
        width={w}
      />
    </div>
  );
}

/* ------------------------------------------------------------------- bars */

/**
 * A count or an amount per category, ordered largest first by its builder.
 *
 * The bars are HTML rather than SVG: every height here is a percentage of a
 * fixed box and every width a flex share, so the row is responsive at any card
 * width without this component knowing any of those numbers. The only thing
 * that needs a pixel is the tooltip, and it takes the one measurement it
 * cannot do without — how wide the card is, so it can stay inside it — while
 * reading the hovered bar's own position off the bar itself on enter.
 *
 * THE HOVERED BAR IS THE ONLY ONE AT FULL STRENGTH. The tint is carried at a
 * third of its opacity so a row of bars is a shape rather than a stripe of
 * colour; lifting only the hovered one is what makes the tooltip's subject
 * unambiguous when nine bars are three pixels apart.
 */
export function Bars({
  values,
  barLabels,
  labels,
  marks,
  tint,
}: {
  values: number[];
  /** A model name per bar, for the mark drawn under it. See ModelMark. */
  marks?: (string | null)[];
  /** One phrase per bar, same order — "nbg1 · 4 servers". Absent for the
   *  catalog's sample widgets, whose bars are shapes rather than readings; the
   *  hover then says the value and nothing it cannot stand behind. */
  barLabels?: string[];
  /** The one-line summary under the bars, which every widget still has. */
  labels?: string;
  /** The source's brand hue, at low opacity. */
  tint?: string;
}) {
  const [host, w] = useMeasuredWidth<HTMLDivElement>();
  const { tip, show, hide } = useTip();
  const [hot, setHot] = useState<number | null>(null);

  const max = Math.max(...values, 0) || 1;

  return (
    <div ref={host} className="relative">
      <div
        className="mt-2 flex h-[46px] items-end gap-1"
        onPointerLeave={() => {
          setHot(null);
          hide();
        }}
      >
        {values.map((v, i) => (
          <div
            key={i}
            role="img"
            aria-label={barLabels?.[i] ?? `bar ${i + 1}: ${v}`}
            className={cn(
              "bg-border min-h-[3px] max-w-[30px] flex-1 rounded-t-sm transition-[opacity,background]",
              hot !== null && hot !== i && "opacity-55",
            )}
            style={{
              height: `${Math.round((v / max) * 100)}%`,
              background: tint
                ? hot === i
                  ? `${tint}bb`
                  : `${tint}55`
                : undefined,
            }}
            onPointerEnter={(e) => {
              const hostBox = host.current?.getBoundingClientRect();
              if (!hostBox) return;
              // Read off the bar itself: its width is a flex share of a box
              // this component never measures, and the tooltip has to point at
              // its middle rather than at the pointer, which is somewhere
              // arbitrary inside it.
              const box = e.currentTarget.getBoundingClientRect();
              const row = e.currentTarget.parentElement?.getBoundingClientRect();
              setHot(i);
              show({
                x: box.left - hostBox.left + box.width / 2,
                // Above the whole ROW, not above this bar. Anchored to the bar
                // itself, a short one puts the tooltip down among the tall
                // ones and hides half the picture; from up here it clears
                // every bar and only its x has to move.
                y: (row?.top ?? box.top) - hostBox.top,
                // The whole answer, in the title, or the bare figure when the
                // builder had no phrase for this bar. Never a percentage of
                // the tallest bar — that is a fact about the picture rather
                // than about the thing it is drawing.
                title: barLabels?.[i] ?? v.toLocaleString(),
                rows: null,
              });
            }}
          />
        ))}
      </div>
      {/* One mark under each bar, in the same flex arithmetic as the bars
          so the two rows cannot disagree about where a column is. */}
      {marks?.some(Boolean) && (
        <div className="mt-1 flex gap-1">
          {values.map((_, i) => (
            <div key={i} className="flex max-w-[30px] flex-1 justify-center">
              {marks[i] && <ModelMark name={marks[i]!} size={11} />}
            </div>
          ))}
        </div>
      )}
      <div className="text-muted-foreground mt-1 text-[12.5px]">{labels}</div>
      <ChartTip tip={tip} width={w} />
    </div>
  );
}

/* ----------------------------------------------------------------- funnel */

/**
 * STEPS IN ORDER, each bar the share of the step ABOVE it that went on.
 *
 * Drawn against the step above and not against the first one: three hundred
 * thousand visitors beside a thousand buyers would be one full bar and three
 * slivers, and the question is where people stop, which is between two
 * neighbours. The step to work on is named, in words.
 */
export function Funnel({ rows, caption }: { rows: FunnelRow[]; caption?: string }) {
  /* Most visitors of any site press nothing, so the first loss is always the
     largest and says little. The one named is among people who showed interest. */
  const from = rows.length > 3 ? 2 : 1;
  const least = rows.length > from + 1 ? rows.slice(from).reduce((a, b) => (b.kept < a.kept ? b : a)) : null;
  return (
    <div className="mt-1">
      <ol className="flex flex-col gap-3.5">
        {rows.map((r) => (
          <li key={r.label}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="min-w-0 truncate font-medium">{r.label}</span>
              <span className="type-section shrink-0 tabular-nums">{r.text}</span>
            </div>
            <div className="bg-muted mt-1.5 h-2.5 overflow-hidden rounded-[3px]">
              <div
                className="h-full rounded-[3px]"
                style={{ width: `${Math.max(0.5, Math.min(1, r.kept) * 100)}%`, background: seriesColour(0), opacity: r === least ? 1 : 0.8 }}
              />
            </div>
            <div className="text-muted-foreground mt-1 text-[12px] leading-snug tabular-nums">
              {r.note}
              {r === least && <span className="text-foreground font-medium"> The step to work on.</span>}
            </div>
          </li>
        ))}
      </ol>
      {caption && <p className="text-muted-foreground mt-3 text-[12px] leading-snug">{caption}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ daily */

/** Enough distinct hues for six named parts; "Other" is always the border grey. */
const PART_COLOURS = [
  "var(--chart-line-1)",
  "var(--chart-line-2)",
  "var(--chart-line-3)",
  "var(--chart-line-4)",
  "#c084fc",
  "#f59e0b",
];
const OTHER = "Other";
type DailyApp = NonNullable<NonNullable<DailyBar["parts"]>[number]["app"]>;

/**
 * BARS PER DAY, the owner's preferred reading for spend and tokens over a
 * line: a day is a thing you count, and a bar makes a quiet day visibly quiet.
 *
 * TWO TABS when the builder sent parts: the total, and the same bars stacked
 * by the split (model, source). The split keeps the six biggest parts across
 * the WINDOW and folds the rest into Other, so a colour means the same model
 * on every day.
 */
export function DailyBars({
  days,
  unit,
  caption,
  split,
  open,
}: {
  days: DailyBar[];
  unit: ChartUnit;
  caption?: string;
  split?: string;
  /** Start on the split tab — for a card whose point is the split. */
  open?: "split";
}) {
  const [host, w] = useMeasuredWidth<HTMLDivElement>();
  const { tip, show, hide } = useTip();
  const [hot, setHot] = useState<number | null>(null);
  const hasParts = !!split && days.some((d) => d.parts?.length);
  const [tab, setTab] = useState<"total" | "split">(open ?? "total");
  const splitOn = hasParts && tab === "split";

  /* The window's top six parts, in size order, with their marks. */
  const sums = new Map<string, { value: number; mark?: string | null; host?: string | null; app?: DailyApp }>();
  for (const d of days)
    for (const p of d.parts ?? []) {
      const cur = sums.get(p.label) ?? { value: 0, mark: p.mark, host: p.host, app: p.app };
      cur.value += p.value;
      sums.set(p.label, cur);
    }
  const ranked = [...sums.entries()].sort((a, b) => b[1].value - a[1].value);
  const named = ranked.slice(0, PART_COLOURS.length);
  const index = new Map(named.map(([label], i) => [label, i]));
  const hasOther = ranked.length > named.length;
  const legend = [
    ...named.map(([label, v], i) => ({ label, mark: v.mark, host: v.host, app: v.app, colour: PART_COLOURS[i]! })),
    ...(hasOther ? [{ label: OTHER, mark: null, host: null, app: undefined, colour: "var(--border)" }] : []),
  ];

  /* Each day's stack, in legend order, so the colours sit in the same place. */
  const stacks = days.map((d) => {
    const vals = new Array<number>(legend.length).fill(0);
    let seen = 0;
    for (const p of d.parts ?? []) {
      const i = index.get(p.label);
      if (i !== undefined) vals[i]! += p.value;
      else if (hasOther) vals[legend.length - 1]! += p.value;
      seen += p.value;
    }
    /* What the parts do not account for (rounding, a model with no row) is
       drawn as Other rather than dropped, so a stack is as tall as its total. */
    if (hasOther && d.total > seen) vals[legend.length - 1]! += d.total - seen;
    return vals;
  });

  const hasMarks = days.some((d) => d.marks?.length);
  const max = Math.max(...days.map((d) => d.total), 0) || 1;
  const peak = days.reduce((bi, d, i) => (d.total > days[bi]!.total ? i : bi), 0);
  const H = 132;

  return (
    <div ref={host} className="relative mt-1">
      {hasParts && (
        <div className="mb-2 flex justify-end">
          <div role="tablist" className="bg-muted inline-flex rounded-[9px] p-0.5 text-[12px]">
            {(["total", "split"] as const).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                onClick={() => setTab(t)}
                className={cn(
                  "rounded-[7px] px-2.5 py-0.5 transition-colors",
                  tab === t ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t === "total" ? "Total" : split}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="text-muted-foreground mb-1 text-[11.5px] tabular-nums">{axisLabel(max, unit)}</div>
      <div
        className="flex items-end gap-[clamp(1px,0.3%,3px)]"
        style={{ height: H }}
        onPointerLeave={() => {
          setHot(null);
          hide();
        }}
      >
        {days.map((d, i) => (
          <div
            key={d.day}
            role="img"
            aria-label={`${d.label ?? dateLong(d.day)}: ${reading(d.total, unit)}`}
            className={cn(
              "flex h-full min-w-0 flex-1 flex-col justify-end transition-opacity",
              hot !== null && hot !== i && "opacity-55",
            )}
            onPointerEnter={(e) => {
              const hostBox = host.current?.getBoundingClientRect();
              if (!hostBox) return;
              const box = e.currentTarget.getBoundingClientRect();
              setHot(i);
              const parts = splitOn
                ? legend
                    .map((l, k) => ({ ...l, v: stacks[i]![k]! }))
                    .filter((p) => p.v > 0)
                    .sort((a, b) => b.v - a.v)
                : [];
              show({
                x: box.left - hostBox.left + box.width / 2,
                y: box.top - hostBox.top,
                title: `${d.label ?? dateLong(d.day)} · ${reading(d.total, unit)}`,
                rows: parts.length || d.marks?.length ? (
                  <>
                    {parts.map((p) => (
                      <TipRow key={p.label} label={p.label} value={reading(p.v, unit)} />
                    ))}
                    {d.marks?.slice(0, 6).map((m, k) => (
                      <TipRow key={`mark-${k}`} label={m.label} value={m.kind === "price" ? "Price" : "Release"} />
                    ))}
                    {(d.marks?.length ?? 0) > 6 && <TipRow label="And more" value={`${d.marks!.length - 6}`} />}
                  </>
                ) : null,
              });
            }}
          >
            {splitOn ? (
              <div
                className="flex min-h-[2px] flex-col-reverse overflow-hidden rounded-t-[3px]"
                style={{ height: `${(d.total / max) * 100}%` }}
              >
                {stacks[i]!.map((v, k) =>
                  v > 0 ? (
                    <div key={k} style={{ flex: `${v} 0 0`, background: legend[k]!.colour, minHeight: 1 }} />
                  ) : null,
                )}
              </div>
            ) : (
              <div
                className="min-h-[2px] rounded-t-[3px]"
                style={{
                  height: `${(d.total / max) * 100}%`,
                  background: seriesColour(0),
                  opacity: i === peak ? 1 : 0.8,
                }}
              />
            )}
          </div>
        ))}
      </div>
      {hasMarks && (
        /* What changed, under the day it changed: a diamond for a price, a
           dot for a release. Two shapes, so colour is never the only sign. */
        <div aria-hidden className="mt-1.5 flex h-2.5 gap-[clamp(1px,0.3%,3px)]">
          {days.map((d) => {
            const price = d.marks?.some((m) => m.kind === "price");
            return (
              <span key={d.day} className="flex min-w-0 flex-1 items-center justify-center">
                {price ? (
                  <i className="size-[7px] shrink-0 rotate-45" style={{ background: "var(--chart-line-2)" }} />
                ) : d.marks?.length ? (
                  <i className="bg-muted-foreground size-1 shrink-0 rounded-full" />
                ) : null}
              </span>
            );
          })}
        </div>
      )}
      {days.length > 0 && days.every((d) => d.tick) ? (
        /* Buckets with names (months) are few enough to label every one. */
        <div className="text-muted-foreground mt-1 flex gap-[3px] text-[11px]">
          {days.map((d) => (
            <span key={d.day} className="min-w-0 flex-1 truncate text-center">
              {d.tick}
            </span>
          ))}
        </div>
      ) : (
        <div className="text-muted-foreground mt-1 flex justify-between text-[11.5px]">
          <span>{days.length ? days[0]!.label ?? dayShort(Date.parse(`${days[0]!.day}T00:00:00Z`)) : ""}</span>
          <span>{days.length ? days.at(-1)!.label ?? dayShort(Date.parse(`${days.at(-1)!.day}T00:00:00Z`)) : ""}</span>
        </div>
      )}
      {splitOn && (
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[12px]">
          {legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-1.5">
              <i aria-hidden className="size-2 rounded-[2px]" style={{ background: l.colour }} />
              {l.mark && <ModelMark name={l.mark} size={12} />}
              {l.host && <HostMark host={l.host} size={12} />}
              {l.app && <AppIcon app={l.app} size={12} />}
              {l.label}
            </span>
          ))}
        </div>
      )}
      {caption && <p className="text-muted-foreground mt-1.5 text-[12px] leading-snug">{caption}</p>}
      <ChartTip tip={tip} width={w} />
    </div>
  );
}

/* ------------------------------------------------------------------ donut */

/**
 * Parts of one whole, with the whole written in the hole.
 *
 * A DONUT, because the total is worth reading. The bars this replaces on the
 * cost board were two or three fills sharing a track with no figure between
 * them, which draws the shares and hides the thing they are shares OF — and
 * on a card called "Where the dollars go" that figure is the point. Four
 * slices is where the form is still honest; a fifth is the moment for
 * `Ranked` instead, and the builders keep to that.
 *
 * THE LEGEND IS THE TABLE OF FIGURES. It sits beside the ring as text rather
 * than as labels on the arcs, because a legend that carries money wants to be
 * selectable, tabular and readable at 13px, and hovering a row lights its
 * slice and the other way round so the two are one control rather than a
 * picture and a caption. Colour follows the ENTITY in slice order and never
 * the rank: a month in which OpenRouter outspends OpenAI must not repaint
 * them.
 *
 * A 2px GAP between slices, subtracted in angle so it stays 2px at the rim
 * whatever the radius: adjacent fills that touch bleed into one another and
 * the eye reads two segments as one. A slice with no value is left out of the
 * ring but kept in the legend, because "€0.00 of volumes" is a fact about the
 * bill and a hairline nobody can hover is not.
 */
/**
 * The arc paths, walked in slice order from twelve o'clock. Out of the
 * component so the running angle is a loop's own variable rather than a
 * render-scope `let` reassigned inside a map.
 */
function donutArcs(
  slices: DonutSlice[],
  sum: number,
  g: { cx: number; cy: number; R: number; rIn: number; gap: number },
): { i: number; d: string }[] {
  const { cx, cy, R, rIn } = g;
  const out: { i: number; d: string }[] = [];
  let a0 = -Math.PI / 2;
  slices.forEach((s, i) => {
    const v = Math.max(s.value, 0);
    if (!(v > 0) || !(sum > 0)) return;
    const sweep = (v / sum) * Math.PI * 2;
    // One slice is the whole ring: a gap would cut a notch out of a circle.
    const gap = sweep >= Math.PI * 2 - 1e-6 ? 0 : g.gap;
    const s0 = a0 + gap / 2;
    const s1 = a0 + sweep - gap / 2;
    a0 += sweep;
    const large = s1 - s0 > Math.PI ? 1 : 0;
    const d =
      gap === 0
        ? `M${cx + R},${cy}A${R},${R} 0 1 1 ${cx - R},${cy}A${R},${R} 0 1 1 ${cx + R},${cy}Z` +
          `M${cx + rIn},${cy}A${rIn},${rIn} 0 1 0 ${cx - rIn},${cy}A${rIn},${rIn} 0 1 0 ${cx + rIn},${cy}Z`
        : `M${(cx + R * Math.cos(s0)).toFixed(2)},${(cy + R * Math.sin(s0)).toFixed(2)}` +
          `A${R},${R} 0 ${large} 1 ${(cx + R * Math.cos(s1)).toFixed(2)},${(cy + R * Math.sin(s1)).toFixed(2)}` +
          `L${(cx + rIn * Math.cos(s1)).toFixed(2)},${(cy + rIn * Math.sin(s1)).toFixed(2)}` +
          `A${rIn},${rIn} 0 ${large} 0 ${(cx + rIn * Math.cos(s0)).toFixed(2)},${(cy + rIn * Math.sin(s0)).toFixed(2)}Z`;
    out.push({ i, d });
  });
  return out;
}

export function Donut({
  slices,
  center,
  caption,
}: {
  slices: DonutSlice[];
  center?: { value: string; note: string };
  caption?: string;
}) {
  const [active, setActive] = useState<number | null>(null);
  const sum = slices.reduce((n, s) => n + Math.max(s.value, 0), 0);
  /* 176px, not the 132 it started at: the ring is the card's picture and a
     small one reads as an icon. The hole is 62% of the radius, wide enough
     for a five-figure total at 22px. */
  const SIZE = 176;
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const R = SIZE / 2 - 2;
  const rIn = R * 0.62;
  const gap = 2 / R;

  const arcs = donutArcs(slices, sum, { cx, cy, R, rIn, gap });

  return (
    <div className="mt-1">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label={`${center?.value ?? ""} ${center?.note ?? ""}: ${slices
            .map((s) => `${s.label} ${s.text}`)
            .join(", ")}`}
          className="shrink-0"
          onPointerLeave={() => setActive(null)}
        >
          {arcs.map((a) => (
              <path
                key={a.i}
                d={a.d}
                fill={seriesColour(a.i)}
                fillRule="evenodd"
                opacity={active !== null && active !== a.i ? 0.32 : 1}
                className="transition-opacity duration-150"
                onPointerEnter={() => setActive(a.i)}
              >
                <title>{`${slices[a.i]!.label} · ${slices[a.i]!.text} · ${pct(
                  Math.max(slices[a.i]!.value, 0) / (sum || 1),
                  { digits: 0 },
                )}`}</title>
              </path>
          ))}
          {/* An empty ring when nothing has a value: the hole still carries the
              total, which is then a real zero rather than an absence. */}
          {!(sum > 0) && (
            <circle cx={cx} cy={cy} r={(R + rIn) / 2} fill="none" stroke="var(--border)" strokeWidth={R - rIn} />
          )}
          {center && (
            <>
              <text
                x={cx}
                y={cy - 1}
                textAnchor="middle"
                fill="var(--foreground)"
                fontSize={22}
                fontWeight={650}
                letterSpacing="-0.025em"
                className="tabular-nums"
              >
                {center.value}
              </text>
              <text x={cx} y={cy + 16} textAnchor="middle" fill="var(--muted-foreground)" fontSize={10.5}>
                {center.note}
              </text>
            </>
          )}
        </svg>
        <div className="flex min-w-[220px] flex-1 flex-col" onPointerLeave={() => setActive(null)}>
          {slices.map((s, i) => (
            <div
              key={s.label}
              onPointerEnter={() => setActive(i)}
              className={cn(
                "grid grid-cols-[12px_1fr_auto] items-baseline gap-x-2.5 gap-y-0.5 rounded-[8px] px-2 py-1.5 transition-colors",
                active === i && "bg-muted",
              )}
            >
              <span
                aria-hidden="true"
                className="size-3 self-center rounded-sm"
                style={{ background: seriesColour(i) }}
              />
              <span className="truncate text-[13.5px] font-medium">{s.label}</span>
              <span className="text-[13.5px] font-semibold tabular-nums">{s.text}</span>
              <span className="text-muted-foreground col-span-2 col-start-2 flex justify-between gap-2 text-[12px] leading-snug">
                <span className="truncate">{s.sub}</span>
                {/* A row with no length has no share — a dash, not "0%",
                    which would claim it was measured at nothing. */}
                <span className="shrink-0 tabular-nums">
                  {sum > 0 && s.value > 0 ? pct(s.value / sum, { digits: 0 }) : "-"}
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
      {caption && (
        <p className="text-muted-foreground mt-2 text-[12px] leading-snug">{caption}</p>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- ranked */

/**
 * Ranked horizontal bars: which of these is biggest, and by how much.
 *
 * HORIZONTAL because the categories are NAMES — model ids, project names —
 * and a row of upright bars with nine model names under it either rotates the
 * labels or truncates them to a mark. This is what the cost board's "Spend by
 * model" used to do: nine grey nubs, a brand mark under each, and a caption
 * that named four of them. The name is on the row now, in full.
 *
 * THE FIGURE SITS AT THE TIP OF ITS OWN BAR, which is the whole reason this
 * form needs no value axis: the number is already on the mark, and a row of
 * gridlines would be a second reading of the same quantity. Scaled to the
 * biggest row rather than to the total — one model is most of an account,
 * and against a 100% scale every other bar would be a line one pixel long.
 * The bar stops at 78% of the track so the figure always has room at the
 * tip; the ranking is in the lengths, which a shared scale preserves.
 *
 * ONE COLOUR ACROSS EVERY BAR. This is a single measurement over many names,
 * so a palette here would encode nothing but rank — which the order and the
 * length already say. `sub` is right-aligned on the name's line: a long bar
 * over a small token count is an expensive model, and the two are read in
 * the same glance.
 *
 * A ROW MAY CARRY ITS OWN LINE. `spark` is a small shape between the name
 * and `sub` — the row's recent daily values — for a list where the bar says
 * how much and the reader's next question is which way. Workdash's search
 * rail is the model. No axis, no hover: the figures are already printed.
 *
 * `max` FIXES THE AXIS, AND ONLY A SCORE SHOULD USE IT. The default scale is
 * relative — the longest bar is the biggest row — which is right whenever the
 * question is "which of these is largest". It is wrong for a figure that is
 * already out of something: four category scores of 55, 52, 50 and 48 drawn
 * relatively are one full bar and three nearly-full ones, which says the
 * account is doing well at everything. Passing `max={100}` makes the length
 * mean "how much of the available credit was earned", and four mediocre scores
 * look mediocre.
 */
export function Ranked({
  rows,
  caption,
  max,
}: {
  rows: RankedRow[];
  caption?: string;
  max?: number;
}) {
  const top = max ?? Math.max(1, ...rows.map((r) => Math.max(r.value, 0)));
  /* Ventures by id, for the favicon a row names with `venture`. */
  const { state } = useStore();
  return (
    <div className="mt-1 flex flex-col gap-2">
      {rows.map((r, i) => {
        const share = (Math.max(r.value, 0) / top) * 78;
        const venture = r.venture ? state.ventures.find((v) => v.id === r.venture) : undefined;
        return (
          /* The index as well: one query can rank for two sites. */
          <div key={`${r.label}|${i}`} className="min-w-0">
            <div className="flex items-baseline gap-2 text-[13px]">
              {r.mark && <ModelMark name={r.mark} size={13} className="self-center" />}
              {venture && <VentureMark venture={venture} size={16} className="self-center" />}
              {r.role && <RoleIcon role={r.role} className="size-5 self-center" />}
              {r.app && <AppIcon app={r.app} size={16} className="self-center" />}
              {r.host && <HostMark host={r.host} size={14} className="self-center" fallback />}
              <span className="truncate">{r.label}</span>
              {r.spark && r.spark.length > 1 && <MiniLine values={r.spark} />}
              {r.sub && (
                <span className="text-muted-foreground ml-auto shrink-0 text-[12px] tabular-nums">
                  {r.sub}
                </span>
              )}
            </div>
            <div
              className="relative mt-1 h-[14px]"
              role="img"
              aria-label={`${r.label}: ${r.text}`}
              title={`${r.label} · ${r.text}${r.sub ? ` · ${r.sub}` : ""}`}
            >
              <div
                className="absolute inset-y-0 left-0 min-w-[3px] rounded-sm"
                style={{ width: `${share}%`, background: seriesColour(0), opacity: 0.85 }}
              />
              <span
                className="absolute top-1/2 -translate-y-1/2 text-[12px] leading-none whitespace-nowrap tabular-nums"
                style={{ left: `calc(${Math.max(share, 0.5)}% + 6px)` }}
              >
                {r.text}
              </span>
            </div>
          </div>
        );
      })}
      {caption && (
        <p className="text-muted-foreground mt-0.5 text-[12px] leading-snug">{caption}</p>
      )}
    </div>
  );
}

/**
 * A row's line at the size of a word: fifty-six pixels, a polyline, nothing
 * else. Scaled to its own range, so it says "which way" and never "how much"
 * — the how much is the bar under it, and two of these are not comparable
 * with each other, which is why there is no axis to invite it.
 */
function MiniLine({ values }: { values: number[] }) {
  const W = 56;
  const H = 14;
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const pts = values
    .map((v, j) => `${((j / (values.length - 1)) * (W - 2) + 1).toFixed(1)},${(H - 1.5 - ((v - min) / span) * (H - 3)).toFixed(1)}`)
    .join(" ");
  return (
    <svg
      aria-hidden
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      className="ml-auto shrink-0 self-center"
      style={{ color: "var(--chart-line-1)" }}
    >
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={1.2} strokeLinejoin="round" strokeLinecap="round" opacity={0.6} />
    </svg>
  );
}

/* ---------------------------------------------------------------- profile */

/**
 * One thing's card: a row of figures, its line, a short list.
 *
 * THE FIGURES ARE SET SMALLER THAN A METRIC TILE'S — twenty pixels against
 * twenty-eight — because there are four of them and they are read across,
 * the way Workdash's property card reads clicks, impressions, CTR and rank
 * in one line before the chart. The line under them is the metric tile's
 * own sparkline, so the shape is the same shape a reader already knows;
 * the list under that is a rows card's list. Nothing here is new to the
 * eye; only the arrangement is.
 *
 * AUTO-FIT COLUMNS rather than a fixed four, because the same card is
 * placed at one, two and four columns of the grid, and four figures across
 * a one-column tile is four figures nobody can read.
 */
export function Profile({
  figures,
  series,
  at,
  unit,
  rows,
  caption,
}: {
  figures: ProfileFigure[];
  series?: number[];
  at?: string[];
  unit?: ChartUnit;
  rows?: [string, string][];
  caption?: string;
}) {
  return (
    <div className="mt-1">
      <div className="grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-x-3 gap-y-2.5">
        {figures.map((f) => (
          <div key={f.label} className="min-w-0">
            <div className="text-muted-foreground text-[11.5px] leading-snug">{f.label}</div>
            <div className="truncate text-[20px] leading-tight tracking-[-0.02em] tabular-nums">{f.value}</div>
            {f.sub && <div className="text-muted-foreground truncate text-[11.5px] leading-snug">{f.sub}</div>}
          </div>
        ))}
      </div>
      {series && series.length > 1 && <Sparkline series={series} at={at} unit={unit} />}
      {rows && rows.length > 0 && (
        <div className="mt-4 flex flex-col gap-1.5">
          {rows.map(([k, v], i) => (
            <div key={i} className="flex items-baseline gap-2 text-[13px]">
              <span className="truncate">{k}</span>
              <span className="text-muted-foreground ml-auto text-[12.5px] whitespace-nowrap tabular-nums">{v}</span>
            </div>
          ))}
        </div>
      )}
      {caption && <p className="text-muted-foreground mt-2 text-[12px] leading-snug">{caption}</p>}
    </div>
  );
}

/* --------------------------------------------------------------- dumbbell */

/**
 * Two magnitudes per row, on one axis, joined.
 *
 * THE CONNECTOR IS THE FINDING. Clicks and impressions for a property are two
 * columns in the table beside this card; here they are two dots and the
 * distance between them, which is the click-through rate drawn rather than
 * printed — a short bar is a property that converts what Google shows it, a
 * long one is a property Google shows and nobody chooses.
 *
 * THE AXIS IS LOGARITHMIC WHEN THE BUILDER SAYS SO, and it says so for
 * exactly the pair above: clicks run forty times smaller than impressions on
 * this portfolio, and on a linear axis every click dot sits on the origin
 * pretending to be zero. Decades are drawn as gridlines so the reader sees
 * that a step is a tenfold, not a doubling. A zero cannot be placed on a log
 * axis, so it is parked at the axis's floor and the row's hover says so.
 *
 * NOT A CHART WITH AN SVG. Rows are HTML like the ranked bars, so the labels
 * are set at the card's type size and the row count can be anything; only
 * the dots and the connector are positioned.
 */
export function Dumbbell({
  rows,
  names,
  log,
  caption,
}: {
  rows: DumbbellRow[];
  names?: [string, string];
  log?: boolean;
  caption?: string;
}) {
  const values = rows.flatMap((r) => [r.a, r.b]).filter((v) => v > 0);
  const top = Math.max(1, ...values);
  /* The floor of a log axis is the decade under the smallest non-zero value,
     so a property with three clicks is a dot with room on its left rather
     than one glued to the edge. */
  const floor = log ? Math.pow(10, Math.floor(Math.log10(Math.max(1, Math.min(...values, top))))) : 0;
  const lo = log ? Math.log10(floor) : 0;
  const hi = log ? Math.log10(top) : top;
  const span = hi - lo || 1;
  const X = (v: number) => {
    if (v <= 0) return 0;
    const t = log ? (Math.log10(Math.max(v, floor)) - lo) / span : v / span;
    return Math.max(0, Math.min(1, t)) * 100;
  };
  const ticks: number[] = [];
  if (log) for (let d = floor; d <= top; d *= 10) ticks.push(d);
  else for (let i = 0; i <= 4; i++) ticks.push((top / 4) * i);

  return (
    <div className="mt-1 flex flex-col gap-2">
      {names && (
        <div className="text-muted-foreground flex gap-3 text-[11.5px]">
          {names.map((n, i) => (
            <span key={n} className="flex items-center gap-1">
              <i className="size-2 rounded-full" style={{ background: seriesColour(i) }} />
              {n}
            </span>
          ))}
        </div>
      )}
      {rows.map((r) => {
        const xa = X(r.a);
        const xb = X(r.b);
        const said = `${r.label} · ${names?.[0] ?? "a"} ${count(r.a)} · ${names?.[1] ?? "b"} ${count(r.b)}${
          r.a <= 0 || r.b <= 0 ? " · a zero is parked at the axis floor" : ""
        }${r.sub ? ` · ${r.sub}` : ""}`;
        return (
          <div key={r.label} className="min-w-0">
            <div className="flex items-baseline gap-2 text-[13px]">
              <span className="truncate">{r.label}</span>
              <span className="text-muted-foreground ml-auto shrink-0 text-[12px] tabular-nums">
                {r.sub ? `${r.sub} · ` : ""}
                {r.text}
              </span>
            </div>
            <div className="relative mt-1 h-[14px]" role="img" aria-label={said} title={said}>
              {/* The decade gridlines, under the row so the eye reads tenfolds. */}
              {ticks.map((t) => (
                <i
                  key={t}
                  className="absolute inset-y-0 w-px"
                  style={{ left: `${X(t)}%`, background: "var(--chart-grid, var(--border))", opacity: 0.6 }}
                />
              ))}
              <i
                className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full"
                style={{
                  left: `${Math.min(xa, xb)}%`,
                  width: `${Math.abs(xb - xa)}%`,
                  background: "var(--foreground)",
                  opacity: 0.22,
                }}
              />
              <i
                className="absolute top-1/2 size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ left: `${xa}%`, background: seriesColour(0) }}
              />
              <i
                className="absolute top-1/2 size-[9px] -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ left: `${xb}%`, background: seriesColour(1) }}
              />
            </div>
          </div>
        );
      })}
      <div className="text-muted-foreground relative h-[14px] text-[10.5px] tabular-nums">
        {ticks.map((t, i) => (
          <span
            key={t}
            className="absolute -translate-x-1/2"
            style={{ left: `${X(t)}%`, transform: i === 0 ? "none" : i === ticks.length - 1 ? "translateX(-100%)" : undefined }}
          >
            {count(t)}
          </span>
        ))}
      </div>
      {caption && (
        <p className="text-muted-foreground mt-0.5 text-[12px] leading-snug">{caption}</p>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- meters */

/**
 * One reading, its track, and the two lines it is being judged against.
 *
 * The fill and the track are ONE hue: a percentage is a part of a whole, so
 * the unfilled remainder is the rest of that whole rather than a neutral
 * gutter, and the row reads as one object going amber instead of a bar sitting
 * in a groove. The hairlines are what turn a number into a position — the eye
 * sees the fill past the second one before it reads the figure.
 *
 * The hover is a native `title` and not the tooltip the rest of this file uses,
 * which is a deliberate step down. Everything a meter knows is already ON the
 * row except the two limits, the row is full-card-width so there is no mark to
 * point at, and a floating panel that repeats the label back at you is worse
 * than the delay on a title.
 */
export function MeterRow({ meter }: { meter: Meter }) {
  const tone = toneOf(meter);
  const color = TONE_COLOR[tone];
  const said = `${meter.label}, ${Math.round(meter.value)}% now${
    meter.note ? ` · ${meter.note}` : ""
  } · watch at ${meter.warn}%, act at ${meter.crit}%`;

  return (
    <div
      className="hover:bg-muted/50 -mx-1 min-w-0 rounded-md px-1 py-0.5 transition-colors"
      title={said}
    >
      <div className="flex items-baseline gap-2 text-[13px]">
        <span className="truncate">{meter.label}</span>
        {tone !== "ok" && (
          <span
            className={cn(
              "shrink-0 text-[11.5px] font-medium",
              tone === "warn" ? "text-warn" : "text-destructive",
            )}
          >
            {tone === "bad" ? "Act now" : "Watch"}
          </span>
        )}
        <span className="text-muted-foreground ml-auto shrink-0 text-[12px] tabular-nums">
          {meter.note}
        </span>
        <span className="shrink-0 text-[13px] tabular-nums">
          {Math.round(meter.value)}%
        </span>
      </div>
      <div
        className="relative mt-1 h-1.5 overflow-hidden rounded-full"
        role="meter"
        aria-valuenow={Math.round(meter.value)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={said}
        style={{ background: `color-mix(in srgb, ${color} 16%, transparent)` }}
      >
        <span
          className="block h-full rounded-full"
          style={{
            width: `${Math.max(0, Math.min(100, meter.value))}%`,
            background: color,
          }}
        />
        {[meter.warn, meter.crit].map((t) => (
          <span
            key={t}
            aria-hidden="true"
            className="bg-foreground/20 absolute inset-y-0 w-px"
            style={{ left: `${t}%` }}
          />
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- proportion */

/**
 * One bar, split into the parts of a whole, with a key under it.
 *
 * THE FORM FOR TWO OR THREE PARTS OF SOMETHING WHOSE SIZE IS ALREADY ON THE
 * CARD — attempts that settled against attempts that failed, the book by
 * state, MRR by plan. A donut would ask the reader to compare arcs for a
 * comparison that is really "which side of this line is bigger", and a pie
 * of two slices is a joke. The whole is the card's own figure, so the bar
 * carries no total of its own: it says how that figure divides.
 *
 * COLOUR IS A JUDGEMENT OR A DISTINCTION, NEVER DECORATION, the rule the
 * whole file keeps. A part with a `tone` is being judged — failed is bad,
 * past due is a warning — and takes the status token; a part without one
 * takes the next series hue, so four plans are four hues and nothing is red
 * unless something is wrong. The key prints the part's own text, because a
 * segment eleven pixels wide cannot hold a word, and the smallest part is
 * the one a reader most needs named.
 *
 * NOTHING TO DIVIDE IS AN EMPTY TRACK, NOT A HIDDEN BAR. A window with no
 * attempts is a fact about the window, and a card that quietly lost its bar
 * would read as a card that never had one.
 */
export function Proportion({ parts, label }: { parts: ProportionPart[]; label?: string }) {
  const total = parts.reduce((n, p) => n + Math.max(p.value, 0), 0);
  const colour = (p: ProportionPart, i: number) => (p.tone ? TONE_COLOR[p.tone] : seriesColour(i));
  const share = (p: ProportionPart) => (total > 0 ? Math.max(p.value, 0) / total : 0);
  return (
    <div className="mt-2.5">
      <div
        className="flex h-[10px] gap-0.5"
        role="img"
        aria-label={`${label ?? "Split"}: ${parts.map((p) => `${p.label} ${pct(share(p), { digits: 0 })}`).join(", ")}`}
      >
        {total > 0 ? (
          parts.map((p, i) => {
            const s = share(p);
            if (s <= 0) return null;
            return (
              <span
                key={p.label}
                className="min-w-[2px] rounded-[2px]"
                style={{ flex: `${s * 100} 1 0`, background: colour(p, i), opacity: 0.9 }}
                title={`${p.label} · ${p.text ?? ""} ${pct(s, { digits: 0 })}`.replace("  ", " ")}
              />
            );
          })
        ) : (
          <span className="bg-border/60 flex-1 rounded-[2px]" title={label ? `${label}: nothing to divide` : "nothing to divide"} />
        )}
      </div>
      <div className="text-muted-foreground mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] leading-snug">
        {parts.map((p, i) => (
          <span key={p.label} className="inline-flex min-w-0 items-center gap-1.5">
            <i aria-hidden="true" className="size-2 shrink-0 rounded-[2px]" style={{ background: colour(p, i), opacity: 0.9 }} />
            <span className="truncate">{p.label}</span>
            <b className="text-foreground shrink-0 font-medium tabular-nums">
              {p.text ?? (total > 0 ? pct(share(p), { digits: 0 }) : "-")}
            </b>
          </span>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- waterfall */

const WF = { t: 24, r: 6, b: 36, l: 6 };
const WF_H = 176;

/**
 * A waterfall: what was added, what was taken away, what is left.
 *
 * THE FORM EXISTS BECAUSE "+$358 NEW, −$5 CHURNED, +$354 NET" IS A
 * SUBTRACTION, and three bars from a common baseline would draw it as three
 * unrelated quantities. Here each step hangs off the end of the one before
 * it and a connector carries the eye across, so the arithmetic is the
 * picture; the `total` step at the end is drawn from the baseline, which is
 * the only bar allowed to be.
 *
 * COLOUR IS THE REINFORCEMENT, NEVER THE MESSAGE. Green-add against red-drop
 * is the one pairing colour-blind readers cannot separate, so every bar
 * carries its signed figure above it and its own word below it: strip the
 * colour and the chart still reads. There is no value axis for the reason
 * the ranked bars have none — the figure is already on the mark.
 *
 * CAPPED AT 420 PIXELS WIDE. Three bars across a four-column card are three
 * very lonely columns; the chart sits at the left of its card and the rows
 * under it take the full width.
 */
export function Waterfall({ steps }: { steps: WaterfallStep[] }) {
  const [host, measured] = useMeasuredWidth<HTMLDivElement>();
  const { tip, show, hide } = useTip();
  const w = Math.min(measured, 420);

  /* Each step starts where the one before it ended; a total starts at zero. */
  const bars = steps.reduce<(WaterfallStep & { from: number; to: number })[]>((acc, s) => {
    const running = acc.length ? acc[acc.length - 1]!.to : 0;
    const from = s.total ? 0 : running;
    const to = s.total ? s.value : running + s.value;
    return [...acc, { ...s, from, to }];
  }, []);
  const top = Math.max(1, ...bars.flatMap((b) => [b.from, b.to]));
  const floor = Math.min(0, ...bars.flatMap((b) => [b.from, b.to]));
  const iw = Math.max(1, w - WF.l - WF.r);
  const ih = WF_H - WF.t - WF.b;
  const Y = (v: number) => WF.t + ih - ((v - floor) / (top - floor)) * ih;
  const slot = iw / Math.max(1, bars.length);
  const bw = Math.min(40, slot * 0.5);
  const cx = (i: number) => WF.l + slot * i + slot / 2;
  const colour = (b: (typeof bars)[number]) =>
    b.total ? (b.value < 0 ? TONE_COLOR.bad : seriesColour(0)) : b.value < 0 ? TONE_COLOR.bad : TONE_COLOR.ok;
  const sign = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "");

  return (
    <div ref={host} className="relative mt-1" style={{ height: WF_H }}>
      {w > 0 && (
        <svg
          width={w}
          height={WF_H}
          viewBox={`0 0 ${w} ${WF_H}`}
          role="img"
          aria-label={steps.map((s) => `${s.label} ${sign(s.value)}${s.text}`).join(", ")}
          className="block overflow-visible"
        >
          <line
            x1={WF.l}
            x2={WF.l + iw}
            y1={Y(0)}
            y2={Y(0)}
            stroke="currentColor"
            strokeWidth={1}
            opacity={0.25}
            shapeRendering="crispEdges"
          />
          {bars.map((b, i) => {
            if (i === bars.length - 1) return null;
            /* The connector leaves at the height this step ENDS on, which is
               where the next one picks the total up. */
            const y = Y(b.to);
            return (
              <line
                key={`c-${b.label}`}
                x1={cx(i) + bw / 2}
                x2={cx(i + 1) - bw / 2}
                y1={y}
                y2={y}
                stroke="currentColor"
                strokeWidth={1}
                strokeDasharray="2 3"
                opacity={0.4}
              />
            );
          })}
          {bars.map((b, i) => {
            const yTop = Y(Math.max(b.from, b.to));
            const yBot = Y(Math.min(b.from, b.to));
            const h = Math.max(2, yBot - yTop);
            const dim = tip !== null && tip.title !== b.label;
            return (
              <g
                key={b.label}
                onPointerEnter={() => show({ x: cx(i), y: yTop, title: b.label, rows: `${sign(b.value)}${b.text}${b.sub ? ` · ${b.sub}` : ""}` })}
                onPointerLeave={hide}
              >
                <rect
                  x={cx(i) - bw / 2}
                  y={yTop}
                  width={bw}
                  height={h}
                  rx={2}
                  fill={colour(b)}
                  opacity={dim ? 0.35 : 0.9}
                  className="transition-opacity duration-150"
                />
                <PlotLabel x={cx(i)} y={yTop - 6} anchor="middle">
                  {`${sign(b.value)}${b.text}`}
                </PlotLabel>
                <text x={cx(i)} y={WF.t + ih + 15} textAnchor="middle" fontSize={11.5} fontWeight={500} fill="var(--foreground)">
                  {b.label}
                </text>
                {b.sub && (
                  <text x={cx(i)} y={WF.t + ih + 29} textAnchor="middle" fontSize={10.5} fill="var(--muted-foreground)">
                    {b.sub}
                  </text>
                )}
                {/* The hit target is the whole column, not the bar. */}
                <rect x={cx(i) - slot / 2} y={WF.t} width={slot} height={ih} fill="transparent" />
              </g>
            );
          })}
        </svg>
      )}
      <ChartTip tip={tip} width={w} />
    </div>
  );
}

/* ------------------------------------------------------------------ table */

/** The figures behind the pictures. Scrolled sideways rather than wrapped —
 *  a six-column row folded onto three lines stops being a row. */
export function Figures({
  headers,
  rows,
  marks,
  tones,
  hosts,
  lines,
}: {
  headers: string[];
  rows: string[][];
  /** A model name per row, for the mark before the first cell. */
  marks?: (string | null)[];
  /** A judgement per row, as a dot before the first cell; null is a row
   *  that is not judged and gets the muted dot, so the column lines up. */
  tones?: (StatusTone | null)[];
  /** A hostname per row, for its venture's favicon before the first cell. */
  hosts?: (string | null)[];
  /** The rest of each row in words. In a card too narrow for the columns it is
   *  drawn under the first cell instead of them. */
  lines?: string[];
}) {
  /* TEN ROWS, THEN A CONTROL. A sixty-model table is a page of its own; the
     first ten are the ones read, and the rest are one press away. */
  const [all, setAll] = useState(false);
  const LIMIT = 10;
  const shown = all ? rows : rows.slice(0, LIMIT);
  return (
    <div className={cn("-mx-1 mt-1 px-1", lines ? "@container" : "overflow-x-auto")}>
      {lines && (
        <ul className="flex flex-col gap-2.5 @lg:hidden">
          {shown.map((r, ri) => (
            <li key={`${r[0]}-${ri}`}>
              <div className="flex items-center gap-1.5 text-[13px] leading-snug">
                {hosts?.[ri] && <HostMark host={hosts[ri]} size={13} fallback />}
                <span className="line-clamp-2 min-w-0 wrap-anywhere">{r[0]}</span>
              </div>
              <div className="text-muted-foreground mt-0.5 text-[12px] leading-snug tabular-nums">{lines[ri]}</div>
            </li>
          ))}
        </ul>
      )}
      <table className={cn("w-full min-w-[420px] border-collapse text-[12.5px]", lines && "hidden @lg:table")}>
        <thead>
          <tr className="text-muted-foreground">
            {headers.map((h, i) => (
              <th
                key={h}
                scope="col"
                className={cn(
                  /* THE SAME GUTTER THE CELLS UNDER IT HAVE. Without `pl-3`
                     two narrow right-aligned headers touch — "Bid strategy"
                     and "Ads" render as one word — while the figures below
                     them are correctly spaced, which reads as a typo in the
                     header rather than as missing padding. */
                  "type-meta pb-1.5 font-normal",
                  i === 0 ? "text-left" : "pl-3 text-right",
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r, ri) => (
            /* KEYED BY POSITION AS WELL AS BY NAME. Two rows may legitimately
               share a first cell — an account with two ad sets called the same
               thing — and a duplicate key drops one of them silently. */
            <tr key={`${r[0]}-${ri}`} className="hover:bg-muted/40 transition-colors">
              {r.map((cell, i) => (
                <td
                  key={i}
                  className={cn(
                    "py-1.5 whitespace-nowrap",
                    i === 0 ? "pr-3 text-left" : "pl-3 text-right tabular-nums",
                    /* A checklist cell reads by colour as well as by glyph. */
                    i > 0 && cell === "✓" && "text-ok font-medium",
                    i > 0 && cell === "✗" && "text-destructive font-medium",
                    i > 0 && cell === "p=none" && "text-warn",
                  )}
                >
                  {i === 0 && hosts?.[ri] ? (
                    <span className="inline-flex items-center gap-1.5">
                      <HostMark host={hosts[ri]} size={13} fallback />
                      {cell}
                    </span>
                  ) : i === 0 && marks?.[ri] ? (
                    <span className="inline-flex items-center gap-1.5">
                      <ModelMark name={marks[ri]!} size={13} />
                      {cell}
                    </span>
                  ) : i === 0 && tones ? (
                    <span className="inline-flex items-center gap-1.5">
                      <i
                        aria-hidden="true"
                        className="size-1.5 shrink-0 rounded-full"
                        style={{ background: tones[ri] ? TONE_COLOR[tones[ri]!] : "var(--border)" }}
                      />
                      {cell}
                    </span>
                  ) : (
                    cell
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > LIMIT && (
        <button
          type="button"
          onClick={() => setAll((v) => !v)}
          aria-expanded={all}
          className="text-muted-foreground hover:text-foreground mt-2 text-[12.5px] underline-offset-2 hover:underline"
        >
          {all ? "View less" : `View all ${rows.length}`}
        </button>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- runway */

/**
 * Deadlines on one axis, soonest first.
 *
 * WHY A LENGTH AND NOT A LIST OF DATES. "5 Dec" and "3 Feb" are two facts a
 * reader has to convert into a distance before either means anything; drawn as
 * lengths against the same axis, the fortnight and the two years are the shape
 * of the thing rather than arithmetic. The two rules are the lines every dot is
 * being judged against, and they are labelled — an unlabelled rule on a time
 * axis reads as a gridline.
 *
 * STILL BUILT IN HTML, NOW THAT IT HAS A HOVER. An SVG version of this exists
 * elsewhere because it draws its labels inside the plot, where a long name has no
 * ellipsis and no way to be truncated; here every length is a percentage of the
 * track, so the chart is responsive at any card width with no measurement and
 * the names truncate the way the rest of the card's type does. The only pixels
 * anything here needs are the tooltip's: how wide the card is, so it can stay
 * inside it, and where the hovered row's dot landed — which it reads off that
 * row's own track when the pointer arrives rather than by repeating the flex
 * arithmetic that placed it.
 *
 * THE HOVER IS THE POINT OF THE ROW, NOT A DECORATION. A row is a name, a
 * length and a countdown; the date it is counting to, who holds the name and
 * whether it renews itself were in a `title` attribute, which is to say they
 * were in a tooltip nobody waits for. They are the three facts that decide
 * whether "18d" is fine or an emergency.
 *
 * PAST THE CAP A ROW SITS AT THE END AND SAYS SO. A name bought until 2028
 * pushes a raw axis past six hundred days and collapses the fortnight and the
 * month — the two windows the chart exists to show — onto the origin.
 *
 * A DATE THAT HAS PASSED IS DRAWN AT ZERO, in the crit colour, with the word
 * rather than a minus sign: "-2d" skims as "2 days" and it is the opposite.
 */
export function Runway({
  rows,
  thresholds,
  cap,
  caption,
}: {
  rows: RunwayRow[];
  thresholds: { warn: number; crit: number };
  cap: number;
  /** What is NOT drawn, when the list was trimmed to fit. */
  caption?: string;
}) {
  const [host, w] = useMeasuredWidth<HTMLDivElement>();
  const { tip, show, hide } = useTip();
  const [hot, setHot] = useState<string | null>(null);

  // Never below the warn line — a list where everything renews next week must
  // still show the week as a distance rather than as the whole axis.
  const furthest = Math.min(
    Math.max(thresholds.warn * 1.5, ...rows.map((r) => r.days)),
    cap,
  );
  const top = niceCeiling(furthest);
  const pos = (d: number) => (Math.max(0, Math.min(d, top)) / top) * 100;
  const toneOfDays = (d: number): StatusTone =>
    d <= thresholds.crit ? "bad" : d <= thresholds.warn ? "warn" : "ok";

  /**
   * The countdown as a phrase. Written once and used by both the tooltip and
   * the read-aloud label, so the two can never drift apart — and past the
   * deadline it says the WORD rather than a negative number, because "-2 days
   * left" is a sentence nobody parses on the way past.
   */
  const countdown = (r: RunwayRow) =>
    r.days < 0
      ? `lapsed ${Math.abs(r.days)} day${r.days === -1 ? "" : "s"} ago`
      : r.days === 0
        ? "expires today"
        : `${r.days} day${r.days === 1 ? "" : "s"} left`;

  const said = (r: RunwayRow) =>
    [countdown(r), r.at ? `expires ${dateLong(r.at)}` : null, r.sub]
      .filter(Boolean)
      .join(" · ");

  return (
    <div ref={host} className="relative mt-1">
      <div className="flex flex-col gap-1" role="list">
        {rows.map((r) => {
          const tone = toneOfDays(r.days);
          const color = TONE_COLOR[tone];
          const x = pos(r.days);
          return (
            <div
              key={r.label}
              role="listitem"
              aria-label={`${r.label}, ${said(r)}`}
              className={cn(
                "-mx-1 flex items-center gap-2 rounded-md px-1 py-0.5 text-[12.5px] transition-colors",
                hot === r.label && "bg-muted/60",
              )}
              onPointerEnter={(e) => {
                const hostBox = host.current?.getBoundingClientRect();
                // The track rather than the row: the tooltip points at the DOT,
                // which is the mark carrying the reading, and the dot's pixel
                // position is a percentage of a box only the DOM knows the
                // width of. Reading it here rather than duplicating the row's
                // flex arithmetic means the two cannot disagree.
                const track = e.currentTarget.querySelector<HTMLElement>(
                  "[data-runway-track]",
                );
                if (!hostBox || !track) return;
                const box = track.getBoundingClientRect();
                setHot(r.label);
                const y = box.top - hostBox.top + box.height / 2;
                show({
                  x: box.left - hostBox.left + (box.width * x) / 100,
                  y,
                  // The top two rows flip under the dot: a tooltip above them
                  // clears the top of the card and lands in the gutter between
                  // widgets. Lower down it goes over the rows above, which the
                  // hovered row's own highlight keeps unambiguous.
                  below: y < 34,
                  title: r.label,
                  rows: (
                    <>
                      <div>
                        <b className="text-background font-medium tabular-nums">
                          {countdown(r)}
                        </b>
                        {/* The date the countdown is TO. It is the fact the
                            row cannot show and the one you need before you can
                            do anything about it. */}
                        {r.at ? ` · ${dateLong(r.at)}` : ""}
                      </div>
                      {r.sub && <div>{r.sub}</div>}
                    </>
                  ),
                });
              }}
              onPointerLeave={() => {
                setHot(null);
                hide();
              }}
            >
              <span className="w-[34%] max-w-[168px] shrink-0 truncate">
                {r.label}
              </span>

              <div data-runway-track className="relative h-3.5 min-w-0 flex-1">
                {/* The two lines every dot is judged against. */}
                {[thresholds.crit, thresholds.warn].map((t) => (
                  <span
                    key={t}
                    aria-hidden="true"
                    className="absolute inset-y-0 w-px"
                    style={{
                      left: `${pos(t)}%`,
                      background: `color-mix(in srgb, ${TONE_COLOR[t === thresholds.crit ? "bad" : "warn"]} 55%, transparent)`,
                    }}
                  />
                ))}
                {/* The time left, as a length. */}
                <span
                  className="absolute top-1/2 h-px -translate-y-1/2"
                  style={{
                    left: 0,
                    width: `${x}%`,
                    background: color,
                    opacity: hot === r.label ? 0.75 : 0.4,
                  }}
                />
                <span
                  className="absolute top-1/2 block -translate-x-1/2 -translate-y-1/2 rounded-full transition-[width,height]"
                  style={{
                    left: `${x}%`,
                    background: color,
                    // The card-coloured ring is the spacer that keeps the dot
                    // legible where it lands on its own bar. It grows on hover
                    // rather than changing colour, because the colour is the
                    // reading and must not move for a pointer.
                    boxShadow: "0 0 0 2px var(--card)",
                    width: hot === r.label ? 9 : 7,
                    height: hot === r.label ? 9 : 7,
                  }}
                />
              </div>

              <span className="text-muted-foreground w-[52px] shrink-0 text-right tabular-nums">
                {r.days < 0
                  ? "lapsed"
                  : r.days > top
                    ? `${top}+d`
                    : `${r.days}d`}
              </span>
            </div>
          );
        })}
      </div>

      {/* The axis, said once under the rows it applies to. */}
      <div className="text-muted-foreground mt-1.5 flex items-center gap-3 text-[11.5px] tabular-nums">
        <span>today</span>
        <span className="flex items-center gap-1">
          <i
            className="size-1.5 rounded-full"
            style={{ background: TONE_COLOR.bad }}
          />
          {thresholds.crit}d
        </span>
        <span className="flex items-center gap-1">
          <i
            className="size-1.5 rounded-full"
            style={{ background: TONE_COLOR.warn }}
          />
          {thresholds.warn}d
        </span>
        <span className="ml-auto">{top}d</span>
      </div>

      {caption && (
        <p className="text-muted-foreground mt-1.5 text-[12px] leading-snug">
          {caption}
        </p>
      )}

      <ChartTip tip={tip} width={w} />
    </div>
  );
}

/**
 * The next round number at or above n. An axis that ends at 322 is an axis
 * nobody can read a position off.
 *
 * The step list is finer than the usual 1/2/5 because this axis is in DAYS and
 * a coarse one wastes the plot: 322 rounded up the coarse way is 500, which
 * spends a third of the width on time no row occupies.
 */
function niceCeiling(n: number): number {
  if (n <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(n));
  for (const step of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) {
    const candidate = step * power;
    if (candidate >= n) return Math.round(candidate);
  }
  return Math.round(10 * power);
}

/* -------------------------------------------------------------------- feed */

/**
 * THE POSTS THEMSELVES — the one form on this board that draws content.
 *
 * Every other kind here turns work into a magnitude. That is the right move
 * for money and for traffic and the wrong one for publishing: "43 views"
 * cannot answer "what should I make more of", and the answer to that question
 * is the post. So a feed row is the picture, the words, the date, the figures
 * and — the reason the kind exists at all — the LINK. A board that shows a
 * post and cannot open it is a screenshot of a social network.
 *
 * THE PICTURE SITS IN A FIXED BOX AND MAY VANISH WITHOUT MOVING ANYTHING.
 * Meta signs its CDN addresses with an expiry a few days out, so a stale
 * document serves 403s; a broken-image frame would read as "this post lost
 * its picture", which is a claim about the post rather than about the fetch.
 * The box keeps its width whether or not the image loads, so a card does not
 * reflow row by row as pictures resolve — see `FeedImage`.
 *
 * THE TEXT IS CLAMPED HERE AND NOT TRUNCATED BY THE BUILDER. Three lines is
 * what a two-column card holds; the whole sentence stays in the DOM, so a
 * hover, a copy and a find-in-page all still get it. `whitespace-pre-line`
 * because the author's own line breaks are most of the shape of a post.
 *
 * NOTHING THIRD-PARTY IS EMBEDDED. No oEmbed iframe, no platform script: a
 * dashboard that loads Meta's JavaScript to draw a thumbnail has handed the
 * page to Meta.
 */
export function Feed({ items, caption }: { items: FeedItem[]; caption?: string }) {
  return (
    <div className="mt-1 flex flex-col">
      {items.map((item, i) => (
        <article
          key={`${item.href ?? item.title}-${item.at}-${i}`}
          className="flex gap-3 py-3 first:pt-0 last:pb-0"
        >
          {item.image && <FeedImage src={item.image} alt={`Picture on ${item.title}'s post`} href={item.href} />}
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline gap-2 text-[12.5px]">
              {item.tone && (
                <i
                  aria-hidden
                  className={cn(
                    "size-1.5 shrink-0 translate-y-[-1px] rounded-full",
                    item.tone === "ok" && "bg-ok",
                    item.tone === "warn" && "bg-warn",
                    item.tone === "bad" && "bg-destructive",
                  )}
                />
              )}
              <span className="min-w-0 font-medium">{item.title}</span>
              <span className="text-muted-foreground ml-auto shrink-0 text-[11.5px] tabular-nums">
                {item.at}
              </span>
            </div>
            <p className="mt-1 line-clamp-3 text-[12.5px] leading-snug whitespace-pre-line">
              {item.text ?? (
                <span className="text-muted-foreground italic">no text on this post</span>
              )}
            </p>
            {(item.meta?.length || item.href) && (
              <div className="text-muted-foreground mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-[11.5px]">
                {item.meta?.map(([label, value]) => (
                  <span key={label}>
                    <span className="text-foreground tabular-nums">{value}</span> {label}
                  </span>
                ))}
                {item.href && (
                  <a
                    className="hover:text-foreground ml-auto shrink-0"
                    href={item.href}
                    target="_blank"
                    rel="noreferrer"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    open ↗
                  </a>
                )}
              </div>
            )}
          </div>
        </article>
      ))}
      {caption && <p className="text-muted-foreground mt-2 text-[12px] leading-snug">{caption}</p>}
    </div>
  );
}

/**
 * PICTURES WITH ONE FIGURE EACH — the `gallery` kind.
 *
 * A grid of thumbnails, the ranking figure set large on a dark scrim at the
 * foot of each, the name under it. For "which video did best" a cover you
 * recognise beats a caption you have to read. The grid reflows by width, so
 * a two-column card shows four across and a full-width one eight.
 */
export function Gallery({
  items,
  shape = "portrait",
  caption,
}: {
  items: GalleryItem[];
  shape?: "portrait" | "square";
  caption?: string;
}) {
  return (
    <div className="mt-1">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2.5">
        {items.map((item, i) => (
          <GalleryTile key={`${item.href ?? item.title}-${i}`} item={item} shape={shape} />
        ))}
      </div>
      {caption && <p className="text-muted-foreground mt-2 text-[12px] leading-snug">{caption}</p>}
    </div>
  );
}

function GalleryTile({ item, shape }: { item: GalleryItem; shape: "portrait" | "square" }) {
  const [broken, setBroken] = useState(false);
  const body = (
    <>
      <div
        className={cn(
          "bg-muted relative overflow-hidden rounded-[10px]",
          shape === "portrait" ? "aspect-[3/4]" : "aspect-square",
        )}
      >
        {item.image && !broken && (
          <img
            src={item.image}
            alt={item.title}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setBroken(true)}
            className="absolute inset-0 size-full object-cover"
          />
        )}
        {item.badge && (
          <span className="absolute top-1.5 left-1.5 rounded-full bg-black/65 px-1.5 py-px text-[10.5px] font-medium text-white">
            {item.badge}
          </span>
        )}
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-2 pt-6 pb-1.5 text-white">
          <div className="text-[19px] leading-none font-semibold tracking-[-0.02em] tabular-nums">{item.value}</div>
          {item.unit && <div className="mt-0.5 text-[10.5px] leading-none opacity-85">{item.unit}</div>}
        </div>
      </div>
      <div className="mt-1 truncate text-[12px] leading-tight font-medium">{item.title}</div>
      {item.sub && <div className="text-muted-foreground truncate text-[11px] leading-tight">{item.sub}</div>}
    </>
  );
  return item.href ? (
    <a
      href={item.href}
      target="_blank"
      rel="noreferrer"
      className="block min-w-0 hover:opacity-90"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {body}
    </a>
  ) : (
    <div className="min-w-0">{body}</div>
  );
}

/**
 * A post's picture, in a box that does not move when it fails.
 *
 * The frame is hidden rather than replaced on error, because the alternative
 * — a broken-image glyph, or an alt string in a border — states that the post
 * has no picture, and what actually happened is that a signed URL expired.
 * The reserved width goes with it: a row with no picture is a row of text,
 * which is what a post with no picture looks like anyway.
 */
function FeedImage({ src, alt, href }: { src: string; alt: string; href?: string | null }) {
  const [broken, setBroken] = useState(false);
  if (broken) return null;
  const img = (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      onError={() => setBroken(true)}
      className="size-14 rounded-[10px] object-cover"
    />
  );
  return (
    <div className="size-14 shrink-0">
      {href ? (
        <a href={href} target="_blank" rel="noreferrer" onPointerDown={(e) => e.stopPropagation()}>
          {img}
        </a>
      ) : (
        img
      )}
    </div>
  );
}
