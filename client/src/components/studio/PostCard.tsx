import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, ImageOff, Loader2, RefreshCw, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { SocialPlatformLabel } from "@/components/SocialPlatform";
import { when } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { studioApi, type StudioPost } from "@/lib/api/studio";
import { publishingApi } from "@/areas/publishing/api";

/**
 * ONE POST, AS THE THING IT WILL BE WHEN IT IS PASTED SOMEWHERE.
 *
 * The picture, then the words, then the hashtags — the order they appear in on
 * every platform this is written for. Everything else on the card is evidence
 * or an action, and is drawn quieter than both.
 *
 * A POST WITH NO PICTURE IS STILL A POST and is drawn as one. The server will
 * happily store a caption with an `error` where the image should be (no
 * Replicate token, a prediction that did not finish), and the honest drawing
 * of that is the caption at full size with a stated reason in the picture's
 * place — not a broken image, not a spinner that never resolves, and not the
 * whole card greyed out as though the words were worthless.
 *
 * THE SWATCHES COME OUT OF THE PROMPT, NOT OFF THE VENTURE. The venture's
 * palette is whatever the site reads as TODAY; the colours this post was made
 * with are the ones written into the prompt at the moment it was made, and
 * `imagePrompt` still carries them verbatim. Reading them back out is the only
 * way the card can claim "made with these" and be right about a post from
 * before the site was restyled.
 */

/** Every six-digit hex in the prompt, in the order the prompt names them:
 *  primary, secondary, accent, then the background after "on". */
function swatches(prompt: string | null): string[] {
  if (!prompt) return [];
  return [...prompt.matchAll(/#[0-9a-fA-F]{6}\b/g)].map((m) => m[0]);
}

export function PostCard({
  post,
  palette,
  onChanged,
  onDeleted,
}: {
  post: StudioPost;
  /** The venture's palette as it reads NOW, shown only when the prompt
   *  carried no colours of its own. */
  palette?: string[];
  onChanged: (post: StudioPost) => void;
  onDeleted: (id: string) => void;
}) {
  const [busy, setBusy] = useState<"caption" | "image" | "delete" | "send" | null>(null);
  /* What the publishing queue said. A sentence rather than a redirect: this
     card is in a gallery somebody is scrolling, and being thrown onto another
     page for pressing a button on one card would lose their place. */
  const [sent, setSent] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [armed, setArmed] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  /* A regenerated image lands at the same URL as the old one, which the
     browser is caching for an hour. The counter is what makes the <img> ask
     again — `ms` alone would repeat if two runs took the same millisecond. */
  const [version, setVersion] = useState(0);

  const made = swatches(post.imagePrompt);
  const colours = made.length ? made : (palette ?? []);
  const fromPrompt = made.length > 0;

  async function regenerate(what: "caption" | "image") {
    setBusy(what);
    setRefused(null);
    try {
      const res = await studioApi.regenerate(post.id, what);
      onChanged(res.post);
      setVersion((v) => v + 1);
      if (res.error) setRefused(res.error);
    } catch (err) {
      setRefused(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    try {
      await studioApi.remove(post.id);
      onDeleted(post.id);
    } catch (err) {
      setRefused(err instanceof Error ? err.message : String(err));
      setBusy(null);
      setArmed(false);
    }
  }

  /**
   * File this post into the publishing queue, as a DRAFT.
   *
   * NO DESTINATION IS CHOSEN HERE, deliberately. Which account a post goes to
   * is a decision with an audience attached, and the queue is where that is
   * made — with the destination's capabilities and the platform's limits on
   * screen. This button only says "keep this one".
   */
  async function sendToPublishing() {
    setBusy("send");
    setRefused(null);
    setSent(null);
    try {
      const res = await publishingApi.queue({
        sourceKind: "studio_post",
        sourceId: post.id,
      });
      setSent(res.note);
    } catch (err) {
      setRefused(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function copy() {
    const text = [post.caption ?? "", post.hashtags.join(" ")]
      .filter(Boolean)
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setRefused("This browser would not give the page the clipboard.");
    }
  }

  return (
    <article>
      {/* The picture, on the quiet ground rather than the page's own, so a
          PNG with a white background does not bleed into the page. */}
      {post.image ? (
        <img
          src={`${post.image}?v=${post.ms ?? 0}-${version}`}
          alt={`The image made for: ${post.brief}`}
          className="bg-control max-h-[460px] w-full rounded-2xl object-contain"
        />
      ) : (
        <div className="surface type-small text-muted-foreground flex items-center justify-center gap-2 px-4 py-12">
          <ImageOff className="size-4 shrink-0" strokeWidth={1.6} aria-hidden />
          <span>
            {busy === "image"
              ? "Creating your image…"
              : "No picture on this post."}
          </span>
        </div>
      )}

      <div className="mt-5 grid gap-3">
        <p className="text-[15px] leading-relaxed break-words whitespace-pre-wrap">
          {post.caption ?? (
            <span className="text-muted-foreground">
              The model answered with no caption.
            </span>
          )}
        </p>

        {post.hashtags.length > 0 && (
          <p className="type-body text-muted-foreground break-words">
            {post.hashtags.join(" ")}
          </p>
        )}

        <div className="type-small text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1">
          {post.platform && <SocialPlatformLabel platform={post.platform} className="[&_svg]:size-3.5" />}
          <span>{[post.format, when(post.ts, { nullText: "-" }), post.model].filter(Boolean).join(", ")}</span>
          {post.ms !== null && (
            <span title="Time taken to generate. See your provider for usage and cost.">
              made in {(post.ms / 1000).toFixed(1)}s
            </span>
          )}
          {colours.length > 0 && (
            <InfoHint
              label="Colours of this post"
              text={
                <span className="flex items-center gap-1 py-1">
                  <span className="sr-only">Colours</span>
                  {colours.slice(0, 4).map((hex, i) => (
                    <span key={`${hex}-${i}`} aria-hidden className="size-3 rounded-[4px]" style={{ background: hex }} />
                  ))}
                </span>
              }
            >
              {colours.slice(0, 4).map((hex, i) => (
                <p key={`${hex}-${i}`} className="flex items-center gap-2">
                  <span aria-hidden className="size-4 rounded-[5px]" style={{ background: hex }} />
                  <span className="tabular-nums">{hex}</span>
                </p>
              ))}
              <p className="text-muted-foreground">
                {fromPrompt
                  ? "The colours this was made with."
                  : "The venture's colours as they read now. This post's prompt named none."}
              </p>
            </InfoHint>
          )}
        </div>

        {/* THE SERVER'S OWN SENTENCE, not a status word. It is one string
            covering both halves because that is how the server joins it. */}
        {post.error && (
          <p className="type-small bg-warn-bg text-warn-ink rounded-lg px-3 py-2">{plain(post.error)}</p>
        )}
        {refused && (
          <p role="alert" className="type-small bg-bad-bg text-bad-ink rounded-lg px-3 py-2">{plain(refused)}</p>
        )}
        {sent && (
          <p role="status" className="type-small text-muted-foreground">
            {plain(sent)}{" "}
            <Link to="/social/publishing" className="text-foreground underline underline-offset-2">
              Open the queue
            </Link>
            .
          </p>
        )}

        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Button
            size="sm"
            disabled={busy !== null}
            onClick={() => void sendToPublishing()}
          >
            {busy === "send" ? <Loader2 className="animate-spin" /> : <Send />}
            Send to publishing
          </Button>
          <Button variant="outline" size="sm" onClick={() => void copy()}>
            {copied ? <Check /> : <Copy />}
            {copied ? "Copied" : "Copy caption"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy !== null}
            onClick={() => void regenerate("caption")}
          >
            {busy === "caption" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Regenerate caption
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={busy !== null}
            onClick={() => void regenerate("image")}
          >
            {busy === "image" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Regenerate image
          </Button>
          {/* Two clicks, no dialog. The picture is gone off the disk with the
              row, so it is worth arming — and a modal for one line of text is
              furniture. */}
          <Button
            variant={armed ? "destructive" : "ghost"}
            size="sm"
            disabled={busy !== null}
            onClick={() => (armed ? void remove() : setArmed(true))}
            onBlur={() => setArmed(false)}
            className={cn("sm:ml-auto", !armed && "text-muted-foreground")}
          >
            <Trash2 />
            {armed ? "Delete it and the picture" : "Delete"}
          </Button>
        </div>

        {/* What was SAID to the model rather than what the post says, so it is
            present and folded. */}
        {post.imagePrompt && (
          <Disclosure summary={`The image was asked for like this (${post.imagePrompt.length} characters)`}>
            <p className="type-small text-muted-foreground max-w-[72ch] break-words whitespace-pre-wrap">{post.imagePrompt}</p>
          </Disclosure>
        )}
      </div>
    </article>
  );
}
