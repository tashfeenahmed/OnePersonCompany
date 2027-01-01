import { useMemo, useRef, useState } from "react";
import { Download, Loader2, MoreHorizontal, Play, RotateCcw, Square, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { Markdown } from "@/components/Markdown";
import { Panel } from "@/components/Panel";
import { ARTIFACTS_HINT, artifactsUrl } from "@/components/runs/artifacts";
import { PaperFacts, PaperFrame, PaperLinks } from "@/components/runs/PaperView";
import { ExportPdf } from "@/components/runs/ExportPdf";
import { ReportFrame } from "@/components/runs/ReportFrame";
import { RunCards } from "@/components/runs/RunCards";
import { RunSteps } from "@/components/runs/RunSteps";
import {
  backendPhrase,
  since,
  statusTone,
  statusWord,
} from "@/components/runs/format";
import { readCards, type RunDetail } from "@/lib/api/runs";
import { cn } from "@/lib/utils";
import { count, duration, when } from "@/lib/format";
import { plain } from "@/lib/plain";
import { isHtmlReport, reportText } from "@/lib/report";
import { wordCount } from "@/lib/reportDocument";

/**
 * ONE RUN, OPEN.
 *
 * THE REPORT IS DRAWN WHILE IT IS STILL BEING WRITTEN, which is the whole
 * reason the server flushes partial markdown to the row once a second. A
 * spinner over an empty panel for four minutes is indistinguishable from a
 * hang; a report growing a paragraph at a time is the same wait with the work
 * visible in it. `partial` is what says which state this is, and it is said in
 * words above the text rather than left for the reader to infer from a cursor.
 *
 * WHAT THE LINE UNDER THE TITLE CLAIMS AND WHAT IT DOES NOT. Backend, model,
 * duration, and the tool count and run id in its hint — facts the server recorded. There is no cost here and there
 * will not be one: nothing on this box knows what a token cost on whichever
 * provider answered, and a number that looked like money would be believed.
 * Usage counts are on the wire and are also not drawn, for the smaller reason
 * that "31,402 prompt tokens" is not a fact anybody acts on.
 *
 * THE EXPORT IS A PDF, NOT A MARKDOWN FILE. The button here used to hand out
 * the raw `.md` — the run's text as the model wrote it — which is an export
 * for pasting into another model and for nobody else. A report is read on
 * paper or sent on, so the button prints the rendered report on its own paper
 * and the browser's dialog is where "Save as PDF" is chosen; see
 * `components/runs/ExportPdf`. The papers kind keeps its own three links,
 * because for a paper the PDF is the document and the markdown is its source.
 *
 * A FAILED RUN KEEPS ITS PARTIAL REPORT. The error is drawn above it, not
 * instead of it: half a research report and the sentence that says why it
 * stopped are both worth having, and throwing the text away because the run
 * ended badly is destroying the only thing the run produced.
 *
 * A PAPER RUN PUTS THE PAPER FIRST AND THE REPORT SECOND, which is the one
 * place this panel is not the same for every kind — and it is not a fork on
 * `kind`, it is a fork on whether the server sent a `paper`. For the other five
 * kinds the report IS the work; for a paper the report is a note about a
 * document, and a page that led with the note would be burying the thing the
 * run exists to produce under a paragraph about how it was made.
 */
export function RunReport({
  run,
  onCancel,
  onDelete,
  onRetry,
  onResume,
  busy,
}: {
  run: RunDetail;
  onCancel: () => void;
  onDelete: () => void;
  onRetry?: () => void;
  onResume?: () => void;
  busy: boolean;
}) {
  /* Parsed on the text, so a partial report reparses at most as often as it
     grows — and a half-written fence simply does not match, which is what
     makes the panel appear the moment the block closes. */
  const { cards, body } = useMemo(() => readCards(run.output), [run.output]);

  const live = run.status === "queued" || run.status === "running";
  const took = duration(run.ms, { nullText: "" }) || (run.status === "running" ? since(run.startedAt) : null);
  const reportRef = useRef<HTMLDivElement>(null);
  const [exportSlot, setExportSlot] = useState<HTMLSpanElement | null>(null);
  const text = body.trim();
  /* WHICH RENDERER, decided on the text rather than on the kind — see
     `lib/report.ts`. The dossier writes a designed HTML document and goes in
     the sandboxed frame; every other kind writes markdown and goes where it
     always went. */
  const html = useMemo(() => isHtmlReport(text), [text]);

  const title = plain(run.title);
  const artifacts = !live && !run.paper && ["research", "seo", "competitors", "demand", "geo", "serp", "aso"].includes(run.kind);

  return (
    <div className="dashboard-enter space-y-5">
      <Panel as="article">
        <div className="mb-4 flex flex-wrap items-start gap-x-3 gap-y-2">
          <div className="min-w-0 flex-1 basis-64">
            <h2 className="type-card text-balance">{title}</h2>
            <div className="type-small text-muted-foreground mt-0.5 flex items-start gap-1">
              <p>
                <span aria-hidden className={cn("mr-1.5 mb-px inline-block size-1.5 rounded-full align-middle", statusTone(run.status))} />
                <span className="inline-block first-letter:uppercase">{statusWord(run.status)}</span>
                {run.ventureName && ` · ${run.ventureName}`}
                {took && ` · ${took}`}
                {` · ${backendPhrase(run)}`}
              </p>
              <InfoHint label="About this run" className="-my-0.5">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                  <dt className="text-muted-foreground">Written by</dt><dd>{backendPhrase(run)}</dd>
                  {run.steps.length > 0 && <><dt className="text-muted-foreground">Tool calls</dt><dd className="tabular-nums">{count(run.steps.length)}</dd></>}
                  {run.outputChars > 0 && <><dt className="text-muted-foreground">Length</dt><dd className="tabular-nums">{count(run.outputChars)} characters</dd></>}
                  <dt className="text-muted-foreground">Run</dt><dd className="break-all">{run.id}</dd>
                </dl>
              </InfoHint>
            </div>
          </div>

          <div className="ml-auto flex flex-wrap items-center justify-end gap-1">
            {live && (
              <Button size="sm" variant="outline" onClick={onCancel} disabled={busy}>
                <Square className="size-3.5" strokeWidth={1.6} />
                Stop
              </Button>
            )}
            {run.canResume && onResume && (
              <Button size="sm" variant="outline" disabled={busy} onClick={onResume}>
                <Play className="size-3.5" strokeWidth={1.7} />
                Resume checkpoints
              </Button>
            )}
            {/* The paper's own links replace this one when there is a paper —
                for a paper the PDF is the document, and a second "PDF" button
                beside `PaperLinks` would be a page arguing with itself about
                which file that is.

                An HTML report carries its own Export, which it draws into the
                slot here: the print call needs the frame's own window. This one builds a document out of the page's rendered
                markdown, which an HTML report does not need — it already is
                one. */}
            {html && <span ref={setExportSlot} />}
            {!live && !run.paper && text && !html && (
              <ExportPdf
                variant="outline"
                title={run.title}
                subtitle={`${run.ventureName ? `for ${run.ventureName} · ` : ""}${statusWord(run.status)}`}
                facts={[
                  { label: "Finished", value: when(run.finishedAt ?? run.startedAt ?? run.queuedAt, { year: true }) },
                  { label: "Took", value: took ?? "" },
                  { label: "Tool calls", value: run.steps.length ? count(run.steps.length) : "" },
                  { label: "Words", value: count(wordCount(reportText(text))) },
                  { label: "Model", value: backendPhrase(run) },
                ]}
                brief={Object.values(run.input).find((v) => v && v.trim()) ?? null}
                footer={`${backendPhrase(run)} · ${run.id}`}
                body={reportRef}
              />
            )}
            {!live && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon-sm" variant="ghost" disabled={busy} aria-label="More for this run"><MoreHorizontal className="size-4" strokeWidth={1.7} /></Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  {artifacts && (
                    <DropdownMenuItem asChild title={ARTIFACTS_HINT}>
                      <a href={artifactsUrl(run.id)} download><Download strokeWidth={1.6} />All artifacts</a>
                    </DropdownMenuItem>
                  )}
                  {onRetry && <DropdownMenuItem onSelect={onRetry}><RotateCcw strokeWidth={1.6} />Retry saved inputs</DropdownMenuItem>}
                  <DropdownMenuItem variant="destructive" onSelect={onDelete}><Trash2 strokeWidth={1.6} />Delete</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {run.error && <p role="alert" className="type-body text-bad-ink mb-4">{run.error}</p>}

        {/* --------------------------------------------------------- the paper */}
        {run.paper && (
          <div className="mb-5">
            <h3 className="type-card">{run.paper.title}</h3>
            <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <PaperFacts paper={run.paper} />
              <span className="-ml-2.5 flex flex-wrap items-center"><PaperLinks paper={run.paper} /></span>
            </div>
            {run.paper.thesis && <p className="type-body text-muted-foreground mt-2 max-w-[76ch]">{run.paper.thesis}</p>}
            {run.paper.contributions.length > 0 && (
              <ul className="type-body text-muted-foreground mt-2 max-w-[76ch] list-disc space-y-0.5 pl-4">
                {run.paper.contributions.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            )}
            <div className="mt-3"><PaperFrame paper={run.paper} /></div>
          </div>
        )}

        <RunSteps steps={run.steps} />

        {run.status === "queued" ? (
          <p className="type-body text-muted-foreground">
            Waiting its turn. Runs work one at a time, so this one starts when the one before it finishes. You can close the tab, and the work carries on.
          </p>
        ) : text ? (
          <>
            {run.partial && (
              <p className="type-small text-muted-foreground mb-3 flex items-center gap-2">
                <Loader2 className="size-3.5 shrink-0 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />
                Still being written. This is the report so far, not the finished one.
              </p>
            )}
            {html ? (
              <ReportFrame html={text} title={run.title} fileName={run.title} exportSlot={exportSlot} />
            ) : run.paper ? (
              <Disclosure summary="How it was made" defaultOpen>
                <div ref={reportRef} className="max-w-[80ch]"><Markdown text={body} /></div>
              </Disclosure>
            ) : (
              <div ref={reportRef} className="max-w-[80ch]">
                <Markdown text={body} />
              </div>
            )}
          </>
        ) : run.status === "running" ? (
          <p className="type-body text-muted-foreground flex items-center gap-2">
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />
            Working. Nothing has been written yet.
          </p>
        ) : (
          <p className="type-body text-muted-foreground">This run wrote nothing.</p>
        )}
      </Panel>

      {cards.length > 0 && <RunCards className="mt-0" cards={cards} ventureId={run.ventureId} filedByServer={run.cardsFiled} />}
    </div>
  );
}
