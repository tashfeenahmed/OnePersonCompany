import { Fragment, useMemo } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, CheckCircle2, Info, Settings2, XCircle } from "lucide-react";
import { InfoHint } from "@/components/InfoHint";
import { Panel, SectionHeading } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { roundsApi } from "@/lib/api/chief";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { pipelineApi, type PipelineDoc, type Run, type RunDoc } from "./api";
import {
  PHASES,
  attention,
  humanWhen,
  outcomeTone,
  phaseOf,
  relative,
  runHeadline,
  runTone,
  took,
  TONE_FILL,
  type AttentionItem,
} from "./explain";
import { RunActions } from "./RunActions";
import { useWorkflow } from "./useWorkflow";
import { Fact, HealthBadge, HistoryStrip, Legend, RunTimeline, StepGlyph, type Health } from "./WorkflowParts";
import { stepInfoFrom, type StepInfo } from "./steps";

/**
 * THE WORKFLOWS OVERVIEW: what needs you, what workflows exist and how each
 * is doing, and the most recent run step by step. Everything here answers a
 * question at a glance; editing lives on the Steps & schedule tab and the
 * full history on Runs.
 */
export function OverviewTab() {
  const wf = useWorkflow();
  const { doc, def, queue, history, lookup, maxMinutesOf, reload } = wf;

  /* The last real run opened in full, for the errors each step reported —
     the list carries outcomes only. */
  const lastId = history[0]?.id ?? null;
  const lastDetail = useApi(() => (lastId ? pipelineApi.one(lastId) : Promise.resolve(null)), [lastId]);
  const items = useMemo(() => {
    if (!doc.data) return [];
    return buildAttention(doc.data, lastDetail.data, lookup, queue.data?.queue.length ?? null);
  }, [doc.data, lastDetail.data, lookup, queue.data]);

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">{plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-body text-muted-foreground">Reading your workflows…</p>;
  const data = doc.data;
  const running = !!data.activity?.running;
  const focusId = running && data.activity.runId ? data.activity.runId : (data.last?.id ?? null);
  const focusRun = running ? null : data.last;

  return (
    <div className="flex flex-col gap-8">
      <AttentionPanel items={items} lastRun={data.last} running={running} />

      <section>
        <SectionHeading className="mb-2">Your workflows</SectionHeading>
        <div className="grid gap-3 lg:grid-cols-[minmax(0,2.3fr)_minmax(0,1fr)]">
          <NightlyCard
            doc={data}
            name={def.data?.definition.name ?? "Nightly business review"}
            blocks={def.data?.definition.blocks.filter((b) => b.enabled).map((b) => lookup(b.id)).filter((x): x is StepInfo => !!x) ?? []}
            history={history}
            health={healthOf(data, history, items)}
            onChanged={reload}
          />
          <RoundsCard />
        </div>
      </section>

      <section>
        <SectionHeading
          className="mb-2"
          meta={focusRun && <span className="first-letter:uppercase sm:inline-block">{humanWhen(focusRun.startedAt)}, took {took(focusRun.ms)}. {runHeadline(focusRun)}</span>}
          actions={
            <Button asChild variant="ghost" size="sm">
              <Link to="/workflows/runs">All runs</Link>
            </Button>
          }
        >
          {running ? "Running now, step by step" : "The last run, step by step"}
        </SectionHeading>
        <Panel as="div">
          {focusId ? (
            <RunTimeline key={focusId} id={focusId} lookup={lookup} maxMinutesOf={maxMinutesOf} />
          ) : (
            <p className="type-small text-muted-foreground">
              The workflow has not run yet. Press Preview to see what it would do, or Run now to start it.
            </p>
          )}
        </Panel>
      </section>
    </div>
  );
}

/* --------------------------------------------------------------- attention */

function buildAttention(
  data: PipelineDoc,
  last: RunDoc | null,
  lookup: (id: string) => StepInfo | undefined,
  queued: number | null,
): AttentionItem[] {
  const info = last ? stepInfoFrom(last, lookup) : null;
  return attention({
    scheduleOn: data.schedule.enabled,
    running: !!data.activity?.running,
    skipNight: data.schedule.skipTonight,
    catchUpDay: data.schedule.catchUpDay,
    maxMinutes: data.schedule.maxMinutes,
    queued,
    last:
      last && info
        ? {
            startedAt: last.run.startedAt,
            steps: last.stages.map((s) => {
              const i = info(s.stageId);
              return {
                title: i.title,
                kind: i.kind ?? (s.area === "subagents" ? "agent" : null),
                outcome: s.outcome,
                error: s.error,
              };
            }),
          }
        : null,
    stages: data.stages
      .filter((s) => s.scheduledBy === "pipeline")
      .map((s) => ({ title: s.title, enabled: s.enabled, cadence: s.cadence, lastRun: s.lastRun })),
  });
}

function healthOf(data: PipelineDoc, history: Run[], items: AttentionItem[]): Health {
  if (data.activity?.running) return "running";
  if (!data.schedule.enabled) return "off";
  const last = history[0];
  if (!last) return "new";
  const tone = runTone(last);
  if (tone === "fail") return "failing";
  if (tone === "warn" || items.some((i) => i.tone !== "info")) return "attention";
  return "healthy";
}

function AttentionPanel({ items, lastRun, running }: { items: AttentionItem[]; lastRun: Run | null; running: boolean }) {
  if (!items.length) {
    if (!lastRun || running) return null;
    return (
      <p className="type-small bg-ok-bg text-ok-ink flex items-center gap-2.5 rounded-xl px-4 py-2.5">
        <CheckCircle2 className="size-4 shrink-0" strokeWidth={1.8} aria-hidden />
        Nothing needs you. The last run finished every step it was due to run.
      </p>
    );
  }
  return (
    <section aria-label="Needs your attention">
      <SectionHeading className="mb-2">Needs your attention</SectionHeading>
      <Panel as="div" className="flex flex-col gap-4">
        {items.map((it) => {
          const Icon = it.tone === "fail" ? XCircle : it.tone === "warn" ? AlertTriangle : Info;
          return (
            <div key={it.title} className="flex flex-wrap items-start gap-x-3 gap-y-2">
              <Icon
                className={cn(
                  "mt-0.5 size-4 shrink-0",
                  it.tone === "fail" ? "text-bad-ink" : it.tone === "warn" ? "text-warn-ink" : "text-muted-foreground",
                )}
                strokeWidth={1.8}
                aria-hidden
              />
              <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-2rem)]">
                <p className="type-card">{it.title}</p>
                <p className="type-small text-muted-foreground max-w-[80ch]">{it.detail}</p>
              </div>
              {it.action && (
                <Button asChild size="sm" variant="outline" className="shrink-0 max-sm:ml-7">
                  <Link to={it.action.to}>{it.action.label}</Link>
                </Button>
              )}
            </div>
          );
        })}
      </Panel>
    </section>
  );
}

/* ------------------------------------------------------------ the nightly */

function NightlyCard({
  doc,
  name,
  blocks,
  history,
  health,
  onChanged,
}: {
  doc: PipelineDoc;
  name: string;
  blocks: StepInfo[];
  history: Run[];
  health: Health;
  onChanged: () => void;
}) {
  const { schedule } = doc;
  const last = history[0] ?? null;
  const lastSteps = new Map((last?.steps ?? []).map((s) => [s.stageId, s.outcome]));
  const phases = PHASES.map((p) => ({ ...p, steps: blocks.filter((b) => phaseOf(b.kind, b.area) === p.key) })).filter(
    (p) => p.steps.length,
  );
  const skipping = schedule.skipTonight && schedule.skipTonight.day === schedule.nextNightDay;
  const hour = `${String(schedule.hour).padStart(2, "0")}:00`;

  return (
    <Panel as="article" className="flex flex-col gap-5">
      <header className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="type-section min-w-0">{name}</h3>
        <InfoHint label={`What ${name} does`}>
          Every night it refreshes your data, has specialist sub-agents review your ventures, turns what they find into
          proposals and board cards, and writes your morning brief.
        </InfoHint>
        <HealthBadge health={health} />
        <Button asChild variant="ghost" size="sm" className="ml-auto">
          <Link to="/workflows/editor">
            <Settings2 />
            <span className="max-sm:sr-only">Edit steps</span>
          </Link>
        </Button>
      </header>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4">
        <Fact label="Next run">
          {!schedule.enabled ? (
            "Schedule off"
          ) : schedule.nextRunAt ? (
            <>
              <span className="block first-letter:uppercase">{relative(schedule.nextRunAt)}</span>
              <span className="type-meta text-muted-foreground block">
                {humanWhen(schedule.nextRunAt)}
                {skipping ? ", will be skipped" : ""}
              </span>
            </>
          ) : (
            "Not scheduled"
          )}
        </Fact>
        <Fact label="Last run">
          {last ? (
            <>
              <span className="block first-letter:uppercase">{humanWhen(last.startedAt)}</span>
              <span className="type-meta text-muted-foreground block">{relative(last.startedAt)}</span>
            </>
          ) : (
            "Never"
          )}
        </Fact>
        <Fact label="Result">
          {last ? (
            <span className={cn(runTone(last) === "fail" ? "text-bad-ink" : runTone(last) === "warn" ? "text-warn-ink" : "")}>
              {runHeadline(last)}
            </span>
          ) : (
            "-"
          )}
        </Fact>
        <Fact label="Took">
          <span className="tabular-nums">{last ? took(last.ms) : "-"}</span>
          <span className="type-meta text-muted-foreground block">
            {schedule.maxMinutes ? `limit ${took(schedule.maxMinutes * 60_000)}` : "no time limit"}
          </span>
        </Fact>
      </dl>

      {/* THE STEP DIAGRAM: four phases left to right, each step's picture with
          a dot for how it did last time. */}
      {phases.length > 0 && (
        <div>
          <p className="type-meta text-muted-foreground mb-2.5">
            {blocks.length} steps, run in this order{schedule.enabled ? ` every night at ${hour}` : ""}. Dots show how each did last run.
          </p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-4 md:flex md:items-start md:gap-3">
            {phases.map((p, i) => (
              <Fragment key={p.key}>
                {i > 0 && (
                  <ArrowRight className="text-muted-foreground mt-0.5 hidden size-4 shrink-0 md:block" strokeWidth={1.6} aria-hidden />
                )}
                <div className="min-w-0 md:flex-1">
                  <p className="type-card">
                    <span className="text-muted-foreground mr-1.5 tabular-nums">{i + 1}</span>
                    {p.label}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {p.steps.map((s) => {
                      const o = lastSteps.get(s.id);
                      return (
                        <span key={s.id} className="relative" title={`${s.title}${o ? `: ${o === "over-budget" ? "out of time" : o}` : ""}`}>
                          <StepGlyph step={s} size="sm" />
                          <span
                            className={cn(
                              "ring-card absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-2",
                              o ? TONE_FILL[outcomeTone(o)] : "bg-control-hover",
                            )}
                          />
                        </span>
                      );
                    })}
                  </div>
                </div>
              </Fragment>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="type-meta text-muted-foreground mb-1.5">Last {Math.min(14, history.length)} runs</p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <HistoryStrip runs={history} />
          <Legend />
        </div>
      </div>

      <RunActions doc={doc} onDone={onChanged} />
    </Panel>
  );
}

/* -------------------------------------------------------------- the rounds */

/** The older, separate workflow: a once-a-day walk that hands jobs to roles. */
function RoundsCard() {
  const doc = useApi(() => roundsApi.all(), []);
  const d = doc.data;
  const roles = d
    ? d.schedule.roles.map((r) => d.schedule.availableRoles.find((a) => a.role === r)?.title ?? r)
    : [];
  const health: Health = !d ? "new" : d.schedule.enabled ? (d.last ? "healthy" : "new") : "off";
  return (
    <Panel as="article" className="flex flex-col gap-5">
      <header className="flex min-h-7 flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="type-section">Venture rounds</h3>
        <InfoHint label="What Venture rounds does">
          <p>
            Once a day, gives each venture that is due a job for the roles you picked
            {roles.length ? ` (${roles.join(", ")})` : ""}.
          </p>
          <p>
            While the nightly workflow has specialist steps switched on, rounds stand down on their own so work is never
            done twice.
          </p>
        </InfoHint>
        {d && <HealthBadge health={health} />}
      </header>
      {doc.error && <p role="alert" className="type-small text-bad-ink">{plain(doc.error)}</p>}
      {d && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-1">
          <Fact label="Next run">
            {d.schedule.enabled && d.schedule.nextRunAt ? (
              <>
                <span className="block first-letter:uppercase">{relative(d.schedule.nextRunAt)}</span>
                <span className="type-meta text-muted-foreground block">{humanWhen(d.schedule.nextRunAt)}</span>
              </>
            ) : (
              "Switched off"
            )}
          </Fact>
          <Fact label="Last run">
            {d.last ? (
              <>
                <span className="block first-letter:uppercase">{humanWhen(d.last.startedAt)}</span>
                <span className="type-meta text-muted-foreground block">
                  {d.last.dispatched} job{d.last.dispatched === 1 ? "" : "s"} started, {d.last.skipped} ventures not due
                </span>
              </>
            ) : (
              "Never"
            )}
          </Fact>
          {roles.length > 0 && <Fact label="Roles">{roles.join(", ")}</Fact>}
        </dl>
      )}
      <Button asChild variant="outline" size="sm" className="mt-auto self-start">
        <Link to="/workflows/rounds">Open venture rounds</Link>
      </Button>
    </Panel>
  );
}
