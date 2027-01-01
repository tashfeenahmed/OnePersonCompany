import { useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Loader2, Play, X } from "lucide-react";
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { SelectField, SelectOption } from "@/components/ui/select-field";
import { Loading } from "@/components/ui/state";
import { InfoHint } from "@/components/InfoHint";
import { PageHeader } from "@/components/PageHeader";
import { RunRailContext } from "@/components/runs/rail";
import { VentureMark } from "@/components/VentureChrome";
import { useApi } from "@/hooks/useApi";
import { WORK_CHANGED } from "@/hooks/useRunQueue";
import { useStore } from "@/lib/store";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import { runsApi, type Coverage } from "@/lib/api/runs";
import { peopleApi, type WatchPerson } from "@/lib/api/people";
import { PersonAvatar } from "@/components/org/PersonAvatar";
import { UNFILED } from "@/components/org/Watchlist";
import { attaches } from "@/components/org/dossiers";
import { OUTPUTS, orderedOutputs, outputBySlug, type OutputDef } from "@/data/outputs";
import { clickPicks, keyAction, toggle } from "@/lib/railPick";
import { MOVED_APPS, appPage } from "../../../shared/navigation";
import { Competitors } from "@/pages/runs/Competitors";
import { Demand } from "@/pages/runs/Demand";
import { Dossiers } from "@/pages/runs/Dossiers";
import { Papers } from "@/pages/runs/Papers";
import { Research } from "@/pages/runs/Research";
import { Visibility } from "@/pages/runs/Visibility";
import { Seo } from "@/pages/runs/Seo";
import { Serp } from "@/areas/growth/pages/Serp";
import { Aso } from "@/areas/growth/pages/Aso";

/**
 * THE OUTPUTS: nine report pages, each the work of one kind of sub-agent,
 * each a page of its own with the ventures down its left side.
 *
 * ---------------------------------------------------------------------------
 * THIS WAS A TAB STRIP UNDER THE SUB-AGENTS PAGE, and reaching a research
 * report was sidebar → Sub-agents → Outputs → Research → change the dropdown.
 * Four steps, behind a word nobody reaching for a report would look for. The
 * pages are their own now: the sidebar's Outputs row unfolds into them (see
 * components/SidebarOutputs.tsx), and each one is /outputs/<slug> as it
 * always was, so every link ever made to a report still lands.
 *
 * THE VENTURE RAIL IS THE FILTER (one field in the header on a phone, where
 * there is no room for a rail), and it is a list of who has been looked at.
 * "All ventures" first, then every venture that has a run of this kind with
 * its count and how long ago, then, under a heading of their own, the ones
 * that have none. Those rows are not decoration: a portfolio of twenty-four
 * where nineteen have never had a competitor sweep is a fact the rail should
 * show, and it is the nightly rounds' to-do list. The selection is the URL
 * (`?venture=<slug>`), so a filtered list is an address and the back button
 * walks it.
 *
 * THE COUNTS COME FROM THE WHOLE LEDGER, through /api/runs/coverage, and not
 * from the forty-row page the report page reads. A rail built from that page
 * would say a venture had nothing when its reports were simply older than
 * the page, which is a lie in the one place that is meant to show coverage.
 */
const PAGES: Record<string, () => React.JSX.Element> = {
  research: Research,
  competitors: Competitors,
  demand: Demand,
  visibility: Visibility,
  papers: Papers,
  dossier: Dossiers,
  seo: Seo,
  serp: Serp,
  aso: Aso,
};

export function OutputsPage() {
  const { output: app, runId } = useParams();
  const location = useLocation();
  const { state } = useStore();

  const first = orderedOutputs(state.appOrder)[0]!;

  if (app && Object.hasOwn(MOVED_APPS, app)) return <Navigate to={`${appPage(app, runId)}${location.search}${location.hash}`} state={location.state} replace />;
  if (!app) return <Navigate to={`${appPage(first.slug)}${location.search}${location.hash}`} state={location.state} replace />;

  const current = outputBySlug(app);
  const Page = current ? PAGES[current.slug] : undefined;

  if (current && Page) {
    const Side = current.slug === "dossier" ? PeopleSide : VentureSide;
    return <Side output={current}><Page /></Side>;
  }
  return (
    <>
      <PageHeader title="No output at this address" />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-16 md:px-7">
        <p className="type-body text-muted-foreground">Nothing here is called “{app}”. These are the outputs there are.</p>
        <div className="mt-4 flex flex-wrap gap-1.5">
          {OUTPUTS.map((a) => (
            <Button key={a.slug} asChild variant="outline" size="sm"><Link to={appPage(a.slug)}><a.icon className="size-3.5" strokeWidth={1.6} />{a.name}</Link></Button>
          ))}
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------------------ the rail */

/** The `?venture=` value that means "no filter". Absent means the same. */
export const ALL = "all";
/** The `?venture=` value for runs filed under no venture — a paper on a
 *  typed topic, a dossier. Only offered on kinds that allow it. */
export const NONE = "none";

function VentureSide({ output, children }: { output: OutputDef; children: ReactNode }) {
  const navigate = useNavigate();
  const { state } = useStore();
  const [params] = useSearchParams();
  const { runId } = useParams();
  const selected = params.get("venture") ?? ALL;

  /* RE-READ WHEN WORK CHANGES, and when the open run changes: a run started
     from the page beside this rail should appear in its count without a
     reload, and WORK_CHANGED is what the queue hook fires when one does. The
     rail is otherwise static — nine numbers do not need a poll. */
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(WORK_CHANGED, bump);
    return () => window.removeEventListener(WORK_CHANGED, bump);
  }, []);
  const coverage = useApi(() => runsApi.coverage(output.kind), [output.kind, tick, runId]);
  const cov: Coverage | null = coverage.data;

  const byVenture = new Map((cov?.ventures ?? []).map((b) => [b.ventureId, b]));
  const total = (cov?.ventures ?? []).reduce((n, b) => n + b.count, 0) + (cov?.none?.count ?? 0);
  /* Looked-at first, newest first — the order the server sent — then the rest
     by name. Both halves are drawn; only the second is dim. */
  const seen = (cov?.ventures ?? [])
    .map((b) => state.ventures.find((v) => v.id === b.ventureId))
    .filter((v): v is NonNullable<typeof v> => !!v);
  const unseen = state.ventures
    .filter((v) => !byVenture.has(v.id))
    .sort((a, b) => a.name.localeCompare(b.name));

  const to = (venture: string | null) =>
    venture ? `${appPage(output.slug)}?venture=${encodeURIComponent(venture)}` : appPage(output.slug);

  const pick = usePick(output.slug);
  const runPicked = async () => {
    /* The kind's own defaults, as the brief form would send them — an
       untouched form is what a bulk run is. */
    const doc = await runsApi.list({ kind: output.kind, limit: 1 });
    const info = doc.kinds.find((k) => k.kind === output.kind);
    const input: Record<string, string> = {};
    for (const f of info?.inputs ?? []) if (f.default) input[f.key] = f.default;
    const failed: string[] = [];
    for (const slug of pick.keys) {
      const v = state.ventures.find((x) => x.slug === slug);
      if (!v) continue;
      try {
        await runsApi.start({ kind: output.kind, ventureId: v.id, input });
      } catch (err) {
        failed.push(`${v.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return failed;
  };

  const row = (key: string, active: boolean, body: ReactNode, count: number | null, title?: string) => (
    <Link
      key={key}
      to={to(key === ALL ? null : key)}
      aria-current={active ? "page" : undefined}
      title={title}
      onMouseDown={pick.noTextSelect}
      onClick={(e) => (key === ALL || key === NONE ? pick.clear() : pick.click(e, key))}
      onKeyDown={(e) => {
        if (key === ALL || key === NONE) return;
        pick.key(e, key);
      }}
      aria-describedby={key === ALL || key === NONE ? undefined : pickHintId(output.slug)}
      className={railRow(active, pick.has(key))}
    >
      {body}
      {key !== ALL && key !== NONE && pick.has(key) && <PickedText />}
      {count !== null && count > 0 && <RailCount>{count}</RailCount>}
    </Link>
  );

  const isOpen = (v: { id: string; slug: string }) => selected === v.slug || selected === v.id;
  const filterValue = state.ventures.find(isOpen)?.slug ?? selected;
  const none = cov && !cov.needsVenture && (cov.none?.count ?? 0) > 0 ? cov.none! : null;
  const rail = (
    <Rail label={`${output.name} by venture`} title="Ventures" scope={output.slug} pick={pick} run={runPicked}>
      {row(ALL, selected === ALL, <span className="truncate">All ventures</span>, cov ? total : null)}
      {none &&
        row(NONE, selected === NONE, <span className="truncate">No venture</span>, none.count,
          none.lastAt ? `Last run ${ago(none.lastAt)}` : undefined)}

      {seen.length > 0 && <div className="h-2" />}
      {seen.map((v) => {
        const b = byVenture.get(v.id)!;
        return row(
          v.slug,
          isOpen(v),
          <>
            <VentureMark venture={v} size={14} />
            <span className="truncate">{v.name}</span>
            {(b.running > 0 || b.queued > 0) && <Working />}
          </>,
          b.count,
          b.lastAt ? `${b.count} ${b.count === 1 ? "run" : "runs"}, last ${ago(b.lastAt)}` : undefined,
        );
      })}

      {unseen.length > 0 && (
        <>
          <RailNote>{coverage.loading && !cov ? "Counting…" : `${unseen.length} not yet looked at`}</RailNote>
          {unseen.map((v) =>
            row(
              v.slug,
              isOpen(v),
              <>
                <VentureMark venture={v} size={14} />
                <span className="truncate">{v.name}</span>
              </>,
              null,
              `No ${output.name} runs for ${v.name} yet`,
            ),
          )}
        </>
      )}

      {coverage.error && <p role="alert" className="type-small text-bad-ink px-2 pt-2">{coverage.error}</p>}
    </Rail>
  );
  const filter = (
    <SelectField aria-label={`Show ${output.name} for`} value={filterValue} onValueChange={(v) => navigate(to(v === ALL ? null : v))} className="w-full">
      <SelectOption value={ALL}>All ventures{cov ? ` (${total})` : ""}</SelectOption>
      {(none || selected === NONE) && <SelectOption value={NONE}>No venture{none ? ` (${none.count})` : ""}</SelectOption>}
      {seen.map((v) => <SelectOption key={v.id} value={v.slug}>{v.name} ({byVenture.get(v.id)!.count})</SelectOption>)}
      {unseen.map((v) => <SelectOption key={v.id} value={v.slug}>{v.name}, not yet looked at</SelectOption>)}
    </SelectField>
  );
  return <RunRailContext.Provider value={{ title: output.name, rail, filter }}>{children}</RunRailContext.Provider>;
}

/* ---------------------------------------------------- drawing the rails */

/** The list beside a report: a title, the rows, and the batch bar. */
function Rail({ label, title, scope, pick, run, children }: {
  label: string;
  title: string;
  scope: string;
  pick: Pick;
  run: () => Promise<string[]>;
  children: ReactNode;
}) {
  return (
    <nav aria-label={label} className="hidden w-[216px] shrink-0 flex-col pl-5 md:flex">
      <span id={pickHintId(scope)} className="sr-only">
        {pickHintText}
      </span>
      <div className="min-h-0 flex-1 overflow-y-auto pt-1 pb-6">
        <div className="type-small text-muted-foreground flex h-8 items-center gap-0.5 px-2">
          {title}
          <InfoHint label="Running several at once">
            <p>To run several at once, pick them first: Shift-click each one, or press Space on it. Then press Run.</p>
          </InfoHint>
        </div>
        {children}
      </div>
      <RunPicked pick={pick} run={run} />
    </nav>
  );
}

const RailCount = ({ children }: { children: ReactNode }) => (
  <span className="type-meta text-muted-foreground ml-auto shrink-0 font-normal tabular-nums">{children}</span>
);

/** The heading over the rows nothing has run for. */
const RailNote = ({ children }: { children: ReactNode }) => (
  <p className="type-meta text-muted-foreground px-2 pt-4 pb-1">{children}</p>
);

/** Something is running or waiting for this row. */
const Working = () => (
  <span className="bg-ok size-1.5 shrink-0 animate-pulse rounded-full motion-reduce:animate-none"><span className="sr-only">in progress</span></span>
);

const railRow = (active: boolean, picked: boolean) => cn(
  "type-small focus-visible:ring-ring flex h-8 min-w-0 items-center gap-2 rounded-lg px-2 transition-colors duration-150 outline-none select-none focus-visible:ring-2 focus-visible:ring-inset",
  picked ? pickedRow : active ? "bg-control text-foreground font-medium" : "text-muted-foreground hover:bg-control/60 hover:text-foreground",
);

/* ------------------------------------------------------- picking several */

/** A picked row is filled the whole way: the open one is a lighter shade. */
const pickedRow = "bg-foreground text-background";

/** One hidden sentence per rail that says how picking works; every pickable
 *  row points at it via aria-describedby, so a screen reader reads the
 *  gesture the first time focus lands on a row instead of leaving Space to
 *  be discovered by accident. */
export const pickHintId = (scope: string) => `rail-pick-hint-${scope}`;
export const pickHintText =
  "Press Space to add or remove this from a batch run. Enter opens it as usual.";

/** A picked row says so in words, inside the link, for a screen reader —
 *  `aria-pressed` is only valid on buttons and these rows are links. */
const PickedText = () => <span className="sr-only"> (picked)</span>;

type Pick = ReturnType<typeof usePick>;

/**
 * SHIFT-CLICK PICKS, A PLAIN CLICK NAVIGATES. ⌘/Ctrl-click picks too, so the
 * gesture from Finder works; a plain click on anything clears the pick, since
 * wandering off to read a report is putting the batch down. The pick is
 * per page — moving to another output starts empty.
 *
 * THE KEYBOARD PICKS TOO. Tab already walks these rows — they are real
 * links — so a keyboard user could reach every one of them and still not
 * batch: Enter only navigated. SPACE on a focused row toggles its pick and
 * SHIFT+ENTER picks for the hand already on Enter, the same file-manager
 * gesture the mouse half borrowed. Enter alone keeps navigating: the row is
 * still a link first and a picker second. The decision lives in
 * `lib/railPick.ts`, tested there; this is the wiring.
 */
function usePick(scope: string) {
  const [keys, setKeys] = useState<string[]>([]);
  const [keysFor, setKeysFor] = useState(scope);
  if (keysFor !== scope) {
    setKeysFor(scope);
    setKeys([]);
  }
  return {
    keys,
    has: (key: string) => keys.includes(key),
    clear: () => setKeys([]),
    click: (e: MouseEvent, key: string) => {
      if (!clickPicks(e)) {
        setKeys([]);
        return;
      }
      e.preventDefault();
      setKeys((k) => toggle(k, key));
    },
    /** Returns whether the key was a picking key; the row navigates when it
     *  was not. React's synthetic keyboard event carries the same modifiers
     *  the pure helper reads. */
    key: (e: KeyboardEvent, key: string) => {
      if (keyAction(e) !== "pick") return;
      e.preventDefault();
      setKeys((k) => toggle(k, key));
    },
    /* Shift-mousedown would otherwise select the text between two rows.
       (A picking Space is kept from scrolling by `key` above; Shift+Space is
       not a pick and still scrolls up.) */
    noTextSelect: (e: MouseEvent) => {
      if (e.shiftKey) e.preventDefault();
    },
  };
}

/** The one button a pick grows: run every picked row with the kind's
 *  defaults. They join the box's queue like any other run. */
function RunPicked({ pick, run }: { pick: Pick; run: () => Promise<string[]> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string[]>([]);
  const n = pick.keys.length;
  if (n === 0 && failed.length === 0) return null;

  const go = async () => {
    setBusy(true);
    try {
      const bad = await run();
      setFailed(bad);
      pick.clear();
    } catch (err) {
      setFailed([err instanceof Error ? err.message : String(err)]);
    } finally {
      setBusy(false);
      window.dispatchEvent(new Event(WORK_CHANGED));
    }
  };

  return (
    <div className="shrink-0 pb-4">
      {/* Announce the batch as it grows. Without this, toggling picks with
          the keyboard changes only colors; a screen-reader user pressing
          Space gets no confirmation anything happened. Polite so it waits
          behind the row's own "(picked)" text. */}
      <p role="status" className="sr-only">
        {n === 0 ? "Batch cleared" : `${n} ${n === 1 ? "row" : "rows"} picked`}
      </p>
      {n > 0 && (
        <div className="flex items-center gap-1">
          <Button type="button" size="sm" disabled={busy} onClick={() => void go()} className="flex-1">
            {busy ? (
              <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />
            ) : (
              <Play className="size-3.5" strokeWidth={1.8} />
            )}
            {busy ? "Queueing…" : `Run ${n}`}
          </Button>
          <Button type="button" size="icon-sm" variant="ghost" aria-label="Clear the pick" onClick={pick.clear}>
            <X className="size-4" strokeWidth={1.7} />
          </Button>
        </div>
      )}
      {failed.length > 0 && (
        /* role="alert": a bulk run that half-failed used to appear as quiet
           red text at the bottom of a rail — invisible to a screen reader,
           and easy to miss with eyes on the queue. Same words, announced. */
        <p role="alert" className="type-small text-bad-ink px-1 pt-1.5">
          {failed.join(" ")}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------ the people rail */

/**
 * THE PEOPLE PAGE'S RAIL LISTS PEOPLE. A dossier is about a person and is
 * filed under no venture, so a venture rail beside it was a column of two
 * dozen businesses with nothing in them. This is the watchlist instead —
 * the names the owner typed on Team → People — with the dossier count the
 * server keeps for each, and the unfiled pile at the foot. `?person=<id>`
 * narrows the runs beside it (see runs/Dossiers.tsx).
 */
function PeopleSide({ output, children }: { output: OutputDef; children: ReactNode }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { runId } = useParams();
  const selected = params.get("person");

  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(WORK_CHANGED, bump);
    return () => window.removeEventListener(WORK_CHANGED, bump);
  }, []);
  const watch = useApi(() => peopleApi.watch(), [tick, runId]);
  /* The unfiled count needs the ledger; 200 is the shelf's own window. */
  const ledger = useApi(() => runsApi.list({ kind: "dossier", limit: 200 }), [tick, runId]);

  const people: WatchPerson[] = [...(watch.data?.people ?? [])].sort((a, b) => {
    const at = (p: WatchPerson) => p.dossiers.last?.finishedAt ?? p.dossiers.last?.queuedAt ?? "";
    return at(b).localeCompare(at(a)) || a.name.localeCompare(b.name);
  });
  const seen = people.filter((p) => p.dossiers.count > 0 || p.dossiers.running || p.dossiers.queued > 0);
  const unseen = people.filter((p) => !seen.includes(p));
  const total = ledger.data?.runs.length ?? null;
  const unfiled = (ledger.data?.runs ?? []).filter((r) => !people.some((p) => attaches(r.title, p.name))).length;

  const pick = usePick("dossier");
  const runPicked = async () => {
    const failed: string[] = [];
    for (const id of pick.keys) {
      const p = people.find((x) => x.id === id);
      if (!p) continue;
      try {
        await peopleApi.dossierFor(p.id);
      } catch (err) {
        failed.push(`${p.name}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return failed;
  };

  const base = appPage("dossier");
  const row = (key: string | null, body: ReactNode, count: number | null, opts: { title?: string; pickable?: boolean } = {}) => {
    const active = selected === key;
    const picked = key !== null && pick.has(key);
    return (
      <Link
        key={key ?? "all"}
        to={key ? `${base}?person=${encodeURIComponent(key)}` : base}
        aria-current={active ? "page" : undefined}
        title={opts.title}
        onMouseDown={pick.noTextSelect}
        onClick={(e) => (opts.pickable && key ? pick.click(e, key) : pick.clear())}
        onKeyDown={(e) => {
          if (!opts.pickable || !key) return;
          pick.key(e, key);
        }}
        aria-describedby={opts.pickable && key ? pickHintId("dossier") : undefined}
        className={railRow(active, picked)}
      >
        {body}
        {picked && <PickedText />}
        {count !== null && count > 0 && <RailCount>{count}</RailCount>}
      </Link>
    );
  };

  const personRow = (p: WatchPerson) =>
    row(
      p.id,
      <>
        <PersonAvatar person={p} size={16} />
        <span className="truncate">{p.name}</span>
        {(p.dossiers.running || p.dossiers.queued > 0) && <Working />}
      </>,
      p.dossiers.count,
      {
        title: p.dossiers.last
          ? `${p.dossiers.count} ${p.dossiers.count === 1 ? "dossier" : "dossiers"}, last ${ago(p.dossiers.last.finishedAt ?? p.dossiers.last.queuedAt)}`
          : `No dossier on ${p.name} yet`,
        pickable: true,
      },
    );

  const rail = (
    <Rail label="Dossiers by person" title="People" scope="dossier" pick={pick} run={runPicked}>
      {row(null, <span className="truncate">Everyone</span>, total)}
      {unfiled > 0 &&
        row(UNFILED, <span className="truncate">Unfiled</span>, unfiled, {
          title: "Dossiers naming nobody on the watchlist",
        })}

      {seen.length > 0 && <div className="h-2" />}
      {seen.map(personRow)}

      {unseen.length > 0 && (
        <>
          <RailNote>{unseen.length} without a dossier</RailNote>
          {unseen.map(personRow)}
        </>
      )}

      {watch.data && people.length === 0 && (
        <p className="type-small text-muted-foreground px-2 py-2">
          Nobody is on the watchlist.{" "}
          <Link to="/team/people" className="text-foreground underline underline-offset-2">
            Add people
          </Link>{" "}
          to see them here.
        </p>
      )}
      {watch.loading && !watch.data && <Loading what="the list" />}
      {(watch.error || ledger.error) && <p role="alert" className="type-small text-bad-ink px-2 pt-2">{watch.error ?? ledger.error}</p>}
    </Rail>
  );
  const filter = (
    <SelectField aria-label="Show dossiers on" value={selected ?? ""} onValueChange={(v) => navigate(v ? `${base}?person=${encodeURIComponent(v)}` : base)} className="w-full">
      <SelectOption value="">Everyone{total !== null ? ` (${total})` : ""}</SelectOption>
      {(unfiled > 0 || selected === UNFILED) && <SelectOption value={UNFILED}>Unfiled ({unfiled})</SelectOption>}
      {seen.map((p) => <SelectOption key={p.id} value={p.id}>{p.name} ({p.dossiers.count})</SelectOption>)}
      {unseen.map((p) => <SelectOption key={p.id} value={p.id}>{p.name}, no dossier yet</SelectOption>)}
    </SelectField>
  );
  return <RunRailContext.Provider value={{ title: output.name, rail, filter }}>{children}</RunRailContext.Provider>;
}
