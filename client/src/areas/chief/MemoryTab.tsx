import { useState } from "react";
import { Loader2, Merge, Pencil, Trash2, Undo2 } from "lucide-react";
import { Panel, SectionHeading } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/hooks/useApi";
import { memoryApi, type MemoryNote } from "@/lib/api/chief";
import { plain } from "@/lib/plain";

/**
 * WHAT THE ASSISTANT KNOWS, WITH THE OWNER'S HAND ON IT.
 *
 * EVERY ROW SAYS WHO BELIEVED IT AND WHEN. That is the whole design: a note is
 * a dated belief and not a fact, so "I noticed" and "you told me" are drawn
 * differently and both carry an age. A list of bare sentences would read as a
 * set of facts about the owner, which is exactly the thing that becomes
 * confidently wrong four months later.
 *
 * EDITING A NOTE MAKES IT THE OWNER'S. The server stamps `source: owner` on
 * every edit from here, and an owner note is permanently out of the weekly
 * consolidation pass's reach. So correcting the assistant is not a suggestion
 * to it — it is the end of the argument.
 *
 * CONSOLIDATE AND UNDO SIT TOGETHER, deliberately. The pass asks a model to
 * merge and drop; the button beside it puts the whole set back. Showing the
 * destructive one without its reverse is how a person learns not to press
 * either.
 */
export function MemoryTab() {
  const doc = useApi(() => memoryApi.all(), []);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const run = (what: string, p: Promise<unknown>) => {
    setBusy(what);
    setFailure(null);
    setSaid(null);
    return p.then((out) => {
      const o = out as { error?: string | null; why?: string | null; merged?: number; dropped?: number; restored?: number };
      if (o.error) throw new Error(o.error);
      if (typeof o.restored === "number") setSaid(`Put back ${o.restored} notes.`);
      else if (typeof o.merged === "number")
        setSaid(o.why ?? `Merged ${o.merged}, dropped ${o.dropped}.`);
      return true;
    })
      .catch((e: unknown) => { setFailure(e instanceof Error ? e.message : String(e)); return false; })
      .finally(() => {
        setBusy(null);
        doc.reload();
      });
  };

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">{plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-body text-muted-foreground">Reading the memory…</p>;

  const { notes, total, limits, passes, canUndo } = doc.data;
  const lastPass = passes[0] ?? null;

  return (
    <div className="flex flex-col gap-8">
      {/* ------------------------------------------------------------ write */}
      <Panel as="div">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          aria-label="Something to remember"
          placeholder="Something durable: a decision, a constraint, a thing that turned out not to work. Not a figure, those go stale."
        />
        <div className="mt-2.5 flex items-center gap-3">
          <Button
            size="sm"
            disabled={busy !== null || !text.trim()}
            onClick={async () => {
              if (await run("add", memoryApi.add(text.trim())))
                setText(current => current === text ? "" : current);
            }}
          >
            Remember this
          </Button>
        </div>
      </Panel>

      <section>
      {/* -------------------------------------------------------- the passes */}
      <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
      <SectionHeading
        info={
          <>
            <p>
              The newest {limits.injectedIntoChat} relevant notes go into the agent's system turn on every conversation.
              The rest are counted for it rather than hidden.
            </p>
            <p>
              This is the dashboard's own memory, shared by whichever backend is answering. A managed Hermes keeps its
              own MEMORY.md as well, and that one goes with the agent.
            </p>
          </>
        }
        meta={`${total} of at most ${limits.maxNotes}`}
      >
        Notes
      </SectionHeading>
      <p className="type-small text-muted-foreground">
        {lastPass
          ? `Last pass ${lastPass.week}: ${lastPass.notes_before} notes became ${lastPass.notes_after}` +
            (lastPass.error ? `. ${plain(lastPass.error)}` : "")
          : "No pass has run yet. One merges and tidies the notes automatically each week."}
      </p>
      </div>
      <div className="flex gap-1.5">
        <Button
          size="sm"
          variant="outline"
          disabled={busy !== null}
          onClick={() => run("consolidate", memoryApi.consolidate(true))}
        >
          {busy === "consolidate" ? <Loader2 className="animate-spin" /> : <Merge />}
          Consolidate now
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={busy !== null || !canUndo}
          onClick={() => run("undo", memoryApi.undo())}
        >
          <Undo2 />
          Undo the last pass
        </Button>
      </div>
      </div>

      {said && <p role="status" className="type-small mb-3">{plain(said)}</p>}
      {failure && <p role="alert" className="type-small bg-bad-bg text-bad-ink mb-3 rounded-lg px-3 py-2">{plain(failure)}</p>}

      {/* --------------------------------------------------------- the notes */}
      {notes.length === 0 ? (
        <p className="type-body text-muted-foreground">
          Nothing is remembered yet. The agent writes here through the{" "}
          <code>memory</code> skill as it learns things. You can type one above.
        </p>
      ) : (
        <Panel as="div" className="flex flex-col gap-4">
          {notes.map((n) => (
            <NoteRow
              key={n.id}
              note={n}
              busy={busy !== null}
              onSave={(t) => run(`edit-${n.id}`, memoryApi.edit(n.id, { text: t }))}
              onDelete={() => {
                if (confirm("Delete this memory? It cannot be brought back.")) run(`del-${n.id}`, memoryApi.remove(n.id));
              }}
            />
          ))}
        </Panel>
      )}
      </section>
    </div>
  );
}

function NoteRow({
  note,
  busy,
  onSave,
  onDelete,
}: {
  note: MemoryNote;
  busy: boolean;
  onSave: (text: string) => Promise<boolean>;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);

  return (
    <div>
      {editing ? (
        <>
          <Textarea
            value={text}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            aria-label="Edit note"
          />
          <div className="mt-2 flex gap-1.5">
            <Button
              size="sm"
              disabled={busy || !text.trim()}
              onClick={async () => {
                if (await onSave(text.trim())) setEditing(false);
              }}
            >
              Save as your note
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => (setText(note.text), setEditing(false))}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="type-body max-w-[84ch]">{note.text}</p>
            <p className="type-meta text-muted-foreground mt-0.5">
              {/* THE PROVENANCE AND THE AGE, ALWAYS. Without them this is a
                  list of assertions about the owner. */}
              {note.source === "owner" ? "You told it" : "It noticed"},{" "}
              {note.ageDays === 0
                ? "confirmed today"
                : note.ageDays === 1
                  ? "confirmed yesterday"
                  : `confirmed ${note.ageDays} days ago`}
              {note.ventureName && `, ${note.ventureName}`}
              {note.scope === "venture" && !note.ventureName && ", venture since deleted"}
            </p>
          </div>
          <Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label="Edit note" disabled={busy} onClick={() => { setText(note.text); setEditing(true); }}>
            <Pencil />
          </Button>
          <Button size="icon-sm" variant="ghost" className="text-muted-foreground hover:bg-bad-bg hover:text-bad-ink -ml-1" aria-label="Delete note" disabled={busy} onClick={onDelete}>
            <Trash2 />
          </Button>
        </div>
      )}
    </div>
  );
}
