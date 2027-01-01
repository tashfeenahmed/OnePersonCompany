import { Star } from "lucide-react";
import { VentureMark } from "@/components/VentureChrome";
import { useStore } from "@/lib/store";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AppEntry, AppReview } from "@/lib/api/apps";

/**
 * THE APPS BOARD'S OWN PIECES — the icon, the picker, the per-app cards and
 * the reviews — drawn from /api/mobilehealth/apps.
 *
 * THE PICKER IS THE BOARD'S FILTER. Choosing an app writes `?app=<key>` and
 * every Apps card narrows to it (see WidgetCard), so one click turns the
 * portfolio view into that app's page and the address can be sent.
 */

const n = (v: number) => v.toLocaleString();

/** The store icon when the app is released; the venture's favicon, then its
 *  initials, before that. */
export function AppIcon({ app, size = 20, className }: { app: Pick<AppEntry, "icon" | "name" | "ventureId">; size?: number; className?: string }) {
  const { state } = useStore();
  if (app.icon)
    return (
      <img
        src={app.icon}
        alt=""
        width={size}
        height={size}
        className={cn("shrink-0 object-cover dark:ring-1 dark:ring-white/15", className)}
        style={{ width: size, height: size, borderRadius: size * 0.225 }}
      />
    );
  const venture =
    state.ventures.find((v) => v.id === app.ventureId) ??
    state.ventures.find((v) => app.name.toLowerCase().startsWith(v.name.toLowerCase()));
  if (venture) return <VentureMark venture={venture} size={size} className={className} />;
  return (
    <span
      aria-hidden
      className={cn("bg-muted text-muted-foreground inline-flex shrink-0 items-center justify-center font-medium", className)}
      style={{ width: size, height: size, borderRadius: size * 0.225, fontSize: size * 0.42 }}
    >
      {app.name.slice(0, 1)}
    </span>
  );
}

/** Short enough for a chip: "LLMAPI: AI Chat & API" → "LLMAPI". */
export const shortName = (name: string) => name.split(/[:–—]/)[0]!.trim();

export function Stars({ value, size = 12 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-px" aria-label={`${value} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(value >= i - 0.25 ? "fill-amber-400 text-amber-400" : "text-border fill-transparent")}
          style={{ width: size, height: size }}
          strokeWidth={1.5}
        />
      ))}
    </span>
  );
}

/* ------------------------------------------------------------- the picker */

export function AppFilter({
  apps,
  selected,
  onPick,
}: {
  apps: AppEntry[];
  selected: string | null;
  onPick: (key: string | null) => void;
}) {
  /* The chosen chip is solid, like every other filter in the app. Its count
     then reads in the chip's own colour: grey on solid is not readable. */
  const chip = (active: boolean) =>
    cn(
      "type-small focus-visible:ring-ring inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-inset",
      active ? "bg-primary text-primary-foreground font-medium" : "bg-control hover:bg-control-hover",
    );
  const tally = (active: boolean) => cn("tabular-nums", !active && "text-muted-foreground");
  return (
    <div role="group" aria-label="Filter the board by app" className="no-scrollbar flex gap-1.5 overflow-x-auto sm:flex-wrap">
      <button type="button" aria-pressed={selected === null} className={chip(selected === null)} onClick={() => onPick(null)}>
        All apps
        <span className={tally(selected === null)}>{apps.length}</span>
      </button>
      {apps.map((a) => (
        <button
          key={a.key}
          type="button"
          title={a.name}
          aria-pressed={selected === a.key}
          className={chip(selected === a.key)}
          onClick={() => onPick(selected === a.key ? null : a.key)}
        >
          <AppIcon app={a} size={18} />
          {shortName(a.name)}
          {a.totals.ios + a.totals.android > 0 && (
            <span className={tally(selected === a.key)}>{n(a.totals.ios + a.totals.android)}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- the cards */

function storeState(a: AppEntry): { ios: string | null; iosTone: string; android: string | null } {
  const s = a.appstore;
  const ios = !s
    ? null
    : s.onStore
      ? "App Store"
      : (s.state ?? "not released").toLowerCase().replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
  return { ios, iosTone: s?.onStore ? "text-ok-ink" : "text-warn-ink", android: a.play ? "Google Play" : null };
}

function MiniBars({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="flex h-7 items-end gap-px" aria-hidden>
      {values.map((v, i) => (
        <span
          key={i}
          className="min-h-px flex-1 rounded-t-[1px]"
          style={{ height: `${(v / max) * 100}%`, background: "var(--chart-line-1)", opacity: v ? 0.85 : 0.2 }}
        />
      ))}
    </div>
  );
}

export function AppGrid({
  apps,
  selected,
  onPick,
}: {
  apps: AppEntry[];
  selected: string | null;
  onPick: (key: string | null) => void;
}) {
  return (
    <div className="-mx-3 mt-1 grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))]">
      {apps.map((a) => {
        const s = storeState(a);
        const installs = a.totals.ios + a.totals.android;
        return (
          <button
            key={a.key}
            type="button"
            aria-pressed={selected === a.key}
            onClick={() => onPick(selected === a.key ? null : a.key)}
            className={cn(
              "focus-visible:ring-ring flex min-w-0 flex-col gap-2 rounded-xl p-3 text-left transition-colors duration-150 outline-none focus-visible:ring-2",
              selected === a.key ? "bg-control-hover" : "hover:bg-control",
            )}
          >
            <div className="flex items-center gap-2.5">
              <AppIcon app={a} size={36} />
              <div className="min-w-0">
                <div className="type-card truncate">{a.name}</div>
                <div className="type-meta text-muted-foreground flex flex-wrap gap-x-1.5">
                  {s.ios && <span className={s.iosTone}>{s.ios}</span>}
                  {s.ios && s.android && <span>·</span>}
                  {s.android && <span className="text-ok-ink">{s.android}</span>}
                </div>
              </div>
            </div>
            <div>
              <div className="type-figure-sm">{n(installs)}</div>
              <div className="type-meta text-muted-foreground">
                installs · iOS {n(a.totals.ios)} · Android {n(a.totals.android)}
              </div>
            </div>
            <MiniBars values={a.daily.map((d) => d.ios + d.android)} />
            <div className="type-meta text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
              {a.rating ? (
                <span className="inline-flex items-center gap-1">
                  <Stars value={a.rating.average} size={11} />
                  <span className="text-foreground tabular-nums">{a.rating.average.toFixed(1)}</span>
                  {a.rating.count !== null && <span>({n(a.rating.count)})</span>}
                </span>
              ) : (
                <span>No ratings yet</span>
              )}
              {a.reviews.count > 0 && <span>{a.reviews.count} review{a.reviews.count === 1 ? "" : "s"}</span>}
              {a.stability && a.stability.crashes + a.stability.anrs > 0 && (
                <span className="text-warn-ink">{a.stability.crashes + a.stability.anrs} crashes/ANRs</span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------- the reviews */

export function ReviewList({ reviews, apps, limit = 8 }: { reviews: AppReview[]; apps: AppEntry[]; limit?: number }) {
  if (!reviews.length) return <p className="type-small text-muted-foreground mt-1">No reviews yet.</p>;
  const byKey = new Map(apps.map((a) => [a.key, a]));
  return (
    <div className="mt-1 flex flex-col gap-5">
      {reviews.slice(0, limit).map((r) => {
        const app = byKey.get(r.key);
        return (
          <div key={`${r.store}:${r.id}`} className="min-w-0">
            <div className="type-small flex flex-wrap items-center gap-x-2 gap-y-0.5">
              {app && <AppIcon app={app} size={16} />}
              <span className="font-medium">{app ? shortName(app.name) : r.key}</span>
              {r.rating !== null && <Stars value={r.rating} size={11} />}
              <span className="type-meta text-muted-foreground ml-auto">
                {r.store === "appstore" ? "App Store" : "Play"}
                {r.territory ? ` · ${r.territory}` : ""}
                {r.created ? ` · ${ago(r.created)}` : ""}
              </span>
            </div>
            {r.title && <div className="type-card mt-1">{r.title}</div>}
            {r.body && <p className="type-small text-muted-foreground mt-0.5 line-clamp-3">{r.body}</p>}
            {r.replied && <div className="type-meta text-muted-foreground mt-1">Replied</div>}
          </div>
        );
      })}
    </div>
  );
}
