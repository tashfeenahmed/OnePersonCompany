import { useState } from "react";
import { cn } from "@/lib/utils";
import type { RunStep } from "@/lib/api/runs";
import { duration } from "@/lib/format";
import { Disclosure } from "@/components/Disclosure";
import { ToolActivityText } from "@/components/ToolActivityText";

/**
 * WHAT THE RUN DID WHILE IT WAS WRITING, AS GREY LINES.
 *
 * The same shape and the same argument as `components/ToolCallLine` — one
 * collapsed line per tool call, grey, folded, expandable — and deliberately
 * NOT that component. `ToolCallLine` takes a `ChatToolCall`, which is a
 * transcript's record of a call inside a message; a run's step is a row in
 * `agent_runs.steps` with the same four facts under different names and no
 * message to sit inside. Adapting the look is one small file; adapting the
 * type would mean either a shim on every render or a shared union that exists
 * only because two pages happen to draw the same rectangle.
 *
 * THE TRANSCRIPT'S OWN SIZE, 14.5px, and not the report pane's 14. These
 * lines are drawn inside a reply on the worker's page now — see `RunChat` —
 * where they sit between the owner's brief and the report the run wrote. A
 * line half a pixel smaller than the words around it reads as a caption about
 * the answer rather than as part of it.
 *
 * WHY THE STEPS ARE ABOVE THE REPORT AND NOT INSIDE IT. In a chat the tool
 * lines are interleaved with the prose because that is when they happened. A
 * run's report is one document written at the end of the work: the tools all
 * ran first, and threading them through the markdown would put them at
 * positions the server never claimed. So they are a block above it, in order,
 * which is the only ordering that is true.
 *
 * A RUNNING CALL SHIMMERS AND A FINISHED ONE DOES NOT — `.tool-shimmer` in
 * index.css, which falls back to a static lighter grey under
 * `prefers-reduced-motion`. A call still marked running after the run ended
 * keeps saying so rather than being quietly closed at the moment the process
 * died, which would be inventing an end time.
 */
function took(step: RunStep): number | null {
  if (!step.finishedAt) return null;
  const ms = Date.parse(step.finishedAt) - Date.parse(step.startedAt);
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

function at(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleTimeString();
}

function StepLine({ step }: { step: RunStep }) {
  const [open, setOpen] = useState(false);
  const ms = took(step);
  const running = !step.finishedAt;
  const took_ = duration(ms, { nullText: "" });

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={cn(
          "text-muted-foreground -mx-1.5 flex w-[calc(100%+0.75rem)] items-baseline rounded-[9px] px-1.5 py-0.5 text-left text-[14.5px] leading-[1.6] transition-colors",
          running
            ? "focus-visible:ring-ring focus-visible:ring-1"
            : "hover:bg-accent hover:text-foreground focus-visible:bg-accent",
        )}
      >
        <ToolActivityText running={running}>
          <span className="min-w-0 truncate">
            {step.tool}
            {step.label && ` · ${step.label}`}
          </span>
          {/* `whitespace-pre` because a flex item drops the space at its start,
              and without it the line reads "13 rivals on file· completed". */}
          <span className="shrink-0 whitespace-pre">
            {" · "}
            {running ? "running…" : took_ ? `completed in ${took_}` : "completed"}
          </span>
        </ToolActivityText>
      </button>

      {open && (
        <div className="text-muted-foreground mt-1 mb-2 ml-3 flex flex-col gap-0.5 text-[14.5px] leading-[1.6]">
          {step.label && (
            <p className="break-words whitespace-pre-wrap">{step.label}</p>
          )}
          <p>Started {at(step.startedAt)}</p>
          <p>
            {step.finishedAt
              ? `Finished ${at(step.finishedAt)}${took_ ? ` · ${took_}` : ""}`
              : "No end recorded: the call was still going when the run stopped."}
          </p>
          <p className="break-all">Call {step.toolCallId}</p>
          {/* Said once rather than left as an empty section somebody concludes
              is broken. The agent's stream carries no tool result. */}
          <p>The result of a call is not kept, so there is nothing else to show.</p>
        </div>
      )}
    </div>
  );
}

export function RunSteps({ steps }: { steps: RunStep[] }) {
  /* FOLDED BY DEFAULT: the report is what the page is for, and forty grey
     lines above it push it off the screen. One line says how many there were. */
  if (!steps.length) return null;
  const running = steps.filter((s) => !s.finishedAt).length;
  return (
    <Disclosure
      className="mb-4"
      bodyClassName="flex flex-col gap-0.5 pt-1"
      summary={`${steps.length} ${steps.length === 1 ? "tool call" : "tool calls"}${running > 0 ? `, ${running} still going` : ""}`}
    >
      {steps.map((s) => (
        <StepLine key={s.toolCallId} step={s} />
      ))}
    </Disclosure>
  );
}
