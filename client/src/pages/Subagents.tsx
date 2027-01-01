import { appPage } from "../../../shared/navigation";
import { useEffect, useState } from "react";
import { WORK_CHANGED } from "@/hooks/useRunQueue";
import { Link, useSearchParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/InfoHint";
import { PageHeader } from "@/components/PageHeader";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { QueueControls } from "@/components/runs/QueueControls";
import { SubTabs } from "@/components/TabStrip";
import { PageBody, Problem, Quiet, Stat } from "@/components/ventures/PageBody";
import { OrgChart } from "@/components/org/OrgChart";
import { RoleIcon } from "@/components/org/RoleIcon";
import { runAddress } from "@/components/org/roleLook";
import {
  backendPhrase,
  since,
  statusTone,
  statusWord,
} from "@/components/runs/format";
import { useApi } from "@/hooks/useApi";
import { ago, count, duration } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { isLive, runsApi, type RunSummary } from "@/lib/api/runs";
import { subagentApi, type Org } from "@/lib/api/subagents";

/**
 * THE SUB-AGENTS: who works here, and what they are doing — as two tabs.
 *
 * ---------------------------------------------------------------------------
 * THIS PAGE HAS BEEN A ROSTER BEFORE AND IT WAS A LIE. It shipped with
 * thirteen "standing workers" typed into `data/subagents.ts` by hand, mirrored
 * from a different product, drawing a page that said "Dossiers is working on
 * Ada Lovelace" on a machine with no dossiers and no queue. That was deleted
 * and replaced with the queue alone, on the rule that a screen showing a
 * plausible number is worse than one showing nothing.
 *
 * THE ROSTER IS BACK BECAUSE THE WORKERS ARE NOW REAL, and it is drawn as the
 * org chart rather than as a list: the owner at the top, the chief of staff
 * under them, and every venture with its workers under that. Every status on
 * it is a fact about the queue — `running` is a run executing right now,
 * `queued` is a count of runs waiting, a worker's last run is a report with an
 * address. Nothing on this page is a sample.
 *
 * THREE TABS, BECAUSE THREE QUESTIONS ARE ASKED AT DIFFERENT MOMENTS. "Who
 * works for whom" is asked when you are thinking about the business and wants
 * a picture; "what is happening" is asked when you are waiting for a report
 * and wants the live queue, the counts and the history; "what did they make"
 * is asked when you want the report itself. Stacking the first two made a
 * page where the chart pushed the queue off the bottom, and the third was a
 * page of its own with its own sidebar entry. The URL carries the choice —
 * `?tab=runs` for the queue, and the outputs keep the `/outputs/...`
 * addresses they always had, so a link to a report is still a link to it.
 *
 * ONE AT A TIME, STILL, and it is still the most important sentence here. The
 * server runs the oldest queued run when nothing else is running. A hundred
 * and fourteen workers do not mean a hundred and fourteen things at once —
 * they mean a hundred and fourteen names for the work, and one worker at the
 * front of one queue.
 */

/* TWO TABS, since 2026-09-18. The third — Outputs — is a row of its own in
   the sidebar now, unfolding into the nine report pages; see pages/Outputs.tsx
   for why. What is left here is the org and the queue: who works here and
   what they are doing. */
const TABS = [
  { key: "roster", label: "Roster", to: "/subagents", title: "The org chart: the owner, the chief of staff and every venture's workers." },
  { key: "runs", label: "Runs", to: "/subagents?tab=runs", title: "What is running, what is waiting, and everything that has run." },
] as const;

export function Subagents() {
  const [params] = useSearchParams();
  const tab = params.get("tab") === "runs" ? "runs" : "roster";

  const [tick, setTick] = useState(0);
  const doc = useApi(() => runsApi.list({ limit: 50 }), [tick]);
  /* THE ROSTER IS ASKED FOR ON ITS OWN, SLOWER CLOCK. The queue document is
     four counts and fifty rows and is polled every second and a half while
     something is moving; the org is a hundred and fourteen workers with a
     last run each, and re-reading that at the same rate would be the page
     costing more than the work it is watching. */
  const [orgTick, setOrgTick] = useState(0);
  const org = useApi(() => subagentApi.org(), [orgTick]);

  const runs = doc.data?.runs ?? [];
  const running = doc.data?.running ?? null;
  const queued = runs
    .filter((r) => r.status === "queued")
    .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));

  /* Fast while something is moving, slow while nothing is. A run takes
     minutes; a queue nobody is draining does not need to be asked about four
     times a minute. */
  const live = !!running || queued.length > 0;
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), live ? 1500 : 10_000);
    /* And the moment a chat turn ends, which is when a dispatch has just
       happened — see hooks/useRunQueue.ts. */
    const now = () => setTick((n) => n + 1);
    window.addEventListener(WORK_CHANGED, now);
    return () => {
      clearInterval(t);
      window.removeEventListener(WORK_CHANGED, now);
    };
  }, [live]);
  useEffect(() => {
    const t = setInterval(() => setOrgTick((n) => n + 1), live ? 6000 : 60_000);
    return () => clearInterval(t);
  }, [live]);

  const kinds = doc.data?.kinds ?? [];
  const done = kinds.reduce((n, k) => n + k.counts.done, 0);
  const failed = kinds.reduce((n, k) => n + k.counts.failed, 0);
  const team = org.data?.summary ?? null;

  const stats: [string, string][] = [
    [running ? "1" : "0", "Working now"],
    [String(doc.data?.queued ?? 0), "Waiting"],
    [team ? String(team.subagents) : "-", "Sub-agents"],
    [String(done), done === 1 ? "Report kept" : "Reports kept"],
    [String(failed), failed === 1 ? "Failure" : "Failures"],
  ];

  return (
    <>
      <PageHeader
        title="Sub-agents"
        info={
          tab === "roster" ? (
            <>
              <p>
                Nobody here was created by hand. Every venture gets the same workers, one per app, the moment it exists,
                and a venture that is deleted takes them with it.
              </p>
              <p className="text-muted-foreground">
                Press a worker to give it a brief, change its standing instructions or read what it has already done.
              </p>
            </>
          ) : (
            <>
              <p>The shared job queue, one job at a time. Reorder or hold waiting jobs; work continues while the server is running.</p>
              <p className="text-muted-foreground">
                Reports stay until you delete them. Interrupted jobs are marked failed and can be retried from their
                report. AI visibility jobs can also resume saved model steps.
              </p>
            </>
          )
        }
        meta={team && (
          <span>
            {team.subagents} {team.subagents === 1 ? "worker" : "workers"} across {org.data?.ventures.length ?? 0} ventures,{" "}
            {team.enabled} switched on, {team.running} working, {team.queued} waiting
          </span>
        )}
        actions={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Refresh"
            title="Refresh"
            onClick={() => {
              setTick((n) => n + 1);
              setOrgTick((n) => n + 1);
            }}
          >
            <RefreshCw className={cn("size-4", doc.loading && !doc.data && "animate-spin")} strokeWidth={1.7} />
          </Button>
        }
      >
        <SubTabs tabs={TABS} activeKey={tab} className="mt-1.5 mb-0 -ml-2.5" />
      </PageHeader>

      <PageBody>
        {tab === "roster" ? (
          <Roster org={org} />
        ) : (
          <Runs doc={doc} runs={runs} running={running} queued={queued} stats={stats} />
        )}
      </PageBody>
    </>
  );
}

/* ------------------------------------------------------------- the roster */

/**
 * THE ORG CHART, WHOLE. No filter box here, because a roster is the whole
 * staff and a chart that had been quietly narrowed is the one that says the
 * SEO analyst does not exist.
 */
function Roster({ org }: { org: { data: Org | null; error: string | null; loading: boolean } }) {
  if (org.error)
    return (
      <div className="space-y-2">
        <Problem>{org.error}</Problem>
        <Quiet>The org could not be read, so none of it is drawn. An empty chart would be a claim that nobody works here.</Quiet>
      </div>
    );
  if (!org.data) return <Quiet>{org.loading ? "Counting everyone in…" : "Nothing came back."}</Quiet>;

  const roles = org.data.roles;
  const portfolio = roles.filter((r) => r.portfolio).length;
  return (
    <>
      <div>
        <OrgChart
          owner={org.data.owner}
          chiefOfStaff={org.data.chiefOfStaff}
          ventures={org.data.ventures}
          /* `?? []` for a server built before the portfolio existed: no card,
             rather than a crash on a page whose whole job is drawing everybody. */
          portfolio={org.data.portfolio ?? []}
        />
        {!org.data.ventures.length && (
          <Quiet className="mt-4">
            There are no ventures, so there is nobody to staff. Make one and its workers appear with it.
          </Quiet>
        )}
      </div>

      {/* ------------------------------------------------ the roles */}
      {roles.length > 0 && (
        <section>
          <SectionHeading
            className="mb-3"
            meta={
              portfolio
                ? `${roles.length - portfolio} roles on every venture, and ${portfolio} that belong${portfolio === 1 ? "s" : ""} to none`
                : `${roles.length} roles, the same on every venture`
            }
          >
            What each worker does
          </SectionHeading>
          {/* ONE CARD PER ROLE. The first lines are on the card and the whole
              paragraph is behind its "i"; the rest of the card opens the app
              whose runs are that role's work. */}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {roles.map((r) => (
              <Panel key={r.role} as="div" className="hover:bg-card-hover relative p-4 transition-colors sm:p-4">
                <div className="flex items-center gap-2.5">
                  <RoleIcon role={r.role} className="size-9" />
                  <div className="min-w-0 flex-1">
                    <h3 className="type-card truncate">
                      <Link
                        to={appPage(r.app)}
                        title={`Every ${r.title.toLowerCase()}'s runs are read on the ${r.title} app page.`}
                        className="focus-visible:after:ring-ring outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"
                      >
                        {r.title}
                      </Link>
                    </h3>
                    <p className="type-meta text-muted-foreground">{r.kind}</p>
                  </div>
                  <InfoHint label={`What the ${r.title.toLowerCase()} does`} align="end" wide className="relative z-10 self-start">
                    <p>{plain(r.what)}</p>
                  </InfoHint>
                </div>
                <p className="type-small text-muted-foreground mt-2.5 line-clamp-2">{plain(r.what)}</p>
              </Panel>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

/* --------------------------------------------------------------- the runs */

function Runs({
  doc,
  runs,
  running,
  queued,
  stats,
}: {
  doc: { loading: boolean; error: string | null; data: unknown };
  runs: RunSummary[];
  running: RunSummary | null;
  queued: RunSummary[];
  stats: [string, string][];
}) {
  if (doc.error)
    return (
      <div className="space-y-2">
        <Problem>{doc.error}</Problem>
        <Quiet>
          The queue could not be read, so there is nothing to show. Not even a zero, which would be a claim that nothing
          is running.
        </Quiet>
      </div>
    );
  const pending = doc.loading && !doc.data;
  return (
    <>
      <div className="flex flex-col gap-4">
        {/* A FIGURE NOBODY HAS READ YET IS A DASH, not the last one still on
            screen and not a zero. */}
        <div className="grid grid-cols-2 gap-4 max-sm:gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {stats.map(([v, k]) => <Stat key={k} small label={k} value={pending ? "-" : v} />)}
        </div>
        <QueueControls />
      </div>

      {/* ----------------------------------------------------- right now */}
      <section>
        <SectionHeading
          className="mb-3"
          meta={queued.length > 0 ? `${queued.length} waiting` : undefined}
        >
          Right now
        </SectionHeading>
        {running ? (
          <Working run={running} />
        ) : (
          <Quiet>
            {pending
              ? "Reading the queue…"
              : "Nothing is running. The next waiting job starts within a few seconds."}
          </Quiet>
        )}

        {queued.length > 0 && (
          <Panel as="div" className="mt-4 py-3 sm:py-3">
            {queued.map((r, i) => (
              <div key={r.id} className="type-small flex min-h-9 items-center gap-2.5">
                <span className="text-muted-foreground w-4 shrink-0 tabular-nums">{i + 1}</span>
                <span aria-hidden className="bg-warn size-1.5 shrink-0 rounded-full" />
                <RunTitle run={r} />
                <span className="type-meta text-muted-foreground ml-auto shrink-0">queued {ago(r.queuedAt)}</span>
              </div>
            ))}
          </Panel>
        )}
      </section>

      {/* ------------------------------------------------------ history */}
      <section>
        {runs.length === 0 ? (
          <>
            <SectionHeading className="mb-1">Everything</SectionHeading>
            <Quiet>No jobs yet. Start a job from an app to track it here.</Quiet>
          </>
        ) : (
          <Panel as="div">
            <PanelHeader
              level="h2"
              className="mb-1.5"
              title="Everything, newest first"
              meta={`last ${runs.length} ${runs.length === 1 ? "run" : "runs"}`}
            />
            {runs.map((r) => <HistoryRow key={r.id} run={r} />)}
          </Panel>
        )}
      </section>
    </>
  );
}

/** The run in flight, with the two facts that change while you watch it. */
function Working({ run }: { run: RunSummary }) {
  const elapsed = since(run.startedAt);
  return (
    <Link
      to={runAddress(run)}
      className="surface hover:bg-card-hover focus-visible:ring-ring flex items-start gap-3 p-4 transition-colors outline-none focus-visible:ring-2 sm:p-5"
    >
      <span aria-hidden className="bg-ok mt-[7px] size-1.5 shrink-0 animate-pulse rounded-full motion-reduce:animate-none" />
      <span className="min-w-0 flex-1">
        <span className="type-card block">{titleOf(run)}</span>
        <span className="type-small text-muted-foreground mt-0.5 block">
          {elapsed ? `Working for ${elapsed}` : "Working"},{" "}
          {run.steps > 0
            ? `${run.steps} ${run.steps === 1 ? "tool call" : "tool calls"}`
            : "no tool calls yet"}
          , {count(run.outputChars)} characters written
        </span>
        <span className="type-meta text-muted-foreground mt-0.5 block">
          {run.kind} · {backendPhrase(run)}
        </span>
      </span>
    </Link>
  );
}

/** A run's name, and its venture when the name does not already say it. */
function titleOf(run: RunSummary) {
  const title = plain(run.title, ": ");
  return (
    <>
      {title}
      {run.ventureName && !title.includes(run.ventureName) && (
        <span className="text-muted-foreground font-normal"> · {run.ventureName}</span>
      )}
    </>
  );
}

/** A run's name, linked. Every kind has an address (`runPage` falls back to
 *  the kind's own outputs page), so there is no unlinked variant to draw. */
function RunTitle({ run }: { run: RunSummary }) {
  return (
    <Link to={runAddress(run)} className="min-w-0 truncate underline-offset-2 hover:underline">
      {titleOf(run)}
    </Link>
  );
}

function HistoryRow({ run }: { run: RunSummary }) {
  const took = duration(run.ms, { nullText: "" });
  return (
    <Link
      to={runAddress(run)}
      className="hover:bg-control focus-visible:ring-ring type-small -mx-2 flex min-h-9 items-center gap-3 rounded-lg px-2 py-1.5 transition-colors outline-none focus-visible:ring-2"
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", statusTone(run.status))} />
      <span className="min-w-0 flex-1 truncate">{titleOf(run)}</span>
      {/* Anything but "finished" is said in a word as well as a colour. */}
      {run.status !== "done" && !isLive(run.status) && (
        <span className={cn("type-meta shrink-0", run.status === "failed" ? "text-bad-ink" : "text-muted-foreground")}>
          {statusWord(run.status)}
        </span>
      )}
      <span className="type-meta text-muted-foreground hidden w-[92px] shrink-0 truncate sm:block">{run.kind}</span>
      <span className="type-meta text-muted-foreground hidden w-[190px] shrink-0 truncate lg:block">{backendPhrase(run)}</span>
      <span className="type-meta text-muted-foreground hidden w-[72px] shrink-0 text-right tabular-nums sm:block">{!isLive(run.status) && took}</span>
      <span className="type-meta text-muted-foreground w-[56px] shrink-0 text-right tabular-nums max-sm:w-auto">
        {isLive(run.status) ? statusWord(run.status) : ago(run.finishedAt ?? run.queuedAt)}
      </span>
    </Link>
  );
}
