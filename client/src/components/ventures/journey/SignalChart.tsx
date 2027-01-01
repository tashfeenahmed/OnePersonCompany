import { useId } from "react";
import { dayShort } from "@/components/overview/charts/scale";
import { useMeasuredWidth } from "@/components/overview/charts/useMeasuredWidth";
import { signalGeometry } from "./signalGeometry";

/* The geometry is worked out on a 430 by 168 plan whose plot runs from 48 to
   418 across and ends at 137. Here it is stretched to the room there is, with
   the words drawn at their own size, so four of these fit on a screen and the
   labels read the same on a phone. */
const PLAN = { left: 48, right: 418, base: 137 }, HEIGHT = 124, LEFT = 46, RIGHT = 4, TOP = 6, FOOT = 22;

export function SignalChart({ points, label, unit }: { points: { day: string; value: number }[]; label: string; unit: string }) {
  const id = useId().replace(/:/g, ""), plot = signalGeometry(points), [ref, width] = useMeasuredWidth<HTMLDivElement>();
  if (!plot) return <p className="journey-muted py-8">A chart appears after two measured days.</p>;
  const value = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 1, notation: Math.abs(n) >= 10000 ? "compact" : "standard" });
  const top = Math.min(...plot.ticks.map(t => t.y)), sx = Math.max(0, width - LEFT - RIGHT) / (PLAN.right - PLAN.left), sy = (HEIGHT - TOP - FOOT) / (PLAN.base - top);
  const X = (x: number) => LEFT + (x - PLAN.left) * sx, Y = (y: number) => TOP + (y - top) * sy;
  return <div ref={ref} className="mt-3 h-[124px]">{width > 0 && <svg className="journey-chart" width={width} height={HEIGHT} role="img" aria-label={`${label}, ${plot.from} to ${plot.to}, ${unit}. ${points.length} measured days.`}>
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop stopColor="var(--journey-green)" stopOpacity=".2" /><stop offset="1" stopColor="var(--journey-green)" stopOpacity="0" /></linearGradient></defs>
    {plot.ticks.map(t => <g key={t.y}><line x1={LEFT} x2={width - RIGHT} y1={Y(t.y)} y2={Y(t.y)} stroke="var(--line-soft)" /><text x={LEFT - 8} y={Y(t.y) + 4} textAnchor="end">{value(t.value)}</text></g>)}
    <g transform={`translate(${LEFT - PLAN.left * sx} ${TOP - top * sy}) scale(${sx} ${sy})`}>{plot.segments.map((s, i) => <g key={i}><path d={`${s.line} L ${s.lastX} 137 L ${s.firstX} 137 Z`} fill={`url(#${id})`} /><path d={s.line} stroke="var(--journey-green)" fill="none" strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinecap="round" strokeLinejoin="round" /></g>)}</g>
    {plot.points.map(p => <circle key={p.day} cx={X(p.x)} cy={Y(p.y)} r="4" fill="var(--journey-green)"><title>{p.day}: {value(p.value)} {unit}</title></circle>)}
    <text x={LEFT} y={HEIGHT - 4}>{dayShort(plot.from)}</text><text x={width - RIGHT} y={HEIGHT - 4} textAnchor="end">{dayShort(plot.to)}</text>
  </svg>}</div>;
}
