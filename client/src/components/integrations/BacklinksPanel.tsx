import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { integrations } from "@/lib/api/integrations";
import { InfoHint } from "@/components/InfoHint";
import { Panel } from "@/components/Panel";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { ago, count } from "./format";
import { EntityLinks } from "./EntityLinks";
import { Note, PanelEmpty, PanelSection, Suggest, Tiles } from "./Panel";

/**
 * WHO LINKS HERE — ACCORDING TO WHOM.
 *
 * THREE SOURCES, THREE ROWS, AND NEVER A TOTAL. Common Crawl, Bing Webmaster
 * and a verification crawler that goes and looks. They overlap, they disagree
 * by design, and adding two of them counts a host twice — so every figure on
 * this panel is drawn on the row of the source that said it, with that
 * source's confidence beside it, and `referringDomains.combined` prints as the
 * server's refusal rather than a sum.
 *
 * `ok: false` IS A SOURCE THAT REFUSED. `ok: null` is one that was never asked
 * — no Bing account connected, no index resolved. And a 0 with `ok: true` is a
 * real measurement of nothing, which this panel draws as 0 and not as a gap.
 * Those three states are the whole reason the row is a row and not a number.
 *
 * HOST IN-DEGREE IS NOT MEASURED and nothing here is a proxy for it. Common
 * Crawl's hyperlink graph is the only free source and it has no query
 * endpoint; what it contributes is crawl presence — pages of the domain its
 * index captured — which is a different thing wearing a similar word.
 */
export function BacklinksPanel({ onCollected }: { onCollected?: () => void }) {
  const report = useApi(() => integrations.backlinks(), []);
  const map = useApi(() => integrations.ventureMap(), []);
  const config = useApi(() => api.pluginConfig("backlinks"), []);
  const [collecting, setCollecting] = useState(false);
  const [suggested, setSuggested] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function collect() {
    setCollecting(true);
    try {
      await api.collect("backlinks");
      report.reload();
      onCollected?.();
    } finally {
      setCollecting(false);
    }
  }

  async function suggest() {
    setBusy(true);
    setProblem(null);
    try {
      const ventures = await api.ventures.list();
      const known = new Set((report.data?.hosts ?? []).map((h) => h.host.toLowerCase()));
      setSuggested(
        ventures.ventures
          .map((v) => v.host?.toLowerCase())
          .filter((h): h is string => !!h && !known.has(h))
          .filter((h, i, all) => all.indexOf(h) === i)
          .sort(),
      );
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function addSuggested() {
    if (!suggested?.length) return;
    setBusy(true);
    setProblem(null);
    try {
      const current = (config.data?.config.hosts ?? "").trim();
      await api.savePluginConfig("backlinks", {
        hosts: [current, ...suggested].filter(Boolean).join("\n"),
      });
      setSuggested(null);
      config.reload();
      report.reload();
      onCollected?.();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (report.error || !report.data) return null;
  const d = report.data;

  if (!d.hosts.length)
    return (
      <PanelEmpty>
        No sites are set, so nothing is being asked about. Add them in Settings
        above. Every source here is free and needs no key, so a list is the whole
        configuration.
      </PanelEmpty>
    );

  return (
    <PanelSection
      title="What it reads"
      meta={`${d.summary.collected} of ${d.summary.configured} collected · ${ago(d.summary.seenAt)}`}
      onCollect={() => void collect()}
      collecting={collecting}
    >
      <Tiles
        items={[
          { v: String(d.summary.configured), k: d.summary.configured === 1 ? "site watched" : "sites watched" },
          { v: String(Object.keys(d.sourceLabels).length), k: "sources, never summed" },
          { v: `${d.summary.everyHours}h`, k: "between collections, per host" },
          { v: String(d.summary.pending.length), k: "waiting for a first collection" },
        ]}
      />

      <div className="flex flex-col gap-3">
        {d.hosts.map((h) => (
          <Panel as="div" key={h.host}>
            <div className="flex flex-wrap items-baseline gap-2">
              <h3 className="type-card">{h.host}</h3>
              <InfoHint label={`About the figures for ${h.host}`} className="-ml-1.5 self-center">
                <p className="first-letter:uppercase">{plain(h.referringDomains.note)}</p>
              </InfoHint>
              {!h.collected && (
                <Badge variant="muted">Not collected yet</Badge>
              )}
              <span className="text-muted-foreground ml-auto type-meta">
                {h.links.length} link{h.links.length === 1 ? "" : "s"} held ·{" "}
                {ago(h.seenAt)}
              </span>
            </div>

            <div className="mt-3 flex flex-col gap-4">
              {h.sources.map((src) => (
                <div key={src.source}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "size-1.5 shrink-0 rounded-full",
                        src.ok === true
                          ? "bg-ok"
                          : src.ok === false
                            ? "bg-destructive"
                            : "bg-muted-foreground/50",
                      )}
                      role="img"
                      aria-label={
                        src.ok === true
                          ? "answered"
                          : src.ok === false
                            ? "refused"
                            : "never asked"
                      }
                    />
                    <span className="type-small font-medium">{src.label}</span>
                    <span className="type-meta text-muted-foreground">confidence {src.confidence}</span>
                    <span className="text-muted-foreground ml-auto type-meta">
                      {src.ok === null ? "never asked" : ago(src.seenAt)}
                    </span>
                  </div>
                  <div className="text-muted-foreground mt-1 flex flex-wrap gap-x-4 gap-y-0.5 type-small tabular-nums">
                    <span>referring domains {count(src.referringDomains)}</span>
                    <span>inbound links {count(src.backlinks)}</span>
                    <span>linked pages {count(src.linkedPages)}</span>
                    <span>crawl presence {count(src.crawlPages)}</span>
                    {src.verified && (
                      <span>
                        verified {src.verified.checked} checked ·{" "}
                        {count(src.verified.live)} live · {count(src.verified.followed)}{" "}
                        followed
                      </span>
                    )}
                  </div>
                  {(src.note || src.error) && (
                    <p
                      className={cn(
                        "mt-1 type-meta",
                        src.error ? "text-bad-ink" : "text-muted-foreground",
                      )}
                    >
                      {plain(src.error ?? src.note ?? "")}
                    </p>
                  )}
                </div>
              ))}
            </div>

            <EntityLinks
              map={map.data}
              plugin="backlinks"
              entity={h.host}
              label={h.host}
              onLinked={() => map.reload()}
            />
          </Panel>
        ))}
      </div>

      <Suggest
        items={suggested}
        onSuggest={() => void suggest()}
        onAdd={() => void addSuggested()}
        busy={busy}
        noun="site"
        nothing="Every venture with a website is already on the list."
        problem={problem}
      />

      {d.notes.map((n) => (
        <Note key={n}>{n}</Note>
      ))}
    </PanelSection>
  );
}
