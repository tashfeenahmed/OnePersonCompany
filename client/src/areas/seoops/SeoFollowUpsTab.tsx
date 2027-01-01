import type { ComponentProps } from "react";
import { Disclosure } from "@/components/Disclosure";
import { Panel, SectionHeading } from "@/components/Panel";
import { sentence } from "@/components/studio/sentence";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, Loader2, Play, Search, X } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ago, pct } from "@/lib/format";
import { plain } from "@/lib/plain";
import { seoopsApi, type SeoBaseline, type SeoReading, type SeoVerdict } from "@/lib/api/seoops";

/**
 * DID THE PAGE MOVE AFTER THE WORK — one row per tracked URL.
 *
 * IT SITS BESIDE OUTCOMES BECAUSE IT IS THE SAME QUESTION AT A DIFFERENT
 * ADDRESS. Outcomes asks "did a number in a document move"; this asks "did
 * THAT page move", which no document on this box could answer until a
 * per-URL reading existed. Every baseline here also files an outcome, so a
 * URL tracked from a card appears on both tabs and the figures agree — they
 * are the same reading, read once.
 *
 * NOTHING ON THIS PAGE DRAWS AN UNMEASURED READING AS A ZERO. A page Search
 * Console has no row for gets the word "not measured" and the reason, in the
 * place a number would have been. That is the whole feature: the alternative
 * is a chart with a cliff in it that the owner reads as a collapse.
 *
 * POSITION IS DRAWN WITH ITS SIGN FLIPPED IN THE COLOUR ONLY. A delta of -2.5
 * is printed as -2.5 because that is the arithmetic, and it is coloured green
 * because a rank going down is a rank going up. Printing "+2.5 better" would
 * be a second number nobody could reconcile with the API.
 */
const TONE: Record<SeoVerdict, ComponentProps<typeof Badge>["variant"]> = {
  up: "ok",
  down: "destructive",
  flat: "muted",
  /* Neither good nor bad: there was not enough traffic to compare. */
  thin: "muted",
  /* Grey and never green. Nothing was measured, which is not "no change", and
     the word itself is what says so. */
  unmeasured: "muted",
};

/** A figure that is not there is a hyphen, whether it came as null or not at all. */
const two = (n: number | null | undefined, unit = "") => (n === null || n === undefined ? "-" : `${Number.isInteger(n) ? n : n.toFixed(2)}${unit}`);

function Delta({ value, percent, invert }: { value: number | null | undefined; percent?: number | null; invert?: boolean }) {
  if (value === null || value === undefined) return <span className="text-muted-foreground">-</span>;
  const good = invert ? value < 0 : value > 0;
  const bad = invert ? value > 0 : value < 0;
  return (
    <span className={cn("tabular-nums", good && "text-ok-ink", bad && "text-bad-ink")}>
      {value > 0 ? "+" : ""}
      {two(value)}
      {percent !== null && percent !== undefined && ` (${percent > 0 ? "+" : ""}${pct(percent / 100)})`}
    </span>
  );
}

/** The same four figures at every reading, in columns so they can be compared
 *  by eye. An unmeasured reading takes the whole row, in words. */
function Readings({ rows }: { rows: { label: string; r: SeoReading }[] }) {
  if (!rows.length) return null;
  return (
    <div className="no-scrollbar mt-4 overflow-x-auto">
      <table className="type-small w-full min-w-[520px] tabular-nums">
        <thead>
          <tr className="type-meta text-muted-foreground text-left [&>th]:pr-4 [&>th]:pb-1 [&>th]:font-normal">
            <th>Reading</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Average position</th><th>Window</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ label, r }) => (
            <tr key={`${label}-${r.at}`} className="align-baseline [&>td]:py-1 [&>td]:pr-4">
              <td className="font-medium whitespace-nowrap">{label}</td>
              {r.measured ? (
                <>
                  <td>{two(r.clicks)}</td>
                  <td>{two(r.impressions)}</td>
                  <td>{two(r.ctr, "%")}</td>
                  <td>{two(r.position)}</td>
                  <td className="text-muted-foreground whitespace-nowrap">
                    {r.window.days}d to {r.window.end}, {r.source === "stored-capped" ? "stored, capped" : "exact, filtered"}
                  </td>
                </>
              ) : (
                <td colSpan={5} className="text-muted-foreground">Not measured. {plain(r.error ?? "")}</td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function SeoFollowUpsTab() {
  const doc = useApi(() => seoopsApi.followUps(), []);
  const cands = useApi(() => seoopsApi.candidates(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [url, setUrl] = useState("");

  async function run(fn: () => Promise<unknown>, key: string) {
    setBusy(key);
    setProblem(null);
    try {
      await fn();
      doc.reload();
      cands.reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">The API is not answering: {plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-body text-muted-foreground">Reading…</p>;
  const d = doc.data;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <SectionHeading meta={`Follow-ups at ${d.schedule.offsetsDays.join(", ")} days, over ${d.schedule.windowDays}-day windows`}>
            {`${d.count} URL${d.count === 1 ? "" : "s"} tracked`}
          </SectionHeading>
          <div className="flex gap-1.5">
            <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void run(() => seoopsApi.sweep(), "sweep")}>
              {busy === "sweep" ? <Loader2 className="animate-spin" /> : <Search />}
              Sweep finished cards
            </Button>
            <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => void run(() => seoopsApi.runDue(), "due")}>
              {busy === "due" ? <Loader2 className="animate-spin" /> : <Play />}
              Take due readings
            </Button>
          </div>
      </div>

      {problem && <p role="alert" className="type-small bg-bad-bg text-bad-ink mb-3 rounded-lg px-3 py-2">{plain(problem)}</p>}

      <div className="mb-3 flex flex-wrap gap-2">
        <Input
          className="min-w-[220px] flex-1"
          aria-label="URL to track by hand"
          title={`For work that never went through a card tagged ${d.schedule.tag}`}
          placeholder={`Track a URL by hand, for work with no card tagged ${d.schedule.tag}`}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <Button
          variant="outline"
          disabled={!url.trim() || busy !== null}
          onClick={() =>
            void run(async () => {
              await seoopsApi.track({ url: url.trim() });
              setUrl(current => current === url ? "" : current);
            }, "track")
          }
        >
          Capture a baseline
        </Button>
      </div>

      {cands.data && cands.data.tagged > 0 && (
        <p className="type-small text-muted-foreground mb-3">
          {cands.data.tagged} finished card{cands.data.tagged === 1 ? " carries" : "s carry"} {cands.data.tag} out of{" "}
          {cands.data.doneCardsScanned} in Done.{" "}
          {cands.data.candidates.reduce((n, c) => n + c.urls.filter((_, i) => !c.tracked[i]).length, 0)} URL(s) on them
          are not tracked yet.
        </p>
      )}

      {!d.count ? (
        <p className="type-body text-muted-foreground">
          Nothing is tracked yet. Mark a board card done with {d.schedule.tag} in it and a URL in its body, then press
          Sweep. Or paste a URL above.
        </p>
      ) : (
        <Panel as="div" className="px-2 py-2 sm:px-2.5 sm:py-2.5">
          {d.baselines.map((b: SeoBaseline) => {
            const latest = b.diagnoses.at(-1) ?? null;
            const overdue = b.due.filter((x) => x.overdue).length;
            const isOpen = open === b.id;
            return (
              <div key={b.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpen(isOpen ? null : b.id)}
                  className={cn(
                    "hover:bg-control/60 focus-visible:ring-ring flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left outline-none focus-visible:ring-2",
                    isOpen && "bg-control",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="type-card min-w-0">{b.title}</span>
                      <Badge variant={latest ? TONE[latest.verdict] : "muted"}>{latest ? sentence(latest.verdict) : "No reading yet"}</Badge>
                    </span>
                    <span className="type-small text-muted-foreground block">
                      {[b.ventureName, latest && latest.verdict !== "unmeasured" ? plain(latest.diagnosis) : null].filter(Boolean).join(". ")}
                    </span>
                  </span>
                  <span className="type-small text-muted-foreground shrink-0 text-right">
                    <span className="block">day {b.daysSinceAction}</span>
                    {overdue > 0 && <span className="type-meta text-warn-ink block">{overdue} due</span>}
                  </span>
                  <ChevronDown className={cn("text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform duration-150", isOpen && "rotate-180")} strokeWidth={1.7} aria-hidden />
                </button>

                {isOpen && (
                  <div className="px-2.5 pt-3 pb-6">
                    <a
                      href={b.url}
                      target="_blank"
                      rel="noreferrer"
                      className="type-small block truncate underline underline-offset-2"
                    >
                      {b.url}
                    </a>
                    <p className="type-small text-muted-foreground mt-0.5">
                      Changed {ago(b.actionAt)}.{" "}
                      {b.property ? `Measured under ${b.property}.` : "No Search Console property covers this URL."}
                      {b.source.kind === "card" ? ` From board card #${b.source.ref}.` : " Tracked by hand."}
                      {b.outcomeId && (
                        <>
                          {" "}
                          Also filed as an{" "}
                          <Link to="/workflows/outcomes" className="underline underline-offset-2">
                            outcome
                          </Link>
                          .
                        </>
                      )}
                    </p>

                    <Readings
                      rows={[
                        ...(b.baseline ? [{ label: "Before", r: b.baseline }] : []),
                        ...b.followUps.map((f) => ({ label: `Day ${f.dayOffset}`, r: f })),
                      ]}
                    />

                    {b.diagnoses.map((dg) => (
                      <div key={dg.dayOffset} className="mt-5 max-w-[84ch]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h4 className="type-card">Day {dg.dayOffset}</h4>
                          <Badge variant={TONE[dg.verdict]}>{sentence(dg.verdict)}</Badge>
                          <span className="type-meta text-muted-foreground">
                            decided by {dg.decidedBy === "model" ? `a model${dg.model ? ` (${dg.model})` : ""}` : `rule ${dg.rule}`}
                          </span>
                        </div>
                        <p className="type-small mt-0.5">{plain(dg.diagnosis)}</p>
                        {dg.delta && (
                          <p className="type-small mt-1 flex flex-wrap gap-x-4 gap-y-0.5">
                            <span>
                              <span className="text-muted-foreground">Clicks </span>
                              <Delta value={dg.delta.clicks} percent={dg.delta.clicksPct} />
                            </span>
                            <span>
                              <span className="text-muted-foreground">Impressions </span>
                              <Delta value={dg.delta.impressions} percent={dg.delta.impressionsPct} />
                            </span>
                            <span>
                              <span className="text-muted-foreground">CTR </span>
                              <Delta value={dg.delta.ctr} />
                            </span>
                            <span title="A rank: going down is going up.">
                              <span className="text-muted-foreground">Position </span>
                              <Delta value={dg.delta.position} invert />
                            </span>
                          </p>
                        )}
                        <p className="type-small mt-1">{plain(dg.next)}</p>
                        {dg.modelNote && <p className="type-small text-muted-foreground mt-1">{dg.modelNote}</p>}
                        {dg.note && <p className="type-meta text-muted-foreground mt-1">{plain(dg.note)}</p>}
                      </div>
                    ))}

                    {b.missedOffsets.length > 0 && (
                      <p className="type-meta text-muted-foreground mt-4 max-w-[84ch]">
                        The day {b.missedOffsets.join(", ")} reading{b.missedOffsets.length === 1 ? "" : "s"} can never
                        be taken: {b.missedOffsets.length === 1 ? "that day" : "those days"} had already passed when
                        this URL was first tracked, so there is no window to measure. Nothing was lost, there was
                        never anything there to read.
                      </p>
                    )}
                    <p className="type-meta text-muted-foreground mt-4 max-w-[84ch]">{plain(b.window)}</p>
                    <p className="type-meta text-muted-foreground max-w-[84ch]">{plain(b.caveat)}</p>

                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {b.due.some((x) => x.overdue) && (
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => void run(() => seoopsApi.runOne(b.id), b.id)}
                        >
                          {busy === b.id ? <Loader2 className="animate-spin" /> : <Play />}
                          Take the day-{b.due.find((x) => x.overdue)!.dayOffset} reading
                        </Button>
                      )}
                      {!b.closedAt && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy !== null}
                          onClick={() => void run(() => seoopsApi.closeOne(b.id), `close-${b.id}`)}
                        >
                          <X />
                          Stop following this one
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </Panel>
      )}

      {d.notes.length > 0 && (
        <Disclosure summary="How these readings work" className="mt-5">
          <div className="type-small text-muted-foreground flex max-w-[84ch] flex-col gap-2">
            {d.notes.map((n) => (
              <p key={n}>{plain(n)}</p>
            ))}
          </div>
        </Disclosure>
      )}
    </section>
  );
}
