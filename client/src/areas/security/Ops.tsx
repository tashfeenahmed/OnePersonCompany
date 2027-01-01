import { useState } from "react";
import { useSearchParams, useParams } from "react-router-dom";
import { Camera, ImageOff, Loader2, RefreshCw } from "lucide-react";
import { DataCell, DataRow, DataTable, Figure, FoldRow, PageBody, PageTabs } from "@/components/DataPage";
import { InfoHint } from "@/components/InfoHint";
import { PageHeader } from "@/components/PageHeader";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { RunApp } from "@/components/runs/RunApp";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/state";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/utils";
import { ago, bytes, count, durationS, pct, when } from "@/lib/format";
import { plain } from "@/lib/plain";
import { VisualQaSection } from "@/areas/seoops/VisualQaSection";
import {
  shotsqaApi,
  snapshotsApi,
  type QaVerdict,
  type Snapshot,
} from "@/lib/api/security";

/**
 * OPS — the two things about the MACHINES that are not a plugin page.
 *
 * TWO TABS INSIDE ONE APP RATHER THAN TWO APPS, which is the opposite of the
 * call the six run apps make next door, and the difference is how often either
 * is opened. A competitor sweep is a thing somebody goes and does and wants a
 * bookmark for; these two are things somebody looks at when something is
 * already wrong. One tab in the strip, a query parameter for the half — so the
 * address is still linkable without spending two slots in a strip that already
 * has eleven.
 */
const TABS = [
  { key: "snapshots", label: "Snapshots", to: "/ops" },
  { key: "shotsqa", label: "Shots QA", to: "/ops?tab=shotsqa" },
];

export function Ops() {
  const { runId } = useParams();
  const [params] = useSearchParams();
  const tab = params.get("tab") === "shotsqa" ? "shotsqa" : "snapshots";

  if (runId) return <RunApp kind="shotsqa" slug="ops" name="Screenshot QA" />;
  return (
    <>
      <PageHeader title="Ops" info={<p>What a box was doing at the moment it mattered, and whether the picture on each venture's card is a picture of the site.</p>}>
        <PageTabs tabs={TABS} activeKey={tab} />
      </PageHeader>
      <PageBody className="max-w-[1080px]">{tab === "snapshots" ? <Snapshots /> : <ShotsQa />}</PageBody>
    </>
  );
}

const Spinner = () => <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />;

/* ------------------------------------------------------------- snapshots */

/**
 * A SNAPSHOT IS AN INSTANT AND THIS PAGE NEVER DRAWS A LINE BETWEEN TWO. There
 * is no chart here on purpose: the trend for a box is the Fleet panel, which
 * samples every half hour, and two process lists an hour apart are two moments
 * with nothing measured in between. What this shows is one moment, whole.
 */
function Snapshots() {
  const index = useApi(() => snapshotsApi.index(), []);
  const [open, setOpen] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const doc = useApi(() => (open === null ? Promise.resolve(null) : snapshotsApi.one(open)), [open]);

  async function capture(id: number) {
    setBusy(id);
    setProblem(null);
    try {
      const snap = await snapshotsApi.now(id, "asked for from the Ops page");
      index.reload();
      setOpen(snap.id);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  if (index.error) return <p className="type-body text-bad-ink" role="alert">The API is not answering: {index.error}</p>;
  if (!index.data) return <Loading what="the snapshots" />;

  const d = index.data;

  return (
    <>
      {!d.hosts.length ? (
        <p className="type-body text-muted-foreground max-w-[76ch]">
          No box is connected. Snapshots reach your machines over the Fleet integration's own ssh
          accounts. Connect one there and it appears here with nothing else to set up.
        </p>
      ) : (
        <Panel>
          <PanelHeader level="h2" title="Boxes" />
          <ul className="mt-1.5 space-y-1">
            {d.hosts.map((h) => (
              <li key={h.id} className="flex items-center gap-3 py-1">
                <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
                  <span className="type-body font-medium">{h.label}</span>
                  <span className="type-small text-muted-foreground break-all">{h.target}</span>
                  <span className="type-small text-muted-foreground">{h.lastSnapshotAt ? `last snapshot ${ago(h.lastSnapshotAt)}` : "no snapshot yet"}</span>
                </span>
                <Button variant="outline" size="sm" className="shrink-0" disabled={busy !== null} onClick={() => void capture(h.id)}>
                  {busy === h.id ? <Spinner /> : <Camera className="size-3.5" strokeWidth={1.8} />}
                  {busy === h.id ? "Capturing…" : "Capture now"}
                </Button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {problem && <p role="alert" className="type-body text-bad-ink">{problem}</p>}
      {d.problems.map((p) => (
        <p key={p} className="type-small text-warn-ink">
          {plain(p)}
        </p>
      ))}

      <section className="pt-2">
        <SectionHeading info={<p>{plain(d.note)}</p>} meta={d.snapshots.length ? `${count(d.snapshots.length)}, newest first` : undefined}>Snapshots</SectionHeading>
        {!d.snapshots.length ? (
          <p className="type-body text-muted-foreground max-w-[76ch]">
            None yet. Press Capture now, or wait for an uptime host linked to the same venture as a box
            to start failing.
          </p>
        ) : (
          <Panel as="div" className="mt-1.5 space-y-0.5 p-2! sm:p-2!">
            {d.snapshots.map((s) => (
              <FoldRow
                key={s.id}
                open={open === s.id}
                onToggle={() => setOpen(open === s.id ? null : s.id)}
                detail={doc.error ? <p role="alert" className="type-body text-bad-ink">{doc.error}</p> : doc.data && doc.data.id === s.id ? <SnapshotView snap={doc.data} /> : <Loading what="the snapshot" />}
              >
                <span className="type-body flex items-center gap-2 font-medium">
                  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", s.ok ? "bg-ok" : "bg-destructive")} />
                  {s.host}
                  {!s.ok && <span className="type-small text-bad-ink font-normal">did not answer</span>}
                </span>
                <span className="type-small text-muted-foreground min-w-0 max-sm:basis-full sm:flex-1">{plain(s.reason)}</span>
                <span className="type-small text-muted-foreground shrink-0 tabular-nums">
                  {bytes(s.size)} · {ago(s.ts)}
                </span>
              </FoldRow>
            ))}
          </Panel>
        )}
      </section>
    </>
  );
}

function Lines({ title, lines, note }: { title: string; lines: string[]; note: string }) {
  return (
    <div>
      <PartHeading note={note}>{title}</PartHeading>
      {lines.length ? (
        <pre className="text-muted-foreground overflow-x-auto font-mono text-[12.5px] leading-relaxed">{lines.join("\n")}</pre>
      ) : (
        <p className="type-small text-muted-foreground">Nothing was returned.</p>
      )}
    </div>
  );
}

const PartHeading = ({ children, note }: { children: string; note?: string }) => (
  <h3 className="type-card mb-1 flex items-center gap-0.5">{children}{note && <InfoHint label={`About ${children}`}><p>{plain(note)}</p></InfoHint>}</h3>
);

function SnapshotView({ snap }: { snap: Snapshot }) {
  return (
    <div className="space-y-6">
      <p className="type-small text-muted-foreground">
        Taken {when(snap.ts, { year: true })} in {count(snap.tookMs)} ms, over <span className="break-all">{snap.target}</span>
      </p>

      {!snap.ok && (
        <p className="type-body text-bad-ink max-w-[76ch]">
          The box did not answer: {snap.error}. That is itself the record: the machine could not be
          reached at that moment.
        </p>
      )}

      <div className="grid grid-cols-2 gap-x-6 gap-y-4 lg:grid-cols-4">
        <Figure small value={<span className="break-words">{snap.meta.hostname ?? "-"}</span>}>hostname</Figure>
        <Figure small value={<span className="break-words">{snap.meta.kernel ?? "-"}</span>}>kernel</Figure>
        <Figure small value={durationS(snap.meta.uptimeS, { nullText: "-" })}>uptime</Figure>
        <Figure small value={snap.connections.established === null ? "-" : count(snap.connections.established)}>
          {snap.connections.established === null ? "established connections, not counted" : "established connections"}
        </Figure>
      </div>

      {(["byCpu", "byMem"] as const).map((which) => (
        <div key={which}>
          <PartHeading note={snap.processes.note}>{which === "byCpu" ? "Heaviest by CPU" : "Heaviest by memory"}</PartHeading>
          {snap.processes[which].length ? (
            <div className="-mx-2 max-md:mx-0 md:-ml-3">
              <DataTable
                label={which === "byCpu" ? "Heaviest processes by CPU" : "Heaviest processes by memory"}
                columns={[{ label: "Command", className: "w-full" }, { label: "User" }, { label: "Running for", right: true }, { label: "CPU", right: true }, { label: "Memory", right: true }]}
              >
                {snap.processes[which].map((p, i) => (
                  <DataRow key={`${which}-${i}`} className="max-md:py-1.5">
                    <DataCell className="font-mono text-[12.5px] break-all max-md:w-full">{p.command}</DataCell>
                    <DataCell className="type-small text-muted-foreground">{p.user ?? "-"}</DataCell>
                    <DataCell right className="type-small text-muted-foreground whitespace-nowrap">{p.elapsed ?? "-"}</DataCell>
                    <DataCell right name="CPU" className={which === "byCpu" ? "font-medium" : undefined}>{pct(p.cpu === null ? null : p.cpu / 100, { nullText: "-" })}</DataCell>
                    <DataCell right name="Memory" className={which === "byMem" ? "font-medium" : undefined}>{pct(p.mem === null ? null : p.mem / 100, { nullText: "-" })}</DataCell>
                  </DataRow>
                ))}
              </DataTable>
            </div>
          ) : (
            <p className="type-small text-muted-foreground">No process list was returned.</p>
          )}
        </div>
      ))}

      <Lines title={`Listening sockets${snap.ports.tool ? ` (${snap.ports.tool})` : ""}`} lines={snap.ports.lines} note={snap.ports.note} />
      <Lines title="Filesystems" lines={snap.disks.lines} note={snap.disks.note} />
      <Lines title={`Log tail${snap.logs.source ? ` (${snap.logs.source})` : ""}`} lines={snap.logs.lines} note={snap.logs.note} />
      <Lines title="Containers" lines={snap.docker.lines} note={snap.docker.note} />
    </div>
  );
}

/* ---------------------------------------------------------------- shots QA */

const TONE: Record<QaVerdict, string> = {
  pass: "bg-ok",
  fail: "bg-destructive",
  /* Grey, and never green. An unchecked check is not a passing one — see the
     server's own rules on this route. */
  unchecked: "bg-muted-foreground/50",
};

function ShotsQa() {
  const doc = useApi(() => shotsqaApi.get(), []);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  async function runNow() {
    setBusy(true);
    setProblem(null);
    try {
      await shotsqaApi.run();
      /* The pass takes a fraction of a second per venture and joins a queue
         that may be busy, so this waits a beat and re-reads rather than
         polling: the run's own page is where progress is watched. */
      setTimeout(() => doc.reload(), 2500);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">The API is not answering: {doc.error}</p>;
  if (!doc.data) return <Loading what="the last pass" />;

  const d = doc.data;
  const failing = d.ventures.filter((v) => v.failed > 0);

  return (
    <>
      <section>
        <SectionHeading
          info={<p>{plain(d.note)}</p>}
          meta={d.ts ? `Last pass ${ago(d.ts)}: ${d.ventures.length} ${d.ventures.length === 1 ? "venture" : "ventures"}, ${failing.length} with a failed check` : "No pass has been run yet"}
          actions={
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void runNow()}>
              {busy ? <Spinner /> : <RefreshCw className="size-3.5" strokeWidth={1.8} />}
              {busy ? "Queued…" : "Run now"}
            </Button>
          }
        >
          Measured checks
        </SectionHeading>
        {problem && <p role="alert" className="type-body text-bad-ink mt-1">{problem}</p>}

        {!d.ventures.length ? (
          <p className="type-body text-muted-foreground">
            Nothing has been examined yet. Press Run now. It asks no model and costs nothing.
          </p>
        ) : (
          <Panel as="div" className="mt-1.5 space-y-0.5 p-2! sm:p-2!">
            {d.ventures.map((v) => (
              <FoldRow
                key={v.ventureId}
                open={open === v.ventureId}
                onToggle={() => setOpen(open === v.ventureId ? null : v.ventureId)}
                detail={
                  <ul className="space-y-2">
                    {v.checks.map((c) => (
                      <li key={c.key} className="flex gap-2.5">
                        <span aria-hidden className={cn("mt-[7px] size-1.5 shrink-0 rounded-full", TONE[c.verdict])} />
                        <span className="type-body min-w-0">
                          <span className="font-medium">{c.label}</span>
                          <span className="sr-only"> ({c.verdict})</span>
                          <span className="type-small text-muted-foreground block">{plain(c.detail)}</span>
                        </span>
                      </li>
                    ))}
                    {v.pixels === null && (
                      <li className="type-small text-muted-foreground flex items-start gap-1.5 pt-1">
                        <ImageOff aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.8} />
                        The image was not decoded, so there are no blankness figures.
                      </li>
                    )}
                  </ul>
                }
              >
                <span className="type-body font-medium">{v.venture}</span>
                <span className="flex shrink-0 items-center gap-1 self-center">
                  {v.checks.map((c) => (
                    <span key={c.key} title={`${c.label}: ${c.verdict}`} className={cn("size-1.5 rounded-full", TONE[c.verdict])} />
                  ))}
                </span>
                {v.failed > 0 && <span className="type-small text-bad-ink">{v.failed} failed</span>}
                {v.unchecked > 0 && <span className="type-small text-muted-foreground">{v.unchecked} unchecked</span>}
                <span className="type-small text-muted-foreground shrink-0 tabular-nums sm:ml-auto">
                  {v.width && v.height ? `${v.width} x ${v.height} · ` : ""}
                  {v.shotTs ? ago(v.shotTs) : "never captured"}
                </span>
              </FoldRow>
            ))}
          </Panel>
        )}
      </section>

      {/* THE MODEL'S OPINIONS, UNDER THE MEASUREMENTS AND NOT INSIDE THEM. The
          table above is arithmetic over the PNG; this is a model looking at
          the same picture. Two different kinds of claim, so two blocks. */}
      <VisualQaSection />

      {d.passes.length > 1 && (
        <section className="pt-3">
          <SectionHeading>Earlier passes</SectionHeading>
          <Panel as="div" className="mt-1.5 p-2! sm:p-2!">
            <DataTable label="Earlier passes" columns={[{ label: "Run", className: "w-full" }, { label: "When" }, { label: "Ventures", right: true }, { label: "Failed", right: true }, { label: "Unchecked", right: true }]}>
              {d.passes.map((p) => (
                <DataRow key={p.runId} className="max-md:px-2">
                  <DataCell className="max-md:w-full break-all">{p.runId}</DataCell>
                  <DataCell className="text-muted-foreground whitespace-nowrap">{ago(p.ts)}</DataCell>
                  <DataCell right name="Ventures">{p.ventures}</DataCell>
                  <DataCell right name="Failed" className={p.failed > 0 ? "text-bad-ink" : undefined}>{p.failed}</DataCell>
                  <DataCell right name="Unchecked">{p.unchecked}</DataCell>
                </DataRow>
              ))}
            </DataTable>
          </Panel>
        </section>
      )}
    </>
  );
}
