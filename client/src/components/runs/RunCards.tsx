import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/Panel";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { RunCard } from "@/lib/api/runs";
import { URGENCY } from "@/components/runs/format";

/**
 * WHAT THE RUN PUT ON THE BOARD — or, for an older run, what it only proposed.
 *
 * Every kind's brief ends by asking for a fenced json block of cards, and
 * SINCE 2026-09-18 THE SERVER FILES THEM into Backlog the moment the run is
 * done (see server integrations/runs/cards.ts). The owner asked for that: a
 * worker that found something should write it down, not offer it in chat and
 * wait. So on a new run this panel is a RECORD — the cards, each marked filed,
 * and a link to the board — and there is nothing to press.
 *
 * THE BUTTON IS STILL HERE FOR THE RUNS THAT PREDATE THAT. A report finished
 * under the old rule was never filed, and the server does not file it
 * retroactively — a hundred cards from a fortnight of test runs appearing in
 * Backlog on the day of a deploy is a feed, not a board. For those,
 * `filedByServer` is zero and the panel behaves as it always did: checked by
 * default, one press files the ticked ones, filed ones go grey and stay.
 *
 * IT FILES INTO BACKLOG AND SETS THE VENTURE, whichever side does the filing.
 * Nothing here picks a column: a run that decided which column its cards
 * belonged in would be making a scheduling claim it has no standing for.
 */
export function RunCards({
  cards,
  ventureId,
  filedByServer = 0,
  className,
}: {
  cards: RunCard[];
  /** The run's venture, stamped on every card so they land under it on the
   *  board. Null for a run that named no venture — a papers run on a typed
   *  topic — and the cards are filed unfiled, which is the truth. */
  ventureId: string | null;
  /** How many of these the server already put in Backlog when the run
   *  finished. Positive means the panel is a record, not a form. */
  filedByServer?: number;
  className?: string;
}) {
  const [chosen, setChosen] = useState<Set<number>>(
    () => new Set(cards.map((_, i) => i)),
  );
  const [filed, setFiled] = useState<Set<number>>(() => new Set());
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  if (!cards.length) return null;

  const record = filedByServer > 0;
  const pending = [...chosen].filter((i) => !filed.has(i));

  async function file() {
    setBusy(true);
    setRefused(null);
    const done = new Set(filed);
    try {
      /* IN SERIES, not Promise.all. Every board write answers with the whole
         board document and takes a position within a column; six of them at
         once is six writers racing for the same sort keys for no gain — this
         is at most a handful of rows and the wait is a spinner nobody watches
         for long. */
      for (const i of pending) {
        const card = cards[i]!;
        await api.boardAddCard({
          title: card.title,
          body: card.body || null,
          ventureId,
          urgency: card.urgency,
        });
        done.add(i);
        setFiled(new Set(done));
      }
    } catch (err) {
      setRefused(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel as="div" className={cn("mt-5", className)}>
      <PanelHeader title={record ? "Filed on the board" : "File these on the board"} />
      <p className="type-small text-muted-foreground mt-0.5 mb-3">
        {record
          ? `${filedByServer} ${filedByServer === 1 ? "card" : "cards"} from this run ${filedByServer === 1 ? "is" : "are"} in Backlog.`
          : `${cards.length} ${cards.length === 1 ? "suggestion" : "suggestions"} from this run. Nothing is written until you press the button.`}
      </p>

      <div className="flex flex-col gap-1">
        {cards.map((card, i) => {
          const isFiled = record || filed.has(i);
          return (
            <label
              key={i}
              className={cn(
                "-mx-2 flex items-start gap-2.5 rounded-lg px-2 py-1.5 transition-colors duration-150",
                isFiled ? "cursor-default" : "hover:bg-control/60 cursor-pointer",
              )}
            >
              {!record && (
                <input
                  type="checkbox"
                  className="mt-[3px] size-3.5 shrink-0 accent-[var(--foreground)]"
                  checked={isFiled || chosen.has(i)}
                  disabled={isFiled || busy}
                  onChange={(e) =>
                    setChosen((s) => {
                      const next = new Set(s);
                      if (e.target.checked) next.add(i);
                      else next.delete(i);
                      return next;
                    })
                  }
                />
              )}
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="type-body">{card.title}</span>
                  {card.urgency !== 1 && (
                    <Badge variant={card.urgency === 3 ? "destructive" : card.urgency === 2 ? "warn" : "muted"}>
                      {URGENCY[card.urgency] ?? card.urgency}
                    </Badge>
                  )}
                  {isFiled && !record && (
                    <span className="type-meta text-ok-ink flex shrink-0 items-center gap-1">
                      <Check className="size-3" strokeWidth={2} />
                      filed
                    </span>
                  )}
                </span>
                {card.body && <span className="type-small text-muted-foreground mt-0.5 block">{card.body}</span>}
              </span>
            </label>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        {!record && (
          <Button size="sm" disabled={busy || !pending.length} onClick={() => void file()}>
            {busy && <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />}
            {pending.length === 0
              ? filed.size
                ? "All filed"
                : "Nothing ticked"
              : `File ${pending.length} on the board`}
          </Button>
        )}
        {(record || filed.size > 0) && (
          <>
            {!record && <span className="type-small text-muted-foreground">{filed.size} {filed.size === 1 ? "card is" : "cards are"} in Backlog.</span>}
            <Button asChild size="sm" variant="outline"><Link to="/board">Open the board</Link></Button>
          </>
        )}
      </div>

      {refused && (
        <p role="alert" className="type-small text-bad-ink mt-2">
          {refused}
          {filed.size > 0 &&
            ` ${filed.size} ${filed.size === 1 ? "card" : "cards"} had already been written. Pressing again files only the rest.`}
        </p>
      )}
    </Panel>
  );
}
