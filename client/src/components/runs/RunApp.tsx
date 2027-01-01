import { appPage } from "../../../../shared/navigation";
import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ChevronDown, Loader2, Play, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/state";
import { Textarea } from "@/components/ui/textarea";
import { InfoHint } from "@/components/InfoHint";
import { PageHeader } from "@/components/PageHeader";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { Segmented } from "@/components/Segmented";
import { VentureSelect } from "@/components/VentureSelect";
import { ShapePicker } from "@/components/studio/ShapePicker";
import { ASPECT_OPTIONS } from "@/data/mediaShapes";
import { RunReport } from "@/components/runs/RunReport";
import { RunRailContext } from "@/components/runs/rail";
import {
  backendPhrase,
  ordinal,
  statusTone,
  statusWord,
} from "@/components/runs/format";
import { useApi } from "@/hooks/useApi";
import { useStore, type Venture } from "@/lib/store";
import { ago, duration } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import {
  isLive,
  runsApi,
  type KindInfo,
  type RunInput,
  type RunSummary,
} from "@/lib/api/runs";

/**
 * THE SHAPE EVERY RUN APP HAS, WRITTEN ONCE.
 *
 * Nine apps — Research, Competitors, SEO, Demand, AI visibility, SERP, ASO,
 * Papers, People — are the same page with a different `kind` string: the
 * runs, one open below them, and a brief to start another. The pages in
 * `pages/runs/` are four lines each because the DIFFERENCES between the
 * kinds live on the server: `GET /api/runs` sends a `KindInfo` per kind with
 * its name, its sentence, whether a venture is required and which inputs to
 * draw, and this builds itself out of that. A tenth kind is a server change
 * and a routing entry; nothing in here has to learn about it.
 *
 * WHAT EACH APP ADDS IS AN `extras` SLOT AND NOT A FORK. Competitors has a
 * profiles table, Papers a library and a shelf, AI visibility a grid of
 * answers — three accumulations that are ABOUT the runs without being runs.
 * They are passed in rather than branched on here, so this file never grows a
 * `if (kind === "papers")`.
 *
 * ---------------------------------------------------------------------------
 *
 * THE RUNS ARE AT THE TOP AND THE REPORT IS UNDER THEM, since 2026-09-18.
 * It was the other way round — brief, then the open report, then the history
 * — and opening a run pushed the list off the bottom of the screen, so
 * reading three reports in a row meant scrolling back up past each one to
 * find the next. The list is the thing you navigate by; it stays where it is.
 * The report grows downward under it, which is where a document you chose
 * from a list belongs.
 *
 * THE BRIEF FOLDS. It is the form for starting a run, and on a page whose
 * job is mostly reading, a form on top of every visit is furniture. It is
 * open when there is nothing to read — no runs for this venture, no report
 * open — and one press of "New run" away otherwise. Nothing typed into it is
 * lost by folding it.
 *
 * WHICH VENTURE IS THE ADDRESS. The Outputs page's rail writes `?venture=`
 * and this reads it: a slug or an id filters the list to that venture and
 * pre-fills the brief with it; `all` or nothing is every venture; `none` is
 * the runs filed under no venture, which only a kind that allows that ever
 * has. The old "this venture / every venture" toggle is gone — the rail is
 * that toggle, and a filtered list is a URL somebody can send.
 *
 * IT POLLS, AND THE ALTERNATIVE WAS WORSE. A run is minutes of work that
 * survives the tab closing; a page holding an EventSource would tie the work's
 * visibility to one browser connection, and a refresh mid-research would leave
 * a report being written on a server nobody was watching. So the server owns
 * the run and this asks — every 1.5 seconds while anything is moving, and not
 * at all when nothing is. The report is flushed to the row as it grows, which
 * is what makes polling look like streaming.
 *
 * THE RUN IS ADDRESSED, at `/outputs/<app>/<run id>`. A report somebody wants
 * a second opinion on is a link, and the back button walks the history list
 * the way it walks anything else. Starting a run navigates to its address, so
 * the URL is right from the first second rather than only after it finished.
 *
 * ONE AT A TIME, AND THE PAGE SAYS SO RATHER THAN HIDING IT. There is one
 * queue on this box and it drains in series — a research run and a paper
 * queued together do not overlap. A page that showed a spinner without saying
 * "something else is working" would read as a hang, so a queued run says what
 * is ahead of it and how far down it is.
 */
export function RunApp({
  kind,
  slug,
  name,
  extras,
  narrow,
  compact,
}: {
  /** THE TAB LAYOUT: the runs are a horizontal strip of tabs with a small
   *  "New run" button at its right end, the brief opens under that row only
   *  when asked for, and the latest successful run is opened on arrival so
   *  the page is a report rather than a list. */
  compact?: boolean;
  /** A filter the ledger cannot express — the People page's `?person=`,
   *  which is a title match rather than a column. `label` names it in the
   *  heading, `preset` pre-fills the brief so a new run is about them. */
  narrow?: {
    label: string;
    match: (r: RunSummary) => boolean;
    preset?: Record<string, string>;
    /** The filter is known to be coming but cannot be applied yet (the
     *  watchlist it matches against is still loading). Nothing opens itself
     *  until it lands — otherwise the newest run of ALL of them opens and
     *  stays open once the filter arrives. */
    pending?: boolean;
  } | null;
  /** The server's own discriminator: `research`, `competitors`, … */
  kind: string;
  /** This app's URL segment, for the run addresses this page hands out. */
  slug: string;
  /** The tab's own name, used as the heading until the server's `KindInfo`
   *  lands — and as the heading FOREVER if it never does. A page whose title
   *  is an ellipsis while the API is down tells somebody they are lost when
   *  they are only offline. The server's name wins the moment it arrives, so
   *  this is a fallback rather than a second source of truth. */
  name: string;
  /** Whatever this app has that is not a run — drawn under the open report,
   *  which is where an accumulation belongs: under the thing that produced
   *  it. */
  extras?: (ctx: {
    venture: Venture | null;
    input: Record<string, string>;
    /** The id of the open run once it has STOPPED moving, or "" while none
     *  has. An accumulation keys its fetch on this, so it refetches itself the
     *  moment a run finishes and never on the ticks while one is writing. A
     *  derived string rather than a counter, because a counter would have to
     *  be bumped from an effect and effects that set state are how a page ends
     *  up rendering itself twice per poll. */
    settled: string;
  }) => ReactNode;
}) {
  const { state } = useStore();
  const ventures = state.ventures;
  const navigate = useNavigate();
  const { runId } = useParams();
  const [params] = useSearchParams();

  /*
    THE FILTER, READ OFF THE ADDRESS. `?venture=` is a slug or an id (both are
    in the wild: the rail writes slugs, the venture Overview's links know the
    id), or `all`, or `none`, or absent — which is `all`. An unknown value
    filters to nothing rather than to everything: a link to a venture that was
    deleted should show an empty list, not the whole portfolio dressed as that
    venture's.
  */
  const asked = params.get("venture") ?? "all";
  const filterVenture =
    asked === "all" || asked === "none"
      ? null
      : (ventures.find((v) => v.id === asked || v.slug === asked) ?? null);
  const filter: "all" | "none" | "venture" | "missing" =
    asked === "all" ? "all" : asked === "none" ? "none" : filterVenture ? "venture" : "missing";
  const search = params.toString() ? `?${params.toString()}` : "";

  /*
    WHICH VENTURE THE BRIEF IS FOR — the filter when there is one, else what
    the owner picked in the form, else the workspace's default, else the first.
    THREE STATES, NOT TWO: `undefined` is "nobody has picked", which is what
    lets the address and the default keep applying; `null` is "the owner chose
    no venture", which they may do on a kind that does not need one.
  */
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const chosen =
    filter === "venture"
      ? filterVenture!.id
      : filter === "none" && picked === undefined
        ? null
        : picked !== undefined
          ? picked
          : state.workspace.defaultVentureId;
  const venture = ventures.find((v) => v.id === chosen) ?? null;

  const [values, setValues] = useState<Record<string, string>>({});
  /* A different person in the rail is a different brief: drop what was
     typed for the last one so the preset shows through. */
  const narrowLabel = narrow?.label ?? null;
  const [valuesFor, setValuesFor] = useState(narrowLabel);
  if (valuesFor !== narrowLabel) {
    setValuesFor(narrowLabel);
    setValues({});
  }
  const [starting, setStarting] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [busyRun, setBusyRun] = useState(false);
  const [reload, setReload] = useState(0);
  /* Null until the owner presses the fold, so the default below applies. */
  const [composing, setComposing] = useState<boolean | null>(null);

  /* The kind's own runs — for this venture when one is chosen, so the page
     is forty of ITS runs rather than forty of everybody's with a filter over
     them — and, on the same document, every kind's description. */
  /*
    POLLED BY RELOADING, NOT BY CHANGING A DEPENDENCY. `useApi` empties its
    document the moment a dependency changes, so a tick in the list made the
    report and the history vanish for a frame every second and a half — the
    page collapsed, the browser reset the scroll to the top, and the reader
    lost their place on every tool call. `reload()` keeps the last document
    on screen until the next one lands, which is what a poll is.
  */
  const listVenture = filter === "venture" ? filterVenture!.id : null;
  /* The key the document was asked for rides on it, so the auto-open below
     never acts on the previous venture's list during the one render between a
     filter change and `useApi` emptying itself. */
  const listKey = `${kind}|${listVenture ?? ""}`;
  const list = useApi(
    () => runsApi.list({ kind, venture: listVenture, limit: narrow ? 200 : 40 }).then((d) => ({ ...d, key: listKey })),
    [kind, listVenture, reload, !!narrow],
  );
  const info: KindInfo | null =
    list.data?.kinds.find((k) => k.kind === kind) ?? null;
  const runs = list.data?.runs ?? [];

  const open = useApi(
    () => (runId ? runsApi.get(runId) : Promise.resolve(null)),
    [runId],
  );
  const detail = open.data;

  /*
    THE QUEUE IS GLOBAL AND THIS PAGE'S LIST IS NOT — this page asks for one
    kind — so the position is the SERVER'S to work out and it sends it on the
    run. An earlier draft fetched the unfiltered list to count it here, which
    was a second request per poll to recompute something the other end already
    knew.
  */
  const position = detail?.queuePosition ?? null;

  /* Anything moving anywhere means keep asking; nothing moving means stop. A
     page left open on a finished report makes no requests at all. */
  const anyLive =
    (detail ? isLive(detail.status) : false) ||
    runs.some((r) => isLive(r.status)) ||
    (list.data?.running ? true : false) ||
    (list.data?.queued ?? 0) > 0;

  const reloadList = list.reload;
  const reloadOpen = open.reload;
  useEffect(() => {
    if (!anyLive) return;
    const t = setInterval(() => {
      reloadList();
      reloadOpen();
    }, 1500);
    return () => clearInterval(t);
  }, [anyLive, reloadList, reloadOpen]);

  /* When the open run stops moving, the accumulations under it have something
     new to read. Derived rather than counted — see `extras.settled`. */
  const settled = detail && !isLive(detail.status) ? detail.id : "";

  /*
    THE KIND'S DEFAULTS ARE READ AT RENDER, NOT SEEDED INTO STATE.

    Seeding them would mean an effect that writes state on the first render
    after the kinds land — one extra render per visit, and a subtle bug the
    day a default changes on the server: the box would already hold the old
    one and would not take the new. So `values` holds only what somebody
    TYPED, and an untouched field falls through to the server's default. An
    emptied field is an empty string in the map, which is not undefined, so
    clearing a defaulted box stays cleared.
  */
  const valueOf = (f: { key: string; default: string | null }) =>
    values[f.key] ?? narrow?.preset?.[f.key] ?? f.default ?? "";

  const needsVenture = info?.needsVenture ?? true;
  const missing = (info?.inputs ?? []).filter(
    (f) => f.required && !valueOf(f).trim(),
  );
  const canStart =
    !!info && !starting && (!needsVenture || !!venture) && !missing.length;

  /* Where a run this page starts, opens or closes lands: the same address,
     with the same filter, so starting a run for Cedar Studio leaves you on
     Cedar Studio's list with the new run open at the top of it. */
  const here = (id?: string) => `${appPage(slug, id)}${search}`;

  async function start() {
    if (!info) return;
    setStarting(true);
    setRefused(null);
    try {
      const input: Record<string, string> = {};
      for (const f of info.inputs) {
        const v = valueOf(f).trim();
        if (v) input[f.key] = v;
      }
      const run = await runsApi.start({
        kind,
        ventureId: venture?.id ?? null,
        input,
      });
      setReload((n) => n + 1);
      setComposing(false);
      navigate(here(run.id));
    } catch (err) {
      setRefused(err instanceof Error ? err.message : String(err));
    } finally {
      setStarting(false);
    }
  }

  async function restart(resume: boolean) {
    if (!detail) return;
    if (!confirm(resume ? "Resume this job using completed model checkpoints?" : "Start a new job with the same inputs? This may repeat paid work.")) return;
    setBusyRun(true);
    try { const result = await (resume ? runsApi.resume(detail.id) : runsApi.retry(detail.id)); setReload(n => n + 1); navigate(here(result.id)); }
    catch (error) { setRefused(error instanceof Error ? error.message : String(error)); }
    finally { setBusyRun(false); }
  }

  async function cancel() {
    if (!detail) return;
    setBusyRun(true);
    try {
      await runsApi.cancel(detail.id);
      reloadOpen();
      setReload((n) => n + 1);
    } catch (err) {
      setRefused(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyRun(false);
    }
  }

  async function remove() {
    if (!detail) return;
    if (!confirm(`Delete “${detail.title}”? The report goes with it.`)) return;
    setBusyRun(true);
    try {
      await runsApi.remove(detail.id);
      setReload((n) => n + 1);
      navigate(here());
    } catch (err) {
      setRefused(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyRun(false);
    }
  }

  /* The server already narrowed to the venture; `none` and `missing` are the
     two it cannot express, so they are applied here. Forty rows at most. */
  const unnarrowed =
    filter === "none" ? runs.filter((r) => r.ventureId === null)
    : filter === "missing" ? []
    : runs;
  const shown = narrow ? unnarrowed.filter(narrow.match) : unnarrowed;

  const running = list.data?.running ?? null;
  const busyHere =
    !!detail && isLive(detail.status) && detail.kind === kind;

  /* The fold's default: open when there is nothing else to look at. */
  const composeOpen = composing ?? (!runId && shown.length === 0 && !!list.data && !narrow?.pending);

  /* THE LATEST SUCCESSFUL RUN OPENS ITSELF in the tab layout, so choosing a
     venture in the rail lands on its newest finished report. `replace`, so
     Back does not bounce off the bare address straight into the run again. */
  const latestDone =
    compact && !runId && list.data?.key === listKey && !narrow?.pending
      ? (shown.find((r) => r.status === "done") ?? null)
      : null;
  useEffect(() => {
    if (latestDone) navigate(here(latestDone.id), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestDone?.id]);

  /* What the fields actually hold — typed values over the server's defaults —
     rather than only what somebody touched. An `extras` slot that filtered on
     `values.topic` would otherwise see nothing until the box was edited, and
     would draw an empty library beside a field with words in it. */
  const resolved: Record<string, string> = {};
  for (const f of info?.inputs ?? []) resolved[f.key] = valueOf(f);

  const scopeWord =
    narrow ? narrow.label
    : filter === "venture" ? filterVenture!.name
    : filter === "none" ? "no venture"
    : filter === "missing" ? `“${asked}”, which is not a venture here`
    : "every venture";

  const side = useContext(RunRailContext);
  const scroller = useRef<HTMLDivElement>(null);
  const toggleBrief = () => {
    setComposing(!composeOpen);
    if (!composeOpen) scroller.current?.scrollTo({ top: 0 });
  };
  const what = plain(info?.what ?? (list.error
    ? "The runs API did not answer, so nothing can start here at the moment."
    : "Reading what this kind of run does…"));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={side?.title ?? info?.name ?? name}
        info={<>{side && info && info.name !== side.title && <p className="font-medium">{info.name}</p>}<p>{what}</p></>}
        /* With a rail, the rail and its field already say whose runs these are. */
        meta={side ? undefined : narrow ? narrow.label : filter === "venture" ? filterVenture!.name : undefined}
        actions={info && (
          <Button size="sm" variant={composeOpen ? "outline" : "default"} aria-expanded={composeOpen} onClick={toggleBrief}>
            {busyHere ? <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />
              : composeOpen ? <X className="size-3.5" strokeWidth={1.8} /> : <Plus className="size-3.5" strokeWidth={1.8} />}
            {composeOpen ? "Close" : "New run"}
          </Button>
        )}
      >
        {side?.filter && <div className="mt-2 md:hidden">{side.filter}</div>}
      </PageHeader>

      <div className="flex min-h-0 flex-1">
        {side?.rail}
        <div className="flex min-w-0 flex-1 flex-col">
          {compact && shown.length > 0 && (
            <RunStrip runs={shown} openId={runId ?? null} showVenture={filter !== "venture"} onOpen={(id) => navigate(here(id))} className={side ? "md:pl-3" : undefined} />
          )}
          <div ref={scroller} className={cn("min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-16 md:px-7", side && "md:pl-3")}>
            <div className="w-full max-w-[1000px] space-y-5">
              {list.error && <p role="alert" className="type-body text-bad-ink">{list.error}</p>}
              {refused && !composeOpen && <p role="alert" className="type-body text-bad-ink">{refused}</p>}

              {info && composeOpen && (
                <Panel className="dashboard-enter">
                  <PanelHeader className="mb-3" level="h2" title={busyHere ? "A run is in progress" : "New run"}
                    info={<><p>{what}</p><p>A run takes minutes, not seconds. It runs on the server, and it carries on if you close the tab.</p></>} />
                  <div className="space-y-4">
                    <div>
                      <p className="type-small text-muted-foreground mb-1.5 flex items-center gap-0.5">
                        {needsVenture ? "For which venture" : "About which venture"}
                        {!needsVenture && filter !== "venture" && (
                          <InfoHint label="About the venture" className="-my-1"><p>A venture is optional here. Without one, the run is about what you type below, and it belongs to no venture.</p></InfoHint>
                        )}
                      </p>
                      {ventures.length === 0 ? (
                        <p className="type-body text-muted-foreground max-w-[68ch]">
                          There are no ventures yet, and a run needs one: its name, description, stage and site. Add a venture first.
                        </p>
                      ) : filter === "venture" ? (
                        /* The rail chose. Changing it here would start a run for a
                           venture whose list you are not looking at, which is how a
                           report ends up "missing". Pick another venture in the rail. */
                        <p className="type-body">{filterVenture!.name}</p>
                      ) : (
                        <VentureSelect
                          ventures={ventures}
                          value={venture?.id ?? null}
                          onChange={setPicked}
                          none={needsVenture ? null : "No venture"}
                          className="w-72"
                        />
                      )}
                    </div>

                    {info.inputs.map((f) => (
                      <BriefField key={f.key} field={f} value={valueOf(f)} onChange={(value) => setValues((v) => ({ ...v, [f.key]: value }))} />
                    ))}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <Button disabled={!canStart || busyHere} onClick={() => void start()}>
                        {starting || busyHere
                          ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />
                          : <Play className="size-4" strokeWidth={1.8} />}
                        {busyHere
                          ? detail?.status === "queued"
                            ? position === null
                              ? "Queued"
                              : position === 1
                                ? "Next in the queue"
                                : `${ordinal(position)} in the queue`
                            : "Working…"
                          : starting
                            ? "Starting…"
                            : "Start the run"}
                      </Button>
                      <span className="type-small text-muted-foreground">
                        {busyHere && detail?.status === "queued" && running
                          ? `One run works at a time. “${plain(running.title)}” is working now.`
                          : busyHere
                            ? "It carries on if you close the tab."
                            : needsVenture && !venture
                              ? "Pick a venture first."
                              : missing.length
                                ? `Fill in ${missing.map((f) => f.label.toLowerCase()).join(" and ")} first.`
                                : "This takes minutes. You can close the tab."}
                      </span>
                    </div>

                    {refused && <p role="alert" className="type-body text-bad-ink">{refused}</p>}
                  </div>
                </Panel>
              )}

              {/* ------------------------------------------------- the runs */}
              {shown.length === 0 && !runId && (
                <p className="type-body text-muted-foreground">
                  {list.loading && !list.data ? "Reading the history…"
                    : !list.data ? ""
                    : filter === "missing" ? "No venture has that name, so there is nothing to list."
                    : filter === "none" ? "Nothing has run without a venture."
                    : filter === "venture" || narrow ? `Nothing has run for ${scopeWord} yet.`
                    : "Nothing has run yet."}
                </p>
              )}
              {!compact && shown.length > 0 && (
                <section>
                  <SectionHeading className="mb-1.5" meta={info
                    ? `${info.counts.done} finished, ${info.counts.failed} failed${info.counts.running + info.counts.queued > 0 ? `, ${info.counts.running + info.counts.queued} in progress` : ""} across every venture`
                    : undefined}>Runs</SectionHeading>
                  <Panel as="div" className="p-2! sm:p-2!">
                    {shown.map((r) => (
                      <HistoryRow
                        key={r.id}
                        run={r}
                        open={r.id === runId}
                        showVenture={filter !== "venture"}
                        onOpen={() => navigate(r.id === runId ? here() : here(r.id))}
                      />
                    ))}
                  </Panel>
                </section>
              )}

              {/* --------------------------------------------- the open run */}
              {runId && (
                open.error ? (
                  <p className="type-body text-muted-foreground">No run at this address. <span className="text-bad-ink">{open.error}</span></p>
                ) : detail ? (
                  <RunReport
                    key={detail.id}
                    run={detail}
                    busy={busyRun}
                    onCancel={() => void cancel()}
                    onDelete={() => void remove()}
                    onRetry={() => void restart(false)}
                    onResume={() => void restart(true)}
                  />
                ) : (
                  <Loading what="the run" />
                )
              )}

              {/* ------------------------------------------------ the extras */}
              {extras?.({ venture, input: resolved, settled })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** One question of the brief, drawn as the kind of answer it takes. */
function BriefField({ field: f, value, onChange }: { field: RunInput; value: string; onChange: (value: string) => void }) {
  const label = <>{f.label}{!f.required && <span className="opacity-90"> (optional)</span>}</>;
  const shapes = f.kind === "select" && f.key === "aspect" && f.options?.length && f.options.every((o) => ASPECT_OPTIONS.some((a) => a.key === o.value));
  /* A CLOSED LIST WHERE THE SERVER PUBLISHED ONE. Buttons rather than a menu
     because there are two or three of them. A `select` with no options falls
     through to the text input below, which is the honest fallback for a field
     this client does not understand. */
  if (f.kind === "select" && f.options?.length)
    return (
      <div>
        <p className="type-small text-muted-foreground mb-1.5">{label}</p>
        {shapes ? (
          <div className="max-w-sm">
            <ShapePicker label={f.label} value={value} onChange={onChange} options={f.options.map((o) => ASPECT_OPTIONS.find((a) => a.key === o.value)!)} />
          </div>
        ) : f.options.length <= 4 && f.options.every((o) => o.label.length < 18) ? (
          <Segmented className="max-sm:h-auto max-sm:flex-wrap" label={f.label} value={value} onChange={onChange} options={f.options.map((o) => ({ key: o.value, label: o.label }))} />
        ) : (
          <div role="group" aria-label={f.label} className="flex flex-wrap gap-1.5">
            {f.options.map((o) => (
              <Button key={o.value} type="button" size="sm" variant={value === o.value ? "default" : "outline"} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</Button>
            ))}
          </div>
        )}
      </div>
    );
  /* A hint longer than the field is cut off in it, so it goes underneath. */
  const hint = plain(f.hint ?? "");
  const under = f.kind !== "textarea" && hint.length > 60;
  return (
    <label className="block">
      <span className="type-small text-muted-foreground mb-1.5 block">{label}</span>
      {f.kind === "textarea"
        ? <Textarea value={value} onChange={(e) => onChange(e.target.value)} rows={3} maxLength={4000} placeholder={hint} />
        : <Input type={f.kind === "number" ? "number" : "text"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={under ? undefined : hint} />}
      {under && <span className="type-small text-muted-foreground mt-1.5 block max-w-[84ch]">{hint}</span>}
    </label>
  );
}

/**
 * THE RUNS, AS A ROW THAT STAYS PUT over the report. The newest few are one
 * press each; "All runs" opens the whole list with the titles, which is the
 * only way to reach the far end of a long row without a sideways wheel.
 */
function RunStrip({ runs, openId, showVenture, onOpen, className }: {
  runs: RunSummary[];
  openId: string | null;
  showVenture: boolean;
  onOpen: (id: string) => void;
  className?: string;
}) {
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    row.current?.querySelector("[aria-current='page']")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [openId, runs.length]);
  return (
    <div className={cn("flex shrink-0 items-center gap-1 px-4 pt-1 pb-1.5 md:px-7", className)}>
      <div ref={row} role="group" aria-label="Runs" className="no-scrollbar flex min-w-0 flex-1 gap-0.5 overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] pr-7">
        {runs.map((r) => <RunTab key={r.id} run={r} open={r.id === openId} showVenture={showVenture} onOpen={() => onOpen(r.id)} />)}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" className="shrink-0">{runs.length} run{runs.length === 1 ? "" : "s"} <ChevronDown className="size-3.5" strokeWidth={1.7} /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[60vh] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto">
          {runs.map((r) => (
            <DropdownMenuItem key={r.id} onSelect={() => onOpen(r.id)} className={cn(r.id === openId && "bg-control")}>
              <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", statusTone(r.status))} />
              <span className="min-w-0 flex-1 truncate">{plain(r.title)}</span>
              <span className="type-meta text-muted-foreground shrink-0">{r.status === "done" ? ago(r.finishedAt ?? r.queuedAt) : statusWord(r.status)}</span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** One run as a tab: the dot, whose it is, and when. */
function RunTab({
  run,
  open,
  showVenture,
  onOpen,
}: {
  run: RunSummary;
  open: boolean;
  showVenture: boolean;
  onOpen: () => void;
}) {
  const when = isLive(run.status) ? statusWord(run.status) : ago(run.finishedAt ?? run.queuedAt);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={open ? "page" : undefined}
      title={`${plain(run.title)}, ${statusWord(run.status)}`}
      className={cn(
        "type-small focus-visible:ring-ring flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 whitespace-nowrap transition-colors duration-150 outline-none focus-visible:ring-2 focus-visible:ring-inset",
        open ? "bg-control font-medium" : "text-muted-foreground hover:bg-control hover:text-foreground",
      )}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", statusTone(run.status))} />
      {showVenture && <span className="max-w-[140px] truncate">{run.ventureName ?? plain(run.title).replace(/^(dossier|paper)[:,]\s*/i, "")}</span>}
      <span className="text-muted-foreground font-normal">{when}</span>
      {run.status !== "done" && !isLive(run.status) && <span className="sr-only">, {statusWord(run.status)}</span>}
    </button>
  );
}

/** One run: what it was about, how it ended, and what wrote it. Pressing the
 *  open one closes it — the list is the control, and a control that can only
 *  open is half a control. */
function HistoryRow({
  run,
  open,
  showVenture,
  onOpen,
}: {
  run: RunSummary;
  open: boolean;
  /** Off when the whole list is one venture's: its name on every row would
   *  be the heading repeated forty times. */
  showVenture: boolean;
  onOpen: () => void;
}) {
  const took = duration(run.ms, { nullText: "" });
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-expanded={open}
      className={cn(
        "hover:bg-control/60 focus-visible:ring-ring flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors duration-150 outline-none focus-visible:ring-2",
        open && "bg-control hover:bg-control",
      )}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", statusTone(run.status))} />
      <span className="type-body min-w-0 flex-1 truncate">{plain(run.title)}</span>
      {showVenture && run.ventureName && <span className="type-small text-muted-foreground hidden shrink-0 sm:block">{run.ventureName}</span>}
      <span className="type-small text-muted-foreground hidden max-w-[200px] shrink-0 truncate lg:block">{backendPhrase(run)}</span>
      <span className="type-small text-muted-foreground shrink-0 text-right tabular-nums">
        {isLive(run.status) || run.status === "failed"
          ? statusWord(run.status)
          : `${took ? `${took} · ` : ""}${ago(run.finishedAt ?? run.queuedAt)}`}
      </span>
    </button>
  );
}
