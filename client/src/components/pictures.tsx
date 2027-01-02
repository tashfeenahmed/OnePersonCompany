import { useId, useState, type ReactNode } from "react";
import { Bot, Laptop, Link2, Monitor, MousePointer2, Smartphone, Tablet, type LucideIcon } from "lucide-react";
import { HostMark } from "@/components/HostMark";
import { BRAND_ICONS } from "@/data/brandIcons";
import type { CrowdGroup, GradeRow, PictureTone, StoryBar, StoryLevel, StoryRow, SwingRow, TrendTile, VersusRow, WaffleItem } from "@/data/pictures";
import { readableColour } from "@/lib/readableColour";
import { cn } from "@/lib/utils";
import { ChartTip, useMeasuredWidth, useTip } from "./charts";

/**
 * PICTURES THAT ANSWER ONE QUESTION EACH, for the growth boards.
 *
 * Green and orange rather than green and red: the two are told apart by more
 * eyes, and an arrow always says the same thing again.
 */
const COLOUR: Record<PictureTone, string> = {
  good: "var(--chart-line-1)", bad: "var(--chart-line-4)", sale: "var(--chart-line-2)",
  flat: "var(--chart-4)", wait: "var(--chart-5)",
};
const ARROW: Partial<Record<PictureTone, string>> = { good: "▲", bad: "▼" };
const tint = (tone: PictureTone, strong = false) => tone === "flat" || tone === "wait"
  ? `color-mix(in oklab, var(--foreground) ${(tone === "flat" ? 13 : 6) + (strong ? 8 : 0)}%, var(--card))`
  : `color-mix(in oklab, ${COLOUR[tone]} ${strong ? 52 : 28}%, var(--card))`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const dayName = (d: string) => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]}`;

function Caption({ children }: { children?: ReactNode }) {
  return children ? <p className="text-muted-foreground mt-4 text-[12px] leading-snug">{children}</p> : null;
}
function More({ all, count, set }: { all: boolean; count: number; set: (v: boolean) => void }) {
  return (
    <button type="button" aria-expanded={all} onClick={() => set(!all)} className="text-muted-foreground hover:text-foreground mt-4 text-[12.5px] underline-offset-2 hover:underline">
      {all ? "Show fewer" : `Show all ${count}`}
    </button>
  );
}

/* ------------------------------------------------------------------ story */

const GUTTER = 58;
const PLOT = 92;
/** Near enough for 11px text: what decides whether a word fits in its bar. */
const wide = (s: string) => s.length * 5.8 + 8;

/**
 * WHAT CHANGED AND WHAT HAPPENED NEXT, one section for each business.
 *
 * The graph and the row under it share one scale of dates, so a change sits
 * exactly under the days it touched. One change is always picked: its week
 * before is drawn dark, its week after in colour, each with its average, and
 * the sentence above says the same in words. Hover, focus or tap picks another.
 */
export function Story({ rows, caption }: { rows: StoryRow[]; caption?: string }) {
  const [host, width] = useMeasuredWidth<HTMLDivElement>();
  const [all, setAll] = useState(false);
  const LIMIT = 6;
  const judged = rows.some((r) => r.lanes.some((l) => l.bars.some((b) => b.before)));
  return (
    <div ref={host} className="mt-2">
      {judged && (
        <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1.5 text-[12px]">
          {([["good", "Helped"], ["bad", "Hurt"], ["flat", "No clear change"], ["wait", "Nothing to compare yet"]] as const).map(([tone, label]) => (
            <span key={tone} className="inline-flex items-center gap-1.5">
              <i aria-hidden className="text-foreground grid h-3.5 min-w-5 place-items-center rounded-[4px] text-[8px] not-italic" style={{ background: tint(tone, true) }}>{ARROW[tone]}</i>
              {label}
            </span>
          ))}
        </div>
      )}
      <div className={cn("flex flex-col gap-10", judged ? "mt-6" : "mt-1")}>
        {width > 0 && (all ? rows : rows.slice(0, LIMIT)).map((r) => <Section key={r.name} row={r} width={width} single={rows.length === 1} />)}
      </div>
      {rows.length > LIMIT && <More all={all} count={rows.length} set={setAll} />}
      <Caption>{caption}</Caption>
    </div>
  );
}

function Section({ row, width, single }: { row: StoryRow; width: number; single: boolean }) {
  const { tip, show, hide } = useTip();
  const bars = row.lanes.flatMap((l, k) => l.bars.map((b) => ({ ...b, key: `${k}|${b.from}` }))).sort((a, b) => a.from.localeCompare(b.from));
  const [chosen, choose] = useState<string | null>(null);
  const picked = bars.find((b) => b.key === chosen)
    /* To begin with, the newest clear change: of a price first, because that
       is one decision and a week of updates is many. */
    ?? row.lanes.map((_, k) => bars.findLast((b) => b.key.startsWith(`${k}|`) && (b.tone === "good" || b.tone === "bad"))).find((b) => b)
    ?? bars.findLast((b) => b.before) ?? null;

  const step = (width - GUTTER) / Math.max(1, row.days.length);
  const at = new Map(row.days.map((d, i) => [d.day, i]));
  const x = (day: string) => GUTTER + (at.get(day) ?? 0) * step;
  const end = (day: string) => GUTTER + ((at.get(day) ?? 0) + 1) * step;
  const levels = [picked?.before, picked?.after, ...(row.levels ?? [])].filter((l): l is StoryLevel => !!l);
  const peak = row.days.reduce((a, b) => ((b.value ?? 0) > (a.value ?? 0) ? b : a), row.days[0]!);
  const top = Math.max(peak?.value ?? 0, ...levels.map((l) => l.value)) || 1;
  const y = (v: number) => PLOT - (v / top) * (PLOT - 4);
  const gap = step > 7 ? 2 : step > 3.5 ? 1 : 0.5;
  const within = (d: string, l?: StoryLevel) => !!l && d >= l.from && d <= l.to;
  const ticks = row.days.filter((d) => d.day.endsWith("-01") || (width > 620 && d.day.endsWith("-15")));

  return (
    <section aria-label={row.name} className="relative min-w-0">
      {!single && (
        <header className="flex items-center gap-2.5">
          <HostMark host={row.host ?? row.name} size={24} fallback />
          <h3 className="type-section min-w-0 truncate">{row.name}</h3>
          <span className="text-muted-foreground ml-auto shrink-0 text-[12px]">{row.measure}</span>
        </header>
      )}
      <p aria-live="polite" className={cn("min-h-[38px] text-[13px] leading-[19px] sm:min-h-[19px]", !single && "mt-1.5")}>
        {picked ? (
          <>
            <b className="font-medium">{picked.title}</b> <span className="text-muted-foreground">{picked.note}</span>{" "}
            {ARROW[picked.tone] && <span aria-hidden style={{ color: COLOUR[picked.tone] }}>{ARROW[picked.tone]} </span>}
            <b className="font-medium">{picked.verdict}</b>
          </>
        ) : (
          <span className="text-muted-foreground">{row.note}</span>
        )}
      </p>

      <svg width={width} height={PLOT + 2} className="mt-2 block" role="img" aria-label={`${row.name}, ${row.measure.toLowerCase()}: highest ${peak?.text ?? "-"} on ${peak ? dayName(peak.day) : "-"}`} onPointerLeave={hide}>
        <text x={0} y={11} fontSize={11} fill="var(--muted-foreground)">{peak?.text}</text>
        <text x={0} y={PLOT} fontSize={11} fill="var(--muted-foreground)">0</text>
        {row.days.map((d, i) => {
          if (d.value === null) return null;
          const h = Math.max(d.value > 0 ? 1.5 : 0, PLOT - y(d.value));
          const fill = d.tone ? COLOUR[d.tone] : within(d.day, picked?.after) ? picked!.tone === "good" || picked!.tone === "bad" ? COLOUR[picked!.tone] : "var(--chart-3)" : within(d.day, picked?.before) ? "var(--chart-2)" : "var(--chart-4)";
          return <rect key={d.day} x={GUTTER + i * step} y={PLOT - h} width={Math.max(1, step - gap)} height={h} rx={Math.min(2, step / 4)} fill={fill} opacity={d.tone || !picked?.before || within(d.day, picked.before) || within(d.day, picked.after) ? 0.9 : 0.55} />;
        })}
        {picked?.before && <line x1={x(picked.from) - gap / 2} x2={x(picked.from) - gap / 2} y1={0} y2={PLOT + 2} stroke="var(--foreground)" strokeWidth={1} opacity={0.5} />}
        {levels.map((l, i) => {
          const a = x(l.from);
          const b = end(l.to) - gap;
          /* The week before is written from its right edge and the week after
             from its left, so the two figures stand either side of the change. */
          const left = picked?.before === l;
          const tx = left ? b - 3 : Math.min(a + 3, width - wide(l.text) + 8);
          const ty = Math.max(11, y(l.value) - 6);
          return (
            <g key={i}>
              <line x1={a} x2={b} y1={y(l.value)} y2={y(l.value)} stroke="var(--card)" strokeWidth={5} />
              <line x1={a} x2={b} y1={y(l.value)} y2={y(l.value)} stroke="var(--foreground)" strokeWidth={2} />
              <text x={tx} y={ty} textAnchor={left ? "end" : "start"} fontSize={12.5} fontWeight={600} fill="var(--foreground)" stroke="var(--card)" strokeWidth={4} paintOrder="stroke">{l.text}</text>
            </g>
          );
        })}
        {row.days.map((d, i) => (
          <rect key={d.day} x={GUTTER + i * step} y={0} width={step} height={PLOT} fill="transparent"
            onPointerEnter={() => show({ x: GUTTER + (i + 0.5) * step, y: d.value === null ? PLOT : y(d.value) + (single ? 24 : 54), title: `${dayName(d.day)} · ${d.text}${d.more ?? ""}`, rows: null })} />
        ))}
      </svg>

      {row.lanes.map((lane, k) => (
        <div key={lane.label} className="relative mt-1.5 h-6">
          <span className="text-muted-foreground absolute top-1/2 left-0 -translate-y-1/2 text-[11px]">{lane.label}</span>
          {lane.bars.map((b) => {
            const w = Math.max(3, end(b.to) - x(b.from) - Math.min(2, gap + 1));
            const on = picked?.key === `${k}|${b.from}`;
            return (
              <button
                key={b.from} type="button" aria-pressed={on} aria-label={`${b.title} ${b.note} ${b.verdict}`}
                onPointerEnter={() => choose(`${k}|${b.from}`)} onFocus={() => choose(`${k}|${b.from}`)} onClick={() => choose(`${k}|${b.from}`)}
                className="absolute inset-y-0 overflow-visible rounded-[5px] text-center text-[11px] leading-6 whitespace-nowrap transition-colors"
                style={{ left: x(b.from), width: w, background: tint(b.tone, on) }}
              >
                {says(b, w)}
              </button>
            );
          })}
        </div>
      ))}
      <div aria-hidden className="text-muted-foreground relative mt-1 h-4 text-[11px]">
        {ticks.map((d) => <span key={d.day} className="absolute whitespace-nowrap" style={{ left: Math.min(x(d.day), width - 38) }}>{dayName(d.day)}</span>)}
      </div>
      <ChartTip tip={tip} width={width} />
    </section>
  );
}
/** The most of a bar's words that fit inside it, and never a cut one. */
function says(b: StoryBar, w: number): string {
  const arrow = ARROW[b.tone];
  const first = b.label.split(" ")[0]!;
  const tries = !arrow || !b.move ? [b.label, first]
    : [`${b.label} ${arrow} ${b.move}`, `${first} ${arrow} ${b.move}`, ...(b.minor ? [] : [`${first} ${arrow}`]), `${arrow} ${b.move}`, arrow];
  return tries.find((t) => (t.length === 1 ? 11 : wide(t)) <= w) ?? "";
}

/* ------------------------------------------------------------------ swing */

/** Doubling and halving are the same distance from the middle, so a fall is
 *  not drawn smaller than the rise that would undo it. Four times is the edge. */
const swung = (times: number) => Math.max(-1, Math.min(1, Math.log2(Math.max(times, 0.01)) / 2));

export function Swing({ rows, caption }: { rows: SwingRow[]; caption?: string }) {
  const marks = [["Quarter", -1], ["Half", -0.5], ["Same", 0], ["Double", 0.5], ["4 times", 1]] as const;
  return (
    /* How far the longest bar goes, leaving room for the figure at its tip. */
    <div className="mt-3 [--reach:28%] sm:[--reach:36%]">
      <ul className="flex flex-col gap-3 sm:gap-2">
        {rows.map((r, i) => {
          const s = swung(r.times);
          const tone = s >= 0 ? "good" : "bad";
          return (
            <li key={`${r.name}${r.label}${i}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,13rem)]">
              <span className="flex min-w-0 items-center gap-2 text-[13px]">
                <HostMark host={r.host ?? r.name} size={18} fallback />
                <span className="truncate font-medium">{r.name}</span>
                <span className="text-muted-foreground shrink-0">{r.label}</span>
              </span>
              <span className="relative order-3 col-span-2 h-5 sm:order-none sm:col-span-1" role="img" aria-label={`${r.name} ${r.label}: ${r.text}. ${r.note}`}>
                {/* The outer eighths are kept for the figure at the bar's tip. */}
                <i aria-hidden className="bg-foreground/30 absolute inset-y-[-4px] left-1/2 w-px" />
                <i aria-hidden className="absolute inset-y-[3px] rounded-[3px]" style={{ background: COLOUR[tone], width: `calc(var(--reach) * ${Math.max(0.02, Math.abs(s))})`, ...(s >= 0 ? { left: "calc(50% + 1px)" } : { right: "calc(50% + 1px)" }) }} />
                <span className="absolute top-1/2 -translate-y-1/2 text-[12px] font-medium whitespace-nowrap tabular-nums" style={{ [s >= 0 ? "left" : "right"]: `calc(50% + var(--reach) * ${Math.abs(s)} + 8px)` }}>
                  {ARROW[tone]} {r.text}
                </span>
              </span>
              <span className="text-muted-foreground text-right text-[12px] tabular-nums sm:text-left">{r.note}</span>
            </li>
          );
        })}
      </ul>
      <div aria-hidden className="mt-2 grid gap-x-4 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_minmax(0,13rem)]">
        <span className="text-muted-foreground relative h-4 text-[11px] sm:col-start-2">
          {marks.map(([label, at]) => <span key={label} className="absolute -translate-x-1/2 whitespace-nowrap" style={{ left: `calc(50% + var(--reach) * ${at})` }}>{label}</span>)}
        </span>
      </div>
      <Caption>{caption}</Caption>
    </div>
  );
}

/* ------------------------------------------------------------------- dots */

const DOT: Record<CrowdGroup["tone"], string> = { grey: "var(--chart-5)", dark: "var(--chart-3)", lost: "var(--chart-line-4)", won: "var(--chart-line-1)" };
/** Dots as one path for each colour: a thousand elements would be a thousand
 *  things for the page to lay out. Filled column by column, left to right. */
function Dots({ groups, rows, size, label }: { groups: { n: number; colour: string }[]; rows: number; size: number; label: string }) {
  const total = groups.reduce((n, g) => n + g.n, 0);
  const cols = Math.ceil(total / rows);
  const r = 4.1;
  const path = (from: number, n: number) => Array.from({ length: n }, (_, k) => {
    const i = from + k;
    return `M${Math.floor(i / rows) * 10 + 5 - r},${(i % rows) * 10 + 5}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
  }).join("");
  const starts = groups.map((_, i) => groups.slice(0, i).reduce((n, g) => n + g.n, 0));
  return (
    <svg viewBox={`0 0 ${cols * 10} ${rows * 10}`} role="img" aria-label={label} className="block h-auto w-full" style={{ maxWidth: size }}>
      {groups.map((g, i) => <path key={i} d={path(starts[i]!, g.n)} fill={g.colour} />)}
    </svg>
  );
}

/** A THOUSAND VISITORS, each a dot, coloured by how far they came. */
export function Crowd({ groups, caption }: { groups: CrowdGroup[]; caption?: string }) {
  const [host, width] = useMeasuredWidth<HTMLDivElement>();
  return (
    <div className="mt-3">
      <div className="grid items-center gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div ref={host}>
          <Dots groups={groups.map((g) => ({ n: g.n, colour: DOT[g.tone] }))} rows={width > 560 ? 20 : 25} size={900} label={groups.map((g) => `${g.n} ${g.label.toLowerCase()}`).join(", ")} />
        </div>
        <ul className="flex flex-col gap-3.5">
          {groups.map((g) => (
            <li key={g.label} className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-baseline gap-x-3">
              <span className="type-figure-sm text-right">{g.n}</span>
              <span className="min-w-0">
                <span className="flex items-center gap-2 text-[13px] font-medium">
                  <i aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: DOT[g.tone] }} />
                  {g.label}
                </span>
                <span className="text-muted-foreground block text-[12px] tabular-nums">{g.text}{g.note && <b className="text-foreground font-medium"> {g.note}</b>}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <Caption>{caption}</Caption>
    </div>
  );
}

const DEVICE: Record<NonNullable<WaffleItem["icon"]>, LucideIcon> = { phone: Smartphone, tablet: Tablet, laptop: Laptop, desktop: Monitor };
/** A hundred dots for each name: how many of them did it. */
export function Waffle({ items, caption }: { items: WaffleItem[]; caption?: string }) {
  return (
    <div className="mt-3">
      <ul className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]">
        {items.map((w) => {
          const Icon = w.icon && DEVICE[w.icon];
          return (
            <li key={w.label} className="min-w-0">
              <span className="mb-2 flex items-center gap-1.5 text-[13px] font-medium">{Icon && <Icon aria-hidden className="size-4" />}{w.label}</span>
              <Dots groups={[{ n: w.hit, colour: DOT.won }, { n: 100 - w.hit, colour: DOT.grey }]} rows={10} size={132} label={`${w.label}: ${w.hit} of 100`} />
              <span className="type-figure-sm mt-2 block">{w.value}</span>
              <span className="text-muted-foreground block text-[12px] leading-snug tabular-nums">{w.note}</span>
            </li>
          );
        })}
      </ul>
      <Caption>{caption}</Caption>
    </div>
  );
}

/* ----------------------------------------------------------------- versus */

const GLYPH: Record<string, LucideIcon> = { direct: MousePointer2, link: Link2, chat: Bot };
function Mark({ icon }: { icon: string }) {
  const Glyph = GLYPH[icon];
  const brand = BRAND_ICONS[icon];
  if (Glyph) return <Glyph aria-hidden className="text-muted-foreground size-3.5 shrink-0" />;
  return brand ? <svg aria-hidden viewBox="0 0 24 24" className="size-3.5 shrink-0" fill={readableColour(brand.hex)} dangerouslySetInnerHTML={{ __html: brand.svg }} /> : null;
}

/** LOOKERS AGAINST BUYERS, back to back from the name in the middle: a long
 *  left and a short right is a crowd that does not pay. */
export function Versus({ rows, names, caption }: { rows: VersusRow[]; names: [string, string]; caption?: string }) {
  const top = Math.max(0.01, ...rows.flatMap((r) => [r.a, r.b]));
  const COLS = "grid grid-cols-[minmax(0,1fr)_8.25rem_minmax(0,1fr)] items-center gap-x-2";
  const side = (share: number, text: string, left: boolean) => (
    <span className="relative block h-[18px]">
      <i className="absolute inset-y-0 min-w-[2px] rounded-[3px]" style={{ width: `${(share / top) * 76}%`, background: left ? "var(--chart-4)" : COLOUR.good, [left ? "right" : "left"]: 0 }} />
      <span className="absolute top-1/2 -translate-y-1/2 text-[12px] tabular-nums" style={{ [left ? "right" : "left"]: `calc(${(share / top) * 76}% + 6px)` }}>{text}</span>
    </span>
  );
  return (
    <div className="mt-3">
      <div className={cn(COLS, "mb-2.5 text-[12px] font-medium")}>
        <span className="text-right">{names[0]}</span><span /><span>{names[1]}</span>
      </div>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.label} className={COLS} aria-label={`${r.label}: ${r.aText} ${names[0].toLowerCase()}, ${r.bText} ${names[1].toLowerCase()}`}>
            {side(r.a, r.aText, true)}
            <span className="flex min-w-0 items-center justify-center gap-1.5 text-[13px]" title={r.label}>
              {r.flag && <span aria-hidden>{r.flag}</span>}
              {r.icon && <Mark icon={r.icon} />}
              <span className="truncate">{r.label}</span>
            </span>
            {side(r.b, r.bText, false)}
          </li>
        ))}
      </ul>
      <Caption>{caption}</Caption>
    </div>
  );
}

/* ----------------------------------------------------------------- trends */

/** SMALL GRAPHS SIDE BY SIDE: grey is the window before, colour is this one. */
export function Trends({ tiles, caption }: { tiles: TrendTile[]; caption?: string }) {
  const [all, setAll] = useState(false);
  const LIMIT = 20;
  /** On a phone they are two to a row, so the rest wait behind a button. */
  const PHONE = 8;
  return (
    <div className="mt-3">
      <ul className="grid grid-cols-2 gap-x-6 gap-y-7 md:grid-cols-3 xl:grid-cols-4">
        {(all ? tiles : tiles.slice(0, LIMIT)).map((t, n) => {
          const top = Math.max(1, ...t.before, ...t.now);
          return (
            <li key={t.name} className={cn("min-w-0", !all && n >= PHONE && "max-md:hidden")}>
              <span className="flex items-center gap-2 text-[13px]">
                <HostMark host={t.host ?? t.name} size={20} fallback />
                <span className="truncate font-medium">{t.name}</span>
              </span>
              <span role="img" aria-label={`${t.name}: ${t.value}, ${t.note}, ${t.move}`} className="mt-2 flex h-12 items-end gap-[2px]">
                {[...t.before.map((v) => [v, COLOUR.flat] as const), ...t.now.map((v) => [v, COLOUR[t.tone]] as const)].map(([v, colour], i) => (
                  <i key={i} className={cn("min-h-px flex-1 rounded-t-[2px]", i === t.before.length && "ml-1")} style={{ height: `${(v / top) * 100}%`, background: colour }} />
                ))}
              </span>
              <span className="mt-2 flex items-baseline gap-2">
                <span className="type-figure-sm">{t.value}</span>
                <span className="ml-auto text-[12.5px] font-medium whitespace-nowrap">{ARROW[t.tone] && <span aria-hidden style={{ color: COLOUR[t.tone] }}>{ARROW[t.tone]} </span>}{t.move}</span>
              </span>
              <span className="text-muted-foreground block text-[12px] leading-snug">{t.note}</span>
            </li>
          );
        })}
      </ul>
      {tiles.length > PHONE && <div className={cn(tiles.length <= LIMIT && "md:hidden")}><More all={all} count={tiles.length} set={setAll} /></div>}
      <Caption>{caption}</Caption>
    </div>
  );
}

/* ----------------------------------------------------------------- grades */

const GRADE = {
  strong: { tone: "good", arrow: "▲", label: "Better than your other apps" },
  usual: { tone: "flat", arrow: "", label: "About the same" },
  weak: { tone: "bad", arrow: "▼", label: "Worse: fix this" },
} as const;

/** EVERY BUSINESS STEP BY STEP, each step coloured against the others. */
export function Grades({ rows, heads, caption }: { rows: GradeRow[]; heads: [string, string[], string]; caption?: string }) {
  const id = useId();
  const [all, setAll] = useState(false);
  const LIMIT = 10;
  const COLS = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 md:grid-cols-[minmax(0,12rem)_5rem_minmax(0,1fr)_5rem]";
  return (
    <div className="mt-3">
      <div id={id} className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1.5 text-[12px]">
        {Object.values(GRADE).map((g) => (
          <span key={g.label} className="inline-flex items-center gap-1.5">
            <i aria-hidden className="text-foreground grid h-3.5 min-w-5 place-items-center rounded-[4px] text-[8px] not-italic" style={{ background: tint(g.tone, true) }}>{g.arrow}</i>{g.label}
          </span>
        ))}
      </div>
      <div aria-hidden className={cn(COLS, "text-muted-foreground mt-5 hidden text-[12px] md:grid")}>
        <span>App</span><span className="text-right">{heads[0]}</span>
        <span className="grid grid-cols-3 gap-1.5 text-center">{heads[1].map((h) => <span key={h}>{h}</span>)}</span>
        <span className="text-right">{heads[2]}</span>
      </div>
      <ul aria-describedby={id} className="mt-4 flex flex-col gap-5 md:mt-2 md:gap-1.5">
        {(all ? rows : rows.slice(0, LIMIT)).map((r) => (
          <li key={r.name} className={COLS}>
            <span className="flex min-w-0 items-center gap-2.5 text-[13px]"><HostMark host={r.host ?? r.name} size={20} fallback /><span className="truncate font-medium">{r.name}</span></span>
            <span className="text-muted-foreground hidden text-right text-[13px] tabular-nums md:block">{r.lead}</span>
            <span className="order-3 col-span-2 grid grid-cols-3 gap-1.5 md:order-none md:col-span-1">
              {r.cells.map((c, i) => (
                <span key={i} aria-label={`${heads[1][i]}: ${c.text}${c.grade ? `, ${GRADE[c.grade].label.toLowerCase()}` : ""}`}
                  className={cn("rounded-[6px] px-1 py-1.5 text-center text-[13px] leading-[18px] tabular-nums", !c.grade && "text-muted-foreground")}
                  style={c.grade ? { background: tint(GRADE[c.grade].tone, r.worst === i) } : undefined}>
                  <span className="text-muted-foreground block text-[11px] md:hidden">{heads[1][i]}</span>
                  {c.grade && GRADE[c.grade].arrow && <span aria-hidden className="text-[9px]">{GRADE[c.grade].arrow} </span>}{c.text}
                </span>
              ))}
            </span>
            <span className="text-right text-[13px] font-medium tabular-nums">{r.end}</span>
          </li>
        ))}
      </ul>
      {rows.length > LIMIT && <More all={all} count={rows.length} set={setAll} />}
      <Caption>{caption}</Caption>
    </div>
  );
}
