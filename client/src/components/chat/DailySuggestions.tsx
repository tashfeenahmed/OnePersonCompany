import { useEffect } from "react";
import { Activity, Bot, ClipboardList, Lightbulb, LayoutGrid, NotebookPen, TriangleAlert } from "lucide-react";
import { Link } from "react-router-dom";
import { useApi } from "@/hooks/useApi";
import { call } from "@/lib/api";
import { plain } from "@/lib/plain";
import type { HomeSuggestion, HomeSuggestions } from "../../../../shared/homeSuggestions";

const icons = { alert: TriangleAlert, board: ClipboardList, report: Bot, activity: Activity, venture: Lightbulb, journal: NotebookPen, workspace: LayoutGrid };

export function DailySuggestions({ ventureId, onChoose }: { ventureId: string | null; onChoose: (suggestion: HomeSuggestion) => void }) {
  const suggestions = useApi(() => {
    const query = new URLSearchParams({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    if (ventureId) query.set("venture", ventureId);
    return call<HomeSuggestions>(`/home/suggestions?${query}`);
  }, [ventureId]);
  const { reload } = suggestions;

  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") reload(); };
    // Covers midnight in the workspace's zone and work finished in another tab.
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("opc:data-changed", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("opc:data-changed", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [reload]);

  if (suggestions.error) return <p className="text-muted-foreground text-sm" role="status">
    Today’s suggestions couldn’t load. <button className="underline underline-offset-2" onClick={suggestions.reload}>Try again</button>
  </p>;

  return <div className="grid gap-2 sm:grid-cols-2" aria-label="Daily suggestions" aria-busy={!suggestions.data}>
    {!suggestions.data ? Array.from({ length: 6 }, (_, i) => <div key={i} className="surface h-[76px] animate-pulse motion-reduce:animate-none" aria-hidden="true" />) : suggestions.data.suggestions.map(s => {
      const Icon = icons[s.kind], title = plain(s.title), reason = plain(s.reason);
      return <div key={s.id} className="surface hover:bg-card-hover relative flex min-w-0 items-start gap-3 px-4 py-3 transition-colors">
        <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" strokeWidth={1.7} aria-hidden="true" />
        <div className="min-w-0">
          {/* The whole tile is the button; the source stays a link of its own. */}
          <button type="button" onClick={() => onChoose(s)} title={title} className="type-card focus-visible:after:ring-ring block text-left outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"><span className="line-clamp-2">{title}</span></button>
          <p className="type-meta text-muted-foreground mt-1 line-clamp-2" title={reason}>
            <Link to={s.source.href} className="hover:text-foreground relative z-10 underline-offset-2 hover:underline">{s.source.label}</Link>
            {s.ventureName && <> · {s.ventureName}</>}{reason && <> · {reason}</>}
          </p>
        </div>
      </div>;
    })}
  </div>;
}
