import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRight, CircleCheck, CircleSlash, Loader2, Play } from "lucide-react";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { TabBody, ViewSwitch } from "@/components/studio/TabBody";
import { logLine, sentence } from "@/components/studio/sentence";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StagePill } from "@/components/VentureChrome";
import { useApi } from "@/hooks/useApi";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";
import type { VentureStage } from "@/lib/api";
import { autopilotApi, type AutopilotDoc, type AutopilotEntry } from "@/lib/api/video";
import { VentureTag } from "@/areas/mailflow/parts";
import { History, Sources } from "@/areas/socialfeed/Sourcing";

/**
 * THE AUTOPILOT PAGE — what is scheduled, what it has done, and why it did
 * nothing.
 *
 * THE THIRD QUESTION IS THE ONE THIS PAGE EXISTS FOR. A schedule that is
 * working correctly looks identical, from the outside, to one that is broken:
 * in both cases nothing happened. So the log is the biggest thing here and it
 * draws SKIPS as prominently as it draws work — a quiet stage, a cadence
 * already met, a day's cap already spent are the three most common lines and
 * each says which. A page that only listed what was made would answer "why is
 * there no video for this venture" with an empty table.
 *
 * THE THREE ACTIONS ARE THREE COLOURS AND NEVER TWO. `queued` is work that now
 * exists. `skipped` is a rule being obeyed and is drawn in the muted tone,
 * because it is not a problem. `failed` is the only one that gets the
 * destructive colour. Folding skipped into failed would turn a correctly quiet
 * week into an outage on screen.
 *
 * NOTHING ON THIS PAGE PUBLISHES ANYTHING, and it says so where somebody
 * reading a schedule would expect to find out otherwise. That sentence is not
 * decoration: "an automation that posts for you" is what a page like this
 * usually is, and this one is deliberately not.
 *
 * THE SETTINGS ARE SHOWN AND NOT EDITED HERE. They are plugin config, they
 * live behind the checked settings registry every other setting on this box
 * uses, and duplicating the form would be a second place for a bad value to
 * get in. The page shows what they resolve to and links to the page that
 * changes them.
 */
/* THREE TABS SINCE THE GATE LANDED. The schedule is still the page; Sources
   and History are the socialfeed area's own panels, imported rather than
   reimplemented, because every sentence about a refusal belongs in one place.
   `?tab=` so a schedule somebody is looking at has an address. */
const TABS = [
  { key: "schedule", label: "Schedule" },
  { key: "sources", label: "Sources" },
  { key: "history", label: "History" },
] as const;

export function Autopilot() {
  const doc = useApi(() => autopilotApi.read(), []);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(t => t.key === params.get("tab"))?.key ?? "schedule";

  async function now() {
    setBusy(true);
    setSaid(null);
    try {
      const res = await autopilotApi.runNow();
      setSaid(res.ran ? res.why : `Nothing ran. ${res.why}`);
      doc.reload();
    } catch (err) {
      setSaid(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const d = doc.data;

  return (
    <TabBody>
      <ViewSwitch
        label="Autopilot view"
        options={TABS}
        value={tab}
        onChange={(k) => {
          const p = new URLSearchParams(params);
          p.set("tab", k);
          setParams(p, { replace: true });
        }}
        className="mb-5"
      />

      {tab === "sources" && <Sources />}
      {tab === "history" && <History />}

      {tab === "schedule" && doc.error && (
        <p role="alert" className="type-small bg-bad-bg text-bad-ink mb-4 rounded-lg px-3 py-2">
          The autopilot API did not answer. {plain(doc.error)}
        </p>
      )}
      {tab === "schedule" && !d && !doc.error && <p role="status" className="type-body text-muted-foreground">Reading the schedule…</p>}

      {tab === "schedule" && d && (
        <>
          <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Schedule doc={d} />

            {/* ------------------------------------------- the ventures */}
            <Panel>
              <PanelHeader
                className="mb-2"
                title="This week, per venture"
                info={<p>
                  Counted over the last seven days, rolling, not a calendar week. Only
                  what the autopilot queued itself is counted: a post you made by hand
                  does not use up the cadence.
                </p>}
              />
              {d.ventures.length === 0 ? (
                <p className="type-small text-muted-foreground">
                  There are no ventures yet, and the autopilot works venture by venture.
                </p>
              ) : (
                <ul>
                  {d.ventures.map((v) => (
                    <li key={v.id} className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-0.5 py-1">
                      <span className="flex min-w-32 flex-1 items-center gap-2 [&_span]:text-[13px] [&_span]:text-foreground">
                        <VentureTag ventureId={v.id} name={v.name} />
                      </span>
                      {/* The wire type is a string because the route sends the
                          column; the three the pill knows are the three the
                          column is checked against, and anything else is drawn
                          as plain text rather than as a pill it cannot colour. */}
                      {isStage(v.stage) ? (
                        <StagePill stage={v.stage} />
                      ) : (
                        <span className="type-meta text-muted-foreground">{v.stage}</span>
                      )}
                      {v.quiet ? (
                        <span className="type-meta text-muted-foreground" title={`“${v.stage}” is on the quiet list`}>
                          skipped, quiet stage
                        </span>
                      ) : (
                        <span className="type-meta text-muted-foreground flex gap-3 tabular-nums">
                          <Tally label="posts" made={v.posts.made} cadence={v.posts.cadence} />
                          <Tally label="videos" made={v.videos.made} cadence={v.videos.cadence} />
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Button disabled={busy} onClick={() => void now()}>
              {busy ? <Loader2 className="animate-spin" /> : <Play />}
              Run a pass now
            </Button>
            <span className="type-small text-muted-foreground min-w-48 flex-1">
              {busy
                ? "Writing captions and pictures takes about twenty seconds each."
                : "Uses the connected generation providers and the same cadence and daily limits as the schedule."}
            </span>
          </div>
          {said && <p role="status" className="type-small mt-2">{plain(said)}</p>}

          {/* -------------------------------------------------- the log */}
          <SectionHeading
            className="mt-9 mb-1.5"
            info={<>
              <p>{plain(d.note)}</p>
              <p className="text-muted-foreground">
                A post lands in the <Link to="/social/studio" className="text-foreground underline underline-offset-2">Studio</Link> and
                a video on its <Link to="/social/video" className="text-foreground underline underline-offset-2">run page</Link>.
              </p>
            </>}
          >
            Every decision it has taken
          </SectionHeading>
          {d.log.length === 0 ? (
            <p className="type-body text-muted-foreground">
              It has never run. {d.schedule.enabled ? "The next pass is above." : "It is switched off."}
            </p>
          ) : (
            <ul className="-mx-2.5">
              {d.log.map((e) => (
                <LogLine key={e.id} entry={e} />
              ))}
            </ul>
          )}
        </>
      )}
    </TabBody>
  );
}

function Tally({ label, made, cadence }: { label: string; made: number; cadence: number }) {
  return <span>{cadence === 0 ? `no ${label}` : `${made}/${cadence} ${label}`}</span>;
}

function Schedule({ doc }: { doc: AutopilotDoc }) {
  const s = doc.schedule;
  const rows: { key: string; ready: boolean; title: string; note: string; fix?: { to: string; label: string } }[] = [
    {
      key: "switch",
      ready: s.enabled,
      title: s.enabled
        ? `On, ${String(s.hour).padStart(2, "0")}:00 ${s.timezone}`
        : "Switched off",
      note: s.enabled
        ? doc.nextRunAt
          ? `Next pass: ${new Intl.DateTimeFormat(undefined, { timeZone: s.timezone, dateStyle: "medium", timeStyle: "short" }).format(new Date(doc.nextRunAt))} (${s.timezone}).`
          : "On, but no next pass could be worked out."
        : "The daily schedule is off. You can still run a pass manually.",
      fix: { to: "/integrations/autopilot", label: s.enabled ? "Settings" : "Turn it on" },
    },
    {
      key: "cadence",
      ready: s.postsPerVenturePerWeek > 0 || s.videosPerVenturePerWeek > 0,
      title:
        s.postsPerVenturePerWeek + s.videosPerVenturePerWeek === 0
          ? "Both cadences are zero"
          : `${s.postsPerVenturePerWeek} posts and ${s.videosPerVenturePerWeek} videos per venture per week`,
      note:
        s.postsPerVenturePerWeek + s.videosPerVenturePerWeek === 0
          ? "So a pass queues nothing, even switched on. Set a cadence in the settings."
          : `At most ${s.dailyCap} items per local day. Video formats rotate per venture: ${s.formats.join(", ") || "none selected"}. Videos wait when two jobs are already queued.`,
      fix:
        s.postsPerVenturePerWeek + s.videosPerVenturePerWeek === 0
          ? { to: "/integrations/autopilot", label: "Set a cadence" }
          : undefined,
    },
    {
      key: "model",
      ready: doc.ready.model !== null,
      title: doc.ready.model ? `Topics from ${doc.ready.model}` : "No model provider is live",
      note: doc.ready.note,
      fix: doc.ready.model ? undefined : { to: "/settings", label: "Choose a provider" },
    },
  ];

  return (
    <Panel className="grid gap-4">
      <PanelHeader title="Schedule" className="-mb-1" />
      {rows.map((r) => (
        <div key={r.key} className="flex gap-2.5">
          {r.ready ? (
            <CircleCheck className="text-ok-ink mt-0.5 size-4 shrink-0" strokeWidth={1.7} aria-hidden />
          ) : (
            <CircleSlash className="text-muted-foreground mt-0.5 size-4 shrink-0" strokeWidth={1.7} aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <p className="type-body">{plain(r.title)}</p>
            <p className="type-small text-muted-foreground">{plain(r.note)}</p>
          </div>
          {r.fix && (
            <Button asChild variant="outline" size="sm" className="shrink-0">
              <Link to={r.fix.to}>{r.fix.label}</Link>
            </Button>
          )}
        </div>
      ))}
      {s.quietStages.length > 0 && s.quietStages[0] !== "none" && (
        <p className="type-small text-muted-foreground">
          Ventures at stage {s.quietStages.join(" or ")} are skipped whatever the cadence says.
        </p>
      )}
    </Panel>
  );
}

const ACTION_TONE: Record<string, "ok" | "destructive" | "muted"> = { queued: "ok", failed: "destructive" };

function LogLine({ entry }: { entry: AutopilotEntry }) {
  const to =
    entry.kind === "video" && entry.ref
      ? `/social/video/${entry.ref}`
      : entry.kind === "post" && entry.ref
        ? `/social/studio?open=${encodeURIComponent(`post:${entry.ref}`)}`
        : null;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-2.5 py-1.5 sm:min-h-10 sm:flex-nowrap">
      <span className="w-[62px] shrink-0"><Badge variant={ACTION_TONE[entry.action] ?? "muted"}>{sentence(entry.action)}</Badge></span>
      <p className="type-small min-w-0 flex-1 max-sm:basis-[60%]">{logLine(entry.note ?? "No reason recorded.")}</p>
      <p className="type-meta text-muted-foreground flex items-center gap-x-3 max-sm:basis-full max-sm:pl-[74px]">
        <span className="sm:w-28">{entry.ventureName && <VentureTag ventureId={entry.ventureId} name={entry.ventureName} />}</span>
        <span className="sm:w-10">{entry.kind}</span>
        <span className="tabular-nums sm:w-14 sm:text-right">{ago(entry.ts)}</span>
        {to && <Link to={to} className="text-foreground underline underline-offset-2 sm:hidden">Open</Link>}
      </p>
      <span className="w-[74px] shrink-0 max-sm:hidden">
        {to && (
          <Button asChild variant="ghost" size="sm">
            <Link to={to}>Open <ChevronRight /></Link>
          </Button>
        )}
      </span>
    </li>
  );
}

const isStage = (s: string): s is VentureStage =>
  s === "idea" || s === "pre-launch" || s === "launched";
