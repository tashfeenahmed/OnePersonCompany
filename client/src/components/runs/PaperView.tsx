import { ArtifactDownload } from "./ArtifactDownload";
import { FileCode2, FileText, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { runFileUrl, type Paper } from "@/lib/api/runs";
import { cn } from "@/lib/utils";

/**
 * THE PAPER ITSELF, ON THE PAGE.
 *
 * Everywhere a paper appears — under the run that wrote it, and on the shelf —
 * it appears the same way, because it is the same artefact and two renderings
 * of it would eventually disagree about which file is the paper. So the frame,
 * the facts line and the three links are written once here and used twice.
 *
 * THE PDF IS SHOWN, NOT OFFERED. A machine-written paper whose only visible
 * form is a download is a paper nobody reads: the whole point of typesetting it
 * is that it LOOKS like a paper, and a link saying "Open PDF" hides exactly the
 * thing that changed. The server serves it `Content-Disposition: inline`, so an
 * `<iframe>` renders it in the browser's own viewer with its own page controls,
 * and the frame is given real height — 70vh at least — because a paper in a
 * two-inch box is a thumbnail rather than a document.
 *
 * WHAT IT SAYS ABOUT ITSELF IS WHAT THE SERVER SAID. `typeset: "typst"` is a
 * typeset paper; `"chrome"` is markdown a browser printed, and the line says
 * so in those words rather than calling both of them a paper; `null` is drawn
 * as "not recorded" and never resolved into either. Same for `pages`, which is
 * absent rather than zero when the file could not be counted.
 *
 * A PAPER WITH NO PDF IS A REAL STATE AND IS DRAWN AS ONE. The typesetter
 * refused the document, or there was no browser on the box. The Typst source
 * survives that and is the only thing that explains it, so the link to it is
 * offered exactly when it exists.
 */

/** How the row and the panel describe the machine that made the file. */
function engineWords(paper: Paper): string {
  if (paper.typeset === "typst")
    return `Typeset with Typst${paper.columns ? `, ${paper.columns} column${paper.columns === 1 ? "" : "s"}` : ""}`;
  if (paper.typeset === "chrome") return "Markdown printed by the browser, not typeset";
  return "No engine recorded";
}

/** The one-line summary under a paper's title. Every clause is a fact the
 *  server sent; nothing here is computed from an absence. */
export function PaperFacts({ paper, className }: { paper: Paper; className?: string }) {
  const bits = [
    engineWords(paper),
    paper.pages !== null ? `${paper.pages} page${paper.pages === 1 ? "" : "s"}` : null,
    `${paper.cited.length} ${paper.cited.length === 1 ? "citation" : "citations"}`,
  ].filter(Boolean);
  return (
    <span className={cn("type-small text-muted-foreground", className)}>{bits.join(" · ")}</span>
  );
}

/** The three files, as links. The PDF and the source open in a tab; the
 *  markdown downloads, because the server sends it as an attachment and a tab
 *  full of raw markdown is not what anybody meant by "open it". */
export function PaperLinks({ paper }: { paper: Paper }) {
  const item = "text-muted-foreground font-normal";
  return (
    <>
      {paper.pdf ? (
        <Button asChild size="sm" variant="ghost" className={item}>
          <a href={paper.pdf} target="_blank" rel="noreferrer">
            <FileText className="size-3.5" strokeWidth={1.6} />
            PDF
          </a>
        </Button>
      ) : (
        <span className="type-small text-muted-foreground px-2.5">no PDF</span>
      )}
      {paper.source && (
        <Button asChild size="sm" variant="ghost" className={item}>
          <a href={paper.source} target="_blank" rel="noreferrer" title="The Typst source the PDF was set from">
            <FileCode2 className="size-3.5" strokeWidth={1.6} />
            Typst source
          </a>
        </Button>
      )}
      <Button asChild size="sm" variant="ghost" className={item}>
        <a href={runFileUrl(paper.runId, "markdown")} download>
          <Download className="size-3.5" strokeWidth={1.6} />
          Markdown
        </a>
      </Button>
      <ArtifactDownload runId={paper.runId} />
    </>
  );
}

/**
 * The document, in a frame sized to the column.
 *
 * `<object>` inside the `<iframe>`'s place would give a fallback slot, but the
 * fallback nobody can see is the one that matters here: when there is no PDF
 * the server answers JSON, so this does not point a frame at it at all — it
 * says what happened and offers the source instead, which is the thing that
 * explains a compile that failed.
 */
export function PaperFrame({ paper }: { paper: Paper }) {
  if (!paper.pdf)
    return (
      <div>
        <p className="type-body text-muted-foreground max-w-[76ch]">
          There is no PDF for this paper.{" "}
          {paper.source
            ? "The typesetter refused the document when it was written. The Typst source below is what was set, and the run's report says what the compiler objected to."
            : "No typesetter and no browser were found when it was written, so nothing was rendered. The markdown is still the paper."}
        </p>
        <div className="mt-1 -ml-2.5 flex flex-wrap items-center">
          <PaperLinks paper={paper} />
        </div>
      </div>
    );

  /* Asked for anyway, a file that is gone answers with a line of JSON, and a
     viewer drawn round that is a tall grey box. The PDF link above still opens
     it, with the server's own reason. */
  if (!paper.pdfOnDisk)
    return <p className="type-body text-muted-foreground max-w-[76ch]">The PDF of this paper was written and is not on the disk now. The markdown is still here.</p>;

  return (
    <iframe
      /* Keyed on the url so a different paper replaces the viewer rather than
         reusing one that is already scrolled to page four of another. */
      key={paper.pdf}
      src={paper.pdf}
      title={paper.title}
      className="bg-control block h-[70vh] min-h-[520px] w-full rounded-xl"
    />
  );
}
