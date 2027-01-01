import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { integrations } from "@/lib/api/integrations";
import { cn } from "@/lib/utils";
import { plain } from "@/lib/plain";
import { ago, count } from "./format";
import { EntityLinks } from "./EntityLinks";
import { Note, PanelEmpty, PanelSection, Row, Rows, Tiles } from "./Panel";

/**
 * THE PRODUCTS' OWN NUMBERS, asked of the products themselves.
 *
 * One account is one endpoint that returns JSON; the METRICS setting says
 * which numbers inside that JSON matter, as “label = path.to.the.number”. So
 * this is the one integration whose figures the owner named, which has two
 * consequences the panel is built around:
 *
 *   A PATH THAT MATCHES NOTHING IS AN ERROR WITH A NAME, never a zero. The
 *   server gathers every one of them into `mappingErrors` with the keys the
 *   document actually has, and they are printed at the top rather than left as
 *   a hyphen on a row somebody would read as "quiet today".
 *
 *   NOTHING IS ADDED ACROSS ENDPOINTS. Two products' “renders” share a word
 *   the owner chose and nothing else, so there is no total here and
 *   `summary.combined` is null with that sentence on it.
 *
 * REACHABLE IS THREE-VALUED. Null is an endpoint that has never been
 * collected, which is not the same as one that is refusing.
 */
export function ProductsPanel({ onCollected }: { onCollected?: () => void }) {
  const report = useApi(() => integrations.products(), []);
  const map = useApi(() => integrations.ventureMap(), []);
  const [collecting, setCollecting] = useState(false);

  async function collect() {
    setCollecting(true);
    try {
      await api.collect("product-stats");
      report.reload();
      onCollected?.();
    } finally {
      setCollecting(false);
    }
  }

  if (report.error || !report.data) return null;
  const d = report.data;

  if (!d.endpoints.length)
    return (
      <PanelEmpty>
        No endpoint is connected. Add one above as the URL of something that
        returns JSON, then say which numbers in it matter in Settings.
      </PanelEmpty>
    );

  const s = d.summary;

  return (
    <PanelSection
      title="What it reads"
      meta={`fetched ${ago(s.lastFetchedAt)}`}
      onCollect={() => void collect()}
      collecting={collecting}
    >
      <Tiles
        items={[
          { v: `${s.reachable}/${s.configured}`, k: "endpoints answering" },
          { v: String(s.failing), k: "refusing" },
          { v: String(s.neverCollected), k: "never collected" },
          { v: String(s.metrics), k: s.metrics === 1 ? "metric mapped" : "metrics mapped" },
        ]}
      />

      {!!d.mappingErrors.length && (
        <div className="bg-bad-bg mb-3 rounded-2xl px-4 py-3.5">
          <div className="type-card text-bad-ink mb-1.5">
            {d.mappingErrors.length} mapping
            {d.mappingErrors.length === 1 ? "" : "s"} matched nothing
          </div>
          <div className="flex flex-col gap-1">
            {d.mappingErrors.map((e, i) => (
              <div key={`${e.endpoint}:${e.label}:${i}`} className="type-small">
                <span className="font-medium">{e.endpoint}</span>, <span className="font-mono">{e.path}</span>:{" "}
                {plain(e.why)}
              </div>
            ))}
          </div>
          <p className="type-meta mt-2">
            A path that matches nothing is reported here and never recorded as a
            zero. Fix the mapping in Settings above.
          </p>
        </div>
      )}

      <Rows>
        {d.endpoints.map((e, i) => (
          <Row key={e.accountId} first={i === 0}>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  e.reachable === true
                    ? "bg-ok"
                    : e.reachable === false
                      ? "bg-destructive"
                      : "bg-muted-foreground/50",
                )}
              />
              <span className="type-card">{e.label}</span>
              <span className="text-muted-foreground min-w-0 truncate type-meta">
                {e.url ?? "URL not cached until the first collection"}
              </span>
              {e.status !== null && (
                <Badge variant={e.reachable === false ? "destructive" : "muted"}>
                  {e.status}
                </Badge>
              )}
              <span className="text-muted-foreground ml-auto shrink-0 type-meta tabular-nums">
                {e.ms === null ? "-" : `${e.ms} ms`} · {ago(e.lastFetchedAt)}
              </span>
            </div>

            {e.error && (
              <p className="text-bad-ink mt-1 type-meta">{plain(e.error)}</p>
            )}
            {e.reachable === null && !e.error && (
              <p className="text-muted-foreground mt-1 type-small">
                Never collected. That is not a failure: nothing has asked yet.
              </p>
            )}

            {!!e.metrics.length && (
              <div className="mt-1.5 flex flex-col gap-0.5">
                {e.metrics.map((m) => (
                  <div
                    key={`${m.label}:${m.path}`}
                    className="flex flex-wrap items-baseline gap-2 type-small"
                  >
                    <span className="text-muted-foreground">{m.label}</span>
                    <span className="tabular-nums">
                      {m.value === null ? "-" : count(m.value)}
                    </span>
                    {m.error && (
                      <span className="text-bad-ink type-meta">{plain(m.error)}</span>
                    )}
                    <code className="text-muted-foreground type-meta ml-auto max-w-full truncate font-mono">
                      {m.path}
                      {m.scope === "all endpoints" ? "" : `, ${m.scope} only`}
                    </code>
                  </div>
                ))}
              </div>
            )}

            {!e.metrics.length && !!e.keys?.length && (
              <p className="text-muted-foreground type-meta mt-1.5 wrap-anywhere">
                No metric mapped. The document's own keys: {e.keys.join(", ")}
              </p>
            )}
            {e.truncated && (
              <p className="text-muted-foreground mt-1 type-meta">
                The document was truncated before it was stored, so a path deep
                inside it may not resolve.
              </p>
            )}

            <EntityLinks
              map={map.data}
              plugin="product-stats"
              entity={String(e.accountId)}
              label={e.label}
              onLinked={() => map.reload()}
            />
          </Row>
        ))}
      </Rows>

      <Note>{s.note}</Note>
    </PanelSection>
  );
}
