import { useState } from "react";
import { Loader2, TriangleAlert } from "lucide-react";
import { Disclosure } from "@/components/Disclosure";
import { Facts, StateWord, type Tone } from "@/components/integrations/Instance";
import { calm } from "@/components/settings/hint";
import { ago, when } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Section } from "@/components/settings/Section";
import { PluginSettingsForm } from "@/components/settings/PluginSettingsForm";
import { useApi } from "@/hooks/useApi";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { deployApi, type Check, type Lease, type RefusedRoute, type Retention, type Schedule, type Verdict } from "@/lib/api/deploy";

/**
 * SETTINGS → DEPLOYMENT — the page you open when the dashboard was fine
 * yesterday and is silent today.
 *
 * IT ANSWERS FIVE QUESTIONS AND IN THIS ORDER, because that is the order they
 * are asked in: is this thing supervised at all, is it healthy, how long does
 * it keep what it collects, when is each source next collected, and how
 * boxed-in is the agent. Anything the server
 * would not say is drawn as "unknown" rather than guessed — `running: null` is
 * a supervisor that could not be asked, and printing that as "stopped" would
 * be the page inventing the one fact somebody came here for.
 *
 * THE UNIT FILE IS SHOWN BEFORE THE BUTTON. Installing a service puts a
 * process into the owner's login session that restarts itself; that is a thing
 * to read first. The dry-run button writes the same file into `deploy/out/`
 * and installs nothing.
 *
 * THE ISOLATION BLOCK NEVER SAYS "SECURE". It says which of three measured
 * levels this box is on and what would change by moving up one. `same-user` is
 * the shipped state and is described as what it is — an API boundary that
 * holds and a filesystem one that does not — because a page that congratulated
 * somebody for the default would be worse than no page.
 */

/* A COLLECTOR THAT HAS NEVER RUN IS NOT A DATE NOBODY RECORDED. `when` draws
   an unknown date as the em dash; on this panel the absence is the answer, so
   the word is passed in.

   `ago` NOW SWITCHES TO DAYS AT 24 HOURS, not 48. This copy was the one that
   disagreed with the other six, so the same collected-at stamp read "36h ago"
   here and "2d ago" on the integrations panel. */
const NEVER = { nullText: "never" } as const;

const TONE: Record<Verdict, Tone> = { ok: "ok", warn: "warn", fail: "bad" };
const VERDICT: Record<Verdict, string> = { ok: "Passed", warn: "Worth a look", fail: "Failed" };

/* THE TWO TABLES ARE REAL TABLES ON A WIDE SCREEN AND TWO-LINE ROWS ON A
   PHONE, where five columns would have to be scrolled sideways to be read. */
const TR = "align-top max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:gap-x-3 max-sm:py-2";
const TD = "py-1.5 pr-4 max-sm:p-0";
const TH = "type-meta text-muted-foreground pr-4 pb-1.5 font-normal";

function CheckRow({ check }: { check: Check }) {
  return (
    <li>
      <div className="flex items-center gap-3">
        <span className="type-small font-medium capitalize">{check.key}</span>
        <StateWord tone={TONE[check.status]} className="type-meta ml-auto">{VERDICT[check.status]}</StateWord>
      </div>
      <p className="type-small text-muted-foreground max-w-[560px] wrap-anywhere">{calm(check.detail)}</p>
    </li>
  );
}

/**
 * ONE TABLE'S RETENTION WINDOW.
 *
 * WHERE THE NUMBER CAME FROM IS A COLUMN, not a footnote: "400 days because
 * you set it" and "30 days because the fleet collector decided" are different
 * answers to "can I keep more", and only one of them has a knob.
 */
function RetentionRow({ r }: { r: Retention }) {
  return (
    <tr className={TR}>
      <td className={TD}>
        <span className="wrap-anywhere">{r.table}</span>
        <span className="type-meta text-muted-foreground block">
          Aged on {r.column}
          {r.grain === "day" && ", a day key"}
          {r.where && `, only where ${r.where}`}
        </span>
      </td>
      <td className={cn(TD, "whitespace-nowrap tabular-nums max-sm:order-2")}>{r.days} days</td>
      <td className={cn(TD, "text-muted-foreground type-meta pr-0 max-sm:order-4 max-sm:col-span-2")}>
        {r.source === "setting" ? `Setting: ${r.setting ?? "a setting"}` : "This area chose it"}
        {r.note && <span className="block">{calm(r.note)}</span>}
      </td>
    </tr>
  );
}

/**
 * THE ROUTES THE AGENT KEY IS REFUSED ON, WITH THE WALL EACH ONE IS BEHIND.
 *
 * This was one joined line of prefixes, which said that a boundary exists and
 * nothing about it. There are three walls — an owner proof, the owner's own
 * browser, and a signed-in session — and which one guards restoring a backup
 * is exactly the question somebody opens this page with.
 *
 * THE SENTENCE PER LEVEL IS DRAWN ONCE, above the routes behind it, rather
 * than on every row: it is the same sentence for every route at that level.
 */
function RefusedRoutes({ rows }: { rows: RefusedRoute[] }) {
  const levels = [...new Map(rows.map((r) => [r.level, r.demands])).entries()];
  return (
    <Disclosure summary={`That key is refused on ${rows.length} owner controls`}>
      <div className="type-meta grid gap-4">
        {levels.map(([level, demands]) => (
          <div key={level}>
            <p className="max-w-[620px]">
              <span className="font-medium">{level}</span>
              <span className="text-muted-foreground">: {calm(demands)}</span>
            </p>
            <ul className="mt-1.5 grid gap-1">
              {rows.filter((r) => r.level === level).map((r) => (
                <li key={r.prefix} className="flex flex-wrap items-baseline gap-x-2.5">
                  <span className="font-mono wrap-anywhere">{r.paths ? r.paths.join("  ") : `${r.prefix}/*`}</span>
                  <span className="text-muted-foreground">{r.methods === "all" ? "reads and writes" : "writes"}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Disclosure>
  );
}

function ScheduleTable({ rows }: { rows: Schedule[] }) {
  return (
    <table className="type-small w-full text-left">
      <thead className="max-sm:hidden">
        <tr>
          {["Source", "State", "Cadence", "Last started", "Next due"].map((h) => (
            <th key={h} scope="col" className={TH}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <tr key={s.pluginId} className={TR}>
            <td className={cn(TD, "wrap-anywhere")}>{s.pluginId}</td>
            <td className={cn(TD, "text-muted-foreground max-sm:order-3 max-sm:hidden")}>
              {s.connected ? "connected" : "not connected"}
            </td>
            <td className={cn(TD, "tabular-nums max-sm:order-2 max-sm:text-right")}>
              {s.everyMinutes === null ? (
                <span className="text-muted-foreground">never on the schedule</span>
              ) : (
                <>
                  every {s.everyMinutes}m{s.custom ? "" : <span className="text-muted-foreground"> (default)</span>}
                </>
              )}
            </td>
            <td className={cn(TD, "text-muted-foreground max-sm:type-meta max-sm:order-4")}>
              <span className="sm:hidden">started </span>
              {plain(ago(s.lastStartedAt))}
            </td>
            <td className={cn(TD, "text-muted-foreground max-sm:type-meta pr-0 max-sm:order-5 max-sm:text-right")}>
              {s.everyMinutes === null ? "-" : s.due ? "due now" : when(s.nextDueAt, NEVER)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * ONE LEASE.
 *
 * THE BUTTON ASKS TWICE FOR A LEASE THAT IS STILL BEATING, and that is not
 * politeness. Releasing a live lease does not stop the job — it removes the
 * only reason nothing will sleep the machine the job is running on — so the
 * cost of the wrong click is a forty-minute render destroyed by a sleep. The
 * server answers 409 for exactly that case and `force` is what lifts it; this
 * confirm is the deliberate second decision the flag is meant to represent.
 */
function LeaseRow({ lease, onRelease, busy }: { lease: Lease; onRelease: (id: string, force: boolean) => void; busy: boolean }) {
  /* THE SERVER'S OWN ANSWER, not a second copy of the two-minute rule. A page
     that computed this itself would eventually offer a plain Release for a
     lease the route then refuses with a 409 nobody expected. */
  const beating = lease.beating;
  return (
    <li className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="type-small">
          <span className="font-medium">{lease.kind} on {lease.resource}</span>
          {lease.note ? <span className="text-muted-foreground">. {plain(lease.note)}</span> : null}
        </p>
        <p className="type-meta text-muted-foreground">
          Taken {ago(lease.acquiredAt)},{" "}
          {lease.live
            ? `${beating ? "beating" : `no heartbeat for ${Math.round(lease.heartbeatAgeS / 60)}m`}, lapses in ${Math.max(0, Math.round(lease.expiresInS / 60))}m`
            : `lapsed ${ago(lease.expiresAt)}`}
        </p>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => {
          if (
            beating &&
            !window.confirm(
              `${lease.kind} on ${lease.resource} is still running. It sent a heartbeat ${lease.heartbeatAgeS}s ago.\n\n` +
                `Releasing the lease will NOT stop it. It only removes the reason nothing will put ${lease.resource} ` +
                `to sleep while it works, so the job can be killed by a sleep partway through.\n\nRelease it anyway?`,
            )
          )
            return;
          onRelease(lease.id, beating);
        }}
      >
        {beating ? "Release anyway" : "Release"}
      </Button>
    </li>
  );
}

/** A file or a log, as it is, in a scroller of its own. */
function Output({ label, children, wrap = true }: { label: string; children: string; wrap?: boolean }) {
  return (
    <div>
      <h3 className="type-meta text-muted-foreground mb-1">{label}</h3>
      <pre
        tabIndex={0}
        aria-label={label}
        className={cn("type-meta max-h-72 overflow-auto font-mono", wrap && "whitespace-pre-wrap")}
      >
        {children}
      </pre>
    </div>
  );
}

export function DeploymentSettings() {
  const status = useApi(() => deployApi.status(), []);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [unit, setUnit] = useState<string | null>(null);
  const [log, setLog] = useState<{ which: string; lines: string[]; note: string } | null>(null);

  const d = status.data;

  /* Every button on this page returns some shape of "here is what happened":
     an install returns steps, a release returns a note, and a failure throws.
     One handler over all of them, typed as the union of what they answer with
     rather than as `unknown`, so a route that stops returning a note is a type
     error here rather than a silently blank panel. */
  async function act(fn: () => Promise<{ note?: string; steps?: string[]; error?: string | null; ok?: boolean }>) {
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      const res = await fn();
      setNote(res.steps?.length ? res.steps.join("\n") : (res.note ?? "Done."));
      if (res.error) setProblem(res.error);
      status.reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (status.error)
    return (
      <Section title="Deployment" hint="How this app runs when nobody is sitting in front of it.">
        <p role="alert" className="type-small text-bad-ink">{plain(status.error)}</p>
      </Section>
    );

  if (!d)
    return (
      <Section title="Deployment" hint="How this app runs when nobody is sitting in front of it.">
        <p className="type-small text-muted-foreground flex items-center gap-2">
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Asking the supervisor and running the health checks…
        </p>
      </Section>
    );

  const svc = d.service;
  const iso = d.isolation;
  const connected = d.scheduler.sources.filter((s) => s.connected);
  const others = d.scheduler.sources.filter((s) => !s.connected);

  async function showUnit() {
    setBusy(true);
    try {
      const p = await deployApi.plan();
      setUnit(p.unitText);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function tailLog() {
    setBusy(true);
    try {
      const t = await deployApi.logs("err", 40);
      setLog({ which: t.which, lines: t.lines, note: t.note });
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="grid min-w-0 gap-4">
        {/* ---------------------------------------------------- the service */}
        <Section
          title="Service"
          hint={
            svc.platform === "unsupported"
              ? "There is no service format here for this platform. Run `npm start` under whatever supervisor this system uses."
              : "Keeps this app running: it restarts on failure and comes back at login."
          }
          info={
            svc.platform === "unsupported"
              ? undefined
              : `A ${svc.platform === "darwin" ? "launchd user agent" : "systemd user service"} in your own account: no root, nothing in /etc.`
          }
        >
          <StateWord tone={svc.running ? "ok" : svc.running === null ? "idle" : svc.installed ? "bad" : "idle"}>
            {svc.installed ? "Installed" : "Not installed"},{" "}
            {svc.running === null
              ? "the supervisor could not be asked whether it is running"
              : svc.running
                ? `running as pid ${svc.pid}`
                : "not running"}
          </StateWord>

          {svc.pid !== null && svc.pid !== svc.thisProcessPid && (
            <p className="type-small text-warn-ink bg-warn-bg flex items-start gap-2 rounded-xl px-3 py-2.5">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.8} aria-hidden />
              <span>
                The supervised process is pid {svc.pid} and this answer came from pid {svc.thisProcessPid}. Two copies of
                this app are running; a setting changed in one will not be read by the other.
              </span>
            </p>
          )}

          <Facts
            className="gap-y-2.5 [grid-template-columns:repeat(auto-fill,minmax(240px,1fr))]"
            items={[
              ["Unit", svc.unitPath],
              [svc.envPresent ? "Environment" : "Environment (not written yet)", svc.envPath],
              ["Output log", svc.logs.out],
              ["Error log", svc.logs.err],
            ]}
          />

          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void showUnit()}>
              Show the unit file
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => deployApi.writePlan())}>
              Write it to deploy/out/
            </Button>
            {svc.platform !== "unsupported" &&
              (svc.installed ? (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => deployApi.uninstall())}>
                  Uninstall the service
                </Button>
              ) : (
                <Button size="sm" disabled={busy} onClick={() => void act(() => deployApi.install())}>
                  Install the service
                </Button>
              ))}
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void tailLog()}>
              Show the error log
            </Button>
          </div>

          {problem && <p role="alert" className="type-small text-bad-ink">{plain(problem)}</p>}
          {note && <div role="status"><Output label="What happened">{plain(note)}</Output></div>}
          {unit && <Output label="Unit file" wrap={false}>{unit}</Output>}
          {log && <Output label="Error log, last lines">{log.lines.length ? log.lines.join("\n") : plain(log.note)}</Output>}
        </Section>

        {/* ----------------------------------------------------- the health */}
        <Section
          title="Health"
          info="Five checks over this process. `ok` on the probe means only that the process answered; the verdict is here."
          actions={
            <StateWord tone={TONE[d.health.status]}>
              {d.health.status === "ok"
                ? "Everything checked passed"
                : d.health.status === "fail"
                  ? "Something needs fixing"
                  : "Something is worth a look"}
            </StateWord>
          }
        >
          <ul className="grid gap-3">
            {d.health.checks.map((c) => (
              <CheckRow key={c.key} check={c} />
            ))}
          </ul>
        </Section>

        {/* ------------------------------------------------------ the leases */}
        <Section
          title="Machine leases"
          hint="What is using a shared machine right now."
          info="A live lease is the only thing that stops this app from putting a machine to sleep. It is not a lock, and two live leases on one machine are ordinary."
        >
          {d.leases.live.length === 0 && d.leases.stale.length === 0 && (
            <p className="type-small text-muted-foreground">Nothing holds a lease. Every machine here may be slept.</p>
          )}
          {d.leases.live.length > 0 && (
            <ul className="grid gap-3">
              {d.leases.live.map((l) => (
                <LeaseRow key={l.id} lease={l} busy={busy} onRelease={(id, force) => void act(() => deployApi.releaseLease(id, force))} />
              ))}
            </ul>
          )}
          {d.leases.stale.length > 0 && (
            <div className="grid gap-3">
              <div>
                <h3 className="type-card">Lapsed</h3>
                <p className="type-small text-muted-foreground">
                  {d.leases.stale.length} {d.leases.stale.length === 1 ? "lease" : "leases"} lapsed without being released: a
                  job that died. They already count as not live; clearing them is bookkeeping.
                </p>
              </div>
              <ul className="grid gap-3">
                {d.leases.stale.map((l) => (
                  <LeaseRow key={l.id} lease={l} busy={busy} onRelease={(id, force) => void act(() => deployApi.releaseLease(id, force))} />
                ))}
              </ul>
              <div>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => deployApi.releaseStale())}>
                  Release the lapsed ones
                </Button>
              </div>
            </div>
          )}
          {d.leases.wake.length > 0 && (
            <div>
              <h3 className="type-card mb-2">Who woke each machine</h3>
              <ul className="grid gap-3">
                {d.leases.wake.map((w) => (
                  <li key={w.resource} className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="type-small">
                        <span className="font-medium">{w.resource}</span>:{" "}
                        {w.owns
                          ? "woken by this app, so it may be slept by it"
                          : w.expired
                            ? "woken by this app, but too long ago to still count as ours"
                            : w.foundState === "awake"
                              ? "was already awake, so this app will not sleep it"
                              : "this app could not tell what state it was in, so it will not sleep it"}
                      </p>
                      <p className="type-meta text-muted-foreground">
                        {w.wokeBy}, {when(w.wokeAt, NEVER)}
                      </p>
                    </div>
                    {!w.owns && w.releasedAt === null && (
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => deployApi.releaseWake(w.resource))}>
                        Forget the wake
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>

        {/* ------------------------------------------------- the retention */}
        <Section
          title="How long history is kept"
          info="One row per table, verbatim from the registry the prune walks, not a setting that describes some of it. Nothing removes old rows from a table that is not on this list."
        >
          {d.health.retention.length === 0 ? (
            <p className="type-small text-muted-foreground">
              Nothing has registered a window, so nothing on this box is pruned.
            </p>
          ) : (
            <Disclosure summary={`${d.health.retention.length} ${d.health.retention.length === 1 ? "table has" : "tables have"} a limit`}>
              <table className="type-small w-full text-left">
                <thead className="max-sm:hidden">
                  <tr>
                    {["Table", "Kept", "Where the number comes from"].map((h, i) => (
                      <th key={h} scope="col" className={cn(TH, i === 0 && "w-[38%]")}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...d.health.retention]
                    .sort((a, b) => a.table.localeCompare(b.table))
                    .map((r) => (
                      <RetentionRow key={r.table} r={r} />
                    ))}
                </tbody>
              </table>
            </Disclosure>
          )}
        </Section>
      </div>

      <div className="grid min-w-0 gap-4">
        {/* ------------------------------------------------- the isolation */}
        <Section
          title="Agent isolation"
          info="Measured, not intended: file modes are read from this machine, and the configured user is compared with the running one."
        >
          <div className="grid gap-2">
            <StateWord tone={iso.level === "same-user" ? "warn" : "ok"}>
              {iso.level}, running as {iso.runningAs}
            </StateWord>
            {iso.problem && <p className="type-small text-bad-ink">{plain(iso.problem)}</p>}
            <p className="type-small text-muted-foreground max-w-[620px]">{calm(iso.summary)}</p>
            <p className="type-small text-muted-foreground max-w-[620px]">{calm(iso.nextStep)}</p>
            {iso.agentKeyProblem && (
              <p className="type-small text-bad-ink max-w-[620px]">{plain(iso.agentKeyProblem)}</p>
            )}
          </div>
          <Facts
            className="gap-y-2.5 [grid-template-columns:repeat(auto-fill,minmax(240px,1fr))]"
            items={[["Agent home", iso.agentHome], ["Scoped key", iso.scopedKey.file]]}
          />
          <div className="grid gap-1">
            <RefusedRoutes rows={iso.scopedKey.refusedPrefixes} />
            <Disclosure
              defaultOpen={!iso.secretsLocked}
              summary={
                iso.secretsLocked
                  ? "Every credential file is no wider than it is meant to be"
                  : <span className="text-warn-ink">At least one credential file is open wider than it should be</span>
              }
            >
              <ul className="type-meta text-muted-foreground grid gap-1.5">
                {iso.files.map((f) => (
                  <li key={f.path} className={cn("grid grid-cols-[3rem_minmax(0,1fr)] gap-x-2", f.readableByOthers === true && "text-warn-ink")}>
                    <span className="font-mono">{f.mode ?? "-"}</span>
                    <span className="wrap-anywhere">
                      {f.path}
                      {f.present ? "" : " (not there yet)"}, wants {f.intended}
                    </span>
                  </li>
                ))}
              </ul>
            </Disclosure>
            {/* THE CONTAINER PATH IS NAMED AND EXPLICITLY NOT CLAIMED. It is a
                real, stronger arrangement; nothing here can see whether you are
                on it, so the page says that rather than drawing a third level. */}
            <Disclosure summary="Running the agent in a container">
              <p className="type-small text-muted-foreground max-w-[620px]">
                {calm(iso.containerPath.note)}
                {iso.containerPath.runtime ? ` A container runtime is installed here (${iso.containerPath.runtime}).` : " No container runtime is installed here."}
              </p>
            </Disclosure>
          </div>
          <PluginSettingsForm plugin="deploy" saveLabel="Save the agent user" onSaved={() => status.reload()} />
        </Section>

        {/* -------------------------------------------------- the schedule */}
        <Section
          title="Collection schedule"
          info={`The scheduler looks once a minute and collects each source on its own cadence. The default is ${d.scheduler.defaultMinutes} minutes. To change one source, open its own page under Integrations.`}
          actions={
            <StateWord tone={d.scheduler.running ? "ok" : "warn"}>
              {d.scheduler.running ? `Running, last tick ${plain(ago(d.scheduler.lastTickAt))}` : "Off"}
            </StateWord>
          }
        >
          {!d.scheduler.running && (
            <p className="type-small text-warn-ink">
              The scheduler is off (OPC_COLLECT_MINUTES=0). Nothing is collected automatically.
            </p>
          )}
          {connected.length > 0 && <ScheduleTable rows={connected} />}
          {others.length > 0 && (
            <Disclosure summary={`${others.length} ${others.length === 1 ? "source is" : "sources are"} not connected`} defaultOpen={!connected.length}>
              <ScheduleTable rows={others} />
            </Disclosure>
          )}
        </Section>
      </div>
    </div>
  );
}
