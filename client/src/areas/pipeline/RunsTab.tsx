import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Panel, SectionHeading } from "@/components/Panel";
import { Switch } from "@/components/ui/switch";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import type { Run } from "./api";
import { OUTCOME_WORD, TONE_FILL, humanWhen, outcomeTone, type StepOutcome } from "./explain";
import { RunActions } from "./RunActions";
import { useWorkflow } from "./useWorkflow";
import { Legend, RunLine, RunTimeline, StepGlyph } from "./WorkflowParts";
import type { StepInfo } from "./steps";

/**
 * EVERY RUN, NEWEST FIRST, and above them a grid of steps × recent runs so a
 * step that has failed every night for a week is a red row rather than a
 * pattern somebody has to notice by opening fourteen runs.
 */
export function RunsTab() {
  const { doc, history, lookup, maxMinutesOf, reload } = useWorkflow();
  const [params, setParams] = useSearchParams();
  const [previews, setPreviews] = useState(false);
  const open = params.get("run");
  const toggle = (id: string) => {
    const next = new URLSearchParams(params);
    if (open === id) next.delete("run");
    else next.set("run", id);
    setParams(next, { replace: true });
  };

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">{plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-body text-muted-foreground">Reading the runs…</p>;
  const data = doc.data;

  /* Real runs from the history, plus the previews among the recent runs when
     asked for, merged newest first. */
  const extra = previews ? data.runs.filter((r) => r.dry) : [];
  const runs: Run[] = [...history, ...extra.filter((r) => !history.some((h) => h.id === r.id))].sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  );
  if (open && !runs.some((r) => r.id === open)) {
    const found = data.runs.find((r) => r.id === open);
    if (found) runs.unshift(found);
  }

  return (
    <div className="flex flex-col gap-8">
      <RunActions doc={data} onDone={reload} />

      <StepGrid runs={history.slice(0, 14)} lookup={lookup} />

      <section>
        <SectionHeading
          className="mb-2"
          meta="Open one to see what each step did."
          actions={
            <label className="type-small text-muted-foreground flex items-center gap-2">
              Show previews
              <Switch checked={previews} onCheckedChange={setPreviews} />
            </label>
          }
        >
          All runs
        </SectionHeading>
        {runs.length === 0 ? (
          <p className="type-small text-muted-foreground">No runs yet.</p>
        ) : (
          <Panel as="div" className="px-2 py-2 sm:px-2.5 sm:py-2.5">
            {runs.map((r) => (
              <div key={r.id}>
                <RunLine run={r} open={open === r.id} onToggle={() => toggle(r.id)} />
                {open === r.id && (
                  <div className="px-2.5 pt-3 pb-6 sm:pl-9.5">
                    <RunTimeline id={r.id} lookup={lookup} maxMinutesOf={maxMinutesOf} />
                  </div>
                )}
              </div>
            ))}
          </Panel>
        )}
      </section>
    </div>
  );
}

/** Steps down the side, runs across (oldest on the left), one square each. */
function StepGrid({ runs, lookup }: { runs: Run[]; lookup: (id: string) => StepInfo | undefined }) {
  /* The newest run is at the right, so that is the end a narrow screen opens on. */
  const scroller = useRef<HTMLDivElement>(null);
  const width = runs.length;
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [width]);
  const cols = [...runs].reverse().filter((r) => r.steps && r.steps.length);
  if (!cols.length) return null;
  const ids: string[] = [];
  for (const r of cols) for (const s of r.steps!) if (!ids.includes(s.stageId)) ids.push(s.stageId);
  const current = ids.filter((id) => lookup(id));
  const rows = current.length ? current : ids;

  return (
    <section>
      <SectionHeading className="mb-2" meta={`Last ${cols.length} runs, oldest on the left.`}>
        Each step, run by run
      </SectionHeading>
      <Panel as="div">
      <Legend className="mb-3" />
      <div ref={scroller} tabIndex={0} role="region" aria-label="Each step, run by run" className="focus-visible:ring-ring overflow-x-auto rounded-md outline-none focus-visible:ring-2">
        <table className="type-small border-separate border-spacing-x-0 border-spacing-y-1">
          <thead>
            <tr>
              <th className="bg-card sticky left-0 z-10"><span className="sr-only">Step</span></th>
              {cols.map((r) => (
                <th key={r.id} title={humanWhen(r.startedAt)} className="type-meta text-muted-foreground px-[3px] pb-1 text-center font-normal whitespace-nowrap tabular-nums">
                  {new Date(r.startedAt).getDate()}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((id) => {
              const info = lookup(id) ?? { id, title: id, kind: null, role: null };
              return (
                <tr key={id}>
                  <td className="bg-card sticky left-0 z-10 pr-5">
                    <span className="flex items-center gap-2.5 whitespace-nowrap max-sm:w-36 max-sm:whitespace-normal">
                      <StepGlyph step={info} size="sm" />
                      {info.title}
                    </span>
                  </td>
                  {cols.map((r) => {
                    const o = r.steps!.find((s) => s.stageId === id)?.outcome;
                    return (
                      <td key={r.id} className="px-[3px]">
                        <span
                          title={`${info.title}, ${humanWhen(r.startedAt)}: ${o ? OUTCOME_WORD[o as StepOutcome] ?? o : "not in this run"}`}
                          className={cn("block size-5 rounded-[5px]", o ? TONE_FILL[outcomeTone(o)] : "bg-control/50")}
                        />
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      </Panel>
    </section>
  );
}
