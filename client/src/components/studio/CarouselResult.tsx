import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, CircleDashed, Download, Loader2, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/InfoHint";
import { publishingApi } from "@/areas/publishing/api";
import { useApi } from "@/hooks/useApi";
import { carouselApi, type Carousel, type CarouselSlide, type SlideVerdict } from "@/lib/api/carousel";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";

/**
 * SIX SLIDES, IN ORDER, EACH WITH WHAT THE CHECKS SAID ABOUT IT.
 *
 * THE VERDICT IS ON THE SLIDE, NOT IN A LOG. A carousel whose fourth slide
 * failed its check twice is still six pictures, and the one that failed is the
 * one somebody should look at before posting — so every slide carries its own
 * badge and, under it, the issues in the checker's words. "Unverified" is drawn
 * as a dashed circle and never as a tick: nobody looked at that picture.
 *
 * "SEND TO PUBLISHING" FILES ONE DRAFT HOLDING ALL SIX, in order — one post,
 * not six. Like the image post card's button it chooses no destination: the
 * queue does that, and refuses the places that cannot take a carousel (TikTok,
 * and Instagram while the slides are PNG) rather than posting slide one. It is
 * offered only when all six pictures exist; the server refuses anything less.
 * The slides still download one at a time or as a zip.
 *
 * WHILE THE RUN IS MOVING this is re-read whenever the parent's `version`
 * changes — the count of finished steps — so each slide appears as it lands
 * rather than all six at the end.
 */
export function CarouselResult({ runId, version = 0, onDelete }: { runId: string; version?: number; onDelete?: () => Promise<void> }) {
  const doc = useApi(() => carouselApi.get(runId).catch(() => null), [runId, version]);
  /* The last answer stays on screen while the next is fetched, so a slide
     landing does not blank the five already drawn. */
  const [shown, setShown] = useState<Carousel | null>(null);
  if (doc.data && doc.data !== shown) setShown(doc.data);
  const c = doc.data ?? (shown?.runId === runId ? shown : null);
  if (!c) return null;
  return <CarouselPanel carousel={c} onDelete={onDelete} />;
}

const VERDICT: Record<SlideVerdict, { label: string; icon: typeof CheckCircle2; className: string }> = {
  pass: { label: "Passed the checks", icon: CheckCircle2, className: "text-ok-ink" },
  fail: { label: "Failed a check", icon: AlertTriangle, className: "text-bad-ink" },
  unverified: { label: "Unverified: no vision model looked", icon: CircleDashed, className: "text-muted-foreground" },
};

export function CarouselPanel({ carousel: c, onDelete }: { carousel: Carousel; onDelete?: () => Promise<void> }) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const passed = c.slides.filter((s) => s.verdict === "pass").length;
  const any = c.slides.some((s) => s.image);
  const complete = c.slides.length === 6 && c.slides.every((s) => s.image);

  /** One DRAFT publishing item with all six slides. The server writes a
   *  caption from the plan first if the carousel has none. */
  async function sendToPublishing() {
    setSending(true);
    setProblem(null);
    setSent(null);
    try {
      const res = await publishingApi.queue({ sourceKind: "carousel", sourceId: c.runId, ventureId: c.ventureId ?? undefined });
      setSent(res.note);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  }

  async function remove() {
    if (!onDelete || busy) return;
    setBusy(true);
    setProblem(null);
    try { await onDelete(); } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 grid gap-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="type-section">{c.title ?? "Carousel"}</h3>
        <InfoHint wide label="How this carousel was made" className="-ml-1">
          <p>
            Coded by {c.coderModel ?? "the workspace model"}
            {c.visionModel ? `, checked by ${c.visionModel}` : ""}. The six were drawn as one strip and cut apart; every slide was also measured for text outside its frame or across a cut.
          </p>
          {c.visionNote && <p className="text-muted-foreground">{plain(c.visionNote)}</p>}
        </InfoHint>
        <span className="type-small text-muted-foreground">
          {[`${c.width}×${c.height}`, `${c.slides.length} of 6 slides`, any ? `${passed} passed` : "", c.attempts > 1 ? `coded ${c.attempts} times` : ""].filter(Boolean).join(", ")}
        </span>
      </div>
      {c.error && <p className="type-small bg-bad-bg text-bad-ink rounded-lg px-3 py-2">{plain(c.error)}</p>}

      {/* THE STRIP, as it swipes: the one picture the six were cut from, so a
          shape that runs across a cut can be seen joining up. */}
      {c.strip && (
        <div className="overflow-x-auto rounded-xl" tabIndex={0} role="region" aria-label="The six slides as one strip">
          <img src={c.strip} alt={`All six slides of ${c.title ?? "the carousel"}, side by side`} loading="lazy" className="block h-40 w-auto max-w-none" />
        </div>
      )}
      {c.stripIssues.length > 0 && (
        <ul className="type-meta text-muted-foreground grid list-disc gap-0.5 pl-4">
          {c.stripIssues.map((i) => <li key={i}>{plain(i)}</li>)}
        </ul>
      )}

      <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
        {c.slides.map((s) => <SlideCard key={s.n} runId={c.runId} slide={s} ratio={`${c.width} / ${c.height}`} />)}
      </div>

      {c.caption && (
        <div className="grid gap-1">
          <h4 className="type-small text-muted-foreground">Caption</h4>
          <p className="type-body whitespace-pre-line">{c.caption}</p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {any && (
          <Button asChild variant="outline" size="sm">
            <a href={carouselApi.zip(c.runId)} download>
              <Download />
              Download all as a zip
            </a>
          </Button>
        )}
        {complete && (
          <Button size="sm" disabled={sending} onClick={() => void sendToPublishing()}>
            {sending ? <Loader2 className="animate-spin" /> : <Send />}
            Send to publishing
          </Button>
        )}
        {onDelete && (
          <Button variant={armed ? "destructive" : "ghost"} size="sm" disabled={busy} className={cn("sm:ml-auto", !armed && "text-muted-foreground")}
            onClick={() => (armed ? void remove() : setArmed(true))}>
            {busy ? <Loader2 className="animate-spin" /> : <Trash2 />}
            {armed ? "Delete it and the six pictures" : "Delete"}
          </Button>
        )}
      </div>
      {problem && <p role="alert" className="type-small text-bad-ink">{plain(problem)}</p>}
      {sent && (
        <p role="status" className="type-small text-muted-foreground">
          {plain(sent)} All six slides go as one post. <Link to="/social/publishing" className="text-foreground underline underline-offset-2">Open the queue</Link>.
        </p>
      )}
    </div>
  );
}

function SlideCard({ runId, slide: s, ratio }: { runId: string; slide: CarouselSlide; ratio: string }) {
  const v = VERDICT[s.verdict] ?? VERDICT.unverified;
  return (
    <figure className="grid min-w-0 content-start gap-1.5">
      <div className="bg-control overflow-hidden rounded-xl" style={{ aspectRatio: ratio }}>
        {s.image
          ? <a href={s.image} target="_blank" rel="noreferrer"><img src={s.image} alt={`Slide ${s.n}: ${s.headline}`} loading="lazy" className="size-full object-contain" /></a>
          : <span className="type-meta text-muted-foreground grid size-full place-items-center p-2 text-center">No picture{s.note ? `. ${plain(s.note)}` : ""}</span>}
      </div>
      <figcaption className="grid gap-1">
        <div className="type-small flex items-center gap-1.5">
          <span className="text-muted-foreground tabular-nums">{s.n}</span>
          <v.icon className={cn("size-3.5 shrink-0", v.className)} strokeWidth={1.9} aria-label={v.label} />
          <span className={cn("truncate", v.className)} title={v.label}>{s.verdict}{s.history.length > 1 && s.history[0]?.verdict === "fail" ? `, fixed on try ${s.history.length}` : ""}</span>
          {s.image && (
            <a href={carouselApi.slideDownload(runId, s.n)} download className="text-muted-foreground hover:bg-control hover:text-foreground relative ml-auto grid size-6 place-items-center rounded-full" aria-label={`Download slide ${s.n}`} title="Download this slide">
              <Download className="size-3.5" strokeWidth={1.8} />
            </a>
          )}
        </div>
        {s.issues.length > 0 && (
          <ul className="type-meta text-muted-foreground grid list-disc gap-0.5 pl-4">
            {s.issues.map((i) => <li key={i}>{plain(i)}</li>)}
          </ul>
        )}
      </figcaption>
    </figure>
  );
}
