import { useState } from "react";
import { ArrowUpRight, MessageCircle, ThumbsUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ThreadCard } from "@/data/widgets";

/**
 * CONVERSATIONS AS CARDS, one thread per card: where and when, the title,
 * the post's own words, and what it has drawn. Set at reading size rather than
 * a feed's, because these are the rows somebody reads to decide whether to
 * reply.
 */
const when = (iso: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  const rel = days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  return `${rel} · ${d.toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
};

function Card({ t }: { t: ThreadCard }) {
  const [open, setOpen] = useState(false);
  const long = (t.body?.length ?? 0) > 360;
  return (
    <article className="flex min-w-0 flex-col gap-1.5">
      <div className="type-small text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant="muted">{t.source === "Reddit" ? "Reddit" : "Hacker News"}</Badge>
        <span className="text-foreground font-medium">{t.where}</span>
        {when(t.createdAt) && <span>{when(t.createdAt)}</span>}
        {t.unanswered && <Badge variant="warn" className="ml-auto">No replies yet</Badge>}
      </div>
      <h3 className="type-section [overflow-wrap:anywhere]">{t.title}</h3>
      {t.body ? (
        <p className={cn("type-body whitespace-pre-line [overflow-wrap:anywhere]", !open && long && "line-clamp-6")}>
          {t.body}
        </p>
      ) : (
        <p className="type-body text-muted-foreground">A link post. The conversation is in the replies.</p>
      )}
      {long && (
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="-ml-2 self-start">
          {open ? "Show less" : "Read more"}
        </Button>
      )}
      <div className="type-small text-muted-foreground mt-auto flex items-center justify-between gap-3 pt-0.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {t.points !== null && (
            <span className="inline-flex items-center gap-1" title="Points"><ThumbsUp className="size-3.5" strokeWidth={1.7} />{t.points}</span>
          )}
          {t.comments !== null && (
            <span className="inline-flex items-center gap-1" title="Comments"><MessageCircle className="size-3.5" strokeWidth={1.7} />{t.comments}</span>
          )}
          <span>“{t.term}”</span>
        </div>
        <Button asChild size="sm" variant="outline" className="shrink-0">
          <a href={t.url} target="_blank" rel="noreferrer" aria-label={`Open thread: ${t.title}`}>Open <ArrowUpRight strokeWidth={1.8} /></a>
        </Button>
      </div>
    </article>
  );
}

export function ThreadCards({ threads, caption }: { threads: ThreadCard[]; caption?: string }) {
  if (!threads.length) return <p className="type-small text-muted-foreground mt-1">Nothing here right now.</p>;
  return (
    <div className="mt-1">
      <div className="grid gap-x-10 gap-y-8 [grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr))]">
        {threads.map((t) => <Card key={`${t.source}:${t.url}`} t={t} />)}
      </div>
      {caption && <p className="type-meta text-muted-foreground mt-4">{caption}</p>}
    </div>
  );
}
