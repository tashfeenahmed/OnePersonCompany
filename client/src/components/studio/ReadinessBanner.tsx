import { Link } from "react-router-dom";
import { CircleSlash } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { StudioReadiness } from "@/lib/api/studio";
import { plain } from "@/lib/plain";

/** Caption and image connections are independent. Says only what is missing. */
export function ReadinessBanner({ readiness }: { readiness: StudioReadiness }) {
  const rows: {
    key: string;
    ready: boolean;
    title: string;
    note: string;
    fix: { to: string; label: string };
  }[] = [
    {
      key: "caption",
      ready: readiness.caption.ready,
      title: "No model provider is live",
      note: readiness.caption.note,
      fix: { to: "/settings", label: "Choose a provider" },
    },
    {
      key: "image",
      ready: readiness.image.ready,
      title: `${readiness.image.label ?? readiness.image.model} needs setup`,
      note: readiness.image.note,
      fix: { to: `/integrations/${readiness.image.provider ?? "openrouter"}`, label: "Connect" },
    },
  ];

  const missing = rows.filter((row) => !row.ready);
  if (!missing.length) return null;

  return (
    <div className="bg-warn-bg grid gap-3 rounded-xl px-3.5 py-3">
      {missing.map((r) => (
        <div key={r.key} className="flex items-start gap-2.5">
          <CircleSlash className="text-warn-ink mt-0.5 size-4 shrink-0" strokeWidth={1.7} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="type-card">{r.title}</p>
            <p className="type-small text-muted-foreground">{plain(r.note)}</p>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <Link to={r.fix.to}>{r.fix.label}</Link>
          </Button>
        </div>
      ))}
    </div>
  );
}
