import type { ComponentProps } from "react";
import { Badge } from "@/components/ui/badge";
import { useState } from "react";
import { AlertTriangle, Check, ExternalLink, Loader2, Pencil, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField, SelectOption } from "@/components/ui/select-field";
import { Textarea } from "@/components/ui/textarea";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader } from "@/components/Panel";
import { Segmented } from "@/components/Segmented";
import { PageBody, Problem, Quiet } from "@/components/ventures/PageBody";
import { useApi } from "@/hooks/useApi";
import { day } from "@/lib/format";
import {
  knowledgeApi,
  type FactKind,
  type FactTier,
  type RefreshResult,
} from "@/lib/api/knowledge";
import { plain } from "@/lib/plain";

/**
 * WHAT THIS PRODUCT IS, WITH THE EVIDENCE BESIDE EVERY SENTENCE.
 *
 * EVERY ROW SAYS WHERE IT CAME FROM AND WHEN. That is the whole design, and it
 * is the same one the memory tab keeps for the same reason: a bare list of
 * capabilities reads as a specification, and a specification is what somebody
 * quotes to a customer. A tiered list with a date and a file:line under each
 * line is something a person can check.
 *
 * THE TIER IS SAID ON EVERY ROW. Owner is solid, repo and measured are quiet
 * fills, and a proposal is drawn in the warning colour with the word
 * Unconfirmed in it, because the one failure mode that matters here is a
 * reader skimming a proposal as a fact.
 *
 * CORRECTING IS A TEXTAREA IN PLACE AND NOT A DIALOG. The owner is reading a
 * sentence that is wrong; the shortest path from noticing to fixing is the
 * sentence turning into an editable copy of itself. What it does underneath is
 * not an edit — the server files a new owner fact and marks the old one — and
 * the row says so afterwards.
 *
 * "REFRESH FROM REPO" SHOWS THE COMMIT IT LAST READ, always, next to the
 * button. A refresh button with no state beside it is a button somebody presses
 * twice; one that says "read at 4f21ab0, 2 days ago" answers the question that
 * made them reach for it.
 */

const TIER_STYLE: Record<FactTier, ComponentProps<typeof Badge>["variant"]> = {
  owner: "default",
  repo: "secondary",
  measured: "muted",
  proposed: "warn",
};

const TIER_LABEL: Record<FactTier, string> = {
  owner: "Owner",
  repo: "Repo",
  measured: "Measured",
  proposed: "Unconfirmed",
};

const KIND_LABEL: Record<FactKind, string> = {
  capability: "Capability",
  pricing: "Pricing",
  audience: "Audience",
  integration: "Integration",
  limitation: "Limitation",
  metric: "Metric",
  claim: "Claim",
};

function ago(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 60) return `${days} days ago`;
  return `${Math.round(days / 30)} months ago`;
}

export function KnowledgeTab({ slug }: { slug: string }) {
  const [tier, setTier] = useState<FactTier | "">("");
  const [kind, setKind] = useState<FactKind | "">("");
  const doc = useApi(() => knowledgeApi.facts(slug, { tier, kind }), [slug, tier, kind]);
  const clashes = useApi(() => knowledgeApi.contradictions(slug), [slug]);

  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [newKind, setNewKind] = useState<FactKind>("capability");
  const [newText, setNewText] = useState("");
  const [repoDraft, setRepoDraft] = useState<string | null>(null);
  /* The two-step retire. A retire is irreversible — nothing on this box
     un-retires a fact — and it sat one click away from a Correct button of the
     same size. The row asks once. */
  const [retiring, setRetiring] = useState<string | null>(null);
  /* Set when a cheap refresh answered "HEAD has not moved", which is what
     offers the forced re-read. Without it the skip could never be seen: the
     button used to force every time and the skip branch was dead code. */
  const [unchanged, setUnchanged] = useState(false);

  const run = (what: string, p: Promise<unknown>, done?: (out: unknown) => string | null) => {
    setBusy(what);
    setFailure(null);
    setSaid(null);
    p.then((out) => setSaid(done ? done(out) : null))
      .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        setBusy(null);
        doc.reload();
        clashes.reload();
      });
  };

  /*
    THE CHEAP REFRESH IS THE DEFAULT ONE.

    `force` skips the "HEAD has not moved and nothing has expired" test on the
    server, which is the whole of what makes this button cheap: without it every
    press spends a set of GitHub calls and a completion re-deriving facts that
    cannot have changed. The forced read is still one click away, and it appears
    only once the cheap one has said there was nothing to do.
  */
  const refresh = (force: boolean) => {
    setUnchanged(false);
    run("refresh", knowledgeApi.refresh(slug, force), (out) => {
      const r = out as RefreshResult;
      if (r.skipped) {
        setUnchanged(true);
        return r.skipped;
      }
      const drops = Object.entries(r.dropped ?? {});
      return (
        `${r.added} added, ${r.refreshed} refreshed, ${r.retired} retired from ` +
        `${r.filesRead} excerpt(s)${r.modelUsed ? ` with ${r.modelUsed}` : " with no model"}.` +
        (drops.length
          ? ` Dropped ${drops.reduce((n, [, v]) => n + v, 0)}: ${drops
              .map(([why, n]) => `${n}× ${why}`)
              .join("; ")}.`
          : "") +
        (r.notes?.length ? ` ${r.notes.join(" ")}` : "")
      );
    });
  };

  if (doc.error) return <PageBody><Problem>{doc.error}</Problem></PageBody>;
  if (!doc.data) return <PageBody><Quiet>Reading what is known…</Quiet></PageBody>;

  const { facts, kinds, tiers, tierSays, repo, total, limits } = doc.data;
  const unresolved = clashes.data?.contradictions.filter((c) => !c.resolved) ?? [];

  return (
    <PageBody className="gap-4">
      {/* ------------------------------------------------------------ filters */}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label="Where it came from"
          className="no-scrollbar overflow-x-auto"
          value={tier}
          onChange={setTier}
          options={[
            { key: "", label: "All" },
            ...tiers.map((t) => ({ key: t, label: TIER_LABEL[t], title: plain(tierSays[t] ?? "") })),
          ]}
        />
        <SelectField aria-label="Kind" value={kind} onValueChange={(v) => setKind(v as FactKind | "")}>
          <SelectOption value="">All kinds</SelectOption>
          {kinds.map((k) => <SelectOption key={k} value={k}>{KIND_LABEL[k]}</SelectOption>)}
        </SelectField>
        <span className="type-small text-muted-foreground tabular-nums">{facts.length} shown of {total} on file</span>
        <InfoHint label="About this list" wide className="-ml-1">
          <p>What this product is, as opposed to what it measures. Every line carries where it came from and the date it was observed.</p>
          <p>For what the product does, the owner beats the repository beats a connected account. For a number, the measurement beats everything.</p>
          <p className="text-muted-foreground">The agent is given this list on every conversation about this venture, minus the unconfirmed lines, which are never handed to a model.</p>
          {tiers.map((t) => <p key={t} className="text-muted-foreground"><span className="text-foreground">{TIER_LABEL[t]}.</span> {plain(tierSays[t] ?? "")}</p>)}
        </InfoHint>
      </div>

      {failure && <Problem>{failure}</Problem>}
      {said && <p role="status" className="surface type-small rounded-xl px-4 py-2.5">{plain(said)}</p>}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* ------------------------------------------------ contradictions */}
          {unresolved.length > 0 && (
            <div className="bg-warn-bg rounded-2xl p-4 sm:p-5">
              <p className="type-card text-warn-ink flex items-center gap-2">
                <AlertTriangle className="size-4" strokeWidth={1.7} aria-hidden />
                {unresolved.length} {unresolved.length === 1 ? "pair of facts disagrees" : "pairs of facts disagree"}
              </p>
              <ul className="mt-3 flex flex-col gap-4">
                {unresolved.map((c, i) => (
                  <li key={i} className="type-small">
                    <span className="text-muted-foreground">{plain(c.reason)}</span>
                    {[c.a, c.b].map((side, n) => (
                      <p key={n} className="mt-1.5 flex items-start gap-2">
                        <TierChip tier={side.tier} /> <span className="min-w-0 pt-px">{side.statement}</span>
                      </p>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* ---------------------------------------------------- the facts */}
          {facts.length === 0 ? (
            <Quiet>
              Nothing on file under this filter. That is an absence of evidence, not evidence that the product is simple.
            </Quiet>
          ) : (
            <Panel as="div">
              <ul className="flex flex-col gap-4">
                {facts.map((f) => (
                  <li key={f.id} className="group">
                    {editing === f.id ? (
                      <div className="flex flex-col gap-2">
                        <Textarea
                          aria-label="Correct this sentence"
                          autoFocus
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          rows={2}
                          maxLength={limits.maxStatement}
                        />
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            disabled={busy !== null || !draft.trim()}
                            onClick={() => {
                              run("correct", knowledgeApi.correct(f.id, draft.trim()), (out) =>
                                (out as { inPlace?: boolean; note?: string }).note ?? null,
                              );
                              setEditing(null);
                            }}
                          >
                            Save as the owner's
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                            Cancel
                          </Button>
                          <span className="type-meta text-muted-foreground">
                            The old sentence is kept and marked corrected, pointing at this one.
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="type-body">{f.statement}</p>
                          <div className="type-meta text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <TierChip tier={f.tier} />
                            <span>{KIND_LABEL[f.kind]}</span>
                            <span>seen {ago(f.ageDays)}</span>
                            {f.source.url ? (
                              <a
                                href={f.source.url}
                                target="_blank"
                                rel="noreferrer"
                                className="hover:text-foreground decoration-foreground/25 inline-flex min-w-0 items-center gap-1 underline underline-offset-[3px]"
                              >
                                <span className="truncate">{f.source.ref}</span>
                                <ExternalLink className="size-3 shrink-0" strokeWidth={1.7} aria-hidden />
                              </a>
                            ) : (
                              <span>{plain(f.source.ref)}</span>
                            )}
                            {f.source.commit && <span>at {f.source.commit.slice(0, 7)}</span>}
                            {f.stale && <span className="text-warn-ink">past its refresh date</span>}
                          </div>
                        </div>
                        {retiring === f.id ? (
                          <div className="flex shrink-0 flex-wrap justify-end gap-1">
                            <Button
                              size="xs"
                              variant="destructive"
                              disabled={busy !== null}
                              onClick={() => {
                                run("retire", knowledgeApi.retire(f.id, "retired by the owner"));
                                setRetiring(null);
                              }}
                            >
                              Retire for good
                            </Button>
                            <Button size="xs" variant="ghost" onClick={() => setRetiring(null)}>
                              Keep it
                            </Button>
                          </div>
                        ) : (
                          <div className="-my-0.5 flex shrink-0 items-center gap-0.5">
                            {f.tier === "proposed" && (
                              <Button size="xs" variant="outline" disabled={busy !== null} onClick={() => run("confirm", knowledgeApi.confirm(f.id))}>
                                <Check className="size-3.5" strokeWidth={1.8} />
                                Confirm
                              </Button>
                            )}
                            <span className="flex opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                title="Correct"
                                aria-label={`Correct: ${f.statement}`}
                                disabled={busy !== null}
                                onClick={() => {
                                  setEditing(f.id);
                                  setDraft(f.statement);
                                }}
                              >
                                <Pencil className="size-3.5" strokeWidth={1.7} />
                              </Button>
                              <Button
                                size="icon-xs"
                                variant="ghost"
                                title="Retire"
                                aria-label={`Retire: ${f.statement}`}
                                disabled={busy !== null}
                                onClick={() => setRetiring(f.id)}
                              >
                                <X className="size-3.5" strokeWidth={1.7} />
                              </Button>
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          {/* ------------------------------------------------ the repository */}
          <Panel as="div">
            <PanelHeader
              title="Repository"
              info={
                <p>
                  “owner/name” reads it through GitHub; a path starting with “/” reads a checkout on this machine. Nothing
                  from either is ever executed.
                </p>
              }
              actions={repoDraft === null && (
                <Button size="xs" variant="ghost" onClick={() => setRepoDraft(repo?.repo ?? "")}>
                  <Pencil className="size-3.5" strokeWidth={1.7} />
                  {repo?.repo ? "Change" : "Set one"}
                </Button>
              )}
            />
            {repoDraft === null ? (
              <>
                {repo?.repo ? (
                  <p className="type-small mt-1 break-all">
                    {repo.repo}
                    {repo.kind === "local" && <span className="text-muted-foreground"> (a checkout on this machine)</span>}
                  </p>
                ) : (
                  <Quiet className="mt-1">
                    No repository is mapped to this venture, so there are no facts read out of its source.
                  </Quiet>
                )}
                {repo?.repo && (
                  <p className="type-meta text-muted-foreground mt-0.5">
                    {repo.head
                      ? `Read at ${repo.head.slice(0, 7)}${repo.extractedAt ? `, ${day(repo.extractedAt)}` : ""}`
                      : "Never read"}
                    {repo.via ? ` · ${plain(repo.via)}` : ""}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" disabled={busy !== null || !repo?.repo} onClick={() => refresh(false)}>
                    {busy === "refresh" ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="size-3.5" strokeWidth={1.7} />
                    )}
                    Refresh from repo
                  </Button>
                  {/* Only after a skip, which is the only moment it means
                      anything. A permanent "force" button beside a cheap one is
                      two buttons that look the same and cost differently. */}
                  {unchanged && (
                    <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => refresh(true)}>
                      Read it anyway
                    </Button>
                  )}
                </div>
              </>
            ) : (
              <div className="mt-2">
                <Input
                  aria-label="Repository"
                  autoFocus
                  value={repoDraft}
                  onChange={(e) => setRepoDraft(e.target.value)}
                  placeholder="owner/name, or an absolute path"
                />
                <div className="mt-2 flex gap-1.5">
                  <Button
                    size="sm"
                    disabled={busy !== null || !repoDraft.trim()}
                    onClick={() => {
                      run("repo", knowledgeApi.setRepo(slug, repoDraft.trim()));
                      setRepoDraft(null);
                    }}
                  >
                    Save
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setRepoDraft(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            {repo?.error && <Problem className="mt-3">{repo.error}</Problem>}
          </Panel>

          {/* ------------------------------------------------ the owner's own */}
          <Panel as="div">
            <PanelHeader
              title="Write one yourself"
              info={
                <>
                  <p>Your own line beats everything the machine read.</p>
                  <p className="text-muted-foreground">
                    Nothing here is ever deleted. Retiring and correcting keep the old sentence with the date it stopped
                    being current.
                  </p>
                </>
              }
            />
            <Textarea
              aria-label="One sentence about the product"
              value={newText}
              onChange={(e) => setNewText(e.target.value)}
              rows={3}
              maxLength={limits.maxStatement}
              placeholder="One sentence: what it does, what it costs, what it cannot do."
              className="mt-2 min-h-20"
            />
            <div className="mt-2 flex items-center gap-1.5">
              <SelectField aria-label="Kind of fact" value={newKind} onValueChange={(v) => setNewKind(v as FactKind)}>
                {kinds.map((k) => <SelectOption key={k} value={k}>{KIND_LABEL[k]}</SelectOption>)}
              </SelectField>
              <Button
                size="sm"
                className="ml-auto"
                disabled={busy !== null || !newText.trim()}
                onClick={() => {
                  run("add", knowledgeApi.add(slug, newKind, newText.trim()));
                  setNewText("");
                }}
              >
                Record it
              </Button>
            </div>
          </Panel>
        </div>
      </div>
    </PageBody>
  );
}

function TierChip({ tier }: { tier: FactTier }) {
  return <Badge variant={TIER_STYLE[tier]}>{TIER_LABEL[tier]}</Badge>;
}
