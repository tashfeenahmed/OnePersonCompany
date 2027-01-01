import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Disclosure } from "@/components/Disclosure";
import { Panel, SectionHeading } from "@/components/Panel";
import { SettingField } from "@/components/studio/SettingField";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/hooks/useApi";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";
import { WorkflowEditor } from "./WorkflowEditor";
import { pipelineApi, type PipelineDoc, type Stage } from "./api";
import { SynthesisSettings } from "./ProposalsTab";
import { humanDay, humanWhen, relative } from "./explain";

/**
 * STEPS & SCHEDULE: everything about the nightly workflow you can change.
 *
 * WHEN IT RUNS comes first because it is the one setting most people touch;
 * THE STEPS are the workflow itself, edited as blocks; the proposal dials and
 * the pre-workflow stage list are technical and stay folded away.
 *
 * THE TWO KINDS OF STAGE (in the folded list) ARE DRAWN DIFFERENTLY. A stage
 * the pipeline starts carries a switch that works. A self-scheduled one
 * carries the words "own timer" and NO switch, because a switch that did not
 * stop the work would be the worst control on this dashboard.
 */
export function EditorTab() {
  const doc = useApi(() => pipelineApi.all(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">{plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-body text-muted-foreground">Reading the schedule…</p>;
  const { schedule, stages, last, cycle, unknownDeps } = doc.data;

  const go = (label: string, fn: () => Promise<string | null>) => {
    setBusy(label);
    setFailure(null);
    setSaid(null);
    fn()
      .then((s) => setSaid(s))
      .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        setBusy(null);
        doc.reload();
      });
  };

  return (
    <div className="flex flex-col gap-8">
      <section>
        <SectionHeading
          className="mb-2"
          meta={
            schedule.enabled
              ? `Every night at ${String(schedule.hour).padStart(2, "0")}:00 (${schedule.timezone})` +
                (schedule.nextRunAt ? `, next ${humanWhen(schedule.nextRunAt)}, ${relative(schedule.nextRunAt)}` : "") +
                (schedule.maxMinutes ? `. Stops after ${schedule.maxMinutes} minutes.` : "")
              : "Switched off. Nothing runs on its own."
          }
        >
          When it runs
        </SectionHeading>
        <Panel as="div">
          {schedule.skipTonight && (
            <p className="type-small bg-warn-bg text-warn-ink mb-4 rounded-lg px-3 py-2">
              The scheduled run for {humanDay(schedule.skipTonight.day)} will not run.
              {schedule.skipTonight.reason ? ` ${schedule.skipTonight.reason}` : ""} Starting one by hand still works.
            </p>
          )}
          <ScheduleForm
            key={`${schedule.enabled}:${schedule.hour}:${schedule.timezone}:${schedule.zoneWasSet}:${schedule.maxMinutes}:${schedule.maxUsd}:${schedule.blackouts.map((b) => b.raw).join("|")}`}
            schedule={schedule}
            onSaved={() => doc.reload()}
          />
        </Panel>
      </section>

      <WorkflowEditor
        onSaved={doc.reload}
        currentStage={last?.currentStage}
        info={
          <>
            <p>
              The steps run top to bottom. Open a step to change what it does, switch it off, or give it more time.
              Specialists finish before findings are assembled.
            </p>
            <p>
              Reports and the overnight summary also appear in the{" "}
              <Link className="underline underline-offset-2" to={`/chat/${schedule.session}`}>
                Pipeline
              </Link>{" "}
              conversation.
            </p>
          </>
        }
      />

      <div className="flex flex-col gap-2">
        <Disclosure lazy summary="Proposal settings: how many ideas the Find-the-next-actions step may file">
          <Panel as="div">
            <SynthesisSettings />
          </Panel>
        </Disclosure>

        {!doc.data.workflowSaved && (
          <Disclosure
            summary={
              <>
                Existing schedules and background services: {stages.filter((s) => s.scheduledBy === "pipeline").length} run by the
                pipeline, {stages.filter((s) => s.scheduledBy === "self").length} on their own timers
              </>
            }
          >
            <Panel as="div">
              {cycle.length > 0 && (
                <p className="type-small text-bad-ink mb-2">
                  These stages declare a dependency cycle and are skipped every night until it is fixed: {cycle.join(", ")}.
                </p>
              )}
              {unknownDeps.length > 0 && (
                <p className="type-small text-muted-foreground mb-2">
                  Dependencies naming stages nothing registered (ignored):{" "}
                  {unknownDeps.map((d) => `${d.stage} after ${d.dep}`).join(", ")}.
                </p>
              )}
              <div className="flex flex-col gap-1.5">
                {stages.map((s) => (
                  <StageRow key={s.id} stage={s} busy={busy !== null} onChanged={() => doc.reload()} onRun={go} />
                ))}
              </div>
              {said && <p role="status" className="type-small text-muted-foreground mt-2">{plain(said)}</p>}
              {failure && <p role="alert" className="type-small text-bad-ink mt-2">{plain(failure)}</p>}
            </Panel>
          </Disclosure>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ a stage */

function StageRow({
  stage,
  busy,
  onChanged,
  onRun,
}: {
  stage: Stage;
  busy: boolean;
  onChanged: () => void;
  onRun: (label: string, fn: () => Promise<string | null>) => void;
}) {
  const self = stage.scheduledBy === "self";
  return (
    <div
      className="type-small flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1"
      style={{ paddingLeft: `${Math.min(stage.depth, 4) * 18}px` }}
    >
      <span className="font-medium">{stage.title}</span>
      <span className="text-muted-foreground shrink-0">{stage.area}</span>
      <Badge
        variant={self ? "muted" : "ok"}
        title={
          self
            ? "This work keeps its own timer in its own area. The pipeline lists it and never starts it, so switching it off here would change nothing. Its own settings do."
            : "The nightly walk starts this and nothing else does."
        }
      >
        {self ? "Own timer" : "Pipeline"}
      </Badge>
      <span className="text-muted-foreground shrink-0">{stage.cadence}</span>
      {stage.deps.length > 0 && (
        <span className="text-muted-foreground min-w-0">after {stage.deps.join(", ")}</span>
      )}
      <span className="text-muted-foreground ml-auto shrink-0" title={stage.lastRunMeans}>
        {stage.lastRun ? ago(stage.lastRun) : "never"}
      </span>
      {!self && (
        <>
          <Switch
            aria-label={`Enable ${stage.title}`}
            checked={stage.enabled}
            disabled={busy}
            onCheckedChange={(enabled) => {
              onRun(`setting:${stage.id}`, async () => { await pipelineApi.setStage(stage.id, { enabled }); onChanged(); return null; });
            }}
          />
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              onRun(`stage:${stage.id}`, async () => {
                const out = await pipelineApi.run({ stage: stage.id });
                const r = out.stages[0];
                return r ? `${stage.id}: ${r.outcome}. ${r.note ?? r.reason ?? r.error ?? ""}` : (out.why ?? null);
              })
            }
          >
            Run
          </Button>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- the settings */

function ScheduleForm({ schedule, onSaved }: { schedule: PipelineDoc["schedule"]; onSaved: () => void }) {
  const [values, setValues] = useState<Record<string, string>>({
    enabled: schedule.enabled ? "on" : "",
    hour: String(schedule.hour),
    /* EMPTY WHEN THE OWNER NEVER CHOSE ONE. `timezone` is now always a real
       zone, so filling the box with it would turn "this machine's, whatever it
       is" into "Europe/Berlin, chosen" the next time Save is pressed. */
    timezone: schedule.zoneWasSet ? schedule.timezone : "",
    blackouts: schedule.blackouts.map((b) => b.raw).join("\n"),
    "max-minutes": schedule.maxMinutes === null ? "0" : String(schedule.maxMinutes),
    "max-usd": schedule.maxUsd === null ? "" : String(schedule.maxUsd),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* WHETHER THE SAVE RECONNECTED THE PLUGIN. The write goes through the same
     door as every other plugin's settings and that door answers with the
     plugin's connection state, so a save that left it unconfigured says so
     instead of looking like it worked. */
  const [connected, setConnected] = useState<boolean | null>(null);

  const set = (k: string, v: string) => setValues((old) => ({ ...old, [k]: v }));

  return (
    <fieldset disabled={saving} className="flex min-w-0 flex-col gap-5">
      <label className="type-body flex items-center gap-3 self-start">
        <Switch checked={values.enabled === "on"} onCheckedChange={(on) => set("enabled", on ? "on" : "")} />
        Run a nightly pipeline
      </label>
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2 lg:grid-cols-[88px_1.4fr_1fr_1fr]">
        <SettingField label="Hour" hint="0 to 23">
          <Input value={values.hour} onChange={(e) => set("hour", e.target.value)} />
        </SettingField>
        <SettingField label="Time zone" hint={schedule.zoneWasSet ? undefined : `Empty means this machine's, ${schedule.timezone}`}>
          <Input
            value={values.timezone}
            placeholder={schedule.timezone}
            onChange={(e) => set("timezone", e.target.value)}
          />
        </SettingField>
        <SettingField label="Most minutes a night may take" hint="0 means no limit">
          <Input value={values["max-minutes"]} onChange={(e) => set("max-minutes", e.target.value)} />
        </SettingField>
        <SettingField label="Most dollars a night may spend" hint="Empty means no limit">
          <Input value={values["max-usd"]} onChange={(e) => set("max-usd", e.target.value)} />
        </SettingField>
      </div>
      <SettingField
        label="Blackout windows"
        hint={<>One on each line, as <code>HH:MM-HH:MM [stages=a,b] [days=0..6]</code></>}
      >
        <Textarea
          value={values.blackouts}
          rows={2}
          onChange={(e) => set("blackouts", e.target.value)}
          placeholder="22:00-23:30"
        />
      </SettingField>
      {schedule.blackoutErrors.length > 0 && (
        <p role="alert" className="type-small text-bad-ink">{plain(schedule.blackoutErrors.join(" "))}</p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          disabled={saving}
          onClick={() => {
            setSaving(true);
            setError(null);
            pipelineApi
              .save("pipeline", values)
              .then((r) => {
                setConnected(r.connected);
                onSaved();
              })
              .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
              .finally(() => setSaving(false));
          }}
        >
          {saving && <Loader2 className="animate-spin" />}
          Save the schedule
        </Button>
        <span className="type-small text-muted-foreground min-w-0 max-sm:basis-full">
          {schedule.catchUpDay
            ? `The missed run of ${humanDay(schedule.catchUpDay)} is due on the next available scheduler check.`
            : schedule.nextRunAt
            ? `Next run: ${humanWhen(schedule.nextRunAt)}.`
            : "The schedule is off, nothing will run on its own."}{" "}
          Cost is counted only where model prices are set.
        </span>
      </div>
      {error && <p role="alert" className="type-small text-bad-ink">{plain(error)}</p>}
      {connected === false && (
        <p role="alert" className="type-small text-warn-ink">
          Saved, but the pipeline plugin still reads as not connected. Nothing will run on this
          schedule until it is.
        </p>
      )}
    </fieldset>
  );
}
