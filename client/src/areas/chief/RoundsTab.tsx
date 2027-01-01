import { appPage } from "../../../../shared/navigation";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Play } from "lucide-react";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { SettingField } from "@/components/studio/SettingField";
import { sentence } from "@/components/studio/sentence";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useApi } from "@/hooks/useApi";
import { ago, when } from "@/lib/format";
import { plain } from "@/lib/plain";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { roundsApi, type Job, type Round, type Schedule } from "@/lib/api/chief";

/**
 * THE SCHEDULE, THE LAST WALK, AND THE LEDGER OF EVERYTHING IT DECIDED.
 *
 * THE LEDGER IS THE POINT OF THIS TAB, not the button. A round that dispatched
 * nothing and a round that never ran look identical from the runs page, and the
 * question an owner actually asks in the morning is "why has that venture not
 * been looked at". So every job the walk considered has a row, with the reason it
 * became a run or did not, and `skipped` is drawn as an ordinary outcome rather
 * than in a warning colour — a venture inside its cadence is the schedule
 * working.
 *
 * THE BUTTON SAYS WHAT IT COSTS. It dispatches real runs into the single slot
 * and spends real tokens on the owner's account, so it says so beside itself
 * rather than in a tooltip.
 */
export function RoundsTab() {
  const doc = useApi(() => roundsApi.all(), []);
  const { state } = useStore();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">{plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-body text-muted-foreground">Reading the schedule…</p>;

  const { schedule, rounds, last, jobs } = doc.data;
  /* WHICH PAGE A DISPATCHED RUN IS READ AT, taken from the server's own role
     table rather than guessed from the role name. A rail that guessed would
     send a `visibility` run to /apps/visibility and a `writer` run to
     /apps/writer, and neither exists. */
  const apps = new Map(schedule.availableRoles.map((r) => [r.role, r.app]));

  return (
    <div className="flex flex-col gap-8">
      {/* The settings on the left, and beside them what they did and the button
          that does it now. One column where there is no room for two. */}
      <div className="grid gap-x-6 gap-y-8 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section className="min-w-0">
        <SectionHeading
          className="mb-2"
          info={
            <>
              <p>
                Once a day, every venture is walked and the roles below get a job on the ones that are due. It skips
                quiet stages, respects the gap between rounds on one venture, and never goes over the cap of the single
                run slot.
              </p>
              <p>
                The work lands under the{" "}
                <Link className="underline underline-offset-2" to={`/chat/${schedule.session}`}>
                  Rounds
                </Link>{" "}
                conversation.
              </p>
            </>
          }
          meta={
            schedule.nextRunAt
              ? `Next run ${when(schedule.nextRunAt, { year: true })} (${schedule.timezone})`
              : "Nothing is scheduled while this is off."
          }
        >
          Schedule
        </SectionHeading>

      {/* KEYED ON THE SAVED SETTINGS, so a save that the server corrected
          (an hour clamped, a role dropped as unknown) comes back into the boxes
          instead of leaving the owner looking at what they typed. No effect
          syncing props into state — the remount is the sync. */}
      <ScheduleForm
        key={`${schedule.enabled}:${schedule.hour}:${schedule.timezone}:${schedule.zoneWasSet}:${schedule.roles.join(",")}:${schedule.maxRuns}:${schedule.daysBetween}:${schedule.quietStages.join(",")}`}
        schedule={schedule}
        onSaved={() => doc.reload()}
      />
      </section>

      <div className="flex min-w-0 flex-col gap-8">
      <section>
        <SectionHeading className="mb-2">Start by hand</SectionHeading>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setFailure(null);
            setSaid(null);
            roundsApi
              .startNow()
              .then((out) =>
                setSaid(
                  out.round
                    ? `Dispatched ${out.round.dispatched}, skipped ${out.round.skipped} of ${out.round.ventures} ventures.`
                    : (out.why ?? null),
                ),
              )
              .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)))
              .finally(() => {
                setBusy(false);
                doc.reload();
              });
          }}
        >
          {busy ? <Loader2 className="animate-spin" /> : <Play />}
          Walk the ventures now
        </Button>
        <span className="type-small text-muted-foreground min-w-0 basis-52 grow max-sm:basis-full">
          This queues real runs into the one slot and spends tokens.
        </span>
      </div>
      {said && <p role="status" className="type-small mt-2">{plain(said)}</p>}
      {failure && <p role="alert" className="type-small text-bad-ink mt-2">{plain(failure)}</p>}
      </section>

      {/* --------------------------------------------------------- last walk */}
      <section>
        <SectionHeading className="mb-2">The last round</SectionHeading>
        {last ? <RoundCard round={last} /> : (
          <p className="type-body text-muted-foreground">
            No round has run yet. Switch the schedule on, or walk it once by
            hand.
          </p>
        )}
      </section>

      {rounds.length > 1 && (
        <section>
          <SectionHeading className="mb-2">Before that</SectionHeading>
          <Panel as="div">
            <ul className="flex flex-col gap-2">
              {rounds.slice(1, 8).map((r) => (
                <li key={r.id} className="type-small flex flex-wrap items-baseline gap-x-3">
                  <span className="w-20">{ago(r.startedAt)}</span>
                  <span className="text-muted-foreground">{r.trigger === "manual" ? "by hand" : "scheduled"}</span>
                  <span className="ml-auto tabular-nums">
                    {r.dispatched} dispatched, {r.skipped} skipped
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      )}

      </div>
      </div>

      {/* ----------------------------------------------------------- ledger */}
      <section>
        <SectionHeading
          className="mb-2"
          info="Including the ones that became nothing. A skip is a decision: a quiet stage, a venture inside its gap, a spent cap or a worker already busy. A refusal is a worker you switched off."
        >
          Every scheduled job
        </SectionHeading>
        {jobs.length === 0 ? (
          <p className="type-body text-muted-foreground">Nothing has been scheduled yet.</p>
        ) : (
          <Panel as="div">
            <ul className="flex flex-col gap-2.5">
              {jobs.slice(0, 60).map((j) => (
                <JobRow key={j.id} job={j} apps={apps} venture={state.ventures.find((v) => v.id === j.ventureId)?.name ?? j.ventureId} />
              ))}
            </ul>
          </Panel>
        )}
      </section>
    </div>
  );
}

function RoundCard({ round }: { round: Round }) {
  return (
    <Panel as="div">
      <PanelHeader
        className="mb-2"
        title={`${round.dispatched} run${round.dispatched === 1 ? "" : "s"} dispatched`}
        meta={
          <>
            {ago(round.startedAt)}, {round.trigger === "manual" ? "by hand" : "scheduled"}
            {/* An unfinished round is a crash and reads as one. It takes seconds. */}
            {!round.finishedAt && ", still walking"}
          </>
        }
      />
      <p className="type-small text-muted-foreground -mt-1 mb-2.5">{round.skipped} skipped of {round.ventures} ventures</p>
      <ul className="flex flex-col gap-1.5">
        {round.notes.map((n) => (
          <li key={n.ventureId} className="type-small flex items-baseline gap-2.5">
            <span
              aria-hidden
              className={cn(
                "inline-block size-1.5 shrink-0 -translate-y-0.5 rounded-full",
                n.outcome === "dispatched" ? "bg-ok" : "bg-muted-foreground/50",
              )}
            />
            <span className="w-28 shrink-0 truncate">{n.venture}</span>
            <span className="text-muted-foreground min-w-0 flex-1">
              {n.outcome === "dispatched" ? `started ${n.roles.join(", ")}` : plain(n.reason ?? "")}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function JobRow({ job, apps, venture }: { job: Job; apps: Map<string, string>; venture: string | null }) {
  const variant = job.outcome === "dispatched" ? "ok" : job.outcome === "failed" ? "destructive" : "muted";
  return (
    <li className="type-small grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-0.5 sm:grid-cols-[130px_110px_90px_minmax(0,1fr)_auto]">
      <span className="min-w-0 truncate">{venture ?? "-"}</span>
      <span className="text-muted-foreground truncate max-sm:order-3">{job.role ?? "-"}</span>
      <span className="max-sm:order-2"><Badge variant={variant}>{sentence(job.outcome)}</Badge></span>
      <span className="text-muted-foreground min-w-0 break-words max-sm:order-5 max-sm:col-span-2">
        {job.runId && job.role && apps.get(job.role) ? (
          <Link className="text-foreground underline underline-offset-2" to={appPage(apps.get(job.role)!, job.runId)}>
            {job.runId}
          </Link>
        ) : (
          plain(job.reason ?? "")
        )}
      </span>
      <span className="text-muted-foreground text-right whitespace-nowrap tabular-nums max-sm:order-4">{ago(job.ts)}</span>
    </li>
  );
}

/**
 * THE SCHEDULE, WRITTEN THROUGH THE SETTINGS DOOR.
 *
 * It PUTs to `/api/plugins/rounds/config`, which is where every non-secret
 * setting on this box is written, so the validation the owner gets here is the
 * same validation the Integrations page gets — one registry, one set of
 * refusals. The alternative, a second route on `/api/rounds`, would be a second
 * validator to keep in step.
 */
function ScheduleForm({ schedule, onSaved }: { schedule: Schedule; onSaved: () => void }) {
  const [form, setForm] = useState({
    enabled: schedule.enabled ? "on" : "off",
    hour: String(schedule.hour),
    /* EMPTY WHEN THE OWNER NEVER CHOSE ONE, so a Save does not quietly adopt
       whatever zone this machine happens to be in as a deliberate setting. */
    timezone: schedule.zoneWasSet ? schedule.timezone : "",
    roles: schedule.roles.join(", "),
    max: String(schedule.maxRuns),
    days: String(schedule.daysBetween),
    quiet: schedule.quietStages.join(", "),
  });
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <fieldset disabled={saving} className="surface flex min-w-0 flex-col gap-5 p-4 sm:p-5">
      <label className="type-body flex items-center gap-3 self-start">
        <Switch checked={form.enabled === "on"} onCheckedChange={(on) => set("enabled", on ? "on" : "off")} />
        {form.enabled === "on" ? "Rounds are on" : "Rounds are off"}
      </label>

      <div className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
        <SettingField label="Hour of the round" hint="0 to 23, in the time zone beside it.">
          <Input value={form.hour} onChange={(e) => set("hour", e.target.value)} />
        </SettingField>
        <SettingField
          label="Time zone"
          hint={
            schedule.zoneWasSet
              ? "Yours. Emptying it falls back to this machine's own."
              : `Empty, so this machine's own is used: ${schedule.timezone}.`
          }
        >
          <Input
            value={form.timezone}
            placeholder={schedule.timezone}
            onChange={(e) => set("timezone", e.target.value)}
          />
        </SettingField>
        <SettingField
          label="Roles each round dispatches"
          hint={`Separated by commas. Each one is a whole run per venture worked: ${schedule.availableRoles
            .map((r) => r.role)
            .join(", ")}.`}
        >
          <Input value={form.roles} onChange={(e) => set("roles", e.target.value)} />
        </SettingField>
        <SettingField label="Most runs in one round" hint={`The cap on the single slot. Default ${schedule.defaults.maxRuns}.`}>
          <Input value={form.max} onChange={(e) => set("max", e.target.value)} />
        </SettingField>
        <SettingField
          label="Days between rounds on one venture"
          hint={`A venture worked by a round is left alone this long. Default ${schedule.defaults.daysBetween}.`}
        >
          <Input value={form.days} onChange={(e) => set("days", e.target.value)} />
        </SettingField>
        <SettingField label="Stages a round skips" hint="idea, pre-launch, launched. Separated by commas.">
          <Input value={form.quiet} onChange={(e) => set("quiet", e.target.value)} />
        </SettingField>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          disabled={saving}
          onClick={() => {
            setSaving(true);
            setFailure(null);
            roundsApi
              .save(form)
              .then(() => onSaved())
              .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)))
              .finally(() => setSaving(false));
          }}
        >
          {saving && <Loader2 className="animate-spin" />}
          Save the schedule
        </Button>
        {failure && <span role="alert" className="type-small text-bad-ink">{plain(failure)}</span>}
      </div>
    </fieldset>
  );
}
