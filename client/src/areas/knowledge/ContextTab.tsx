import { useState } from "react";
import { Loader2, Pencil, Plus, Undo2 } from "lucide-react";
import { InfoHint } from "@/components/InfoHint";
import { Markdown } from "@/components/Markdown";
import { PageBody, Problem, Quiet } from "@/components/ventures/PageBody";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/hooks/useApi";
import { day } from "@/lib/format";
import { knowledgeApi } from "@/lib/api/knowledge";

/**
 * THE OPEN CONTEXT: one page of notes about this project.
 *
 * A PAGE AND NOT A FORM. The Knowledge tab beside it is a list of sentences
 * with evidence, which is right for a capability and wrong for "this is a
 * client's project and here is what we agreed". This is Markdown, read as a
 * page and edited as text.
 *
 * A SAVE SENDS THE DATE IT OPENED WITH, because agents add lines to this page
 * too. If one arrived meanwhile the server refuses the save, the editor stays
 * open with the text still in it, and nothing is lost on either side.
 */
export function ContextTab({ slug }: { slug: string }) {
  const doc = useApi(() => knowledgeApi.context(slug), [slug]);
  const [draft, setDraft] = useState<{ body: string; expected: string | null } | null>(null);
  const [line, setLine] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const run = (p: Promise<unknown>, done?: () => void) => {
    setBusy(true);
    setFailure(null);
    p.then(() => done?.())
      .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)))
      .finally(() => {
        setBusy(false);
        doc.reload();
      });
  };

  if (doc.error) return <PageBody><Problem>{doc.error}</Problem></PageBody>;
  if (!doc.data) return <PageBody><Quiet>Loading…</Quiet></PageBody>;
  const { body, updatedAt, updatedBy, versions, limits } = doc.data;

  return (
    <PageBody width="text" className="gap-4">
      <div className="flex min-h-8 flex-wrap items-center gap-x-1 gap-y-2">
        <span className="type-small text-muted-foreground">
          {updatedAt ? `Changed ${day(updatedAt)} by ${updatedBy}` : "Nothing written yet"}
        </span>
        <InfoHint label="About this page">
          <p>One page of notes about this venture: what it is, where it stands, what was decided.</p>
          <p className="text-muted-foreground">The agents read it, and may add a line of their own.</p>
        </InfoHint>
        {draft === null && (
          <span className="ml-auto flex items-center gap-1.5">
            {versions > 0 && (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(knowledgeApi.undoContext(slug))}>
                <Undo2 className="size-3.5" strokeWidth={1.7} />
                Undo last change
              </Button>
            )}
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setDraft({ body, expected: updatedAt })}>
              <Pencil className="size-3.5" strokeWidth={1.7} />
              {body ? "Edit" : "Write"}
            </Button>
          </span>
        )}
      </div>

      {failure && <Problem>{failure}</Problem>}

      {draft !== null ? (
        <>
          <Textarea
            aria-label="Project context"
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            maxLength={limits.maxContext}
            rows={24}
            placeholder="What it is, whose it is, where it stands, what was decided."
            className="min-h-[50vh] px-4 py-3.5 font-mono text-[13.5px] leading-relaxed"
          />
          <div className="flex items-center gap-1.5">
            <Button
              disabled={busy}
              onClick={() => run(knowledgeApi.saveContext(slug, draft.body, draft.expected), () => setDraft(null))}
            >
              {busy && <Loader2 className="size-3.5 animate-spin" />}
              Save
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <>
          {body && <Markdown text={body} />}
          <form
            className="mt-2 flex items-center gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (line.trim()) run(knowledgeApi.addContext(slug, line.trim()), () => setLine(""));
            }}
          >
            <Input
              aria-label="Add a line"
              value={line}
              onChange={(e) => setLine(e.target.value)}
              maxLength={limits.maxLine}
              placeholder="Add a line"
            />
            <Button variant="outline" type="submit" disabled={busy || !line.trim()}>
              <Plus className="size-3.5" strokeWidth={1.7} />
              Add
            </Button>
          </form>
        </>
      )}
    </PageBody>
  );
}
