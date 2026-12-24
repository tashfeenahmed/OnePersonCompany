import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { integrations } from "@/lib/api/integrations";
import { ago, count } from "./format";
import { EntityLinks } from "./EntityLinks";
import { Note, PanelEmpty, PanelSection, Tiles } from "./Panel";

/**
 * WHAT IS OPEN IN GLITCHTIP, PER PROJECT. A project that has never sent an
 * event says that, because its nought is not good news.
 */
export function GlitchTipPanel({ onCollected }: { onCollected?: () => void }) {
  const report = useApi(() => integrations.errors(), []);
  const map = useApi(() => integrations.ventureMap(), []);
  const [collecting, setCollecting] = useState(false);
  /* A large organisation outlasts one request, and the server says so. */
  const [progress, setProgress] = useState<string | null>(null);

  async function collect() {
    setCollecting(true);
    try {
      const { collected } = await api.collect("glitchtip");
      setProgress(collected?.note?.startsWith("Still") ? collected.note : null);
      report.reload();
      onCollected?.();
    } finally {
      setCollecting(false);
    }
  }

  if (report.error || !report.data) return null;
  const { summary: s, projects } = report.data;
  if (!projects.length)
    return <PanelEmpty>Connected, but no project has been read yet. The first collection may still be running.</PanelEmpty>;
  const sorted = [...projects].sort(
    (a, b) => Number(b.reporting) - Number(a.reporting) || (b.open ?? 0) - (a.open ?? 0) || a.name.localeCompare(b.name),
  );

  return (
    <PanelSection
      title="What it reads"
      meta={`${s.reporting} of ${s.projects} projects reporting`}
      onCollect={() => void collect()}
      collecting={collecting}
    >
      {progress && <p className="text-muted-foreground mb-3 text-[13px]">{progress}</p>}
      <Tiles
        items={[
          { v: `${count(s.open)}${s.openCapped ? "+" : ""}`, k: "open errors" },
          { v: count(s.newLastDay), k: "new in 24 hours" },
          { v: count(s.newLastWeek), k: "new in 7 days" },
          { v: count(s.eventsWeek), k: "times seen in 7 days" },
        ]}
      />
      <div className="flex flex-col gap-1.5">
        {sorted.map((p) => (
          <div key={`${p.accountId}:${p.entity}`} className="bg-card rounded-[14px] px-3.5 py-2.5">
            <div className="flex flex-wrap items-baseline gap-2">
              <a href={p.link} target="_blank" rel="noreferrer noopener" className="text-[14px] font-medium underline-offset-2 hover:underline">
                {p.name}
              </a>
              {p.platform && <span className="text-muted-foreground text-[12.5px]">{p.platform}</span>}
              <span className="text-muted-foreground ml-auto text-[12.5px]">read {ago(p.seenAt)}</span>
            </div>
            {p.reporting ? (
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px] tabular-nums">
                <span>{count(p.open)}{p.openCapped ? "+" : ""} open</span>
                <span>{count(p.newLastWeek)} new in 7 days</span>
                <span className="text-muted-foreground">
                  {p.eventsWeek === null ? "errors per day not measured yet" : `seen ${count(p.eventsWeek)} times in 7 days`}
                </span>
              </div>
            ) : (
              <p className="text-muted-foreground mt-1 text-[13px]">No event has ever arrived, so nothing is known about its errors.</p>
            )}
            {p.error && <p className="text-destructive mt-1 text-[12.5px]">{p.error}</p>}
            <EntityLinks map={map.data} plugin="glitchtip" entity={p.entity} label={p.name} onLinked={() => map.reload()} />
          </div>
        ))}
      </div>
      <Note>New means first seen in that time and still open. Nothing here can resolve or change an issue.</Note>
    </PanelSection>
  );
}
