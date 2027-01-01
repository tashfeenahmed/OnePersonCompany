/**
 * THE TIMELINE READ BACK FROM META — the return leg of Publishing.
 *
 * WHY THIS IS A COMPONENT AND NOT A PAGE. Publishing is the queue: what this
 * box made and where it is going. This is what came back, and the two are
 * joined on the post's own id, so a draft generated here can finally be looked
 * at next to what it did. That is one screen's worth of argument, not two, so
 * the timeline lives here and the Publishing page shows it as its own tab; the
 * old Posts page renders exactly this and nothing else.
 *
 * THE METRIC NAMES ARE META'S AND ARE DRAWN AS SUCH. There is no "reach"
 * column and there will not be one. `post_media_view` counts renders,
 * Instagram's `reach` counts unique accounts, and a shared column head would
 * be this component asserting they are the same figure. So the figures under a
 * post carry the platform's own spelling, and a metric that is absent is not
 * drawn at all rather than drawn as a zero.
 *
 * THE ACCOUNTS STRIP IS ABOVE THE POSTS ON PURPOSE. A Page that failed its
 * last read still shows its old posts, and a list of stale posts with no
 * warning above it is the failure mode this has to avoid. Two dates — last
 * read, last tried — because a failing Page keeps the date it last worked, and
 * one date could not say that.
 *
 * THE VENTURE IS THE CALLER'S. Publishing already carries one in its URL and
 * every one of its tabs is per venture; this takes the id it chose (null being
 * every venture) and turns it into the slug the API filters on. It draws no
 * picker of its own — a page with two of them for one list is a page that can
 * disagree with itself — but it will put whatever control the caller hands it
 * as `lead` at the head of its own toolbar row, so the picker and the collect
 * button stay on one line where a page does have its own.
 */
import { when } from "@/lib/format";
import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { VentureTag } from "@/areas/mailflow/parts";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { useStore } from "@/lib/store";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { SocialPlatformLabel } from "@/components/SocialPlatform";
import { socialfeedApi, type SocialAccount, type SocialPost } from "./api";

const YEAR = { year: true, nullText: "-" } as const;

export function PublishedTimeline({
  ventureId,
  lead,
}: {
  /** The venture whose timeline to read, or null for every venture. */
  ventureId: string | null;
  /** A control to sit at the head of the toolbar row — a venture picker, for a
   *  caller that has its own. */
  lead?: ReactNode;
}) {
  const { state } = useStore();
  const ventures = state.ventures;
  /* THE API FILTERS BY SLUG, the caller speaks in ids. A slug survives being
     read out loud, which is why the URL carries one; an id is what every other
     component here passes around. */
  const slug = ventures.find((v) => v.id === ventureId)?.slug;
  const doc = useApi(() => socialfeedApi.posts({ venture: slug, limit: 100 }), [slug]);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  async function collect() {
    setBusy(true);
    setSaid(null);
    try {
      const res = await socialfeedApi.collect();
      setSaid(
        res.ok
          ? `${res.posts} posts from ${res.pages} page${res.pages === 1 ? "" : "s"}${res.problems.length ? `, ${res.problems.length} refused` : ""}`
          : (res.error ?? "nothing was read"),
      );
      doc.reload();
    } catch (err) {
      setSaid(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const d = doc.data;
  /* THE STRIP IS ABOUT THE VENTURE IN VIEW. The server filters the POSTS by
     venture and sends EVERY account it has ever read, which was invisible while
     this defaulted to every venture and is not here: Publishing opens on one
     business, and three other businesses' Pages standing above that business's
     empty list would be the screen answering a question nobody asked. Filtered
     on this side, where the choice was made — the server's document is right,
     it just answers a wider question than this tab is asking. */
  const accounts = useMemo(
    () => (ventureId ? (d?.accounts ?? []).filter((a) => a.ventureId === ventureId) : (d?.accounts ?? [])),
    [d, ventureId],
  );
  const problems = useMemo(() => accounts.filter((a) => a.error || a.insightsError), [accounts]);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {lead}
        <Button variant="outline" size="sm" disabled={busy} onClick={() => void collect()}>
          {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Read the timelines
        </Button>
        <span className="type-small text-muted-foreground">
          {d?.lastReadAt ? `Last read ${when(d.lastReadAt, YEAR)}` : "Not read since this server started"}
        </span>
        {said && <span role="status" className="type-small">{plain(said)}</span>}
      </div>

      {doc.error && (
        <p role="alert" className="type-small bg-bad-bg text-bad-ink mb-4 rounded-lg px-3 py-2">
          The posts API did not answer. {plain(doc.error)}
        </p>
      )}
      {!d && !doc.error && <p role="status" className="type-body text-muted-foreground">Reading…</p>}

      {d && (
        <>
          {/* ------------------------------------------- the accounts */}
          <Panel>
            <PanelHeader
              className="mb-1.5"
              title="Where these were read from"
              info={(accounts.length > 0 || !ventureId) && (
                /* THE COVERAGE LINE IS ABOUT "THESE PAGES", so it is drawn
                   only when there are some. NULL IS NOT ZERO: before anything
                   has been read this knows nothing about Instagram, and saying
                   "none is linked" then would be a claim about Meta made out
                   of an empty table. */
                <p>
                  {d.coverage.instagramLinked === null
                    ? "Nothing has been read yet, so whether any Instagram business account is linked is not known."
                    : d.coverage.instagramLinked === 0
                      ? "No Instagram business account is linked to any of these Pages, so there is no Instagram media here. That is “not linked”, not “no posts”."
                      : `${d.coverage.instagramLinked} Instagram account${d.coverage.instagramLinked === 1 ? "" : "s"} linked.`}{" "}
                  {plain(d.coverage.note)}
                </p>
              )}
            />
            {accounts.length === 0 ? (
              <p className="type-small text-muted-foreground">
                {ventureId
                  ? "No Page is mapped to this venture, so nothing has been read for it. "
                  : "No Page has been read yet. "}
                A Page is only read once it is mapped to a venture under{" "}
                <Link to="/social/studio/publishing?tab=destinations" className="text-foreground underline underline-offset-2">
                  Publishing, Destinations
                </Link>
                . A Meta token can administer Pages belonging to businesses this box has never heard of.
              </p>
            ) : (
              <ul>
                {accounts.map((a) => (
                  <AccountLine key={`${a.platform}:${a.pageId}`} account={a} />
                ))}
              </ul>
            )}
            {problems.length > 0 && (
              <p className="type-small text-muted-foreground mt-2">
                {problems.length} account{problems.length === 1 ? "" : "s"} reported a problem. Meta's own words are on
                each row above. (#210) wants a Page token, (#100) means the metric no longer exists and (#190) means the
                wrong kind of token; they are three different fixes.
              </p>
            )}
          </Panel>

          {/* ---------------------------------------------- the posts */}
          <SectionHeading
            className="mt-7 mb-1"
            info={<>
              <p>{plain(d.metrics.note)}</p>
              <p className="break-words">
                Still valid on this Graph version: <code>{d.metrics.facebook.join(", ")}</code>. Retired by Meta on 15
                November 2025 and now a hard error rather than a null:{" "}
                <code>{d.metrics.retired.join(", ")}</code>.
              </p>
              <p>{plain(d.note)}</p>
            </>}
          >
            {`${d.posts.length} post${d.posts.length === 1 ? "" : "s"}`}
          </SectionHeading>
          {d.posts.length === 0 ? (
            <p className="type-body text-muted-foreground">
              Nothing has been read yet. Press “Read the timelines”.
            </p>
          ) : (
            <div>
              {d.posts.map((p) => (
                <PostCard key={`${p.platform}:${p.id}`} post={p} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function AccountLine({ account: a }: { account: SocialAccount }) {
  const bad = Boolean(a.error);
  return (
    <li className="type-small py-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <span
          role="img"
          aria-label={bad ? "The last read failed" : a.lastOkAt ? "Read" : "Never read"}
          className={cn("size-2 shrink-0 rounded-full", bad ? "bg-destructive" : a.lastOkAt ? "bg-ok" : "bg-warn")}
        />
        <span className="min-w-0 truncate font-medium">{a.pageName ?? a.pageId}</span>
        <SocialPlatformLabel platform={a.platform} className="text-muted-foreground gap-1.5 [&_svg]:size-3.5" />
        {a.ventureName && <VentureTag ventureId={a.ventureId} name={a.ventureName} />}
        {/* TWO DATES, because a failing Page keeps the date it last worked and
            one date could not say that. */}
        <span className="type-meta text-muted-foreground tabular-nums sm:ml-auto">
          {a.posts === null ? "no posts read" : `${a.posts} posts`}, read {when(a.lastOkAt, { year: true, nullText: "never" })}
          {a.lastTriedAt && a.lastTriedAt !== a.lastOkAt ? `, tried ${when(a.lastTriedAt, YEAR)}` : ""}
        </span>
      </div>
      {a.error && <p className="text-bad-ink mt-0.5 pl-5">{plain(a.error)}</p>}
      {a.insightsError && <p className="text-warn-ink mt-0.5 pl-5">{plain(a.insightsError)}</p>}
    </li>
  );
}

function PostCard({ post: p }: { post: SocialPost }) {
  const metrics = Object.entries(p.metrics);
  const [broken, setBroken] = useState(false);
  return (
    <article className="flex gap-4 py-4">
      {p.imageUrl && (
        /* The platform's own render. It is not proxied: these are public CDN
           URLs on a post that is already public, and they do expire. */
        broken
          ? <span className="bg-control type-meta text-muted-foreground grid size-20 shrink-0 place-items-center rounded-xl text-center max-sm:size-14">picture gone</span>
          : <img src={p.imageUrl} alt="" loading="lazy" onError={() => setBroken(true)} className="bg-control size-20 shrink-0 rounded-xl object-cover max-sm:size-14" />
      )}
      <div className="min-w-0 flex-1">
        <p className="type-meta text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <SocialPlatformLabel platform={p.platform} className="gap-1.5 [&_svg]:size-3.5" />
          {p.pageName && <span>{p.pageName}</span>}
          {p.mediaType && <span>{p.mediaType}</span>}
          <span className="tabular-nums">{when(p.createdTime, YEAR)}</span>
          {p.fromDraft && (
            <Link to="/social/studio/publishing?tab=queue" title={`Made here, as draft ${p.fromDraft.id}`} className="text-ok-ink underline underline-offset-2">
              from draft {p.fromDraft.id}
            </Link>
          )}
          {p.permalink && (
            <a href={p.permalink} target="_blank" rel="noreferrer" className="hover:text-foreground inline-flex items-center gap-1 underline underline-offset-2">
              open <ExternalLink className="size-3" strokeWidth={1.8} aria-hidden />
            </a>
          )}
        </p>
        <p className="type-body mt-1 max-w-[76ch] break-words whitespace-pre-wrap">{p.text ?? <span className="text-muted-foreground">No text.</span>}</p>
        {metrics.length === 0 ? (
          <p className="type-small text-muted-foreground mt-1.5">
            No metric came back for this post. That is a Page permission, not zero engagement.
          </p>
        ) : (
          /* THE PLATFORM'S OWN NAME, in a monospace face so it reads as a
             field name rather than as a label somebody wrote. */
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
            {metrics.map(([name, value]) => (
              <div key={name} className="flex items-baseline gap-1.5">
                <dt className="type-meta text-muted-foreground font-mono">{name}</dt>
                <dd className="type-small font-medium tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        )}
        {p.note && <p className="type-small text-muted-foreground mt-1">{plain(p.note)}</p>}
      </div>
    </article>
  );
}
