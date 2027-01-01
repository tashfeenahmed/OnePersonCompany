import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { integrations } from "@/lib/api/integrations";
import { plain } from "@/lib/plain";
import { ago, count } from "./format";
import { EntityLinks } from "./EntityLinks";
import { Note, PanelEmpty, PanelSection, Row, Rows, Tiles } from "./Panel";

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
      {progress && <p className="text-muted-foreground mb-3 type-small">{plain(progress)}</p>}
      <Tiles
        items={[
          { v: `${count(s.open)}${s.openCapped ? "+" : ""}`, k: "open errors" },
          { v: count(s.newLastDay), k: "new in 24 hours" },
          { v: count(s.newLastWeek), k: "new in 7 days" },
          { v: count(s.eventsWeek), k: "times seen in 7 days" },
        ]}
      />
      <Rows>
        {sorted.map((p) => (
          <Row key={`${p.accountId}:${p.entity}`}>
            <div className="flex flex-wrap items-baseline gap-2">
              <a href={p.link} target="_blank" rel="noreferrer noopener" className="type-card underline-offset-2 hover:underline">
                {p.name}
              </a>
              {p.platform && <span className="text-muted-foreground type-meta">{p.platform}</span>}
              <span className="text-muted-foreground ml-auto type-meta">read {ago(p.seenAt)}</span>
            </div>
            {p.reporting ? (
              <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 type-small tabular-nums">
                <span>{count(p.open)}{p.openCapped ? "+" : ""} open</span>
                <span>{count(p.newLastWeek)} new in 7 days</span>
                <span className="text-muted-foreground">
                  {p.eventsWeek === null ? "errors per day not measured yet" : `seen ${count(p.eventsWeek)} times in 7 days`}
                </span>
              </div>
            ) : (
              <p className="text-muted-foreground mt-1 type-small">No event has ever arrived, so nothing is known about its errors.</p>
            )}
            {p.error && <p className="text-bad-ink mt-1 type-meta">{plain(p.error)}</p>}
            <EntityLinks map={map.data} plugin="glitchtip" entity={p.entity} label={p.name} onLinked={() => map.reload()} />
          </Row>
        ))}
      </Rows>
      <Note>New means first seen in that time and still open. Nothing here can resolve or change an issue.</Note>
    </PanelSection>
  );
}
