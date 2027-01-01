import { useState } from "react";
import { Link } from "react-router-dom";
import { PanelSection, Row, Rows } from "@/components/integrations/Panel";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { runtimeApi, type NativeJob } from "@/lib/api/runtime";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";

/**
 * WHAT THIS RUNTIME IS SCHEDULED TO DO, AND WHAT CAME OF IT.
 *
 * IT IS A READER AND SAYS SO. Hermes and OpenClaw each have a scheduler of
 * their own and each is running it; this dashboard has a run queue and a
 * nightly pipeline besides. There is no "new job" button here and there will
 * not be one — a third place to create recurring work would be a third clock,
 * and the first question about a missed job would become "which of the three
 * was it in". The panel says whose the scheduling is, in the server's own
 * sentence.
 *
 * TWO RECORDS PER JOB, DRAWN AS TWO. `lastStatus` is what the RUNTIME'S own
 * store says; `lastSeen` is the run whose output this box actually read and
 * relayed. They can disagree — a run that died before writing its output
 * leaves one and not the other — and showing only one would hide exactly the
 * case worth noticing.
 *
 * AN UNREADABLE STORE IS NOT AN EMPTY SCHEDULE. When the server says
 * `readable: false` this prints its note, which carries the path that was
 * looked in, rather than "no jobs".
 */
function statusTone(status: string | null | undefined): string {
  if (!status) return "bg-muted-foreground/50";
  if (/fail|error|interrupt|blocked/i.test(status)) return "bg-destructive";
  if (/complete|ok|done/i.test(status)) return "bg-ok";
  return "bg-warn";
}

function JobRow({ job }: { job: NativeJob }) {
  const seen = job.lastSeen;
  return (
    <Row>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
        <span className={cn("size-1.5 shrink-0 rounded-full", statusTone(job.lastStatus))} aria-hidden />
        <span className="type-card">{job.name ?? job.id}</span>
        {job.schedule && <span className="text-muted-foreground">{job.schedule}</span>}
        {job.enabled === false && <span className="text-muted-foreground">Disabled</span>}
      </div>
      <div className="type-meta text-muted-foreground mt-0.5">
        {/* THE RUNTIME'S OWN RECORD. */}
        {job.lastStatus
          ? `Runtime says: ${job.lastStatus}${job.lastRunAt ? `, ${job.lastRunAt.slice(0, 16).replace("T", " ")}` : ""}`
          : "Runtime records no run yet"}
        {job.nextRunAt ? `. Next ${job.nextRunAt.slice(0, 16).replace("T", " ")}` : ""}
      </div>
      <div className="type-meta text-muted-foreground">
        {/* WHAT THIS BOX READ. */}
        {seen
          ? `Read here: ${seen.status ?? "unknown"}${seen.at ? `, ${seen.at.slice(0, 16).replace("T", " ")} UTC` : ""}, ` +
            (seen.delivered
              ? "relayed"
              : seen.suppressedBy
                ? `not relayed (${seen.suppressedBy})`
                : seen.deliveryError
                  ? `not relayed: ${plain(seen.deliveryError)}`
                  : "waiting to relay")
          : "No output read on this side yet."}
      </div>
      {job.lastError && <div className="text-bad-ink mt-0.5">{plain(job.lastError)}</div>}
    </Row>
  );
}

export function RuntimeJobsPanel({ id }: { id: "hermes" | "openclaw" }) {
  const doc = useApi(() => runtimeApi.jobs(), []);
  const { reload } = doc;
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const reading = doc.data?.runtimes.find((r) => r.runtime === id) ?? null;

  async function refresh() {
    setBusy(true);
    setNote(null);
    try {
      const r = await runtimeApi.refresh();
      setNote(
        `${r.found} new result${r.found === 1 ? "" : "s"} found, ${r.delivered} relayed` +
          (r.deferred ? `, ${r.deferred} held for quiet hours` : "") +
          (r.held ? `, ${r.held} queued for the next pass` : "") +
          (r.failed ? `, ${r.failed} could not be sent` : ""),
      );
      reload();
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <PanelSection
      title="Scheduled jobs"
      info={doc.data && plain(doc.data.scheduling)}
      actions={
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void refresh()}>
          {busy ? "Reading…" : "Read now"}
        </Button>
      }
    >
      {doc.error && <p className="type-small text-bad-ink">{plain(doc.error)}</p>}

      {reading && !reading.readable && (
        <div className="type-small">
          <p>Not readable for this runtime.</p>
          <p className="text-muted-foreground mt-0.5">{plain(reading.note)}</p>
        </div>
      )}

      {reading?.readable && (
        <>
          <p className="type-small text-muted-foreground mb-2.5">{plain(reading.note)}</p>
          {!!reading.jobs.length && (
            <Rows>
              {reading.jobs.map((j) => (
                <JobRow key={j.id} job={j} />
              ))}
            </Rows>
          )}
        </>
      )}

      {note && <p role="status" className="type-small mt-2.5">{plain(note)}</p>}

      {doc.data && (
        <p className="type-meta text-muted-foreground mt-2.5">
          {doc.data.counts.seen} result{doc.data.counts.seen === 1 ? "" : "s"} seen,{" "}
          {doc.data.counts.delivered} relayed, {doc.data.counts.pending} waiting,{" "}
          {doc.data.counts.suppressed} deliberately not sent. Read every {doc.data.passMinutes}{" "}
          minutes.{" "}
          {doc.data.settings.relay
            ? "Relay on."
            : "Relay off: results are recorded here and nothing is pushed."}{" "}
          <Link className="text-foreground underline underline-offset-2" to="/plugins/runtime">
            Settings
          </Link>
        </p>
      )}
    </PanelSection>
  );
}
