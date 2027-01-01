import { Fragment } from "react";
import { Link } from "react-router-dom";
import { SquarePen } from "lucide-react";
import { statusTone, statusWord } from "@/components/runs/format";
import { dayLabel, runLabel } from "@/components/org/dossiers";
import { clock, day } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import type { RunSummary } from "@/lib/api/runs";

/**
 * THE LIST OF CONVERSATIONS WITH THIS WORKER — which is to say, its runs.
 *
 * ---------------------------------------------------------------------------
 * A RUN IS A CHAT AND THIS RAIL IS THE CHAT LIST. The middle of the page draws
 * ONE run at a time as an exchange — the brief, the tool calls, the report —
 * exactly as the app's own sidebar lists sessions and the middle draws the
 * open one. Every row is here, not the newest twenty: the server sends the
 * whole ledger as summaries, and a row that could not be opened would be a
 * history the owner can see and not read.
 *
 * A ROW OPENS THE RUN ON THIS PAGE, at `/runs/<id>`. It used to be two verbs —
 * scroll to an exchange in a transcript, or leave for the Outputs tab — and on
 * the People Analyst, whose transcript was only the unfiled pile, a filed
 * dossier was neither: the click did nothing. One verb now. The open row is
 * marked, the way the chat rail marks the open session.
 *
 * NEW BRIEF IS AT THE TOP, because that is where New chat is. It clears the
 * selection rather than sending anything: the empty page with the composer
 * focused, at `/runs/new`, which is an address the back button understands.
 *
 * GROUPED BY DAY BECAUSE THAT IS HOW WORK IS REMEMBERED. "Today" and
 * "Yesterday" are the two the owner actually reasons in — the rest are dates,
 * because "8d ago" as a HEADING makes a reader do arithmetic to find the
 * Tuesday they are thinking of. Under a date heading, each row carries the
 * CLOCK — "14:02" — because that is the half of the stamp the heading does not
 * already say; "3h ago" beside "Today" was the same fact twice, and beside
 * "5 Sep" it was arithmetic again.
 *
 * THE TALLY UNDER THE NAME is Workdash's: finished, failed, and how many are
 * still going, over the whole ledger rather than a 48-hour window, because
 * this ledger is kept rather than expired.
 *
 * A NOTE UNDER THE TALLY WHEN THE LIST IS NARROWED. The caller can hand this
 * rail a subset — the People Analyst's unfiled pile is the one that does — and
 * a column showing eleven of sixty rows with nothing saying so is a rail that
 * looks like it has lost the rest.
 *
 * BELOW `lg` IT IS A SIDE SHEET, opened from the page's header (`sheet`). A
 * rail squeezed into 320px beside a report is not a rail anybody can read.
 */
export function RunRail({
  name,
  runs,
  note,
  label,
  activeId,
  href,
  onNew,
  sheet = false,
  onPick,
}: {
  /** The worker's name, as the rail's own heading. */
  name: string;
  /** ALL of them, newest first — the ledger, not the transcript. Or the
   *  subset the caller is showing, in which case `note` says which. */
  runs: RunSummary[];
  /** What narrows this list, when something does. Null is the whole ledger. */
  note?: string | null;
  /** A better name for a run than its title, when the caller has one — the
   *  brief's first line, for a run whose title is only the venture's name.
   *  Null falls back to the title with its kind prefix stripped. */
  label?: (run: RunSummary) => string | null;
  /** The run open on the page, if one is. */
  activeId: string | null;
  href: (run: RunSummary) => string;
  /** Clear the selection and start a new brief. Absent on a rail that has
   *  nowhere to send one. */
  onNew?: () => void;
  /** Drawn inside a side sheet on a narrow screen, rather than beside the page. */
  sheet?: boolean;
  /** After a row or New brief is pressed, so the sheet can close. */
  onPick?: () => void;
}) {
  /* Grouped in the order they arrive rather than re-sorted. The server's order
     is the claim that the top row is the newest, and a second sort here would
     be this file quietly disagreeing with it. */
  const groups: { label: string; runs: RunSummary[] }[] = [];
  for (const run of runs) {
    const label = dayLabel(run.queuedAt) ?? day(run.queuedAt, { year: true });
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.runs.push(run);
    else groups.push({ label, runs: [run] });
  }

  const done = runs.filter((r) => r.status === "done").length;
  const failed = runs.filter((r) => r.status === "failed").length;
  const going = runs.filter((r) => r.status === "running" || r.status === "queued").length;

  return (
    /* NO LINE AND NO TINT OF ITS OWN. The space between the two columns is
       what separates them; the open row carries the only shade. */
    <aside className={cn("flex-col", sheet ? "flex min-h-0 flex-1 px-3" : "hidden w-[272px] shrink-0 pl-4.5 lg:flex")}>
      <div className="type-meta text-muted-foreground shrink-0 px-2.5 pt-2 pb-1.5 tabular-nums">
        <span className="sr-only">{name}: </span>
        {runs.length === 0
          ? "No runs"
          : `${runs.length} ${runs.length === 1 ? "run" : "runs"}, ${done} finished` +
            (failed > 0 ? `, ${failed} failed` : "") +
            (going > 0 ? `, ${going} going` : "")}
        {note && <div>{note}</div>}
      </div>

      {/* NEW BRIEF, WHERE NEW CHAT IS. Marked when it is what the page is
          showing, for the same reason a row is: the blank composer is a state
          of this rail, not a gesture that leaves it. */}
      {onNew && (
        <button
          onClick={() => { onNew(); onPick?.(); }}
          aria-current={activeId === null ? "true" : undefined}
          className={cn(ROW, "shrink-0", activeId === null ? "bg-card font-medium" : "hover:bg-control")}
        >
          <SquarePen className="size-4 shrink-0" strokeWidth={1.7} />
          New brief
        </button>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pb-6">
        {groups.map((group) => (
          <Fragment key={group.label}>
            <h2 className="type-meta text-muted-foreground px-2.5 pt-4 pb-1">{group.label}</h2>
            {group.runs.map((run) => {
              const live = run.status === "running" || run.status === "queued";
              const open = run.id === activeId;
              const stamp = run.finishedAt ?? run.startedAt ?? run.queuedAt;
              return (
                <Link
                  key={run.id}
                  to={href(run)}
                  onClick={onPick}
                  aria-current={open ? "page" : undefined}
                  title={`${run.title} · ${statusWord(run.status)} · ${day(stamp, { year: true })} ${clock(stamp)}`}
                  className={cn(ROW, open ? "bg-card font-medium" : "hover:bg-control")}
                >
                  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", statusTone(run.status))} />
                  <span className="min-w-0 flex-1 truncate">{label?.(run) ?? plain(runLabel(run.title), ": ")}</span>
                  {/* THE CLOCK, OR WHAT IT IS DOING INSTEAD. A run in flight
                      has no time worth reading yet: "working" is the fact
                      somebody scanning this column is looking for. */}
                  <span className="type-meta text-muted-foreground shrink-0 font-normal tabular-nums">
                    {live ? statusWord(run.status) : clock(stamp)}
                  </span>
                </Link>
              );
            })}
          </Fragment>
        ))}
      </div>
    </aside>
  );
}

const ROW =
  "type-small focus-visible:ring-ring flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset";
