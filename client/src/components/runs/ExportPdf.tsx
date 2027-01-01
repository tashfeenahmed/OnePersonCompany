import { useState, type RefObject } from "react";
import { FileDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { printReport } from "@/lib/printReport";
import type { ReportFact } from "@/lib/reportDocument";
import { cn } from "@/lib/utils";

/**
 * THE ONE WAY A REPORT LEAVES THIS APP.
 *
 * It used to be a Markdown download — the run's raw text as a `.md` file —
 * which is an export for the person who wants to paste the report into another
 * model, and nobody else. A report is read on paper or sent to somebody, and
 * both of those are a PDF. So this opens the browser's print dialog on the
 * report alone, where "Save as PDF" is the destination; see `printReport` for
 * why it is a dialog and not a file.
 *
 * `body` IS A REF TO THE RENDERED REPORT, read at the moment of the click
 * rather than passed as markdown: the page has already done the rendering, and
 * a second renderer for the printer would be a second place for a table to
 * come out wrong.
 */
export function ExportPdf({
  title,
  subtitle,
  facts,
  brief,
  footer,
  body,
  disabled,
  className,
  variant = "ghost",
}: {
  title: string;
  subtitle?: string | null;
  facts?: ReportFact[];
  brief?: string | null;
  footer?: string | null;
  body: RefObject<HTMLElement | null>;
  disabled?: boolean;
  className?: string;
  /** Ghost in a row of small actions, outline where it is the main one. */
  variant?: "ghost" | "outline";
}) {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState(false);

  async function go() {
    const html = body.current?.innerHTML ?? "";
    if (!html.trim()) return;
    setBusy(true);
    setRefused(false);
    const ok = await printReport({ title, subtitle, facts, brief, footer, bodyHtml: html });
    setBusy(false);
    setRefused(!ok);
  }

  return (
    <span className={cn("flex items-center gap-2", className)}>
      {refused && (
        <span role="alert" className="type-small text-bad-ink">
          The browser would not open the print dialog.
        </span>
      )}
      <Button
        size="sm"
        variant={variant}
        onClick={() => void go()}
        disabled={disabled || busy}
        title="Opens your browser's print dialog. Choose “Save as PDF” as the destination."
        className={variant === "ghost" ? "text-muted-foreground font-normal" : undefined}
      >
        <FileDown className="size-3.5" strokeWidth={1.6} />
        {busy ? "Printing…" : "Export PDF"}
      </Button>
    </span>
  );
}
