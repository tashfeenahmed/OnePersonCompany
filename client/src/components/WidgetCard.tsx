import { SelectField, SelectOption } from "@/components/ui/select-field";
import { DomainSearch } from "@/components/domains/DomainSearch";
import { OverviewWidget } from "@/components/overview/OverviewWidget";
import { ServerWidget } from "@/components/servers/ServerWidget";
import { widgetSpanClass } from "@/lib/widgetLayout";
import { measuredWidget } from "@/lib/widgetView";
import { ChevronDown, Trash2, UnfoldHorizontal } from "lucide-react";
import { BrandTile } from "@/components/BrandTile";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { narrowApps } from "@/lib/api/apps";
import { AppFilter, AppGrid, ReviewList } from "@/components/apps/AppsWidgets";
import { ThreadCards } from "@/components/demand/ThreadCards";
import { AdGallery } from "@/components/ads/AdGallery";
import { SiteGrid } from "@/components/seo/SiteGrid";
import { HostMark } from "@/components/HostMark";
import { SiteTiles } from "@/components/SiteTiles";
import { Crowd, Grades, Story, Swing, Trends, Versus, Waffle } from "@/components/pictures";
import {
  Bars,
  Chart,
  DailyBars,
  Donut,
  Dumbbell,
  Feed,
  Figures,
  Gallery,
  MeterRow,
  Profile,
  Proportion,
  Ranked,
  Runway,
  Sparkline,
  Waterfall,
} from "@/components/charts";
import { ago, splitMoney } from "@/lib/format";
import { plainDeep } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { BRAND_ICONS } from "@/data/brandIcons";
import { isVeryDark } from "@/lib/readableColour";
import { ModelMark } from "@/components/ModelMark";
import { SOURCES, WIDGETS, type Widget } from "@/data/widgets";
import { useStore, type PlacedWidget } from "@/lib/store";
import { collectedAt, deltaOver, useLive, type LiveData } from "@/lib/live";
import { LIVE_BUILDERS, type LiveInputs, type ProjectScope, type ServerScope } from "@/lib/liveWidgets";
import { PARAM_NOUN, paramChoices, paramKindOf } from "@/lib/params";
import { isScopedWidget, narrowLive, useScope } from "@/lib/scope";
import { hasPrevious, widgetName } from "@/lib/window";

/** Every document a builder reads, off one live context. The same list the
 *  fetch layer and the scope hand over; kept in one place here so a card
 *  narrowed to a venture and a card that is not are fed identically. */
function inputsOf(live: LiveData, points: LiveInputs["points"], extra: Pick<LiveInputs, "param" | "project" | "server">): LiveInputs {
  return {
    points,
    summary: live.hetzner,
    fleet: live.fleet,
    load: live.load,
    volumes: live.volumes,
    domains: live.domains,
    domainSummary: live.domainSummary,
    github: live.github,
    npm: live.npm,
    costs: live.costs,
    stock: live.stock,
    mobile: live.mobile,
    stripe: live.stripe,
    adsense: live.adsense,
    cloudflare: live.cloudflare,
    gsc: live.gsc,
    bing: live.bing,
    meta: live.meta,
    demand: live.demand,
    mail: live.mail,
    errors: live.errors,
    umami: live.umami,
    calendar: live.calendar,
    pypi: live.pypi,
    bluesky: live.bluesky,
    uptime: live.uptime,
    boxes: live.boxes,
    products: live.products,
    backlinks: live.backlinks,
    presence: live.presence,
    audit: live.audit,
    runs: live.runs,
    llm: live.llm,
    competitors: live.competitors,
    finance: live.finance,
    leakage: live.leakage,
    disputes: live.disputes,
    queue: live.queue,
    seo: live.seo,
    social: live.social,
    ads: live.ads,
    inbox: live.inbox,
    insights: live.insights,
    profit: live.profit,
    capture: live.capture,
    users: live.users,
    mobileHealth: live.mobileHealth,
    apps: live.apps,
    devInsights: live.devInsights,
    tiktok: live.tiktok,
    webAnalytics: live.webAnalytics,
    growthBoards: live.growthBoards,
    window: live.window,
    ...extra,
  };
}

/**
 * ONE WIDGET, ON ONE CARD.
 *
 * This file is the shell and the switch: which source, which numbers, and
 * which of eight pictures. Every picture itself — and the pointer work that
 * makes it readable — lives in components/charts, because a renderer that has
 * to be scanned for "what does the runway kind draw" should not have three
 * hundred lines of SVG geometry between its branches.
 */
export function WidgetCard({
  placed,
  editing,
  onCycleWidth,
  onRemove,
  onMove,
  onSetParam,
  onSetHidden,
  onToggleDetail,
  dragHandlers,
  dropSide,
  dragging,
}: {
  placed: PlacedWidget;
  editing: boolean;
  onCycleWidth: () => void;
  onRemove: () => void;
  onMove?: (direction: number) => void;
  /** A per-project card's venture, chosen from its header in edit mode.
   *  Undefined clears it back to "pick a venture". */
  onSetParam?: (param: string | undefined) => void;
  /** The fleet card's hidden hosts (`PlacedWidget.hidden`), rewritten whole
   *  when one of its server cards is removed or restored in edit mode. Only
   *  the fleet widget draws more than one thing, so only it uses this. */
  onSetHidden?: (ids: string[]) => void;
  onToggleDetail?: () => void;
  /** The grab handle's attributes — a pointerdown and a data id, from BoardView. */
  dragHandlers?: React.HTMLAttributes<HTMLDivElement>;
  dropSide?: "before" | "after" | null;
  dragging?: boolean;
}) {
  const base = WIDGETS[placed.type];
  const all = useLive();
  const [searchParams, setSearchParams] = useSearchParams();
  /*
    INSIDE A VENTURE, THIS CARD IS ONE OF TWO KINDS.

    A SCOPED card draws numbers narrowed to the venture's hosts — the ones
    already in `useLive()`, which the scope provider has replaced. A
    PORTFOLIO-WIDE card draws a figure that cannot be split per site at all (a
    Hetzner bill, a Cloudflare daily line summed across zones), so it reads the
    unnarrowed document deliberately and wears a tag in its header saying so.
    Silently showing a portfolio number under a venture's name is the failure
    this pair exists to prevent; see lib/scope.ts for which cards are which.
  */
  const scope = useScope();
  const narrowed = !!scope && isScopedWidget(placed.type);
  const live = scope && !narrowed ? scope.base : all;

  /*
    A PER-PROJECT CARD IS A THIRD KIND, and it is narrowed HERE rather than
    by the page: the venture is on the card (`PlacedWidget.param`), so the
    same rule a venture board runs — lib/scope's `narrowLive` over the
    venture's hosts — runs for this one card, from the PORTFOLIO document
    whichever page the card is on. Inside a venture board the page's own
    scope is set aside for it: a card that says "Example App 1" draws Example App 1
    even on FreeLLMAPI's board, because that is what it was placed to do.

    Narrowed once per venture and per refresh, not per render: the pass is
    a filter over every report the page holds.
  */
  const { state } = useStore();
  /*
    WHICH KIND OF THING THIS CARD IS PINNED TO, if any. `perProject: true` is
    read as `{ kind: "venture" }` in lib/params, so the venture path below is
    the same code it always was and a second kind is a second resolution
    rather than a second mechanism.
  */
  const paramKind = paramKindOf(base);
  const perParam = paramKind !== null;
  const perProject = paramKind === "venture";
  const venture = perProject && placed.param
    ? (state.ventures.find((v) => v.id === placed.param) ?? null)
    : null;
  const portfolio = scope ? scope.base : all;
  /*
    A PER-SERVER CARD IS NOT NARROWED, IT IS PICKED. A venture is a hostname
    the documents have to be filtered by; a box is a row in a list of boxes,
    and the builder is handed the row. So there is no `narrowLive` pass here —
    the whole portfolio document goes in, with `server` saying which box the
    card is about, and the builders read the one box.
  */
  const box = paramKind === "server" && placed.param
    ? (portfolio.boxes?.boxes.find((b) => String(b.accountId) === placed.param) ?? null)
    : null;
  const projectLive = useMemo(
    () => (venture?.host ? narrowLive(portfolio, [venture.host]) : null),
    [portfolio, venture],
  );
  if (!base) return null;
  const src = SOURCES[base.src];
  const project: ProjectScope | null = venture
    ? { id: venture.id, name: venture.name, hosts: venture.host ? [venture.host] : [] }
    : null;
  const server: ServerScope | null = box
    ? { id: String(box.accountId), label: box.label, box }
    : null;

  const points = base.live?.metric
    ? (live.metrics[base.live.metric] ?? [])
    : [];
  // Live values are merged OVER the catalog entry, so the sample definition
  // still supplies the name, the kind and the width — only the numbers change.
  //
  // A PER-PROJECT CARD ASKS ITS BUILDER ITSELF. The context's `liveTypes`
  // was decided over the portfolio with no venture, which is exactly the
  // call a per-project builder declines, so the verdict is made here from
  // the narrowed document instead: live if the builder answered.
  const build = LIVE_BUILDERS[placed.type];
  /* THE APPS BOARD'S PICKER: `?app=` narrows every Apps card to one app; the
     picker itself always reads the whole list. */
  const appFilter = base.live?.apps ? searchParams.get("app") : null;
  const pickApp = (key: string | null) =>
    setSearchParams((now) => {
      const next = new URLSearchParams(now);
      if (key) next.set("app", key);
      else next.delete("app");
      return next;
    }, { replace: true });
  const withApps = (inputs: LiveInputs): LiveInputs =>
    base.live?.apps && inputs.apps && placed.type !== "apps.filter"
      ? { ...inputs, apps: narrowApps(inputs.apps, appFilter), appFilter }
      : inputs;
  const patch = perParam
    ? perProject
      ? project && projectLive && build
        ? build(inputsOf(projectLive, points, { param: placed.param, project }))
        : null
      : server && build
        ? build(inputsOf(portfolio, points, { param: placed.param, server }))
        : null
    : live.liveTypes.has(placed.type) && build
      ? build(withApps(inputsOf(live, points, {})))
      : null;
  // Real numbers replace the sample ones in place, so the card's layout does
  // not change when a provider connects — only what it is showing.
  const isLive = perParam ? patch !== null : live.liveTypes.has(placed.type);
  // Presentation metadata is reusable; sample data never enters a live card.
  // THE NAME CARRIES THE PICKER'S WINDOW before the patch is laid over it, so
  // a builder that has to say a different span — churn under "all" is the
  // ninety-day row — can still name it; see lib/window.
  const def: Widget = plainDeep(measuredWidget({ ...base, name: widgetName(base, live.window) }, patch));
  /* THE VENTURE'S NAME GOES ON THE CARD HERE, after the builder has had its
     say, so "Search · 28d" reads "Search · 28d · Example App 1" whether the
     builder answered or declined — a card with nothing to draw still has to
     say whose nothing it is. */
  const title = venture
    ? `${def.name} · ${venture.name}`
    : server
      ? `${def.name} · ${server.label}`
      : def.name;

  // "No change" and "not enough history to say" are different claims. A sample
  // widget with delta 0 means the first; a live one measured twice in an hour
  // means the second, and it should say nothing rather than imply a flat line.
  // Over ALL TIME there is no previous window to have changed against, so a
  // live card says nothing there too — a dash rather than a zero.
  const trend = isLive && hasPrevious(live.window) ? (patch?.delta ?? deltaOver(points)) : null;

  // Positive is not always good: churn, spend and latency read the other way.
  const good = trend ? (def.invert ? trend < 0 : trend > 0) : null;

  /*
    A SCOPED CARD WITH NOTHING BEHIND IT SAYS SO, INSTEAD OF SHOWING A SAMPLE.

    On the global board a catalog sample is a placeholder for a provider that
    is not connected yet, and everybody reads it as one. Under a venture's name
    it is not a placeholder at all — it is "this venture had 60,912
    impressions", in the same typeface as the cards that measured something.
    So a narrowed card whose builder could not answer draws a sentence instead,
    and the sentence separates the two reasons: the provider measured the
    portfolio and none of it was this venture's, or the provider has never
    reported anything to narrow.
  */
  const report = Object.keys(base.live ?? {}).find(key => key !== "metric");
  const sourceKey = report ?? (base.live?.metric ? `metric:${base.live.metric}` : base.src);
  const sourceState = live.sourceStates[sourceKey];
  const unavailable = live.error ? `Server unavailable: ${live.error}`
    : sourceState === "error" ? `Could not refresh ${src.name}: ${live.sourceErrors[sourceKey] ?? "Try again."}`
    : sourceState === "disconnected" ? `Connect ${src.name} to see this metric.`
    : live.loading ? "Loading…" : `No measurements collected from ${src.name} yet.`;
  /*
    A PER-PROJECT CARD HAS FOUR WAYS TO BE EMPTY, and they are four different
    sentences: no venture chosen yet, a venture that has since been deleted,
    a venture with no website to narrow to, and a venture the source has
    nothing for. The last is told apart from "the source has nothing at all"
    by whether the portfolio document is there — a builder declining over a
    narrowed document with the portfolio one present means this venture had
    no rows, which is a finding rather than a fault.
  */
  const hasPortfolioDoc = !!report && !!(portfolio as unknown as Record<string, unknown>)[report];
  /*
    A PER-SERVER CARD HAS THREE WAYS TO BE EMPTY and they are three different
    sentences: no box chosen, a box that has left the fleet since the card was
    placed, and a box the probe has nothing to say about. The last is the
    interesting one — a machine that stopped answering ssh keeps its card and
    its name, and the card reports the silence instead of the numbers.
  */
  const emptyServer = !placed.param
    ? "Pick a server: edit the board and choose one in this card's header."
    : !server
      ? "This card's server is no longer in the fleet. Pick another in edit mode."
      : isLive
        ? null
        : portfolio.boxes
          ? `Nothing measured for ${server.label} yet.${server.box.error ? ` The last probe said: ${server.box.error}` : ""}`
          : unavailable;
  const empty = perParam
    ? perProject
      ? !placed.param
        ? "Pick a venture: edit the board and choose one in this card's header."
        : !venture
          ? "This card's venture is no longer in the workspace. Pick another in edit mode."
          : !venture.host
            ? `${venture.name} has no website yet, so there is nothing to narrow to.`
            : isLive
              ? null
              : hasPortfolioDoc
                ? `Nothing for ${venture.name} (${venture.host}) in ${src.name}.`
                : unavailable
      : emptyServer
    : narrowed && !isLive && scope
      ? scope.base.liveTypes.has(placed.type)
        ? `Nothing for ${scope.label} in ${src.name}.`
        : `Nothing collected from ${src.name} yet, so there is nothing to narrow.`
      : !isLive ? unavailable : null;
  const failedSource = Object.keys(base.live ?? {}).find(key =>
    live.sourceStates[key === "metric" ? `metric:${base.live?.metric}` : key] === "error");
  /* THE APP PICKER sits across the board with no card around it, and stays
     in view while the cards under it scroll. */
  if (base.kind === "appfilter")
    return (
      <div
        {...dragHandlers}
        className={cn(
          "bg-background/95 sticky top-0 z-20 col-span-12 -mx-1 flex items-center gap-2 px-1 py-1.5 backdrop-blur",
          editing && "cursor-grab touch-none bg-control rounded-xl select-none",
        )}
      >
        {patch?.appsDoc ? (
          <AppFilter apps={patch.appsDoc.apps} selected={searchParams.get("app")} onPick={pickApp} />
        ) : (
          <span className="text-muted-foreground text-[12.5px]">Connect App Store Connect or Google Play to pick an app.</span>
        )}
        {editing && (
          <button title="Remove" onClick={(e) => { e.stopPropagation(); onRemove(); }} className="text-muted-foreground ml-auto p-1">
            <Trash2 className="size-3.5" strokeWidth={1.6} />
          </button>
        )}
      </div>
    );
  /* A SECTION HEADING has no data and no card: a title across the grid. In
     edit mode it keeps the move and remove controls every card has. */
  if (base.kind === "heading")
    return (
      <div
        {...dragHandlers}
        className={cn(
          "col-span-12 flex items-end gap-3 px-1 pt-5 pb-0.5",
          editing && "cursor-grab touch-none bg-control rounded-xl select-none",
          dragging && "opacity-35",
        )}
      >
        <BrandTile icon={src.icon} name={src.name} mono={src.mono} tint={src.tint} className="size-6 rounded-md" glyphClassName="size-[13px] text-[11px]" />
        <div className="min-w-0">
          <h2 className="type-section">{base.name}</h2>
          {base.sub && <p className="text-muted-foreground type-small">{base.sub}</p>}
        </div>
        {editing && (
          <div className="widget-action ml-auto flex gap-px">
            <button aria-label={`Move ${base.name} earlier`} className="p-1" onClick={() => onMove?.(-1)}>←</button>
            <button aria-label={`Move ${base.name} later`} className="p-1" onClick={() => onMove?.(1)}>→</button>
            <button
              title="Remove"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              className="text-muted-foreground hover:bg-control hover:text-foreground grid place-items-center size-7 rounded-full"
            >
              <Trash2 className="size-3.5" strokeWidth={1.6} />
            </button>
          </div>
        )}
      </div>
    );
  if (base.presentation?.startsWith("server-")) return <ServerWidget def={def} placed={placed} empty={empty}
    portfolioWide={!!scope && !narrowed}
    stale={!!failedSource || !!live.error} error={live.sourceErrors[failedSource ?? sourceKey] ?? live.error}
    editing={editing} onCycleWidth={onCycleWidth} onRemove={onRemove} onMove={onMove} onToggleDetail={onToggleDetail}
    onSetHidden={onSetHidden}
    dragHandlers={dragHandlers} dragging={dragging} dropSide={dropSide} />;
  if (base.presentation) return <OverviewWidget def={def} title={title} placed={placed} empty={empty}
    stale={!!failedSource || !!live.error} error={live.sourceErrors[failedSource ?? sourceKey] ?? live.error}
    editing={editing} onCycleWidth={onCycleWidth} onRemove={onRemove} onMove={onMove} onToggleDetail={onToggleDetail}
    dragHandlers={dragHandlers} dragging={dragging} dropSide={dropSide} />;
  /* A near-black brand tints nothing on the dark theme; its bars fall back
     to the chart's own colour (see lib/readableColour). */
  const brandHex = src.icon ? BRAND_ICONS[src.icon]?.hex : src.tint;
  const brand = isVeryDark(brandHex) ? undefined : brandHex;

  return (
    <div
      {...dragHandlers}

      className={cn(
        widgetSpanClass(placed, base),
        "surface group relative flex min-h-[116px] flex-col p-4 transition-colors sm:px-5 sm:py-4.5",
        editing && "hover:bg-card-hover cursor-grab touch-none select-none",
        dragging && "cursor-grabbing opacity-35",
        dropSide && "drag-destination",
        dropSide === "before" &&
          "before:bg-foreground before:absolute before:top-1.5 before:-left-1.5 before:bottom-1.5 before:w-0.5 before:rounded-sm before:content-['']",
        dropSide === "after" &&
          "after:bg-foreground after:absolute after:top-1.5 after:-right-1.5 after:bottom-1.5 after:w-0.5 after:rounded-sm after:content-['']",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        {!src.joined && (
          <BrandTile
            icon={src.icon}
            name={src.name}
            mono={src.mono}
            tint={src.tint}
            className="size-5 rounded-md"
            glyphClassName="size-[11px] text-[10px]"
          />
        )}
        {/* NAME, TAG AND LIVE DOT STAY ON ONE LINE. The header wraps, and a
            one-column tile is narrow enough that a tag pushed the dot onto a
            line of its own under the name. The three are one group with the
            name the only thing allowed to give, so a long name truncates
            rather than the dot dropping. */}
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="type-card truncate">
            {def.nameLink && title.includes(def.nameLink.text) ? (
              <>
                {title.slice(0, title.indexOf(def.nameLink.text))}
                <Link
                  to={def.nameLink.to}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="underline underline-offset-2 hover:text-foreground"
                  title="Set under Settings → Usage limits"
                >
                  {def.nameLink.text}
                </Link>
                {title.slice(title.indexOf(def.nameLink.text) + def.nameLink.text.length)}
              </>
            ) : (
              title
            )}
          </span>
          {/* WHAT KIND OF NUMBER, in a word — "measured", "est.", "metered".
              Only a builder sets one, so it is only ever on a live card; see
              Widget.tag. */}
          {/* Not beside the venture picker: in edit mode a per-project
              card's header holds the picker, and a tag as well left the
              name four letters long. The tag is for reading, not editing. */}
          {isLive && def.tag && !(editing && perParam) && (
            <span className="text-muted-foreground bg-control shrink-0 rounded-[5px] px-1.5 text-[11.5px] leading-[18px]">
              {def.tag}
            </span>
          )}
          {isLive && (
            <span
              className={cn("size-1.5 shrink-0 rounded-full", sourceState === "error" || live.error ? "bg-warn" : "bg-ok")}
              title={`${sourceState === "error" || live.error ? "Refresh failed; showing last reading" : "Live"}: ${describeCollected(collectedAt(base.src, live))}`}
            />
          )}
        </span>
        {def.configLink && !editing && (
          <Link
            to={def.configLink.to}
            className="text-muted-foreground hover:text-foreground ml-auto shrink-0 text-[12px] underline underline-offset-2"
          >
            {def.configLink.label}
          </Link>
        )}
        {scope && !narrowed && !perParam && (
          <span
            title={`This figure has no per-site breakdown, so it is the whole portfolio rather than ${scope.label}.`}
            className="text-muted-foreground bg-control shrink-0 rounded-[5px] px-1.5 text-[11.5px] leading-[18px]"
          >
            portfolio
          </span>
        )}
        {/* THE VENTURE PICKER, in edit mode, on a per-project card. A select
            rather than a dialog because there are twenty ventures and one
            choice; it stops the pointer so the grab handle around it does
            not start a drag. */}
        {editing && perParam && paramKind && (
          <SelectField
            aria-label={`${PARAM_NOUN[paramKind]} for ${def.name}`}
            value={placed.param ?? ""}
            onValueChange={(value) => onSetParam?.(value || undefined)}
            onPointerDown={(e) => e.stopPropagation()}
            className="h-7 max-w-[132px] shrink-0 text-[12px]"
          >
            <SelectOption value="">Pick a {PARAM_NOUN[paramKind]}…</SelectOption>
            {paramChoices(paramKind, {
              ventures: state.ventures,
              /* THE PORTFOLIO DOCUMENT, not the narrowed one. Inside a venture
                 board the fleet is filtered to that venture's linked boxes, and
                 a picker that could only offer those would be a picker that
                 hides most of the machines. */
              fleet: portfolio.boxes,
            }).map((choice) => (
              <SelectOption key={choice.id} value={choice.id}>
                {choice.name}
              </SelectOption>
            ))}
          </SelectField>
        )}
        {editing && (
          <div className="widget-action ml-auto flex gap-px">
            {onToggleDetail && <button type="button" className="p-1 text-muted-foreground" title={placed.detail ? "Show on main dashboard" : "Move to details"} aria-label={`${placed.detail ? "Show on main dashboard" : "Move to details"}: ${def.name}`} onClick={onToggleDetail}><ChevronDown className={cn("size-3.5",placed.detail && "rotate-180")}/></button>}
            <button aria-label={`Move ${def.name} earlier`} className="p-1" onClick={() => onMove?.(-1)}>←</button>
            <button aria-label={`Move ${def.name} later`} className="p-1" onClick={() => onMove?.(1)}>→</button>
            <button
              title="Cycle width"
              onClick={(e) => {
                e.stopPropagation();
                onCycleWidth();
              }}
              className="text-muted-foreground hover:bg-control hover:text-foreground grid place-items-center size-7 rounded-full"
            >
              <UnfoldHorizontal className="size-3.5" strokeWidth={1.6} />
            </button>
            <button
              title="Remove"
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              className="text-muted-foreground hover:bg-control hover:text-foreground grid place-items-center size-7 rounded-full"
            >
              <Trash2 className="size-3.5" strokeWidth={1.6} />
            </button>
          </div>
        )}
      </div>

      <div
        className={cn(
          "pt-2.5",
          def.kind === "bars" ? "mt-auto" : def.kind !== "metric" && "mt-2.5",
        )}
      >
        {def.kind === "domain-search" && <DomainSearch />}
        {empty && def.kind !== "domain-search" && (
          <p className="text-muted-foreground type-small">
            {empty}
          </p>
        )}

        {!empty && def.kind === "metric" && (
          <>
            {/* EVERY HEADLINE FIGURE IS SET THE SAME, semibold, whether it is
                money, tokens or days: at the old regular weight the ones that
                were not money read as captions beside the bills. */}
            <div
              className="type-figure"
            >
              <Figure text={def.value ?? ""} />
            </div>
            {/*
              THE JUDGEMENT ON ITS OWN LINE, THE SENTENCE UNDER IT. "watch" and
              the subtitle used to share one flex row, and a long subtitle
              beside a tone word wrapped mid-phrase in the width a single tile
              has. The word is a verdict and the sentence is its reason; they
              read better as two lines than as one that breaks wherever it
              happens to run out of room.
            */}
            {(trend !== null || (def.tone && def.tone !== "ok")) && (
            <div className="text-muted-foreground type-small mt-1 flex items-center gap-1.5">
              {trend !== null && trend !== 0 && (
                <span
                  className={cn(
                    "font-medium",
                    good ? "text-ok" : "text-destructive",
                  )}
                >
                  {trend > 0 ? "+" : ""}
                  {trend}
                  {isLive ||
                  (def.series &&
                    Math.abs(trend) >= 1 &&
                    !String(def.value).includes("%"))
                    ? "%"
                    : ""}
                </span>
              )}
              {trend === 0 && <span>no change</span>}
              {/* A judged figure carries the word as well as the colour, the
                  same reason the status dots are never alone. */}
              {def.tone && def.tone !== "ok" && (
                <span
                  className={cn(
                    "font-medium",
                    def.tone === "warn" ? "text-warn" : "text-destructive",
                  )}
                >
                  {def.tone === "bad" ? "Act now" : "Watch"}
                </span>
              )}
            </div>
            )}
            {def.sub && (
              <div className="text-muted-foreground mt-0.5 type-small">
                {def.sub}
              </div>
            )}
            {def.series && (
              <Sparkline
                series={def.series}
                at={def.seriesAt}
                unit={def.unit}
              />
            )}
          </>
        )}

        {!empty && def.kind === "bars" && def.bars && (
          <Bars
            values={def.bars}
            barLabels={def.barLabels}
            labels={def.labels}
            marks={def.marks}
            tint={brand}
          />
        )}

        {!empty && def.kind === "rows" && def.rows && (
          <div className="mt-2 flex flex-col gap-1.5">
            {def.rows.map(([k, v], i) => (
              <div key={k} className="flex items-baseline gap-2 text-[13px]">
                {def.marks?.[i] && <ModelMark name={def.marks[i]!} size={14} className="self-center" />}
                {def.rowHosts?.[i] && <HostMark host={def.rowHosts[i]} size={14} className="self-center" fallback />}
                <span className="truncate">{k}</span>
                <span className="text-muted-foreground ml-auto text-[12.5px] whitespace-nowrap tabular-nums">
                  {v}
                </span>
              </div>
            ))}
          </div>
        )}

        {!empty && def.kind === "adgallery" && def.adCards && (
          <AdGallery ads={def.adCards} caption={def.caption} />
        )}

        {!empty && def.kind === "sitegrid" && def.siteCards && (
          <SiteGrid sites={def.siteCards} quiet={def.quietSites} caption={def.caption} />
        )}

        {!empty && def.kind === "threads" && def.threads && (
          <ThreadCards threads={def.threads} caption={def.caption} />
        )}

        {!empty && def.kind === "appgrid" && def.appsDoc && (
          <AppGrid apps={def.appsDoc.apps} selected={searchParams.get("app")} onPick={pickApp} />
        )}

        {!empty && def.kind === "reviews" && def.appsDoc && (
          <ReviewList reviews={def.appsDoc.reviews} apps={def.appsDoc.apps} />
        )}

        {!empty && def.kind === "sitetiles" && def.sites && (
          <SiteTiles sites={def.sites} caption={def.caption} />
        )}

        {!empty && PICTURES.has(def.kind) && <Picture def={def} />}

        {!empty && def.kind === "daily" && def.daily && (
          <DailyBars days={def.daily} unit={def.unit ?? "count"} caption={def.caption} split={def.dailySplit} open={def.dailyOpen} />
        )}

        {!empty && def.kind === "chart" && (
          <Chart
            series={def.chart ?? []}
            unit={def.unit ?? "percent"}
            caption={def.caption}
          />
        )}

        {!empty && def.kind === "meters" &&
          (def.meters?.length ? (
            <div className="mt-1 flex flex-col gap-1.5">
              {/* Tighter than the old gap-2.5 because the rows now carry
                  their own padding for the hover highlight: 2px + 6px + 2px
                  is the same ten pixels of air the column had before. */}
              {def.meters.map((m) => (
                <MeterRow key={m.label} meter={m} />
              ))}
            </div>
          ) : (
            <p className="text-muted-foreground type-small mt-2">
              No samples yet. The collector writes these the first time it runs.
            </p>
          ))}

        {!empty && def.kind === "donut" &&
          (def.slices?.length ? (
            <Donut slices={def.slices} center={def.center} caption={def.caption} />
          ) : (
            <p className="text-muted-foreground type-small mt-2">Nothing measured yet.</p>
          ))}

        {!empty && def.kind === "ranked" &&
          (def.ranked?.length ? (
            <Ranked rows={def.ranked} caption={def.caption} max={def.rankedMax} limit={def.rankedLimit} />
          ) : (
            <p className="text-muted-foreground type-small mt-2">Nothing measured yet.</p>
          ))}

        {!empty && def.kind === "dumbbell" &&
          (def.dumbbell?.length ? (
            <Dumbbell rows={def.dumbbell} names={def.names} log={def.log} caption={def.caption} />
          ) : (
            <p className="text-muted-foreground type-small mt-2">Nothing measured yet.</p>
          ))}

        {!empty && def.kind === "profile" &&
          (def.figures?.length ? (
            <Profile
              figures={def.figures}
              series={def.series}
              at={def.seriesAt}
              unit={def.unit}
              rows={def.rows}
              caption={def.caption}
            />
          ) : (
            <p className="text-muted-foreground type-small mt-2">Nothing measured yet.</p>
          ))}

        {!empty && def.kind === "runway" &&
          (def.runway?.length ? (
            <Runway
              rows={def.runway}
              thresholds={def.thresholds ?? { warn: 30, crit: 7 }}
              cap={def.cap ?? 400}
              caption={def.caption}
            />
          ) : (
            <p className="text-muted-foreground type-small mt-2">
              No dated renewals yet.
            </p>
          ))}

        {!empty && def.kind === "proportion" && (
          <>
            {/* The hero, when the builder gave one, at the metric's own
                sizes: a proportion tile IS a metric tile with the whole the
                figure divides drawn under it. */}
            {def.value && (
              <div
                className="type-figure"
              >
                <Figure text={def.value} />
              </div>
            )}
            {def.tone && def.tone !== "ok" && (
              <div className={cn("mt-1 text-[12.5px] font-medium", def.tone === "warn" ? "text-warn" : "text-destructive")}>
                {def.tone === "bad" ? "Act now" : "Watch"}
              </div>
            )}
            {def.sub && (
              <div className="text-muted-foreground mt-0.5 type-small">{def.sub}</div>
            )}
            {def.parts?.length ? (
              <Proportion parts={def.parts} label={def.partsLabel} />
            ) : (
              <p className="text-muted-foreground type-small mt-2">Nothing to divide yet.</p>
            )}
            {def.series && def.series.length > 1 && (
              <div className="mt-2.5">
                {def.seriesLabel && (
                  <p className="text-muted-foreground type-meta">{def.seriesLabel}</p>
                )}
                <Sparkline series={def.series} at={def.seriesAt} unit={def.unit} />
              </div>
            )}
            {!!def.ranked?.length && (
              <div className="mt-2.5">
                <Ranked rows={def.ranked} />
              </div>
            )}
            {/* Two columns only on a card wide enough to hold them: a
                narrow tile folds a pair of columns into unreadable halves. */}
            {!!def.rows?.length && (
              <div className={cn("mt-3 grid gap-x-6 gap-y-1.5", placed.w === 4 && "sm:grid-cols-2")}>
                {def.rows.map(([k, v]) => (
                  <div key={k} className="flex items-baseline gap-2 text-[13px]">
                    <span className="truncate">{k}</span>
                    <span className="text-muted-foreground ml-auto text-[12.5px] whitespace-nowrap tabular-nums">{v}</span>
                  </div>
                ))}
              </div>
            )}
            {def.caption && (
              <p className="text-muted-foreground mt-2 type-meta">{def.caption}</p>
            )}
          </>
        )}

        {!empty && def.kind === "waterfall" &&
          (def.steps?.length ? (
            <>
              <Waterfall steps={def.steps} />
              {!!def.rows?.length && (
                <div className="mt-2 flex flex-col gap-1.5">
                  {def.rows.map(([k, v]) => (
                    <div key={k} className="flex items-baseline gap-2 text-[13px]">
                      <span className="truncate">{k}</span>
                      <span className="text-muted-foreground ml-auto text-[12.5px] whitespace-nowrap tabular-nums">{v}</span>
                    </div>
                  ))}
                </div>
              )}
              {def.caption && (
                <p className="text-muted-foreground mt-2 type-meta">{def.caption}</p>
              )}
            </>
          ) : (
            <p className="text-muted-foreground type-small mt-2">Nothing moved yet.</p>
          ))}

        {/* ONE BRANCH PER KIND, and this one was two. The feed case was added
            here and again below the table case — one merge, two identical
            blocks — and because a kind check is not exclusive of itself, every
            feed card on every board drew its whole list, its caption, and then
            its whole list again. Deleting the duplicate is the fix; the
            surviving block is the one whose empty state matched the table's
            contract. */}
        {!empty && def.kind === "feed" &&
          (def.feed?.length ? (
            <Feed items={def.feed} caption={def.caption} />
          ) : (
            <p className="text-muted-foreground type-small mt-2">
              {/* A builder that LOOKED and found nothing says what it looked
                  for ("Nothing published in the last 7 days") — the same
                  contract the table kind keeps. */}
              {def.caption ?? "Nothing published yet."}
            </p>
          ))}

        {!empty && def.kind === "gallery" &&
          (def.gallery?.length ? (
            <Gallery items={def.gallery} shape={def.galleryShape} caption={def.caption} />
          ) : (
            <p className="text-muted-foreground type-small mt-2">{def.caption ?? "Nothing to show yet."}</p>
          ))}

        {!empty && def.kind === "table" &&
          (def.table?.length ? (
            <>
              <Figures headers={def.headers ?? []} rows={def.table} marks={def.marks} tones={def.rowTones} hosts={def.rowHosts} lines={def.rowLines} />
              {def.caption && (
                <p className="text-muted-foreground mt-2 type-meta">{def.caption}</p>
              )}
            </>
          ) : (
            <p className="text-muted-foreground type-small mt-2">
              {/* A builder that measured an EMPTY table says what it found
                  ("No charges in this window") rather than the default. */}
              {def.caption ?? "Nothing measured yet."}
            </p>
          ))}

        {!empty && def.kind === "statuses" && def.statuses && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {def.statuses.map(([label, tone]) => (
              <span
                key={label}
                className="flex items-center gap-1.5 text-[12.5px]"
              >
                <i
                  className={cn(
                    "size-1.5 rounded-full",
                    tone === "ok" && "bg-ok",
                    tone === "warn" && "bg-warn",
                    tone === "bad" && "bg-destructive",
                  )}
                />
                {label}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * A tile's headline, with the cents a size down when it is money.
 *
 * The cost pages this board is modelled on set the dollars at full size and
 * the cents at about half, in the softer ink: the dollars are the message and
 * the cents are the audit trail, and at one size "US$1,015.36" reads as a
 * bigger number than it is. Anything `splitMoney` does not recognise — a
 * count, a duration, a percentage, a dash — is drawn exactly as it came.
 */
function Figure({ text }: { text: string }) {
  const parts = splitMoney(text);
  if (!parts) return <>{text}</>;
  return (
    <>
      {parts.whole}
      <span className="text-muted-foreground text-[0.5em] font-medium">{parts.cents}</span>
    </>
  );
}

const PICTURES = new Set<Widget["kind"]>(["story", "swing", "crowd", "waffle", "versus", "trends", "grades"]);
/** The growth boards' pictures. One with nothing in it says why, in words. */
function Picture({ def }: { def: Widget }) {
  const { caption } = def;
  if (def.story?.length) return <Story rows={def.story} caption={caption} />;
  if (def.swing?.length) return <Swing rows={def.swing} caption={caption} />;
  if (def.crowd?.length) return <Crowd groups={def.crowd} caption={caption} />;
  if (def.waffle?.length) return <Waffle items={def.waffle} caption={caption} />;
  if (def.versus?.length) return <Versus rows={def.versus} names={def.names ?? ["Before", "After"]} caption={caption} />;
  if (def.trends?.length) return <Trends tiles={def.trends} caption={caption} />;
  if (def.grades?.length) return <Grades rows={def.grades} heads={def.gradeHeads ?? ["", [], ""]} caption={caption} />;
  return <p className="text-muted-foreground type-small mt-2">{caption ?? "Nothing measured yet."}</p>;
}

/** A collection time in words, or the honest absence of one. */
function describeCollected(at: string | null): string {
  return at ? `collected ${ago(at)}` : "when this was collected is not reported";
}
