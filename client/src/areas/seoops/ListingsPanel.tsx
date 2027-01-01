import { SelectField, SelectOption } from "@/components/ui/select-field";
import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { useState } from "react";
import { ChevronRight, Loader2, RefreshCw } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/DataPage";
import { plain } from "@/lib/plain";
import { ago, pct } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Note, PanelSection, Row, Rows, Tiles } from "@/components/integrations/Panel";
import { seoopsApi, type ListingCell, type ListingState } from "@/lib/api/seoops";

/**
 * THE DIRECTORY LEDGER, EDITED IN PLACE, UNDER THE PROBES THAT FEED IT.
 *
 * It sits on the Presence plugin page rather than in a rail row of its own
 * because the two are one question asked twice: the matrix above says what a
 * crawler could find, this says what the owner actually did. Splitting them
 * across two pages would make the second one somewhere nobody goes.
 *
 * SIX STATES AND THE COLOURS SAY WHICH ARE THE OWNER'S. `confirmed` and
 * `submitted` are green because they are work; `detected` is deliberately NOT
 * green — a probe found a page and nobody has read it — and `not_listed` is
 * the muted default that means "nobody has looked" as often as it means "not
 * there". A page that drew detected and confirmed the same colour would be a
 * page telling the owner a crawler had done their work for them.
 *
 * THE SELECT WRITES IMMEDIATELY AND THE NOTE ON BLUR. Six directories times
 * twenty ventures is a lot of rows to make somebody press Save on, and every
 * write here is one small reversible fact.
 */
const TONE: Record<ListingState, ComponentProps<typeof Badge>["variant"]> = {
  confirmed: "ok",
  submitted: "ok",
  /* Evidence, not a tick — so it reads as "look at this", not "done". */
  detected: "warn",
  pending: "muted",
  skipped: "muted",
  not_listed: "muted",
};

const LABEL: Record<ListingState, string> = {
  confirmed: "Confirmed",
  submitted: "Submitted",
  detected: "Detected",
  pending: "Preparing",
  skipped: "Skipped",
  not_listed: "Not listed",
};

export function ListingsPanel({ venture }: { venture?: string }) {
  const doc = useApi(() => seoopsApi.listings(venture), [venture]);
  const [busy, setBusy] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  async function set(
    ventureId: string,
    cell: ListingCell,
    patch: { state?: ListingState; note?: string | null; url?: string | null },
  ) {
    const key = `${ventureId}:${cell.directory}`;
    setBusy(key);
    setProblem(null);
    try {
      await seoopsApi.setListing({
        venture: ventureId,
        directory: cell.directory,
        state: patch.state ?? cell.state,
        ...(patch.note !== undefined ? { note: patch.note } : {}),
        ...(patch.url !== undefined ? { url: patch.url } : {}),
      });
      doc.reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function detect() {
    setDetecting(true);
    setProblem(null);
    try {
      await seoopsApi.detectListings();
      doc.reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setDetecting(false);
    }
  }

  if (doc.error) return <Note>The ledger is not answering: {doc.error}</Note>;
  if (!doc.data) return null;
  const d = doc.data;

  const totals = d.ventures.reduce(
    (a, v) => ({
      confirmed: a.confirmed + v.summary.confirmed,
      submitted: a.submitted + v.summary.submitted,
      detected: a.detected + v.summary.detected,
      skipped: a.skipped + v.summary.skipped,
    }),
    { confirmed: 0, submitted: 0, detected: 0, skipped: 0 },
  );

  /* Ventures with nothing recorded are collapsed by default. A portfolio of
     twenty would otherwise be twenty identical walls of "not listed". */
  const worked = d.ventures.filter((v) => v.summary.of - v.summary.notListed > 0);
  const untouched = d.ventures.filter((v) => v.summary.of === v.summary.notListed);
  const shown = venture ? d.ventures : worked.length ? worked : d.ventures.slice(0, 1);

  return (
    <PanelSection
      title="Directory ledger"
      meta={
        <span className="flex items-center gap-3">
          <span>
            {d.catalogue.count} directories, {d.catalogue.detectable} can be probed
          </span>
          <Button variant="outline" size="sm" disabled={detecting} onClick={() => void detect()}>
            {detecting ? (
              <Loader2 className="size-3.5 animate-spin" strokeWidth={1.8} />
            ) : (
              <RefreshCw className="size-3.5" strokeWidth={1.8} />
            )}
            Ratchet from probes
          </Button>
        </span>
      }
    >
      <Tiles
        items={[
          { v: String(totals.confirmed), k: "confirmed by you" },
          { v: String(totals.submitted), k: "submitted, waiting" },
          { v: String(totals.detected), k: "detected, which is evidence and not a tick" },
          { v: String(totals.skipped), k: "skipped as not applicable" },
        ]}
      />

      {problem && <p role="alert" className="type-small text-bad-ink mb-2">{problem}</p>}

      <Rows>
        {shown.map((v, i) => (
          <Row key={v.ventureId} first={i === 0}>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="type-card">{v.venture}</span>
              {v.host && <span className="type-small text-muted-foreground">{v.host}</span>}
              <span className="type-small text-muted-foreground tabular-nums sm:ml-auto">
                {v.summary.confirmed + v.summary.submitted} of {v.summary.of - v.summary.skipped} worked
                {v.summary.donePct === null ? ", every row skipped" : `, ${pct(v.summary.donePct / 100)}`}
              </span>
            </div>

            <div className="mt-2 space-y-1">
              {v.directories.map((cell) => {
                const key = `${v.ventureId}:${cell.directory}`;
                const unfolded = open === key;
                return (
                  <div key={cell.directory}>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <button
                        type="button"
                        aria-expanded={unfolded}
                        className="type-body focus-visible:ring-ring hover:text-foreground -ml-1 flex items-center gap-1 rounded-md px-1 py-1 text-left outline-none focus-visible:ring-2"
                        onClick={() => setOpen(unfolded ? null : key)}
                        title={plain(cell.note)}
                      >
                        <ChevronRight aria-hidden className={cn("text-muted-foreground size-3.5 shrink-0 transition-transform duration-150", unfolded && "rotate-90")} strokeWidth={1.8} />
                        <span className="font-medium">{cell.name}</span>
                        <span className="type-small text-muted-foreground">{cell.tier}</span>
                      </button>

                      {/* The menu on the right says every state; the colour is for the three that mean something has happened. */}
                      {TONE[cell.state] !== "muted" && <Badge variant={TONE[cell.state]}>{LABEL[cell.state]}</Badge>}

                      {cell.setBy && (
                        <span className="type-small text-muted-foreground">
                          by {cell.setBy === "owner" ? "you" : "a probe"}
                        </span>
                      )}

                      <span className="ml-auto flex items-center gap-1.5">
                        <SelectField aria-label={`Status of ${cell.name}`}
                          className="w-32"
                          value={cell.state}
                          disabled={busy === key}
                          onValueChange={(value) => void set(v.ventureId, cell, { state: value as ListingState })}
                        >
                          {d.states.map((s) => (
                            <SelectOption key={s} value={s}>
                              {LABEL[s]}
                            </SelectOption>
                          ))}
                        </SelectField>
                        <Button asChild variant="ghost" size="sm" className="text-muted-foreground w-24 font-normal">
                          <a href={cell.url ?? cell.submitUrl} target="_blank" rel="noreferrer">{cell.url ? "Open listing" : "Submit"}</a>
                        </Button>
                      </span>
                    </div>

                    {unfolded && (
                      <div className="dashboard-enter pt-1 pb-3 sm:pl-[18px]">
                        <p className="type-small text-muted-foreground mb-3 max-w-[84ch]">
                          {plain(cell.note)}
                          {cell.detectableBy
                            ? ` A probe can look at this one (${cell.detectableBy}). It may only move the row forward to “Detected”.`
                            : " Nothing here can probe this one. It is yours to work through."}
                        </p>
                        <div className="flex flex-wrap gap-3">
                          <Field label="Listing URL (https only)" className="min-w-[220px] flex-1">
                            <Input
                              defaultValue={cell.url ?? ""}
                              onBlur={(e) => {
                                if (e.target.value.trim() === (cell.url ?? "")) return;
                                void set(v.ventureId, cell, { url: e.target.value.trim() || null });
                              }}
                            />
                          </Field>
                          <Field label="Your note: why skipped, what you sent, what to chase" className="min-w-[220px] flex-1">
                            <Input
                              defaultValue={cell.ownerNote ?? ""}
                              onBlur={(e) => {
                                if (e.target.value.trim() === (cell.ownerNote ?? "")) return;
                                void set(v.ventureId, cell, { note: e.target.value.trim() || null });
                              }}
                            />
                          </Field>
                        </div>
                        <div className="type-small text-muted-foreground mt-2 flex flex-wrap gap-x-4">
                          {cell.submittedAt && <span>submitted {ago(cell.submittedAt)}</span>}
                          {cell.confirmedAt && <span>confirmed {ago(cell.confirmedAt)}</span>}
                          {cell.detectedAt && <span>first detected {ago(cell.detectedAt)}</span>}
                          {cell.lastChecked && <span>probe last looked {ago(cell.lastChecked)}</span>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </Row>
        ))}
      </Rows>

      {!venture && untouched.length > 0 && (
        <Note>
          {untouched.length} other venture{untouched.length === 1 ? " has" : "s have"} no directory row
          recorded yet. Open one from its own page to work through the list.
        </Note>
      )}
      {d.catalogue.errors.map((e) => (
        <Note key={e}>{plain(e)}</Note>
      ))}
      {d.notes.map((n) => (
        <Note key={n}>{plain(n)}</Note>
      ))}
    </PanelSection>
  );
}
