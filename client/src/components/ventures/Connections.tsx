import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BrandTile } from "@/components/BrandTile";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { Choice, PageBody, Problem, Quiet, StateDot } from "@/components/ventures/PageBody";
import { byPluginName, pluginLook } from "@/components/ventures/pluginLook";
import { useApi } from "@/hooks/useApi";
import { ventureApi, type VentureLinks } from "@/lib/api/ventures";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";

/**
 * WHAT THIS BUSINESS OWNS, ACROSS TWENTY-SEVEN INTEGRATIONS.
 *
 * A Cloudflare zone, a Search Console property and a Resend sending domain are
 * three views of one thing the owner runs, and until this table existed
 * nothing on the box said so. Every figure on every other page could be shown;
 * none of them could be captioned with a business's name.
 *
 * A SUGGESTION IS EVIDENCE AND A LINK IS A DECISION, and the two halves of
 * this screen are drawn differently on purpose. `acme.ie` and `acme.so` can be
 * two separate businesses: a box that filed one under the other because the hostnames
 * rhymed would be wrong in a way nobody notices until a revenue figure carries
 * the wrong name. So a suggestion always shows the SENTENCE that produced it —
 * the server's own `why`, quoted rather than summarised — and nothing is
 * written until somebody presses something.
 *
 * "ACCEPT ALL" IS ONE PRESS FOR A LIST, and the links it makes are recorded as
 * `auto` for that reason. Accepting one row by hand records `owner`, which is
 * the stronger statement — somebody looked at this one thing and said yes — and
 * re-linking promotes an auto row to it. Nothing ever demotes.
 *
 * THE SUGGESTION LIST IS FILTERED AGAINST THE LINKS HERE, because the route
 * currently offers rows that are already linked. Accepting one is harmless —
 * the insert does nothing — but a list that proposes what is already on the
 * screen above it reads as an app that has not looked at its own state.
 */
export function Connections({
  slug,
  doc,
  error,
  loading,
  reload,
  onLinksChanged,
}: {
  slug: string;
  doc: VentureLinks | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
  /** The page above holds these too: they are what its boards are narrowed
   *  by, so a link made here changes the numbers on the next tab. */
  onLinksChanged: (links: VentureLinks["links"]) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const linked = useMemo(
    () => new Set((doc?.links ?? []).map((l) => `${l.plugin} ${l.entity}`)),
    [doc],
  );
  const suggestions = (doc?.suggestions ?? []).filter(
    (s) => !linked.has(`${s.plugin} ${s.entity}`),
  );
  const bulk = suggestions.filter((s) => !s.review).length;

  const groups = useMemo(() => {
    const by = new Map<string, VentureLinks["links"]>();
    for (const l of doc?.links ?? []) {
      const list = by.get(l.plugin);
      if (list) list.push(l);
      else by.set(l.plugin, [l]);
    }
    return [...by.entries()].sort((a, b) => byPluginName(a[0], b[0]));
  }, [doc]);

  /** Every write answers with the table afterwards, so the page redraws from
   *  the server's copy rather than from its own guess at one — and then reloads
   *  for the suggestions, which the write did not recompute. */
  async function run(key: string, fn: () => Promise<{ links: VentureLinks["links"] }>) {
    setBusy(key);
    setFailed(null);
    try {
      const res = await fn();
      onLinksChanged(res.links);
      reload();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  if (error) return <PageBody><Problem>{error}</Problem></PageBody>;
  if (!doc)
    return <PageBody><Quiet>{loading ? "Reading the connection table…" : "Nothing came back."}</Quiet></PageBody>;

  const failedSources = doc.sources.filter((s) => !s.ok).length;

  return (
    <PageBody>
      {failed && <Problem>{failed}</Problem>}

      <div className="grid items-start gap-x-4 gap-y-8 xl:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
        {/* ------------------------------------------------------- linked */}
        <section className="min-w-0">
          <SectionHeading
            className="mb-3"
            meta={doc.links.length ? <span className="tabular-nums">{doc.links.length}</span> : undefined}
            info={
              <>
                <p>Each row is your own statement that this thing belongs to this business. Nothing here was inferred when the page loaded.</p>
                <p className="text-muted-foreground">“By hand” means somebody looked at that one thing and said yes. “In bulk” came in with Accept all; linking it by hand promotes it.</p>
              </>
            }
            actions={
              <Button variant="ghost" size="sm" aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
                {adding ? <X className="size-3.5" strokeWidth={1.7} /> : <Plus className="size-3.5" strokeWidth={1.7} />}
                {adding ? "Close" : "Add link"}
              </Button>
            }
          >
            Linked
          </SectionHeading>

          {adding && (
            <AddLink
              slug={slug}
              linked={linked}
              busy={busy}
              onAdd={(plugin, entity, label) =>
                run(`add ${plugin} ${entity}`, () => ventureApi.link(slug, plugin, entity, label))
              }
            />
          )}

          {groups.length ? (
            <div className="gap-4 lg:columns-2 [&>*]:mb-4 [&>*]:break-inside-avoid">
              {groups.map(([plugin, links]) => {
                const look = pluginLook(plugin);
                return (
                  <Panel key={plugin} as="div" className="p-4 sm:p-4">
                    <div className="flex items-center gap-2.5">
                      <BrandTile
                        icon={look.icon}
                        name={look.name}
                        mono={look.mono}
                        tint={look.tint}
                        className="size-6 rounded-[7px]"
                        glyphClassName="size-[13px] text-[12px]"
                      />
                      <h3 className="type-card min-w-0 truncate">
                        {look.known ? (
                          <Link to={`/integrations/${look.id}`} className="underline-offset-2 hover:underline">{look.name}</Link>
                        ) : (
                          <span title="No integration card carries this id. The link still works, and unlinking it still works.">{look.name}</span>
                        )}
                      </h3>
                      <span className="type-meta text-muted-foreground ml-auto tabular-nums">{links.length}</span>
                    </div>
                    <ul className="mt-1.5">
                      {links.map((l) => {
                        const key = `${l.plugin} ${l.entity}`;
                        return (
                          <li key={key} className="group type-small flex min-h-8 items-center gap-2 py-1">
                            <span className="min-w-0 flex-1">
                              <span className="block truncate" title={l.label ?? l.entity}>{l.label ?? l.entity}</span>
                              {l.label && l.label !== l.entity && (
                                <span
                                  title="The integration's own identifier for it, which is what the link is stored against."
                                  className="type-meta text-muted-foreground block truncate"
                                >
                                  {l.entity}
                                </span>
                              )}
                            </span>
                            <span className="type-meta text-muted-foreground shrink-0">
                              {l.source === "owner" ? "by hand" : "in bulk"}
                            </span>
                            <button
                              type="button"
                              onClick={() => void run(key, () => ventureApi.unlink(slug, l.plugin, l.entity))}
                              disabled={busy === key}
                              title={`Unlink ${l.entity}`}
                              aria-label={`Unlink ${l.label ?? l.entity}`}
                              className="text-muted-foreground hover:bg-bad-bg hover:text-bad-ink focus-visible:ring-ring -mr-1.5 grid size-7 shrink-0 place-items-center rounded-full opacity-0 transition-opacity outline-none group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 disabled:opacity-40 [@media(hover:none)]:opacity-100"
                            >
                              <X className="size-3.5" strokeWidth={1.8} aria-hidden />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </Panel>
                );
              })}
            </div>
          ) : (
            <Quiet>Nothing linked yet, so this venture’s boards are narrowed by its hostname alone.</Quiet>
          )}
        </section>

        {/* --------------------------------------------------- suggestions */}
        <section className="min-w-0">
          <SectionHeading
            className="mb-3"
            meta={suggestions.length ? <span className="tabular-nums">{suggestions.length}</span> : undefined}
            info={<p>{plain(doc.note)}</p>}
            actions={bulk > 1 && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy === "accept-all"}
                onClick={() => void run("accept-all", () => ventureApi.acceptAll(slug))}
              >
                {busy === "accept-all"
                  ? "Accepting…"
                  : bulk < suggestions.length
                    ? `Accept ${bulk} sure ones`
                    : `Accept all ${bulk}`}
              </Button>
            )}
          >
            Suggested
          </SectionHeading>

          {suggestions.length ? (
            <Panel as="div" className="flex flex-col gap-4">
              {suggestions.map((s) => {
                const key = `${s.plugin} ${s.entity}`;
                const look = pluginLook(s.plugin);
                return (
                  <div key={key} className="flex items-start gap-2.5">
                    <BrandTile
                      icon={look.icon}
                      name={look.name}
                      mono={look.mono}
                      tint={look.tint}
                      className="size-6 rounded-[7px]"
                      glyphClassName="size-[13px] text-[12px]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="type-card truncate">{s.label}</p>
                      {/* The server's sentence, quoted. It is the whole reason
                          this row can be accepted without opening anything. */}
                      <p className="type-meta text-muted-foreground mt-0.5">{plain(s.why)}</p>
                    </div>
                    <Button
                      size="xs"
                      variant="outline"
                      aria-label={`Accept ${s.label} from ${look.name}`}
                      disabled={busy === key}
                      onClick={() => void run(key, () => ventureApi.link(slug, s.plugin, s.entity, s.label))}
                    >
                      <Check className="size-3.5" strokeWidth={1.8} />
                      Accept
                    </Button>
                  </div>
                );
              })}
            </Panel>
          ) : (
            <Quiet>
              Nothing left to propose. Anything else that belongs to this venture has to be linked by hand: a name that
              does not match a hostname is not evidence.
            </Quiet>
          )}

          {/* ------------------------------------------------------- sources */}
          <div className="mt-4 flex items-start gap-1">
            <Disclosure
              className="min-w-0 flex-1"
              summary={`Where the list came from${failedSources ? `, ${failedSources} failed` : ""}`}
            >
              <ul className="space-y-1.5">
                {doc.sources.map((s) => (
                  <li key={s.plugin} className="type-small flex items-baseline gap-2">
                    <StateDot state={s.ok ? "ok" : "bad"} className="-translate-y-px" />
                    <span className="min-w-0">
                      {s.plugin}{" "}
                      <span className="type-meta text-muted-foreground tabular-nums">
                        {s.entities} {s.entities === 1 ? "thing" : "things"}{!s.ok && ", did not answer"}
                      </span>
                      {s.note && <span className="type-meta text-muted-foreground block">{plain(s.note)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
            </Disclosure>
            <InfoHint label="About these sources" align="end">
              <p>Every listing that was asked, and what it said. “Nothing from Umami” and “Umami was never asked” are different answers.</p>
            </InfoHint>
          </div>
        </section>
      </div>
    </PageBody>
  );
}

/**
 * LINKING SOMETHING BY HAND.
 *
 * The choice is an integration and then one of its things, in that order,
 * because "which Cloudflare zone" is a question with twenty-three answers and
 * "which integration" is one with sixteen. The entity list is the map's, which
 * is every entity on the box rather than one plugin's — the same document the
 * connection map draws — so one fetch answers the whole picker.
 *
 * A thing already linked to ANOTHER venture is shown and says whose it is,
 * rather than being hidden. Two ventures sharing one Gmail account is a real
 * arrangement, and an app that quietly removed the row would be deciding
 * something the owner is better placed to decide.
 */
function AddLink({
  slug,
  linked,
  busy,
  onAdd,
}: {
  slug: string;
  linked: Set<string>;
  busy: string | null;
  onAdd: (plugin: string, entity: string, label: string) => void;
}) {
  const { data: map, error, loading } = useApi(() => ventureApi.map(), []);
  const [plugin, setPlugin] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const plugins = useMemo(
    () =>
      [...new Set((map?.entities ?? []).map((e) => e.plugin))].sort(byPluginName),
    [map],
  );

  const mine = map?.ventures.find((v) => v.slug === slug)?.id ?? null;
  const owners = useMemo(() => {
    const by = new Map<string, string[]>();
    for (const e of map?.edges ?? []) {
      if (e.venture === mine) continue;
      const name = map?.ventures.find((v) => v.id === e.venture)?.name;
      if (!name) continue;
      const key = `${e.plugin} ${e.entity}`;
      const list = by.get(key);
      if (list) list.push(name);
      else by.set(key, [name]);
    }
    return by;
  }, [map, mine]);

  const rows = useMemo(() => {
    if (!plugin) return [];
    const needle = q.trim().toLowerCase();
    return (map?.entities ?? [])
      .filter((e) => e.plugin === plugin)
      .filter(
        (e) =>
          !needle ||
          e.label.toLowerCase().includes(needle) ||
          e.entity.toLowerCase().includes(needle),
      )
      .slice(0, 60);
  }, [map, plugin, q]);

  return (
    <Panel as="div" className="mb-4">
      {error && <Problem>{error}</Problem>}
      {!map && !error && <Quiet>{loading ? "Reading every integration’s things…" : "Nothing came back."}</Quiet>}

      {map && (
        <>
          <PanelHeader title="Which integration?" />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {plugins.map((p) => (
              <Choice
                key={p}
                on={p === plugin}
                onClick={() => {
                  setPlugin(p === plugin ? null : p);
                  setQ("");
                }}
                className="type-small h-8 items-center gap-1.5 rounded-lg px-2.5"
              >
                {p === plugin && <Check className="size-3.5" strokeWidth={2} aria-hidden />}
                {pluginLook(p).name}
                <span className="type-meta text-muted-foreground tabular-nums">
                  {map.entities.filter((e) => e.plugin === p).length}
                </span>
              </Choice>
            ))}
          </div>

          {plugin && (
            <div className="mt-4">
              <div className="relative mb-2">
                <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2" aria-hidden />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  aria-label={`Filter ${pluginLook(plugin).name}`}
                  placeholder={`Filter ${pluginLook(plugin).name}…`}
                  className="pl-8.5"
                />
              </div>
              <div className="-mx-2 flex max-h-[260px] flex-col overflow-y-auto">
                {rows.map((e) => {
                  const key = `${e.plugin} ${e.entity}`;
                  const elsewhere = owners.get(key);
                  const already = linked.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={already || busy === `add ${key}`}
                      onClick={() => onAdd(e.plugin, e.entity, e.label)}
                      className={cn(
                        "type-small focus-visible:ring-ring flex min-h-8 shrink-0 items-center gap-2 rounded-md px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset",
                        already ? "text-muted-foreground" : "hover:bg-control",
                      )}
                    >
                      <span className="truncate">{e.label}</span>
                      {e.host && e.host !== e.label && (
                        <span className="type-meta text-muted-foreground truncate">{e.host}</span>
                      )}
                      <span className="type-meta text-muted-foreground ml-auto shrink-0">
                        {already ? "already linked" : elsewhere ? `also ${elsewhere.join(", ")}’s` : ""}
                      </span>
                    </button>
                  );
                })}
                {!rows.length && (
                  <Quiet className="px-2 py-1">
                    {q
                      ? "Nothing matches that."
                      : "That integration reports nothing at the moment. It can still be linked by hand from the map."}
                  </Quiet>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
