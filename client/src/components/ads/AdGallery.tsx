import { useState } from "react";
import { ImageOff } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { AdCard } from "@/data/widgets";

/**
 * THE ADVERTISEMENTS THEMSELVES, as people saw them — the picture first, the
 * words under it, and four numbers. The owner's favourite part of the Ads
 * board, so it gets the room: big images in a grid rather than a feed row.
 *
 * A PICTURE THAT FAILS KEEPS ITS BOX. Meta's image URLs are signed and expire
 * within days; a card that collapsed when one did would reflow the grid and
 * read as "this ad had no picture".
 */
function Picture({ src, alt }: { src: string | null; alt: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className="bg-control relative aspect-[1.91/1] w-full overflow-hidden rounded-xl">
      {src && !broken ? (
        <img src={src} alt={alt} loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <div className="text-muted-foreground absolute inset-0 flex flex-col items-center justify-center gap-1 type-meta">
          <ImageOff className="size-5" strokeWidth={1.5} />
          {src ? "Image link expired" : "No image"}
        </div>
      )}
    </div>
  );
}

const STATUS_TONE: Record<string, "ok" | "warn" | "muted"> = { active: "ok", "not running": "warn" };

export function AdGallery({ ads, caption }: { ads: AdCard[]; caption?: string }) {
  if (!ads.length) return <p className="type-small text-muted-foreground mt-1">No advertisements yet.</p>;
  return (
    <div className="mt-1">
      <div className="grid gap-x-6 gap-y-8 [grid-template-columns:repeat(auto-fill,minmax(min(100%,250px),1fr))]">
        {ads.map((a) => (
          <article key={a.id} className="flex min-w-0 flex-col">
            <Picture src={a.image} alt={a.title ?? a.name} />
            <div className="flex flex-1 flex-col gap-1.5 pt-3">
              <div className="flex items-center gap-2">
                <Badge variant={STATUS_TONE[a.status] ?? "muted"}>{a.status.slice(0, 1).toUpperCase() + a.status.slice(1)}</Badge>
                {a.cta && <span className="type-meta text-muted-foreground truncate">{a.cta}</span>}
              </div>
              <h3 className="type-card line-clamp-2">{a.title ?? a.name}</h3>
              {a.body && <p className="type-small text-muted-foreground line-clamp-3">{a.body}</p>}
              {a.stats.length > 0 ? (
                <div className="mt-auto grid grid-cols-4 gap-2 pt-1.5">
                  {a.stats.map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <div className="type-card truncate tabular-nums">{value}</div>
                      <div className="type-meta text-muted-foreground">{label}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="type-small text-muted-foreground mt-auto pt-1.5">Never delivered</div>
              )}
            </div>
          </article>
        ))}
      </div>
      {caption && <p className="type-meta text-muted-foreground mt-3">{caption}</p>}
    </div>
  );
}
