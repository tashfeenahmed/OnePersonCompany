import { Download, Loader2, Send } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/Panel";
import { SelectField, SelectOption } from "@/components/ui/select-field";
import { publishingApi } from "@/areas/publishing/api";
import { useStore } from "@/lib/store";
import { bytes } from "@/lib/format";
import { plain } from "@/lib/plain";
import { useApi } from "@/hooks/useApi";
import { videoApi, type VideoJob } from "@/lib/api/video";
import { CarouselResult } from "@/components/studio/CarouselResult";

/**
 * THE THING THE RUN MADE, ABOVE THE NOTE ABOUT IT.
 *
 * A video run's markdown is a NOTE — the script, the credits, what could not
 * be done — the way a paper run's is a note about a PDF. So the file comes
 * first and the words come after it, which is the same trade `RunReport` makes
 * for a paper and for the same reason: a page that led with the paragraph
 * would bury the thing the run exists to produce.
 *
 * IT PLAYS INLINE, WITH `preload="metadata"`. The server answers byte ranges,
 * so the player can scrub without downloading the whole file, and metadata-only
 * preload means opening a history of twenty runs does not pull twenty videos
 * down the wire. `controls` and nothing else: no autoplay, because a page that
 * starts making noise is a page somebody closes.
 *
 * THE CREDITS ARE NOT COLLAPSED BEHIND A DISCLOSURE. Every clip in a faceless
 * video is somebody's work under a licence that asks for them to be named, and
 * a credit hidden behind a chevron is a credit that does not get copied out
 * with the video. It is a table, it is open, and it is directly under the
 * player.
 *
 * WHAT IS DRAWN WHEN THERE IS NOTHING TO DRAW. A run still working has no row
 * yet and this renders nothing at all — the steps list above it is already
 * saying what is happening, and a second empty panel saying "no video yet"
 * would be noise. A row whose file has gone says so in a sentence rather than
 * offering a player that will not play.
 */
export function VideoResult({ runId }: { runId: string }) {
  /* Keyed on the run id only. The run page polls the RUN while it moves; this
     document does not change until the run finishes, and re-fetching it every
     1.5 seconds to redraw the same "nothing yet" would be a request a second
     for no picture. The parent remounts this when the run settles. */
  const doc = useApi(() => videoApi.get(runId).catch(() => null), [runId]);
  const job = doc.data;
  /* A CAROUSEL RUN HAS NO VIDEO ROW. It is a `video` run that made six
     pictures instead (videoplus/carousel.ts), so a run with no video is asked
     once more, for a carousel; anything else still draws nothing. */
  if (!job) return doc.loading ? null : <CarouselResult runId={runId} />;
  return <VideoPanel job={job} />;
}

/** The six ways a window can come to exist, each in the words that say how
 *  much was actually known. The last three are cuts rather than highlights and
 *  the page must never draw them as though a model had chosen them. */
const CHOSEN_BY: Record<string, string> = {
  transcript: "chosen from the site's own timed subtitles",
  words: "chosen from a transcript timed word by word on this machine",
  speech: "chosen from a transcript with no timestamps",
  density: "found by arithmetic on the word timings, not a judgement about what is interesting",
  scenes: "starts at a real scene change: a clean cut, not a chosen moment",
  spacing: "cut at an even interval, not chosen from content",
};

export function VideoPanel({ job }: { job: VideoJob }) {
  const faceless = job.format === "faceless";
  const title = job.file
    ? (job.script?.title ?? (faceless ? "Faceless video" : "Video"))
    : job.clips.length ? `${job.clips.length} clips` : faceless ? "Faceless video" : "Video";
  return (
    <Panel className="mb-4">
      <PanelHeader
        className="mb-3"
        title={title}
        meta={[
          job.width && job.height ? `${job.width}×${job.height}` : job.aspect,
          job.durationS !== null && `${job.durationS.toFixed(1)}s`,
          job.bytes !== null && bytes(job.bytes),
        ].filter(Boolean).join(", ")}
      />

      {/* ------------------------------------------------------ the player */}
      {job.file && job.onDisk ? (
        <div className="grid gap-3">
          <video
            src={job.file}
            controls
            preload="metadata"
            className="mx-auto max-h-[540px] w-auto max-w-full rounded-xl bg-black"
          />
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <QueueVideo key={job.runId} job={job} />
            <Button asChild variant="ghost" size="sm">
              <a href={job.file} download><Download /> Download the file</a>
            </Button>
          </div>
        </div>
      ) : job.clips.length ? (
        <div className="grid gap-x-4 gap-y-7 sm:grid-cols-2">
          {job.clips.map((c) => (
            <div key={c.index} className="grid content-start gap-1.5">
              {c.file && c.onDisk ? (
                <video
                  src={c.file}
                  controls
                  preload="metadata"
                  className="mb-1 max-h-[420px] w-full rounded-xl bg-black"
                />
              ) : (
                <p className="bg-control type-small text-muted-foreground mb-1 rounded-xl px-4 py-8 text-center">
                  Clip {c.index} was written to a file that is no longer on disk.
                </p>
              )}
              <h4 className="type-card">{c.title}</h4>
              <p className="type-meta text-muted-foreground">
                {stamp(c.startS)} to {stamp(c.endS)}
                {c.durationS !== null && `, ${c.durationS.toFixed(1)}s`}
                {", "}
                {/* THE HONESTY LINE. `spacing` is not highlight selection and
                    is never drawn as though it were — see the migration. */}
                {CHOSEN_BY[c.chosenBy] ?? CHOSEN_BY.spacing}
              </p>
              {/* HOW THE FRAME WAS CHOSEN, and the fixed case carries its own
                  limitation. A tracked crop and a centre crop are not the same
                  product and a page that drew them identically would be
                  claiming this box followed a subject it never looked for. */}
              {c.framing && (
                <p className={c.framing.mode === "tracked" ? "type-meta text-muted-foreground" : "type-meta text-warn-ink"}>
                  {c.framing.mode === "tracked"
                    ? `Tracked crop. It followed measured motion across ${c.framing.samples ?? 0} sampled frames, travelling ${c.framing.driftPx ?? 0}px. Not face detection.`
                    : `Fixed centre crop. Anything outside the middle of the source is not in this clip. ${plain(c.framing.note ?? "")}`}
                </p>
              )}
              {c.reason && <p className="type-meta text-muted-foreground">{plain(c.reason)}</p>}
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {c.file && c.onDisk && <QueueVideo key={`${job.runId}:${c.index}`} job={job} clipIndex={c.index} />}
                {c.file && (
                  <Button asChild variant="ghost" size="sm">
                    <a href={c.file} download><Download /> Download clip {c.index}</a>
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="type-body text-muted-foreground">
          This run wrote no file. {plain(job.error ?? "Its report says which step stopped it.")}
        </p>
      )}

      {/* ------------------------------------------------------ the script */}
      {faceless && !!job.script?.beats?.length && (
        <div className="mt-6">
          <h4 className="type-card mb-2">The script</h4>
          <div className="grid gap-3">
            {job.script.beats.map((b, i) => (
              <div key={i} className="grid gap-x-3 sm:grid-cols-[104px_minmax(0,1fr)]">
                <span className="type-meta text-muted-foreground pt-0.5">
                  {b.role === "hook" ? "Hook" : b.role === "cta" ? "Call to action" : `Beat ${i}`}, {b.seconds.toFixed(1)}s
                </span>
                <span className="min-w-0">
                  <span className="type-body block">{b.caption}</span>
                  {b.voiceover !== b.caption && (
                    <span className="type-small text-muted-foreground block">{b.voiceover}</span>
                  )}
                  <span className="type-meta text-muted-foreground block">
                    searched: {b.terms.join(", ")}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ----------------------------------------------------- the credits */}
      {!!job.assets.length && (
        <div className="mt-6">
          <h4 className="type-card mb-1">Footage to credit with the video</h4>
          <ul>
            {job.assets.map((a, i) => (
              <li key={i} className="type-small flex flex-wrap items-baseline gap-x-2 py-1">
                <a href={a.authorUrl || a.page} target="_blank" rel="noreferrer" className="font-medium underline-offset-2 hover:underline">
                  {a.author}
                </a>
                <span className="text-muted-foreground">{a.licence}</span>
                <span className="type-meta text-muted-foreground sm:ml-auto">
                  found by “{a.term}”,{" "}
                  <a href={a.page} target="_blank" rel="noreferrer" className="hover:text-foreground tabular-nums underline underline-offset-2">
                    {a.width}×{a.height}, {a.duration}s
                  </a>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* --------------------------------------------------- what was done */}
      <p className="type-meta text-muted-foreground mt-6 flex flex-wrap gap-x-4 gap-y-1">
        <span>
          Captions:{" "}
          {job.format === "motion"
            ? "text is part of each scene"
            : job.captions === "typst"
            ? "typeset and composited"
            : job.captions === "drawtext"
              ? "burned in by ffmpeg"
              : "none, nothing on this box could draw them"}
        </span>
        <span>
          Sound:{" "}
          {job.narration === "tts" || job.narration?.startsWith("tts — ")
            ? job.narration === "tts" ? "narrated by the voice endpoint" : `narrated via ${job.narration.slice(6)}`
            : job.format === "shorts"
              ? "the source's own audio"
              : "no narration in this video"}
        </span>
        <span>Nothing has been published anywhere.</span>
      </p>

      {job.error && (job.file || job.clips.length > 0) && <p className="type-small bg-bad-bg text-bad-ink mt-3 rounded-lg px-3 py-2">{plain(job.error)}</p>}
    </Panel>
  );
}

function QueueVideo({ job, clipIndex }: { job: VideoJob; clipIndex?: number }) {
  const { state } = useStore();
  const [ventureId, setVentureId] = useState(job.ventureId ?? "");
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function queue() {
    if (!ventureId || busy) return;
    setBusy(true); setError(null);
    try {
      const result = await publishingApi.queue({ ventureId, sourceKind: clipIndex ? "video_clip" : "video_job", sourceId: clipIndex ? `${job.runId}:${clipIndex}` : job.runId });
      setQueued(result.created ? "Draft added" : "Already in Publishing");
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }
  return <>
    {!job.ventureId && !queued && <SelectField aria-label="Publishing venture" value={ventureId} onValueChange={setVentureId} disabled={busy}>
      <SelectOption value="">Choose a venture</SelectOption>
      {state.ventures.map(v => <SelectOption key={v.id} value={v.id}>{v.name}</SelectOption>)}
    </SelectField>}
    {queued ? <Link to={`/social/studio/publishing?venture=${state.ventures.find(v => v.id === ventureId)?.slug ?? "all"}`} className="type-small px-1 underline underline-offset-2">{queued}. Open Publishing</Link>
      : <Button variant="outline" size="sm" disabled={!ventureId || busy} onClick={() => void queue()}>
        {busy ? <Loader2 className="animate-spin" /> : <Send />} Add {clipIndex ? `clip ${clipIndex}` : "video"} to Publishing
      </Button>}
    {error && <p role="alert" className="type-small text-bad-ink basis-full">{plain(error)}</p>}
  </>;
}

const stamp = (s: number) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
