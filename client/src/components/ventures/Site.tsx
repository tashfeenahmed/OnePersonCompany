import { useState } from "react";
import { Camera, ExternalLink, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { PageBody, Problem, Quiet } from "@/components/ventures/PageBody";
import { useApi } from "@/hooks/useApi";
import type { Venture } from "@/lib/api";
import { BrandMeasuredSection } from "@/areas/seoops/BrandMeasuredSection";
import {
  ventureApi,
  type CaptureVenture,
  type Rebrand,
  type RenderedReading,
} from "@/lib/api/ventures";
import { bytes, when } from "@/lib/format";
import { plain } from "@/lib/plain";

/**
 * WHAT THE SITE ACTUALLY LOOKS LIKE, AND WHAT COLOURS IT ACTUALLY USES.
 *
 * A venture's brand is read from raw HTML and its stylesheets, which is the
 * finer measurement and the one the rest of the app draws from: the favicon in
 * every list, the title, the ranked palette. But a page built by JavaScript
 * has almost no colour in the HTML it ships, and for those the only honest
 * reading is of the page AFTER a browser has run it.
 *
 * SO THERE ARE TWO READINGS HERE AND THEY ARE NOT MERGED. The static one is
 * the venture's; the rendered one is stored beside the photograph. The only
 * thing that ever crosses between them is a single colour — the strongest
 * brandable one out of the rendered page becomes the venture's colour, and
 * only when the owner has not chosen one by hand. This tab says which reading
 * is in use rather than letting the reader assume, because "we measured two
 * palettes" is useless without "and this is the one on the cards".
 *
 * A CAPTURE IS THE TOP OF THE PAGE, NOT THE PAGE. 1280x800 after six seconds
 * of loading, capped at twenty-five. The server says so in its own words and
 * they are quoted here rather than paraphrased into "screenshot", which would
 * imply a full-page scroll nobody took.
 */
export function Site({ venture }: { venture: Venture }) {
  const { data, error, loading, reload } = useApi(() => ventureApi.capture(), []);
  const [busy, setBusy] = useState<"shot" | "brand" | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [rebrand, setRebrand] = useState<Rebrand | null>(null);
  /* Bumped after a capture so the <img> refetches: the URL never changes —
     /api/capture/<slug>/shot is always the newest picture — so without this
     the browser would proudly show the old one. */
  const [shotAt, setShotAt] = useState(0);

  const mine: CaptureVenture | null =
    data?.ventures.find((v) => v.slug === venture.slug) ?? null;
  const browser = data?.browser ?? null;

  async function capture() {
    setBusy("shot");
    setFailed(null);
    try {
      const res = await ventureApi.captureNow(venture.slug);
      /* 200 with `ok: false` is the normal shape of "the browser ran and the
         page never loaded". The status is not the test; this field is. */
      if (!res.ok) setFailed(res.error ?? "The capture produced no picture.");
      setShotAt(Date.now());
      reload();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function reread() {
    setBusy("brand");
    setFailed(null);
    try {
      setRebrand(await ventureApi.rebrand(venture.slug));
      reload();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  /* The newest rendered reading: this session's if one was just taken, and the
     stored one otherwise. */
  const rendered: RenderedReading | null =
    rebrand?.rendered ?? mine?.rendered?.reading ?? null;
  const renderedAt = rebrand ? rebrand.rendered.readAt : (mine?.rendered?.ts ?? null);

  const colour = rebrand?.color ?? venture.color;
  const taken = mine?.picture ?? null;
  const age = taken?.ageDays ?? null;

  return (
    <PageBody>
      {error && <Problem>{error}</Problem>}
      {failed && <Problem>{failed}</Problem>}

      {!venture.website && (
        <Quiet>
          {venture.name} has no website, so there is nothing to photograph and nothing to read. Add one on the edit page.
        </Quiet>
      )}

      {venture.website && (
        <>
          <div className="grid items-start gap-x-4 gap-y-8 xl:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
            {/* -------------------------------------------------- picture */}
            <section className="min-w-0">
              <SectionHeading
                className="mb-3"
                info={browser && (
                  <>
                    <p>{plain((browser.found ? browser.note : browser.error) ?? "")}</p>
                    {browser.found && (
                      <p className="text-muted-foreground">
                        Taken with{" "}
                        {browser.source === "configured"
                          ? "the browser configured under Site capture"
                          : "a browser found on this machine"}
                        {browser.path && <>: <span className="break-all">{browser.path}</span></>}.
                      </p>
                    )}
                  </>
                )}
                actions={
                  <>
                    <Button asChild variant="ghost" size="sm">
                      <a href={venture.website} target="_blank" rel="noreferrer">
                        Open it
                        <ExternalLink className="size-3.5" strokeWidth={1.7} />
                      </a>
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy !== null || !browser?.found} onClick={() => void capture()}>
                      <Camera className="size-3.5" strokeWidth={1.7} />
                      {busy === "shot" ? "Photographing…" : "Capture now"}
                    </Button>
                  </>
                }
              >
                The page
              </SectionHeading>

              {/* A browser that cannot be found is why the button is off, so
                  it is said here and not only behind the "i". */}
              {browser && !browser.found && browser.error && <Quiet className="mb-3">{plain(browser.error)}</Quiet>}

              {taken ? (
                <figure>
                  <img
                    src={`${taken.url}${shotAt ? `?t=${shotAt}` : ""}`}
                    alt={`${venture.name}, ${new Date(taken.ts).toLocaleString()}`}
                    width={mine?.last?.width ?? undefined}
                    height={mine?.last?.height ?? undefined}
                    className="bg-card w-full rounded-2xl"
                  />
                  <figcaption className="type-small text-muted-foreground mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                    <span>
                      Captured {when(taken.ts, { year: true })}
                      {age !== null && `, ${age < 1 ? "today" : `${Math.round(age)} ${Math.round(age) === 1 ? "day" : "days"} ago`}`}
                    </span>
                    {mine?.due && <Badge variant="warn">Due for a fresh one</Badge>}
                    <InfoHint label="About this picture">
                      {mine?.last?.width && mine.last.height && <p>{mine.last.width} by {mine.last.height} pixels{mine.last.bytes ? `, ${bytes(mine.last.bytes)}` : ""}</p>}
                      {age !== null && <p>{age} days old</p>}
                      {data && <p className="text-muted-foreground">Taken again every {data.refreshEveryDays} days.</p>}
                    </InfoHint>
                  </figcaption>
                  {taken.onDisk === false && (
                    <Problem className="mt-2">The file is no longer on disk, so this will not load.</Problem>
                  )}
                </figure>
              ) : (
                <Quiet>{loading ? "Reading the capture table…" : "No picture has ever been taken of this one."}</Quiet>
              )}

              {/* The newest ATTEMPT, when it is not the newest picture: a
                  failed run does not delete the last good photograph, and an
                  old picture with no explanation looks like a stale page. */}
              {mine?.last && !mine.last.ok && (
                <Problem className="mt-2">
                  The last attempt, {when(mine.last.ts, { year: true })}, failed: {mine.last.error ?? "no reason was recorded."}
                </Problem>
              )}
            </section>

            {/* ---------------------------------------------------- colours */}
            <section className="min-w-0">
              <SectionHeading className="mb-3">Colours</SectionHeading>
              <div className="flex flex-col gap-4">
                {/* WHICH ONE IS IN USE. Two palettes on a page with no statement
                    about which one the app draws is a screen that measured
                    something and answered nothing. */}
                <Panel as="div">
                  <PanelHeader
                    title="In use"
                    infoLabel="About the colour in use"
                    info={
                      <p>
                        {plain(rebrand
                          ? rebrand.brandNote
                          : "The favicon, the title and the ranked palette are read from the raw HTML and are never touched by a rendered reading.")}
                      </p>
                    }
                  />
                  <div className="mt-2 flex items-center gap-3">
                    <span aria-hidden className="size-10 shrink-0 rounded-[11px]" style={{ background: colour }} />
                    <div>
                      <p className="type-card">{colour.toUpperCase()}</p>
                      <p className="type-meta text-muted-foreground">{source(rebrand?.colorSource ?? venture.colorSource)}</p>
                    </div>
                  </div>
                  <p className="type-meta text-muted-foreground mt-3">
                    {plain(rebrand
                      ? rebrand.note
                      : venture.colorSource === "owner"
                        ? "Typed by you, so no measurement may replace it."
                        : "Reading the rendered page again may replace it, and will say so when it does.")}
                  </p>
                </Panel>

                {/* A THIRD READING, AND THE ONLY ONE TAKEN IN A LIVE DOCUMENT.
                    The two below are both parses of text: one of the HTML that
                    was shipped, one of the DOM after the browser ran. Neither
                    can ask what a colour RESOLVED to or how much of the page is
                    painted with it. This one does, and it says on every field
                    which of the three (or the owner) produced it. It is opt-in
                    per venture and never overwrites either reading. */}
                <BrandMeasuredSection venture={venture.slug} />
              </div>
            </section>
          </div>

          {/* ---------------------------------------------------- readings */}
          <section>
            <SectionHeading
              className="mb-3"
              info={
                <p>
                  The static reading is parsed from the HTML the server sent and its stylesheets; the rendered one is
                  taken from the page after a browser ran it. They are kept apart because a coarser measurement must not
                  overwrite a finer one.
                </p>
              }
              actions={
                <Button size="sm" variant="ghost" disabled={busy !== null || !browser?.found} onClick={() => void reread()}>
                  <RefreshCw className={busy === "brand" ? "size-3.5 animate-spin" : "size-3.5"} strokeWidth={1.7} />
                  {busy === "brand" ? "Rendering…" : "Read the rendered page again"}
                </Button>
              }
            >
              The two readings
            </SectionHeading>

            <div className="grid gap-4 md:grid-cols-2">
              <Reading
                title="Static, from the HTML"
                when={venture.brand.enrichedAt}
                note={
                  venture.brand.error ??
                  "The venture’s own. The favicon, the title and the ranked palette on every other page come from here."
                }
                bad={!!venture.brand.error}
                pageTitle={venture.brand.title}
                swatches={venture.brand.palette.ranked.map((c) => c.hex)}
                fonts={venture.brand.fonts}
                /* What could not be measured, and why: the half of the
                   reading that says where it stopped. */
                extra={venture.brand.notes}
              />
              <Reading
                title="Rendered, from the page"
                when={renderedAt}
                note={
                  rendered
                    ? `${rendered.counts} colours counted across the rendered page.`
                    : "Never read. Nothing on this venture comes from a rendered page yet."
                }
                pageTitle={rendered?.title ?? null}
                swatches={(rendered?.palette.ranked ?? []).map((c) => c.hex)}
                extra={rendered?.notes ?? []}
              />
            </div>
          </section>
        </>
      )}
    </PageBody>
  );
}

/** One of the two readings, drawn identically so the difference between them
 *  is the content rather than the treatment. */
function Reading({
  title,
  when: at,
  note,
  bad,
  pageTitle,
  swatches,
  fonts = [],
  extra,
}: {
  title: string;
  when: string | null;
  note: string;
  bad?: boolean;
  pageTitle: string | null;
  swatches: string[];
  fonts?: string[];
  extra: string[];
}) {
  return (
    <Panel as="div">
      <PanelHeader
        title={title}
        meta={when(at, { year: true, nullText: "never" })}
        info={extra.length > 0 && extra.map((e) => <p key={e}>{plain(e)}</p>)}
      />
      {pageTitle && <p className="type-body mt-2">{pageTitle}</p>}
      {swatches.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {swatches.slice(0, 8).map((hex) => (
            <span key={hex} title={hex} className="ring-foreground/10 size-5 rounded-md ring-1 ring-inset" style={{ background: hex }} />
          ))}
        </div>
      )}
      {fonts.length > 0 && <p className="type-small mt-2.5">{fonts.join(", ")}</p>}
      {bad ? <Problem className="mt-2.5">{note}</Problem> : <p className="type-meta text-muted-foreground mt-2.5">{plain(note)}</p>}
    </Panel>
  );
}

function source(kind: "owner" | "site" | "default"): string {
  if (kind === "owner") return "chosen by you";
  if (kind === "site") return "measured from the site";
  return "one of the seven defaults";
}
