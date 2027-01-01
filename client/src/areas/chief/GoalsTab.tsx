import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { VentureMark } from "@/components/VentureChrome";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/hooks/useApi";
import { goalsApi, type GoalDoc } from "@/lib/api/chief";
import { day } from "@/lib/format";
import { plain } from "@/lib/plain";
import { useStore } from "@/lib/store";

/**
 * THE GOALS EDITOR — two kinds of box and nothing else.
 *
 * ONE TEXTAREA PER SCOPE, NOT A FORM. A goal is a paragraph the owner thinks
 * in; the moment it becomes a title, a metric, a target and a due date it stops
 * being written and starts being maintained, and an unmaintained structured
 * goal is worse than a blank box — it is a stale intention the assistant is
 * faithfully steering by.
 *
 * SAVED EXPLICITLY, NOT ON BLUR. Every keystroke here goes into a system turn
 * on the next conversation, and an autosave that fired mid-sentence would put
 * half a thought in front of the agent. The button says what it has done and
 * when it last did it.
 *
 * `tailorTo` IS DRAWN AS A QUOTE FROM THE BOX AND NOT AS A FIELD. It is derived
 * from the stage the owner chose on the venture form; showing it in an editable
 * box would invite them to type over a sentence that is not theirs and would
 * come back next reload.
 */
export function GoalsTab() {
  const doc = useApi(() => goalsApi.all(), []);
  const { state } = useStore();

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">{plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-body text-muted-foreground">Reading the goals…</p>;

  const { global, ventures, summary } = doc.data;

  return (
    <div className="flex flex-col gap-8">
      {/* KEYED ON WHAT THE SERVER LAST SAID. A save elsewhere on this page
          re-reads the whole document, and a box the owner has typed into must
          not be silently overwritten by that — but a document that has genuinely
          changed underneath must not be shown stale either. Remounting on the
          server's own timestamp is the React way to say "this is a different
          document now", and it is why there is no effect syncing props into
          state below. */}
      <Editor
        key={global.updatedAt ?? "blank"}
        label="The whole business"
        hint={
          <>
            <p>What you are doing with all your ventures. One or two paragraphs, markdown is fine.</p>
            <p>
              Goals go into the agent's system turn on every conversation: these ones always, a venture's when the chat is
              filed under it. The agent is told not to rewrite them unasked.
            </p>
          </>
        }
        doc={global}
        onSave={(text) => goalsApi.setGlobal(text)}
      />

      <section>
        <SectionHeading className="mb-2" meta={summary.blank > 0 ? `${summary.written} of ${ventures.length} ventures have goals written.` : undefined}>
          For each venture
        </SectionHeading>
        <div className="grid gap-3 lg:grid-cols-2">
          {ventures.map((v) => {
            const venture = state.ventures.find((x) => x.id === v.ventureId);
            return (
              <Editor
                key={`${v.ventureId}:${v.updatedAt ?? "blank"}`}
                label={v.ventureName ?? v.ventureSlug ?? "Venture"}
                mark={venture && <VentureMark venture={venture} size={18} />}
                hint={v.tailorTo ? `Advice here is tailored to: ${plain(v.tailorTo)}` : undefined}
                doc={v}
                onSave={(text) => goalsApi.setVenture(v.ventureSlug ?? v.ventureId!, text)}
              />
            );
          })}
        </div>
      </section>
    </div>
  );
}

function Editor({
  label,
  mark,
  hint,
  doc,
  onSave,
}: {
  label: string;
  mark?: React.ReactNode;
  hint?: React.ReactNode;
  doc: GoalDoc;
  onSave: (text: string) => Promise<GoalDoc>;
}) {
  const [text, setText] = useState(doc.text);
  const [savedText, setSavedText] = useState(doc.text);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(doc.updatedAt);
  const [failure, setFailure] = useState<string | null>(null);

  const changed = text.trim() !== savedText.trim();

  return (
    <Panel className="flex flex-col">
      <PanelHeader
        className="mb-2.5"
        level="h2"
        infoLabel={`About the goals of ${label}`}
        title={mark ? <span className="flex items-center gap-2">{mark}{label}</span> : label}
        info={hint}
        /* Null is a real state: nothing has ever been written. It says so
           rather than showing a date of nothing. */
        meta={savedAt ? `Edited ${day(savedAt, { year: true })}` : "Never written"}
      />
      <Textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={text.length > 200 ? 8 : 4}
        placeholder="Nothing written. What are you actually trying to do here?"
        aria-label={`Goals: ${label}`}
      />
      <div className="mt-2.5 flex items-center gap-3">
        <Button
          size="sm"
          variant="outline"
          disabled={saving || !changed}
          onClick={() => {
            setSaving(true);
            setFailure(null);
            onSave(text.trim())
              .then((d) => {
                setSavedAt(d.updatedAt);
                setSavedText(d.text);
                setText(current => current === text ? d.text : current);
              })
              .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)))
              .finally(() => setSaving(false));
          }}
        >
          {saving && <Loader2 className="animate-spin" />}
          {changed ? "Save" : "Saved"}
        </Button>
        {failure && <span role="alert" className="type-small text-bad-ink">{plain(failure)}</span>}
      </div>
    </Panel>
  );
}
