import { useReorderMotion } from "@/hooks/useReorderMotion";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Disclosure } from "@/components/Disclosure";
import { cycleWidgetWidth } from "@/lib/widgetLayout";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Copy, Pencil, Plus, Search, Trash2, Ellipsis, RefreshCw } from "lucide-react";
import { moveTo, slotFor, type Rect } from "@/lib/dragOrder";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandTile } from "@/components/BrandTile";
import { InfoHint } from "@/components/InfoHint";
import { PageHeader } from "@/components/PageHeader";
import { WidgetCard } from "@/components/WidgetCard";
import { DashboardAlertList } from "@/components/DashboardAlertList";
import { useDashboardAlerts } from "@/hooks/useDashboardAlerts";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  defaultWidth,
  uid,
  useStore,
  type Dashboard,
  type PlacedWidget,
} from "@/lib/store";
import { collectedAt, useLive } from "@/lib/live";
import { widgetName, windowWords } from "@/lib/window";
import { SOURCES, WIDGETS } from "@/data/widgets";
import { PARAM_BADGE, PARAM_NOUN, paramChoices, paramKindOf } from "@/lib/params";

/**
 * ONE DASHBOARD, WHEREVER IT LIVES.
 *
 * Two pages draw a board — the global set at /dashboards/<board> and a
 * venture's at /ventures/<slug>/dashboards/<board> — and they are the SAME
 * BOARD: the same grid, the same edit panel, the same drag, the same delete.
 * Five hundred lines is too many to keep two of in step.
 *
 * WHAT THE CALLER OWNS is the chrome above it: the tab strip (the global page's
 * is a strip of boards; a venture's is Overview plus its boards) and the
 * "New dashboard" control that goes with it. Those genuinely differ, so they
 * are the caller's, and everything below the title line is here.
 *
 * `basePath` is what makes the links work in both places, and `ventureId` is
 * what a copy or a new board is filed under. The narrowing itself is NOT done
 * here: the venture page wraps this in a `ScopeProvider` and the cards read it
 * through the live context, which is why nothing below knows a venture exists.
 */

const scrollPositions = new Map<string, number>();

export function BoardView({
  board,
  basePath,
  homePath,
  ventureId,
  scopeNote,
  pageControls,
}: {
  board: Dashboard;
  /** Where this board's siblings live: "/dashboards" or
   *  "/ventures/<slug>/dashboards". */
  basePath: string;
  /** Where to go when the last board in this scope is deleted. */
  homePath: string;
  /** The venture this board belongs to, or null for the global set. */
  ventureId: string | null;
  /** One clause under the title saying what the numbers were narrowed to —
   *  "scoped to example.com", or why they were not. */
  scopeNote?: string;
  /** Given when this board IS the page rather than part of one: the board then
   *  draws the page header, with these controls in it. */
  pageControls?: ReactNode;
}) {
  const { state, renameDashboard, deleteDashboard, copyDashboard, setWidgets } =
    useStore();
  const live = useLive();
  const dashboardAlerts=useDashboardAlerts();
  const navigate = useNavigate();
  const { state: nav } = useLocation();
  /*
    A board made a second ago opens with the palette out — a dashboard is
    created in order to put something on it. The signal travels in the
    navigation rather than in a store field, because it is true of one arrival
    at this URL and not of the board: coming back to the same address later, or
    reloading it, should not reopen the panel.
  */
  const [editing, setEditing] = useState(
    (nav as { editing?: boolean } | null)?.editing === true,
  );
  /*
    AND THE SIGNAL IS SPENT ON ARRIVAL. Browsers keep navigation state across
    a reload, so the flag that meant "you just made this board" was still
    there every time the page was refreshed, and the panel opened on a board
    made a month ago. Replacing the entry with no state the moment it has
    been read leaves the address intact and the flag gone.
  */
  useEffect(() => {
    if ((nav as { editing?: boolean } | null)?.editing === true)
      navigate(`${window.location.pathname}${window.location.search}`, { replace: true, state: null });
    // Once, on arrival: the flag is read into state above and never again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [q, setQ] = useState("");
  /** The per-project palette row whose venture list is open, by widget id. */
  const [pickFor, setPickFor] = useState<string | null>(null);
  const [moveNote, setMoveNote] = useState("");
  const [renaming, setRenaming] = useState(false);
  // Reset with the board, so leaving edit mode or switching boards never
  // returns you to a half-armed delete.
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const serverDashboard = board.widgets.some(w => WIDGETS[w.type]?.presentation?.startsWith("server-"));
  const copyTargets = [
    { id: null as string | null, name: "Global dashboards" },
    ...state.ventures.map((v) => ({ id: v.id as string | null, name: v.name })),
  ].filter((target) => target.id !== ventureId);
  /*
    DRAG, BY POINTER, TO ANYWHERE ON THE CANVAS.

    The first drag was the browser's own (`draggable`, dragover, drop): it
    could only land on another card, so the empty half of the canvas and the
    add-widget tile swallowed drops, and on a touch screen it did nothing at
    all. This one is a pointer session: grab a card, and on every move the
    slot under the pointer is computed from the other cards' rectangles
    (lib/dragOrder.ts) — between two cards, at a row's end, below the last
    row — marked with the same indicator, and applied on release. A ghost
    with the card's name follows the pointer so the eye has the thing it is
    moving. Buttons inside a card are not grab handles.
  */
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    id: string;
    side: "before" | "after";
  } | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; label: string } | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const cancelDrag = useRef<(() => void) | null>(null);
  const scrollKey = `${basePath}/${board.id}`;
  useReorderMotion(gridRef, board.widgets.map(w => w.id).join("|"), "data-widget-id");
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const saved = scrollPositions.get(scrollKey) ?? 0;
    el.scrollTop = saved;
    // Images and measurements can expand the restored board after mounting.
    let interacted = false;
    const stop = () => { interacted = true; };
    el.addEventListener("wheel", stop, { passive: true });
    el.addEventListener("pointerdown", stop);
    el.addEventListener("keydown", stop);
    const observer = new ResizeObserver(() => { if (!interacted) el.scrollTop = saved; });
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    const timer = setTimeout(() => observer.disconnect(), 1500);
    return () => { clearTimeout(timer); observer.disconnect(); el.removeEventListener("wheel", stop); el.removeEventListener("pointerdown", stop); el.removeEventListener("keydown", stop); };
  }, [scrollKey]);
  useEffect(() => () => cancelDrag.current?.(), []);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const run = gridRef.current?.animate([{ opacity: .6 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
    return () => run?.cancel();
  }, [live.window]);

  function grab(e: React.PointerEvent<HTMLDivElement>, id: string) {
    if (!editing || e.button !== 0 || (e.target as HTMLElement).closest("button, a, input, textarea, select, summary")) return;
    cancelDrag.current?.();
    const pointerId = e.pointerId, startX = e.clientX, startY = e.clientY;
    const label = WIDGETS[board.widgets.find(w => w.id === id)?.type ?? ""]?.name ?? "Widget";
    let dragging = false, x = startX, y = startY, frame = 0;
    slotRef.current = null;
    const update = () => {
      const rects: Rect[] = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("[data-widget-id]") ?? [])
        .filter(el => el.dataset.widgetId !== id).map(el => { const r = el.getBoundingClientRect(); return { id: el.dataset.widgetId!, left: r.left, top: r.top, width: r.width, height: r.height }; });
      const slot = slotFor(rects, x, y);
      slotRef.current = slot.index; setDropTarget(slot.mark); setGhost({ x, y, label });
    };
    const scroll = () => {
      const pane = scrollRef.current;
      if (pane) { const r = pane.getBoundingClientRect(); const speed = y < r.top + 45 ? -10 : y > r.bottom - 45 ? 10 : 0; if (speed) { pane.scrollTop += speed; update(); } }
      frame = requestAnimationFrame(scroll);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== pointerId) return;
      x = ev.clientX; y = ev.clientY;
      if (!dragging && Math.hypot(x-startX, y-startY) < 5) return;
      ev.preventDefault();
      if (!dragging) { dragging = true; setDragId(id); frame = requestAnimationFrame(scroll); }
      update();
    };
    const finish = (commit: boolean) => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up); document.removeEventListener("pointercancel", cancel); document.removeEventListener("keydown", key); window.removeEventListener("blur", cancel);
      if (commit && dragging && slotRef.current !== null) { setWidgets(board.id, moveTo(board.widgets, id, slotRef.current)); setMoveNote(`${label} moved to position ${slotRef.current + 1}`); }
      else if (dragging) setMoveNote("Move cancelled");
      setDragId(null); setDropTarget(null); setGhost(null); slotRef.current = null; cancelDrag.current = null;
    };
    const up = (ev: PointerEvent) => { if (ev.pointerId === pointerId) finish(true); };
    const cancel = () => finish(false);
    const key = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.preventDefault(); cancel(); } };
    cancelDrag.current = cancel;
    document.addEventListener("pointermove", move, { passive: false }); document.addEventListener("pointerup", up); document.addEventListener("pointercancel", cancel); document.addEventListener("keydown", key); window.addEventListener("blur", cancel);
  }

  const sources = useMemo(
    () =>
      new Set(board.widgets.map((w) => WIDGETS[w.type]?.src).filter(Boolean))
        .size,
    [board],
  );

  // How many of this board's widgets are showing measured numbers.
  const liveHere = board.widgets.filter((w) =>
    live.liveTypes.has(w.type),
  ).length;

  /**
   * How fresh this board is, in one clause.
   *
   * A board can draw on four providers read on four schedules, so the honest
   * summary is the STALEST of them — "the oldest reading here is nine minutes
   * old" is a claim about the whole board, where quoting the newest would let a
   * card collected this morning hide behind one collected a minute ago. With a
   * single source it is just that source's time, and with none that report one
   * the clause is omitted rather than guessed at.
   */
  const freshness = useMemo(() => {
    const stamps = [
      ...new Set(
        board.widgets
          .filter((w) => live.liveTypes.has(w.type))
          .map((w) => WIDGETS[w.type]?.src)
          .filter((src): src is string => !!src),
      ),
    ]
      .map((src) => collectedAt(src, live))
      .filter((at): at is string => !!at);

    if (!stamps.length) return null;
    const oldest = stamps.reduce((a, b) => (Date.parse(a) < Date.parse(b) ? a : b));
    return stamps.length > 1
      ? `, oldest collected ${ago(oldest)}`
      : `, collected ${ago(oldest)}`;
  }, [board, live]);

  function mutate(fn: (widgets: PlacedWidget[]) => PlacedWidget[]) {
    setWidgets(board.id, fn(board.widgets));
  }

  /** Where a board in a given scope lives. One function, so a copy always
   *  lands on an address that resolves. */
  function pathFor(target: string | null, slug: string) {
    if (!target) return `/dashboards/${slug}`;
    const venture = state.ventures.find((v) => v.id === target);
    return venture ? `/ventures/${venture.slug}/dashboards/${slug}` : `/dashboards/${slug}`;
  }

  const detailWidgets = board.widgets.filter(w => w.detail);
  const renderWidget = (w: PlacedWidget) => (
    <Fragment key={w.id}>
    {board.id === "d-overview" && !editing && WIDGETS[w.type]?.section && <h2 className="type-section col-span-12 mt-7 -mb-1">{WIDGETS[w.type]?.section}</h2>}
    <WidgetCard
      key={w.id}
      placed={w}
      editing={editing}
      onMove={direction => { const from = board.widgets.findIndex(x => x.id === w.id); const to = Math.max(0, Math.min(board.widgets.length - 1, from + direction)); setWidgets(board.id, moveTo(board.widgets, w.id, to)); setMoveNote(`${WIDGETS[w.type]?.name ?? "Widget"} moved to position ${to + 1}`); }}
      dragging={dragId === w.id}
      dropSide={dropTarget?.id === w.id ? dropTarget.side : null}
      onCycleWidth={() =>
        mutate((list) =>
          list.map((x) =>
            x.id === w.id ? { ...x, ...cycleWidgetWidth(x, WIDGETS[x.type]) } : x,
          ),
        )
      }
      onRemove={() =>
        mutate((list) => list.filter((x) => x.id !== w.id))
      }
      onToggleDetail={() => mutate(list => list.map(x => x.id === w.id ? { ...x, detail: !x.detail } : x))}
      onSetParam={(param) =>
        mutate((list) =>
          list.map((x) => (x.id === w.id ? { ...x, param } : x)),
        )
      }
      /* Removing a server card from the fleet widget is a widget edit like any
         other, so it takes the same road as width, order and param rather
         than reaching into the store from the card. An empty list drops the
         field again, so a board whose hidden hosts have all been restored is
         byte-for-byte the board it was before anything was hidden. */
      onSetHidden={(ids) =>
        mutate((list) =>
          list.map((x) =>
            x.id === w.id ? { ...x, hidden: ids.length ? ids : undefined } : x,
          ),
        )
      }
      dragHandlers={{
        "data-widget-id": w.id,
        onPointerDown: (e) => grab(e, w.id),
      } as React.HTMLAttributes<HTMLDivElement>}
    />
    </Fragment>
  );

  /* What the board is made of and how old it is. True, and worth one press
     rather than a line under every title. */
  const about = <>
    {board.id === "d-overview" && <p>Everything, briefly.</p>}
    <p>
      {serverDashboard
        ? live.boxes ? `${live.boxes.boxes.length} servers` : "Reading the fleet"
        : `${board.widgets.length} ${board.widgets.length === 1 ? "widget" : "widgets"} from ${sources} ${sources === 1 ? "service" : "services"}${liveHere > 0 ? `, ${liveHere} live` : ""}`}.
    </p>
    <p className="text-muted-foreground">Drawn over {windowWords(live.window)}{freshness ? `${freshness}` : ""}.{scopeNote ? ` ${scopeNote}.` : ""}</p>
  </>;
  const controls = <>
    {freshness && <span className="type-meta text-muted-foreground mr-1 hidden xl:inline">{freshness.replace(/^, (oldest )?collected/, "Collected")}</span>}
    <span role="status" className="sr-only">{live.loading ? live.pendingWindow ? `Updating to ${windowWords(live.pendingWindow)}. Still showing ${windowWords(live.window)}.` : "Refreshing readings" : "Readings updated"}</span>
    {pageControls}
    <Button variant="ghost" size="icon-sm" aria-label="Refresh" title={live.pendingWindow ? `Updating to ${windowWords(live.pendingWindow)}; showing ${windowWords(live.window)}` : "Refresh"} onClick={()=>{live.reload();dashboardAlerts.refresh();}} disabled={live.loading}><RefreshCw className={cn("size-4", live.loading && "animate-spin motion-reduce:animate-none")} strokeWidth={1.7}/></Button>
    <Button size="sm" variant={editing ? "default" : "outline"} onClick={() => { setEditing((e) => !e); setConfirmingDelete(false); }}>{editing ? "Done" : "Edit"}</Button>
    <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label="Dashboard actions"><Ellipsis className="size-4"/></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-48">
      <DropdownMenuItem onSelect={()=>setRenaming(true)}><Pencil className="size-4" strokeWidth={1.6}/>Rename</DropdownMenuItem>
      <DropdownMenuItem onSelect={()=>{setEditing(true);setCopyOpen(true);}}><Copy className="size-4" strokeWidth={1.6}/>Copy to</DropdownMenuItem>
      <DropdownMenuItem asChild><Link to={ventureId ? `${basePath}/new` : "/dashboards/new"}><Plus className="size-4" strokeWidth={1.6}/>New dashboard</Link></DropdownMenuItem>
    </DropdownMenuContent></DropdownMenu>
  </>;

  return (
    <>
      {pageControls !== undefined && <PageHeader title={board.name} info={about} actions={controls} />}
      <span role="status" className="sr-only">{moveNote}</span>
      <div className="flex min-h-0 flex-1">
        <div ref={scrollRef} onScroll={e => scrollPositions.set(scrollKey, e.currentTarget.scrollTop)} data-dashboard-scroll className={cn("dashboard-enter min-w-0 flex-1 overflow-y-auto px-4 pt-1.5 md:px-7", board.id === "d-overview" && "overview-dashboard", serverDashboard && "server-dashboard", editing ? "pb-[48vh] md:pb-20" : "pb-20")}>
          <div className="w-full max-w-[1440px]">
            {pageControls === undefined && <div className="mt-1 mb-5 flex flex-wrap items-center gap-x-2 gap-y-2">
              <h2 className="type-section min-w-0 truncate">{board.name}</h2>
              <InfoHint label={`About ${board.name}`} className="-ml-1">{about}</InfoHint>
              {scopeNote && <span className="type-small text-muted-foreground">{scopeNote}</span>}
              <div className="ml-auto flex items-center gap-1.5">{controls}</div>
            </div>}

            <DashboardAlertList boardId={board.id}/>
            <div ref={gridRef} className="grid grid-cols-12 gap-4" aria-busy={live.loading}>
              {!board.widgets.length && (
                <div className="text-muted-foreground col-span-full surface type-body px-5 py-11 text-center">
                  {editing
                    ? "Pick metrics from the panel on the right to build this dashboard."
                    : "Empty dashboard. Hit Edit to add widgets."}
                </div>
              )}

              {(editing ? board.widgets : board.widgets.filter(w => !w.detail)).map(renderWidget)}
              {!editing && detailWidgets.length > 0 && (
                <Disclosure className="col-span-12 mt-3" lazy bodyClassName="pt-4" summary={<>{serverDashboard ? "Uptime, hosting and detailed widgets" : "Detailed widgets"} · {detailWidgets.length}</>}>
                  <div className="grid grid-cols-12 gap-4">{detailWidgets.map(renderWidget)}</div>
                </Disclosure>
              )}

              {editing && (
                <button
                  onClick={() => setEditing(true)}
                  className="text-muted-foreground bg-control hover:bg-control-hover hover:text-foreground type-small col-span-12 flex min-h-[116px] flex-col items-center justify-center gap-2 rounded-2xl xl:col-span-4"
                >
                  <Plus className="size-4" strokeWidth={1.6} />
                  Add widget
                </button>
              )}
            </div>
          </div>
        </div>

        {ghost && (
          <div
            aria-hidden
            className="bg-card text-foreground pointer-events-none fixed z-50 type-small rounded-xl px-3 py-2 shadow-lg"
            style={{ left: ghost.x + 12, top: ghost.y + 12 }}
          >
            <span className="type-meta block text-muted-foreground">Release to place · Esc to cancel</span>{ghost.label}
          </div>
        )}
        {/*
          THE CATALOG SLIDES RATHER THAN APPEARING.

          It used to be mounted on `editing` and unmounted off it, which meant
          300px of panel arrived in one frame and the canvas beside it jumped a
          column narrower with no motion to connect the two — the same abrupt
          swap the worker page's settings had. It is kept mounted now and moved:
          off the bottom on a phone, out to nought width on a desktop, with the
          transform and the size on the same transition so the canvas reflows
          alongside it instead of after it.

          `inert` AND `aria-hidden` GO WITH THE TRANSFORM, because a panel that
          is merely off-screen is still in the tab order and still read out. The
          borders go with it too: a zero-width column with a border-left is a
          stray hairline down the middle of a board nobody is editing.
        */}
        <aside
          aria-hidden={!editing}
          inert={!editing || undefined}
          className={cn(
            "bg-sidebar fixed inset-x-0 bottom-0 z-30 flex flex-col overflow-hidden transition-all duration-200 motion-reduce:transition-none ease-out md:static md:max-h-none md:shrink-0",
            editing
              ? "max-h-[42vh] translate-y-0 md:w-[300px] md:translate-x-0"
              : "max-h-0 translate-y-full md:w-0 md:translate-x-full",
          )}
        >
            <div className="px-4 pt-4 pb-2.5">
              <div className="type-card">Add a widget</div>
              <p className="text-muted-foreground mt-0.5 text-[12.5px]">
                Every metric your connected plugins report. Click to place, drag
                on the canvas to reorder.
              </p>
              <div className="relative mt-2.5">
                <Search
                  className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
                  strokeWidth={1.6}
                />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search metrics…"
                  className="h-8 pl-8 text-[13.5px]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-3 pt-2.5 pb-6">
              {Object.entries(SOURCES).map(([srcId, src]) => {
                const needle = q.trim().toLowerCase();
                const items = Object.entries(WIDGETS).filter(
                  ([, def]) =>
                    def.src === srcId &&
                    (!needle ||
                      `${def.name} ${src.name} ${def.presentation ? "overview workdash" : ""}`.toLowerCase().includes(needle)),
                );
                if (!items.length) return null;

                return (
                  <div key={srcId} className="mb-3.5">
                    <div className="flex items-center gap-2 px-1 pt-1 pb-1.5">
                      <BrandTile
                        icon={src.icon}
                        name={src.name}
                        mono={src.mono}
                        tint={src.tint}
                        className="size-5 rounded-md"
                        glyphClassName="size-[11px] text-[10px]"
                      />
                      <span className="text-[12.5px]">{src.name}</span>
                      {!src.connected && (
                        <span className="text-muted-foreground ml-auto text-[11.5px]">
                          not connected
                        </span>
                      )}
                    </div>

                    {items.map(([key, def]) => {
                      const added = board.widgets.some((w) => w.type === key);
                      /*
                        A PER-PROJECT WIDGET IS ADDED WITH ITS VENTURE. The
                        row opens into the venture list and each venture is
                        one click — "Search · Example App 1" lands on the board
                        already narrowed, rather than as a card that has to
                        be found again and given a venture in its header.
                        The same widget for a second venture is a second
                        card, so "added" is said per venture, not per row.
                      */
                      const kind = paramKindOf(def);
                      const per = kind !== null;
                      const addedFor = new Set(
                        board.widgets.filter((w) => w.type === key).map((w) => w.param),
                      );
                      /* THE CHOICES COME FROM WHEREVER THAT KIND LIVES —
                         ventures out of the workspace, boxes out of the live
                         fleet document. See lib/params for why they are not
                         one list. */
                      const choices = kind
                        ? paramChoices(kind, { ventures: state.ventures, fleet: live.boxes })
                        : [];
                      return (
                        <div key={key}>
                          <button
                            disabled={!src.connected}
                            aria-expanded={per ? pickFor === key : undefined}
                            onClick={() =>
                              per
                                ? setPickFor((open) => (open === key ? null : key))
                                : mutate((list) => [
                                    ...list,
                                    { id: uid("w"), type: key, w: defaultWidth(key) },
                                  ])
                            }
                            className={cn(
                              "hover:bg-control flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13.5px]",
                              added && !per && "text-muted-foreground",
                              !src.connected && "pointer-events-none opacity-45",
                            )}
                          >
                            <span className="truncate">{widgetName(def, live.window)}</span>
                            {per && kind && (
                              <span className="text-muted-foreground shrink-0 bg-control rounded-[5px] px-1.5 text-[11.5px] leading-[18px]">
                                {PARAM_BADGE[kind]}
                              </span>
                            )}
                            <span
                              className={cn(
                                "text-muted-foreground ml-auto shrink-0 text-[11.5px]",
                                added && "text-ok",
                              )}
                            >
                              {per && kind
                                ? added
                                  ? `${addedFor.size} added`
                                  : pickFor === key ? `pick a ${PARAM_NOUN[kind]}` : "choose…"
                                : added ? "added" : def.kind}
                            </span>
                          </button>
                          {per && kind && pickFor === key && (
                            <div className="mb-1.5 ml-3 flex flex-col pl-2">
                              {choices.map((choice) => {
                                const has = addedFor.has(choice.id);
                                return (
                                  <button
                                    key={choice.id}
                                    onClick={() =>
                                      mutate((list) => [
                                        ...list,
                                        { id: uid("w"), type: key, w: defaultWidth(key), param: choice.id },
                                      ])
                                    }
                                    className={cn(
                                      "hover:bg-control flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[13px]",
                                      has && "text-muted-foreground",
                                    )}
                                  >
                                    <span className="truncate">{choice.name}</span>
                                    <span className={cn("text-muted-foreground ml-auto shrink-0 text-[11px]", has && "text-ok")}>
                                      {has ? "added" : choice.note}
                                    </span>
                                  </button>
                                );
                              })}
                              {/* A KIND WITH NO CHOICES IS A SENTENCE, and the
                                  two kinds are empty for different reasons: no
                                  venture has been created, or no box has
                                  answered ssh — the second of which is a
                                  plugin that is not connected rather than
                                  something the owner has not done here. */}
                              {!choices.length && (
                                <p className="text-muted-foreground px-2 py-1 text-[12px]">
                                  {kind === "venture"
                                    ? "No ventures yet."
                                    : "No boxes yet. Connect the fleet plugin and add one as user@host."}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/*
              COPY TO — the other half of the cross-pollination.

              The new-dashboard dialog can start FROM an existing board; this
              sends this one the other way, into another venture or into the
              global set. Same operation, two directions, and both are here
              because the arrangement is the work: an owner who has spent ten
              minutes building a Search board for one venture should not spend
              ten more building it again for the next.

              It copies rather than moves, deliberately. A board is an
              arrangement of catalog widgets, not a document — there is nothing
              to lose track of — and "move" would be the one version of this
              that can take a board away from a page somebody has bookmarked.
            */}
            {/*
              FOLDED, because the list is every venture. With nineteen of them
              the open list was seven hundred pixels of footer, and the widget
              catalog above it — the thing this panel is for — was left a
              hundred pixels to scroll in. One row until it is asked for, then
              a list that scrolls inside its own height.
            */}
            <div className="px-4 pt-2.5">
              <button
                type="button"
                onClick={() => setCopyOpen((v) => !v)}
                aria-expanded={copyOpen}
                className="text-muted-foreground hover:text-foreground flex w-full items-center gap-1.5 text-[12.5px] transition-colors"
              >
                <Copy className="size-3.5" strokeWidth={1.6} />
                Copy to…
                <span className="ml-auto text-[11.5px]">{copyOpen ? "hide" : `${copyTargets.length} places`}</span>
              </button>
              {copyOpen && (
                <div className="mt-1.5 flex max-h-[32vh] flex-col gap-px overflow-y-auto">
                  {copyTargets.map((target) => (
                    <button
                      key={target.id ?? "global"}
                      onClick={() => {
                        const copy = copyDashboard(board.id, {
                          ventureId: target.id,
                        });
                        if (copy)
                          navigate(pathFor(target.id, copy.slug), {
                            state: { editing: true },
                          });
                      }}
                      className="hover:bg-control flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13.5px]"
                    >
                      {target.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/*
              DELETING THE BOARD LIVES HERE, at the foot of edit mode.

              It used to hide inside the rename dialog, which is a strange place
              to keep the one irreversible control on the page — you had to open
              a box called "Rename" to destroy something. Edit mode is where a
              board is changed, and removing it is the largest change there is,
              so it belongs at the bottom of the same panel: reachable, last,
              and out of the way of the thing people are actually doing up
              there.

              It asks first. Everything else in edit mode is undoable by hand —
              a removed widget goes back with one click — and this is not.
            */}
            <div className="px-4 py-3">
              {confirmingDelete ? (
                <div className="flex flex-col gap-2">
                  <p className="text-[12.5px] leading-snug">
                    Delete <span className="font-medium">{board.name}</span> and
                    its {board.widgets.length}{" "}
                    {board.widgets.length === 1 ? "widget" : "widgets"}? The
                    widgets themselves stay in the catalog. Only this arrangement of
                    them goes.
                  </p>
                  <div className="flex gap-1.5">
                    <Button
                      className="bg-destructive hover:bg-destructive/90 text-white"
                      onClick={() => {
                        const next = state.dashboards.find(
                          (d) =>
                            d.id !== board.id &&
                            (d.ventureId ?? null) === ventureId,
                        );
                        deleteDashboard(board.id);
                        navigate(next ? `${basePath}/${next.slug}` : homePath);
                      }}
                    >
                      Delete
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => setConfirmingDelete(false)}
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmingDelete(true)}
                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[13.5px]"
                >
                  <Trash2 className="size-3.5" strokeWidth={1.6} />
                  Delete this dashboard
                </button>
              )}
            </div>
        </aside>
      </div>

      {/* Renaming is now only renaming. Deleting moved into edit mode, where
          the rest of "change this board" lives — a destructive control filed
          under "Rename" was somewhere nobody would look for it and everybody
          could hit by accident. */}
      <RenameDialog
        open={renaming}
        onOpenChange={setRenaming}
        value={board.name}
        path={`${basePath}/${board.slug}`}
        onSave={(name) => renameDashboard(board.id, name)}
      />
    </>
  );
}

/**
 * Nothing to show, and the way out of it.
 *
 * THE CREATE BUTTON IS HERE BECAUSE THE ONE IN THE HEADER IS NOT. Every other
 * control on a dashboards page lives inside a board, so deleting the last one
 * used to be a one-way door: no board, no header, no way to make another
 * without editing localStorage. Now that a board can be deleted from edit mode
 * — the last one included — the empty state has to be a place you can leave.
 *
 * The list of boards that DO exist is the other half: somebody who followed a
 * dead link wants the way back more than they want the apology.
 */
export function NoBoard({
  title,
  body,
  boards = [],
  basePath,
}: {
  title: string;
  body: string;
  boards?: Dashboard[];
  basePath: string;
}) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center px-6">
      <div className="max-w-[380px] text-center">
        <h1 className="type-page">{title}</h1>
        <p className="text-muted-foreground mt-1.5 text-[14px] leading-relaxed">
          {body}
        </p>

        <div className="mt-4 flex justify-center">
          <Button asChild>
            <Link to={`${basePath}/new`}>
              <Plus className="size-3.5" strokeWidth={1.8} />
              New dashboard
            </Link>
          </Button>
        </div>

        {boards.length > 0 && (
          <div className="mt-4 flex flex-wrap justify-center gap-1.5">
            {boards.map((d) => (
              <Link
                key={d.id}
                to={`${basePath}/${d.slug}`}
                className="hover:bg-control rounded-lg border px-2.5 py-1.5 text-[13.5px]"
              >
                {d.name}
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function RenameDialog({
  open,
  onOpenChange,
  value,
  path,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  value: string;
  path: string;
  onSave: (name: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        {open && (
          <RenameForm
            value={value}
            path={path}
            onSave={onSave}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RenameForm({
  value,
  path,
  onSave,
  onDone,
}: {
  value: string;
  path: string;
  onSave: (name: string) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(value);

  function save() {
    if (!name.trim()) return;
    onSave(name.trim());
    onDone();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Rename dashboard</DialogTitle>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor="rename-board">Name</Label>
        <Input
          id="rename-board"
          value={name}
          autoFocus
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && save()}
        />
        {/* The address is shown but not edited: it was fixed when the board
            was made, and it stays put so a bookmark survives a rename. */}
        <p className="text-muted-foreground text-[12.5px]">
          Lives at <span className="tabular-nums">{path}</span>. Renaming does
          not move it.
        </p>
      </div>
      <DialogFooter className="sm:justify-start">
        <Button onClick={save} disabled={!name.trim()}>
          Save
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </DialogFooter>
    </>
  );
}
