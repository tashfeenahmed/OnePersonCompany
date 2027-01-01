import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/Disclosure";
import { PageHeader } from "@/components/PageHeader";
import { PageBody, Problem, Quiet, StateDot } from "@/components/ventures/PageBody";
import { BrandTile } from "@/components/BrandTile";
import { VentureMark } from "@/components/VentureChrome";
import { byPluginName, pluginLook } from "@/components/ventures/pluginLook";
import { useApi } from "@/hooks/useApi";
import { ventureApi } from "@/lib/api/ventures";
import { useStore } from "@/lib/store";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";

/**
 * HOW IT ALL CONNECTS: every venture, every integration, and the things they
 * hold between them.
 *
 * THE PICTURE IS THE POINT. The connections tab answers "what does this
 * venture own"; this answers the question nobody could ask before — "what does
 * this box hold that belongs to NOBODY", which on a box that has been
 * collecting for a while is usually most of it. A list would report that
 * number. A map shows it: three columns, a handful of coloured threads through
 * the middle, and a wall of grey either side of them.
 *
 * THE EDGES ARE SVG AND THE NODES ARE NOT, and that is a decision rather than
 * a compromise. Curves between two moving points are exactly what a path is
 * for and there is no library here to draw them. A node, though, is a favicon
 * measured off a real site, a brand glyph out of the icon set, a link to a
 * page — all of it already built, all of it drawn with the type scale the rest
 * of the app uses. Rebuilding that inside a <text> element would mean a second
 * venture mark, a second brand tile and a font stack maintained by hand. So the
 * layout is computed once, the curves are drawn into an absolutely positioned
 * SVG underneath, and the nodes sit over it at the same coordinates.
 *
 * UNLINKED ENTITIES ARE ONE GREY NODE PER INTEGRATION, not two hundred rows.
 * Drawing them individually would make the map unreadable to say something a
 * count says better — and the count is the finding. Press an integration to go
 * to its page, where every one of them is listed.
 */

/* The layout, in one place, because the SVG and the nodes must agree about it
   exactly: a node drawn eight pixels off its own edge is a picture that looks
   broken rather than one that is. The three columns keep their widths and the
   room between them takes up the window; below MIN the picture scrolls. */
const W_V = 196;
const W_E = 268;
const W_P = 206;
const MIN = 800;
/** Row pitch and node height. The gap between them is the breathing room. */
const RH = 36;
const NODE_H = 30;
const PAD = 6;

export function VentureMap() {
  const { data, error, loading } = useApi(() => ventureApi.map(), []);
  const { state } = useStore();
  const navigate = useNavigate();
  const [hover, setHover] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(MIN);
  const ready = !!data;
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setRoom(el.clientWidth);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [ready]);
  const WIDTH = Math.max(MIN, Math.min(room, 1180));
  const COL_E = W_V + (WIDTH - W_V - W_E - W_P) / 2;
  const COL_P = WIDTH - W_P;

  const layout = useMemo(() => {
    if (!data) return null;

    const plugins = [...data.plugins].sort((a, b) => byPluginName(a.id, b.id));
    const linkedKeys = new Set(data.edges.map((e) => `${e.plugin} ${e.entity}`));

    /* The middle column, grouped by integration so the threads to the right
       run roughly parallel instead of crossing the whole picture. */
    type Mid =
      | { kind: "entity"; key: string; plugin: string; entity: string; label: string }
      | { kind: "rest"; key: string; plugin: string; count: number };
    const mids: Mid[] = [];
    for (const p of plugins) {
      for (const e of data.entities)
        if (e.plugin === p.id && linkedKeys.has(`${e.plugin} ${e.entity}`))
          mids.push({
            kind: "entity",
            key: `${e.plugin} ${e.entity}`,
            plugin: e.plugin,
            entity: e.entity,
            label: e.label,
          });
      const rest = data.unlinked.filter((u) => u.plugin === p.id).length;
      if (rest)
        mids.push({ kind: "rest", key: `rest ${p.id}`, plugin: p.id, count: rest });
    }
    /* An edge can name an entity no collector currently reports — a zone
       deleted this morning, an integration between credentials. It is drawn
       rather than dropped, because that absence is the useful part. */
    for (const e of data.edges)
      if (!e.present && !mids.some((m) => m.key === `${e.plugin} ${e.entity}`))
        mids.push({
          kind: "entity",
          key: `${e.plugin} ${e.entity}`,
          plugin: e.plugin,
          entity: e.entity,
          label: e.label ?? e.entity,
        });

    const rows = Math.max(data.ventures.length, mids.length, plugins.length, 1);
    const inner = rows * RH;
    /* EVERY COLUMN STARTS AT THE TOP. Centred on the tallest one, the
       ventures sat two screens down and the page opened on a list of things
       with threads running off it to nobody. */
    const y = (i: number) => PAD + i * RH + RH / 2;

    const vY = new Map(data.ventures.map((v, i) => [v.id, y(i)]));
    const mY = new Map(mids.map((m, i) => [m.key, y(i)]));
    const pY = new Map(plugins.map((p, i) => [p.id, y(i)]));

    return {
      plugins,
      mids,
      height: inner + PAD * 2,
      vY,
      mY,
      pY,
      present: new Set(data.entities.map((e) => `${e.plugin} ${e.entity}`)),
    };
  }, [data]);

  const faviconOf = (slug: string) =>
    state.ventures.find((v) => v.slug === slug) ?? null;

  return (
    <>
      <PageHeader
        title="How it all connects"
        info={
          <>
            <p>Every venture, every integration, and which of the things between them you have said belong together.</p>
            <p>
              Point at a venture to pick out its threads, and press it to open its connections. The grey rows are what
              an integration holds that no venture has claimed: press the integration to see them listed.
            </p>
            {data && <p className="text-muted-foreground">{plain(data.note)}</p>}
          </>
        }
        meta={data && (
          <span>
            {data.ventures.length} ventures, {data.plugins.length} integrations, {data.entities.length} things.{" "}
            {data.edges.length} claimed, {data.unlinked.length} belong to nobody
          </span>
        )}
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/ventures">
              <ArrowLeft className="size-4" strokeWidth={1.7} />
              Ventures
            </Link>
          </Button>
        }
      />
      <PageBody className="gap-6">
        {error && <Problem>{error}</Problem>}
        {!data && !error && (
          <Quiet>{loading ? "Asking every integration what it holds…" : "Nothing came back."}</Quiet>
        )}

        {data && layout && (
          <>
            <div ref={frame} className="overflow-x-auto">
              <div
                className="relative"
                style={{ width: WIDTH, height: layout.height }}
                onMouseLeave={() => setHover(null)}
              >
                {/* ------------------------------------------- the threads */}
                <svg width={WIDTH} height={layout.height} className="absolute inset-0" aria-hidden>
                  {/* Integration to thing: always grey, because that edge is
                      not a claim about ownership, it is where the thing
                      lives. */}
                  {layout.mids.map((m) => {
                    const y1 = layout.mY.get(m.key)!;
                    const y2 = layout.pY.get(m.plugin);
                    if (y2 === undefined) return null;
                    return (
                      <path
                        key={`p ${m.key}`}
                        d={curve(COL_E + W_E, y1, COL_P, y2)}
                        fill="none"
                        className="stroke-line-strong transition-opacity duration-150"
                        strokeWidth={1.25}
                        strokeDasharray={m.kind === "rest" ? "3 4" : undefined}
                        opacity={hover ? 0.2 : 0.55}
                      />
                    );
                  })}

                  {/* Venture to thing: the owner's own statement, in the
                      venture's own colour. */}
                  {data.edges.map((e) => {
                    const key = `${e.plugin} ${e.entity}`;
                    const y1 = layout.vY.get(e.venture);
                    const y2 = layout.mY.get(key);
                    if (y1 === undefined || y2 === undefined) return null;
                    const v = data.ventures.find((x) => x.id === e.venture);
                    const on = !hover || hover === e.venture;
                    return (
                      <path
                        key={`v ${e.venture} ${key}`}
                        d={curve(W_V, y1, COL_E, y2)}
                        fill="none"
                        stroke={v?.color ?? "currentColor"}
                        className="transition-opacity duration-150"
                        strokeWidth={on && hover ? 2.25 : 1.5}
                        strokeDasharray={e.present ? undefined : "4 3"}
                        opacity={on ? 0.8 : 0.1}
                      />
                    );
                  })}
                </svg>

                {/* ------------------------------------------- the ventures */}
                {data.ventures.map((v) => {
                  const stored = faviconOf(v.slug);
                  const on = !hover || hover === v.id;
                  const n = data.edges.filter((e) => e.venture === v.id).length;
                  return (
                    <div
                      key={v.id}
                      role="link"
                      tabIndex={0}
                      title={`${v.name}: ${n} ${n === 1 ? "link" : "links"}. Open its connections.`}
                      onMouseEnter={() => setHover(v.id)}
                      onFocus={() => setHover(v.id)}
                      onClick={() => navigate(`/ventures/${v.slug}/connections`)}
                      onKeyDown={(e) => e.key === "Enter" && navigate(`/ventures/${v.slug}/connections`)}
                      style={{
                        left: 0,
                        top: layout.vY.get(v.id)! - NODE_H / 2,
                        width: W_V,
                        height: NODE_H,
                        background: `color-mix(in oklab, ${v.color} 16%, var(--background))`,
                      }}
                      className={cn(
                        "type-small focus-visible:ring-ring absolute flex cursor-pointer items-center gap-2 rounded-lg px-2.5 outline-none transition-opacity focus-visible:ring-2",
                        !on && "opacity-40",
                      )}
                    >
                      <VentureMark venture={stored ?? { name: v.name, color: v.color, brand: undefined }} size={16} />
                      <span className="truncate font-medium">{v.name}</span>
                      <span className="type-meta ml-auto shrink-0 tabular-nums">{n}</span>
                    </div>
                  );
                })}

                {/* --------------------------------------------- the things */}
                {layout.mids.map((m) => {
                  const owners = data.edges.filter((e) => `${e.plugin} ${e.entity}` === m.key);
                  const on = !hover || (m.kind === "entity" && owners.some((e) => e.venture === hover));
                  return (
                    <div
                      key={m.key}
                      title={
                        m.kind === "rest"
                          ? `${m.count} things ${pluginLook(m.plugin).name} holds that no venture has claimed.`
                          : `${m.entity}, ${pluginLook(m.plugin).name}`
                      }
                      style={{ left: COL_E, top: layout.mY.get(m.key)! - NODE_H / 2, width: W_E, height: NODE_H }}
                      className={cn(
                        "type-small absolute flex items-center gap-2 rounded-lg px-2.5 transition-opacity",
                        /* Opaque, so a thread passing behind never runs through
                           the words. */
                        m.kind === "rest" ? "bg-background text-muted-foreground" : "bg-card",
                        !on && "opacity-30",
                      )}
                    >
                      <span className="truncate">{m.kind === "rest" ? `${m.count} not linked to anything` : m.label}</span>
                      {m.kind === "entity" && !layout.present.has(m.key) && (
                        <span
                          title="Nothing currently reports this. A paused integration and a deleted zone look the same from here."
                          className="type-meta text-warn-ink ml-auto shrink-0"
                        >
                          missing
                        </span>
                      )}
                    </div>
                  );
                })}

                {/* --------------------------------------- the integrations */}
                {layout.plugins.map((p) => {
                  const look = pluginLook(p.id);
                  const on = !hover || data.edges.some((e) => e.venture === hover && e.plugin === p.id);
                  return (
                    <Link
                      key={p.id}
                      to={`/integrations/${look.id}`}
                      title={`${look.name}: ${p.entities} ${p.entities === 1 ? "thing" : "things"}, ${p.connected ? "connected" : "not connected"}`}
                      style={{ left: COL_P, top: layout.pY.get(p.id)! - NODE_H / 2, width: W_P, height: NODE_H }}
                      className={cn(
                        "type-small bg-card hover:bg-card-hover focus-visible:ring-ring absolute flex items-center gap-2 rounded-lg px-2 outline-none transition-opacity focus-visible:ring-2",
                        !on && "opacity-30",
                      )}
                    >
                      <BrandTile
                        icon={look.icon}
                        name={look.name}
                        mono={look.mono}
                        tint={look.tint}
                        className="size-[20px] rounded-[6px]"
                        glyphClassName="size-[12px] text-[11px]"
                      />
                      <span className="truncate">{look.name}</span>
                      <StateDot state={p.connected ? "ok" : "off"} className="ml-auto" />
                      <span className="sr-only">{p.connected ? "connected" : "not connected"}</span>
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Which listings answered, so an empty column reads as "asked and
                told nothing" rather than as "never asked". */}
            <Disclosure summary={`Where this came from: ${data.sources.length} listings, ${data.sources.filter((s) => !s.ok).length} failed`}>
              <ul className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {data.sources.map((s) => (
                  <li key={s.plugin} className="type-small flex items-baseline gap-2">
                    <StateDot state={s.ok ? "ok" : "bad"} className="-translate-y-px" />
                    <span className="min-w-0">
                      {pluginLook(s.plugin).name} <span className="text-muted-foreground tabular-nums">{s.entities}</span>
                      {s.note && <span className="type-meta text-muted-foreground block">{plain(s.note)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </Disclosure>
          </>
        )}
      </PageBody>
    </>
  );
}

/** A cubic between two points on facing edges. The control points sit at a
 *  fixed fraction of the horizontal gap, so a thread that climbs the whole
 *  picture and one that runs straight across leave at the same angle. */
function curve(x1: number, y1: number, x2: number, y2: number): string {
  const dx = (x2 - x1) * 0.5;
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}
