import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { integrations } from "@/lib/api/integrations";
import { plain } from "@/lib/plain";
import { ago, count, duration, pct } from "./format";
import { EntityLinks } from "./EntityLinks";
import { Note, PanelEmpty, PanelSection, Row, Rows, Tiles } from "./Panel";

/**
 * WHAT OPENPANEL COUNTED, PER PROJECT.
 *
 * The tiles add the web projects and nothing else: an app's screens are not a
 * website's pages. Every project is listed with what kind it is, and one that
 * has not measured anything says so.
 */
const KINDS = [
  { kind: "web", title: "Websites" },
  { kind: "app", title: "Apps" },
  { kind: "server", title: "Servers" },
  { kind: null, title: "Kind not said" },
] as const;

export function OpenPanelPanel({ onCollected }: { onCollected?: () => void }) {
  const report = useApi(() => integrations.openpanel(), []);
  const map = useApi(() => integrations.ventureMap(), []);
  const [collecting, setCollecting] = useState(false);
  /* A large organisation outlasts one request, and the server says so. */
  const [progress, setProgress] = useState<string | null>(null);

  async function collect() {
    setCollecting(true);
    try {
      const { collected } = await api.collect("openpanel");
      setProgress(collected?.note?.startsWith("Still") ? collected.note : null);
      report.reload();
      onCollected?.();
    } finally {
      setCollecting(false);
    }
  }

  if (report.error || !report.data) return null;
  const d = report.data;
  if (!d.projects.length)
    return <PanelEmpty>Connected, but no project has been read yet. The first collection may still be running.</PanelEmpty>;
  const w = d.portfolio.window;

  return (
    <PanelSection
      title="What it reads"
      meta={`${d.summary.projects} projects${d.summary.failing ? `, ${d.summary.failing} with a problem` : ""}`}
      onCollect={() => void collect()}
      collecting={collecting}
    >
      {progress && <p className="text-muted-foreground mb-3 type-small">{plain(progress)}</p>}
      <Tiles
        items={[
          { v: count(w.pageviews), k: `website page views, ${w.days} days` },
          { v: count(w.visits), k: "website sessions" },
          { v: pct(w.bounceRate === null ? null : w.bounceRate / 100), k: "bounce rate" },
        ]}
      />
      {KINDS.map(({ kind, title }) => {
        const rows = d.projects.filter((p) => p.kind === kind);
        if (!rows.length) return null;
        return (
          <div key={title} className="mt-5">
            <h3 className="type-card mb-2">{title}</h3>
            <Rows>
              {rows.map((p) => (
                <Row key={`${p.accountId}:${p.entity}`}>
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="type-card">{p.name}</span>
                    {p.domain && <span className="text-muted-foreground type-meta">{p.domain}</span>}
                    <span className="text-muted-foreground ml-auto type-meta">
                      {p.account}, read {ago(p.window?.seenAt ?? p.seenAt)}
                    </span>
                  </div>
                  {p.window ? (
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 type-small tabular-nums">
                      <span>{count(p.window.visitors)} visitors</span>
                      <span>{count(p.window.visits)} sessions</span>
                      {p.window.pageviews !== null && <span>{count(p.window.pageviews)} {p.kind === "app" ? "screens" : "views"}</span>}
                      <span className="text-muted-foreground">
                        {p.window.bounceRate !== null && `${pct(p.window.bounceRate / 100)} bounce, `}{duration(p.window.avgVisitSeconds)} average visit
                      </span>
                    </div>
                  ) : (
                    !p.missing && <p className="text-muted-foreground mt-1 type-small">Not measured yet: no visit has been read for this project.</p>
                  )}
                  {p.missing && <p className="text-muted-foreground mt-1 type-small">{plain(p.missing)}</p>}
                  {p.error && <p className="text-bad-ink mt-1 type-meta">{plain(p.error)}</p>}
                  <EntityLinks map={map.data} plugin="openpanel" entity={p.entity} label={p.name} onLinked={() => map.reload()} />
                </Row>
              ))}
            </Rows>
          </div>
        );
      })}
      <Note>{d.notes.visitors} {d.notes.kinds}</Note>
      <Note>{d.notes.window}</Note>
    </PanelSection>
  );
}
