import { useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { pct } from "@/lib/format";
import { Markdown } from "@/components/Markdown";
import { Panel, SectionHeading } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { announceAlerts } from "@/hooks/useOpenAlerts";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { briefingApi, type Briefing, type BriefingFacts } from "@/lib/api/proactive";

/**
 * THE BRIEFING, AND UNDER IT THE FACTS IT WAS MADE FROM.
 *
 * THE FACTS ARE ON THE PAGE ON PURPOSE, and it is the only interesting
 * decision here. A daily digest written by a model is the easiest place in a
 * product like this to end up with confident paragraphs that nobody can check.
 * The server stores the assembled facts in the same row as the prose; this
 * draws both, so any sentence can be traced to a figure that was read — and a
 * sentence with nothing behind it is visible as such.
 *
 * A BRIEFING WITH NO PROSE IS STILL A BRIEFING. When no model provider is
 * connected the markdown is empty and a note says so; the facts are the half
 * that is always real, and they are shown exactly as they would be otherwise.
 *
 * IT IS RENDERED WITH THE SAME `Markdown` THE CHAT USES, which means the rich
 * blocks the model was asked to write — cards, bars, tables — are drawn here
 * as widgets rather than as fenced code.
 */

export function BriefingPanel() {
  const [tick, setTick] = useState(0);
  const doc = useApi(() => briefingApi.latest(), [tick]);
  const settings = useApi(() => briefingApi.settings(), [tick]);
  const [building, setBuilding] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  const b = doc.data?.briefing ?? null;
  const s = settings.data ?? null;

  function buildNow() {
    setBuilding(true);
    setSaid(null);
    void briefingApi
      .now()
      .then((r) =>
        setSaid(
          `Built ${r.briefing.day}, ` +
            (r.delivery.chat ? "filed in the briefing chat" : "not filed in the chat") +
            (r.delivery.telegram
              ? ", pushed to Telegram"
              : r.delivery.note
                ? `. ${r.delivery.note}`
                : ""),
        ),
      )
      .catch((e: unknown) => setSaid(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        setBuilding(false);
        setTick((n) => n + 1);
        announceAlerts();
      });
  }

  const link = "text-foreground underline underline-offset-2";

  return (
    <>
      <SectionHeading
        className="mb-2"
        meta={
          s && (
            <>
              Scheduled for {String(s.hour).padStart(2, "0")}:00 {s.timezone},{" "}
              {s.telegram ? "pushed to Telegram" : "not pushed to Telegram"}.{" "}
              <Link to="/integrations/briefing" className={link}>Settings</Link>
            </>
          )
        }
        actions={
          <Button onClick={buildNow} disabled={building} variant="outline" size="sm">
            <RefreshCw className={cn("size-3.5", building && "animate-spin")} strokeWidth={1.8} />
            {building ? "Building…" : "Build now"}
          </Button>
        }
      >
        {b ? b.day : "Briefing"}
      </SectionHeading>

      {said && <p role="status" className="type-small mb-3">{plain(said)}</p>}

      {doc.error ? (
        <p className="type-body text-muted-foreground">
          The briefing could not be read.{" "}
          <span className="text-bad-ink">{plain(doc.error)}</span>
        </p>
      ) : !b ? (
        <p className="type-body text-muted-foreground">
          {doc.loading
            ? "Reading the latest briefing…"
            : plain(doc.data?.note ??
              "No briefing has been built yet.")}
        </p>
      ) : (
        <div className="grid items-start gap-x-10 gap-y-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <div className="min-w-0 max-w-[780px]">
            <p className="type-small text-muted-foreground mb-4">
              {/* WHICH MODEL WROTE IT, always said. A reader is entitled to know
                  whose sentences these are, and null is "nobody wrote them". */}
              Built {ago(b.builtAt)}, {b.model ? `written by ${b.model}` : "no model wrote it"},{" "}
              {b.delivered.chat ? (
                <Link to="/chat/briefing" className={link}>in the briefing chat</Link>
              ) : (
                "not filed in the chat"
              )}
              {b.delivered.telegram && ", pushed to Telegram"}.
            </p>

            {b.markdown.trim() ? (
              <Markdown text={b.markdown} />
            ) : (
              <p className="type-body text-muted-foreground">
                {plain(b.note ?? "No write-up was produced.")} The facts were still assembled and are what
                the write-up would have been made from.
              </p>
            )}
          </div>

          <Facts facts={b.facts} />
        </div>
      )}
    </>
  );
}

/**
 * WHAT THE PROSE WAS MADE FROM.
 *
 * Every section says one of three things and never a fourth: it was switched
 * off, it had nothing in it and here is why, or here is what was in it. A
 * section that had nothing is deliberately not hidden — "the board had nothing
 * due" is a fact somebody wants, and an absent section would make it
 * indistinguishable from a section that failed.
 */
function Facts({ facts }: { facts: BriefingFacts }) {
  if (!facts?.day) return null;
  const alerts = facts.alerts;
  return (
    <Panel className="type-small grid gap-5">
      <div>
        <h2 className="type-card">The facts this was built from</h2>
        {facts.since && (
          <p className="type-meta text-muted-foreground">Read since {facts.since.slice(0, 16).replace("T", " ")}</p>
        )}
      </div>

      <Section title="Alerts" included={alerts?.included} note={alerts?.note}>
        {alerts?.trips?.length || alerts?.unreadable?.length ? (
          <ul className="grid gap-1.5">
            {alerts.trips?.map((t, i) => (
              <Line key={`t${i}`} lead={t.ts.slice(11, 16)}>{plain(t.message)}</Line>
            ))}
            {alerts.unreadable?.map((u, i) => (
              <Line key={`u${i}`} lead={u.ts.slice(11, 16)}>
                <span className="text-bad-ink">{plain(u.rule)} could not be read: {plain(u.message)}</span>
              </Line>
            ))}
          </ul>
        ) : (
          <Empty>Nothing was raised.</Empty>
        )}
        {alerts?.openTotal !== null && alerts?.openTotal !== undefined && (
          <Empty>{alerts.openTotal} still unacknowledged.</Empty>
        )}
      </Section>

      <Section title="What moved, over 24 hours" included={facts.movement?.included} note={facts.movement?.note}>
        {facts.movement?.skills?.length ? (
          <div className="grid gap-2.5">
            {facts.movement.skills.map((sk) => (
              <div key={sk.skill}>
                <p className="type-meta text-muted-foreground first-letter:uppercase">{sk.skill}</p>
                <ul className="grid gap-0.5">
                  {sk.moved.map((m) => (
                    <li key={m.path} className="flex flex-wrap items-baseline justify-between gap-x-3 tabular-nums">
                      <span className="text-muted-foreground min-w-0 wrap-anywhere">{m.path}</span>
                      <span>
                        {m.before} to {m.after}
                        {m.changePct !== null && (
                          <span className="text-muted-foreground">
                            {" "}
                            ({m.changePct > 0 ? "+" : ""}
                            {pct(m.changePct / 100)})
                          </span>
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : null}
      </Section>

      <Section title="Runs that finished" included={facts.runs?.included} note={facts.runs?.note}>
        {facts.runs?.finished?.length ? (
          <ul className="grid gap-1">
            {facts.runs.finished.slice(0, 20).map((r) => (
              <Line key={r.id} lead={r.status} tail={r.venture}>{plain(r.title)}</Line>
            ))}
          </ul>
        ) : (
          <Empty>None finished in the window.</Empty>
        )}
      </Section>

      <Section title="Board" included={facts.board?.included} note={facts.board?.note}>
        {facts.board?.overdue?.length || facts.board?.dueSoon?.length ? (
          <ul className="grid gap-1">
            {facts.board.overdue?.map((c, i) => (
              <Line key={`o${i}`} lead={<span className="text-bad-ink">overdue {c.due}</span>} tail={c.venture}>{c.title}</Line>
            ))}
            {facts.board.dueSoon?.map((c, i) => (
              <Line key={`d${i}`} lead={`due ${c.due}`} tail={c.venture}>{c.title}</Line>
            ))}
          </ul>
        ) : null}
      </Section>

      <Section title="Ventures" included={facts.ventures?.included} note={facts.ventures?.note}>
        {facts.ventures?.lines?.length ? (
          <ul className="grid gap-1">
            {facts.ventures.lines.map((v) => (
              <li key={v.id}>
                {v.name}{" "}
                <span className="text-muted-foreground">
                  {v.stage}, {v.openAlerts} open alert
                  {v.openAlerts === 1 ? "" : "s"}, {v.runsFinished} run
                  {v.runsFinished === 1 ? "" : "s"} finished
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </Section>
    </Panel>
  );
}

/** One fact: when or in what state, what it is, and whose. */
function Line({ lead, tail, children }: { lead: React.ReactNode; tail?: string | null; children: React.ReactNode }) {
  return (
    <li className="wrap-anywhere">
      <span className="text-muted-foreground tabular-nums">{lead}</span>{" "}
      {children}
      {tail && <span className="text-muted-foreground"> ({tail})</span>}
    </li>
  );
}

function Section({
  title,
  included,
  note,
  children,
}: {
  title: string;
  included: boolean | undefined;
  note: string | null | undefined;
  children: React.ReactNode;
}) {
  return (
    <div>
      <h3 className="mb-1 font-medium">{title}</h3>
      {included === false ? (
        /* SWITCHED OFF IS NOT EMPTY. Saying "nothing" here would be a claim
           about the business made by a setting. */
        <Empty>Switched off in settings, so nobody asked.</Empty>
      ) : (
        <>
          {children ?? (!note && <Empty>Nothing recorded.</Empty>)}
          {note && <Empty>{plain(note)}</Empty>}
        </>
      )}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="type-meta text-muted-foreground mt-0.5">{children}</p>;
}

export type { Briefing };
