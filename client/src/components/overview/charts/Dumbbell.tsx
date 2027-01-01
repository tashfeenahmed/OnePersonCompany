// Shared visual design with the sibling WorkDash chart kit.
import { type ReactNode } from "react"
import { ChartTip } from "./ChartTip"
import { useTip } from "./useTip"
import { useMeasuredWidth } from "./useMeasuredWidth"
import { compact } from "./scale"

export type DumbbellRow = {
  key: string
  label: string

  a: number
  b: number
  tip?: ReactNode
}

type Props = {
  rows: DumbbellRow[]
  label: string

  names: [string, string]
  colorA?: string
  colorB?: string

  log?: boolean

  domainMax?: number
  format?: (v: number) => string
  rowHeight?: number
  className?: string
}

export function Dumbbell({
  rows,
  label,
  names,
  colorA = "var(--chart-line-1)",
  colorB = "var(--chart-line-2)",
  log = false,
  domainMax,
  format = compact,
  rowHeight = 30,
  className,
}: Props) {
  const [ref, w] = useMeasuredWidth<HTMLDivElement>()
  const { tip, show, hide, point, pinned, unpin } = useTip(JSON.stringify(rows))

  return (
    <div ref={ref} className={`relative w-full ${className ?? ""}`}>
      {w > 0 && rows.length > 0 && (() => {
        const m = {
          t: 6,
          r: 92,
          b: 24,
          l: Math.min(130, Math.max(90, w * 0.3)),
        }
        const ih = rows.length * rowHeight
        const H = m.t + ih + m.b
        const iw = w - m.l - m.r
        const hi =
          domainMax ?? Math.max(...rows.map((r) => Math.max(r.a, r.b))) * 1.6
        /* A LOG AXIS STARTS AT THE DECADE THE DATA STARTS IN. From one, six
           sites with thousands of visitors each were six short marks crowded
           into the last fifth of the plot. */
        const lo = log
          ? Math.pow(10, Math.floor(Math.log10(Math.max(1, Math.min(...rows.map((r) => Math.max(1, Math.min(r.a, r.b))))))))
          : 0
        const X = log
          ? (v: number) =>
              m.l + ((Math.log10(Math.max(v, lo)) - Math.log10(lo)) / Math.max(Math.log10(hi) - Math.log10(lo), 1e-6)) * iw
          : (v: number) => m.l + (Math.max(v, 0) / hi) * iw

        const gridValues: number[] = []
        if (log) {
          for (let p = Math.log10(lo); Math.pow(10, p) <= hi + 1e-9; p++) gridValues.push(Math.pow(10, p))
        } else {
          for (let k = 1; k <= 4; k++) gridValues.push((hi / 4) * k)
        }

        return (
          <svg
            width={w}
            height={H}
            viewBox={`0 0 ${w} ${H}`}
            role="group"
            aria-label={`${label}: ${names[0]} and ${names[1]} per row${log ? ", log scale" : ""}`}
            className="block"
          >
            {gridValues.map((v) => (
              <g key={v}>
                <line
                  x1={X(v)}
                  x2={X(v)}
                  y1={m.t}
                  y2={m.t + ih}
                  stroke="var(--line-soft)"
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text
                  x={X(v)}
                  y={m.t + ih + 15}
                  textAnchor="middle"
                  fill="var(--muted-foreground)"
                  fontSize={11}
                  className="tabular-nums"
                >
                  {format(v)}
                </text>
              </g>
            ))}
            {rows.map((r, i) => {
              const y = m.t + i * rowHeight + rowHeight / 2
              const hot = tip !== null && tip.title === r.label
              return (
                <g
                  key={r.key}
                  {...point(() =>
                    show({
                      x: X(Math.max(r.a, r.b)),
                      y,
                      title: r.label,
                      rows:
                        r.tip ?? (
                          <>
                            {names[0]}{" "}
                            <b className="font-semibold text-background tabular-nums">
                              {format(r.a)}
                            </b>{" "}
                            · {names[1]}{" "}
                            <b className="font-semibold text-background tabular-nums">
                              {format(r.b)}
                            </b>
                          </>
                        ),
                    })
                  , `Inspect ${r.label}`)}
                  onPointerLeave={hide}
                >
                  <rect
                    x={0}
                    y={m.t + i * rowHeight}
                    width={w}
                    height={rowHeight}
                    rx={6}
                    fill={hot ? "var(--control)" : "transparent"}
                  />
                  <text
                    x={0}
                    y={y + 4}
                    fill="var(--foreground)"
                    fontSize={13}
                  >
                    {r.label}
                  </text>
                  <line
                    x1={X(r.a)}
                    x2={X(r.b)}
                    y1={y}
                    y2={y}
                    stroke="var(--line-strong)"
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                  {}
                  <circle
                    cx={X(r.b)}
                    cy={y}
                    r={4.5}
                    fill={colorB}
                    stroke="var(--card)"
                    strokeWidth={2}
                  />
                  <circle
                    cx={X(r.a)}
                    cy={y}
                    r={4.5}
                    fill={colorA}
                    stroke="var(--card)"
                    strokeWidth={2}
                  />
                  <text
                    x={w}
                    y={y + 4}
                    textAnchor="end"
                    fill="var(--foreground)"
                    fontSize={12.5}
                    className="tabular-nums"
                  >
                    {format(r.a)} · {format(r.b)}
                  </text>
                </g>
              )
            })}
          </svg>
        )
      })()}
      <ChartTip pinned={pinned} onUnpin={unpin} tip={tip} width={w} />
    </div>
  )
}
