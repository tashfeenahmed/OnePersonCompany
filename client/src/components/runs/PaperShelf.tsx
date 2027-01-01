import { appPage } from "../../../../shared/navigation";
import { useState } from "react";
import { BookOpen, X } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Panel, SectionHeading } from "@/components/Panel";
import { PaperFacts, PaperFrame, PaperLinks } from "@/components/runs/PaperView";
import { useApi } from "@/hooks/useApi";
import { runsApi } from "@/lib/api/runs";
import type { Venture } from "@/lib/store";
import { ago } from "@/lib/format";

/**
 * WHAT HAS BEEN WRITTEN, AND WHAT IT WAS WRITTEN OUT OF.
 *
 * Two lists that are easy to conflate and must not be. THE SHELF is papers
 * this box wrote. THE LIBRARY is papers other people wrote, which the scout
 * pulled off OpenAlex and arXiv before the model was allowed to say anything —
 * and which are the ONLY things a written paper is permitted to cite. That
 * rule is the whole reason the library is on screen: a citation list nobody
 * can check is the failure mode of a machine-written paper, and this is where
 * you check it.
 *
 * THE LIBRARY IS NOT A SEARCH RESULT AND IS NOT REFETCHED PER KEYSTROKE. It is
 * what the scouts have accumulated for this venture or this topic across every
 * run, so a second paper on the same subject starts from a library rather than
 * from nothing — and so the "net-new against every paper written before" rule
 * has something to be net-new against.
 *
 * "READ" OPENS THE PAPER IN PLACE, and that is the one control here that is a
 * button rather than a link. A typeset paper is a thing to LOOK at — the
 * columns, the figures, the numbered bibliography are the whole point of
 * setting it — and a shelf that could only hand over a download would hide
 * exactly what changed. One at a time, because two 70vh viewers on one page is
 * a page nobody can scroll; opening a second closes the first.
 *
 * WHAT EACH ROW CLAIMS ABOUT ITSELF COMES FROM THE SERVER. `typeset` says
 * whether the file was compiled by Typst or printed by a browser, and the row
 * says which in those words — a browser print is not a typeset paper, and a
 * shelf that drew both as "paper" would be the place that lie started.
 */
export function PaperShelf({
  venture,
  topic,
  refreshKey,
}: {
  venture: Venture | null;
  /** Whatever is in the topic box, so a run with no venture still has a
   *  library to show. Empty is "everything the scouts have". */
  topic: string;
  /** The id of the run that just settled — see `RunApp`'s `extras`. */
  refreshKey: string;
}) {
  const key = venture?.id ?? null;
  /* Which paper is open in the reader, by run id. Held here rather than per
     row so that opening one closes the other without either row knowing about
     the other — see the header. */
  const [reading, setReading] = useState<string | null>(null);
  const papers = useApi(() => runsApi.papers(key), [key, refreshKey]);
  const library = useApi(
    () => runsApi.library({ venture: key, topic: topic.trim() || null }),
    [key, topic.trim(), refreshKey],
  );

  const written = papers.data?.papers ?? [];
  const entries = library.data?.papers ?? [];

  return (
    <div className="space-y-7 pt-2">
      <section>
        <SectionHeading meta={papers.loading && !papers.data ? "Loading…" : papers.error ? undefined : written.length === 0 ? "Nothing written yet" : `${written.length} ${written.length === 1 ? "paper" : "papers"}`}>
          Written here
        </SectionHeading>
        {papers.error && <p role="alert" className="type-body text-bad-ink">{papers.error}</p>}

        {written.length === 0 ? (
          <p className="type-body text-muted-foreground max-w-[76ch]">
            No paper has been written{venture ? ` for ${venture.name}` : ""} yet. A run reads the
            literature first, then writes against what it found. Every paper after the first has to
            say something the ones before it did not.
          </p>
        ) : (
          <div className="mt-2 space-y-3">
            {written.map((p) => {
              const open = reading === p.runId;
              return (
                <Panel key={p.runId} as="article">
                  <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
                    <div className="min-w-0 flex-1 basis-72">
                      <h3 className="type-card"><Link to={appPage("papers", p.runId)} className="hover:underline">{p.title}</Link></h3>
                      <p className="type-small text-muted-foreground mt-0.5">{p.topic} · {ago(p.ts)}</p>
                      <PaperFacts paper={p} className="block" />
                    </div>
                    <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setReading(open ? null : p.runId)}>
                      {open ? <X className="size-3.5" strokeWidth={1.6} /> : <BookOpen className="size-3.5" strokeWidth={1.6} />}
                      {open ? "Close" : "Read"}
                    </Button>
                  </div>
                  {p.thesis && <p className="type-body text-muted-foreground mt-2 max-w-[76ch]">{p.thesis}</p>}
                  {p.contributions.length > 0 && (
                    <ul className="type-body text-muted-foreground mt-2 max-w-[76ch] list-disc space-y-0.5 pl-4">
                      {p.contributions.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  )}
                  {/* The url the SERVER hands over, not one built here — and
                      absent rather than dead when there is no PDF, because the
                      links beside it already offer the source and the markdown.
                      `pdfOnDisk` false is a file that has gone missing under
                      the row; the link stays and 404s with the reason, which is
                      more use than hiding it. */}
                  <div className="mt-2 -mb-1.5 -ml-2.5 flex flex-wrap items-center"><PaperLinks paper={p} /></div>
                  {open && <div className="dashboard-enter mt-4"><PaperFrame paper={p} /></div>}
                </Panel>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <SectionHeading
          info={<p>What the scouts found on OpenAlex and arXiv. These are the only things a paper here may cite.</p>}
          meta={library.loading && !library.data ? "Loading…" : library.error ? undefined : `${entries.length} ${entries.length === 1 ? "entry" : "entries"}`}
        >
          The library
        </SectionHeading>
        {library.error && <p role="alert" className="type-body text-bad-ink">{library.error}</p>}

        {entries.length === 0 ? (
          <p className="type-body text-muted-foreground">
            The library is empty{topic.trim() ? ` for “${topic.trim()}”` : ""}. It fills as soon as a run looks for papers.
          </p>
        ) : (
          <Panel as="div" className="mt-2 space-y-2.5">
            {entries.map((e) => (
              <div key={`${e.source}:${e.extId}`} className="flex items-baseline gap-3">
                <div className="min-w-0 flex-1">
                  <p className="type-body">
                    {e.url ? <a href={e.url} target="_blank" rel="noreferrer" className="hover:underline">{e.title}</a> : e.title}
                  </p>
                  {e.authors.length > 0 && (
                    <p className="type-small text-muted-foreground">
                      {e.authors.slice(0, 3).join(", ")}
                      {e.authors.length > 3 && " et al."}
                    </p>
                  )}
                </div>
                <span className="type-small text-muted-foreground w-9 shrink-0 text-right tabular-nums">
                  {/* Null is drawn as a dash, never as a year. A record with no
                      publication date is common on OpenAlex and guessing one
                      would put a false date in a citation. */}
                  {e.year ?? "-"}
                </span>
                <span className="type-small text-muted-foreground w-[62px] shrink-0 text-right">{e.source}</span>
              </div>
            ))}
          </Panel>
        )}
      </section>
    </div>
  );
}
