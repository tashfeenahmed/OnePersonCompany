import { useId, type ReactNode, type RefObject } from "react";
import { ArrowUp, Plus, Square } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

type CommandBarProps = {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  onAttach: () => void;
  busy: boolean;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  placeholder: string;
  error?: string | null;
  /** What the message goes to: the venture, beside the attach button. */
  context?: ReactNode;
  /** Who answers it, beside the send button. */
  agent?: ReactNode;
};

/**
 * ONE SURFACE: THE WORDS ON TOP, WHAT HAPPENS TO THEM UNDERNEATH.
 *
 * The venture and the agent used to be chosen in the page's header, and the
 * venture again in a strip under the box. They are decisions about THIS
 * message, so they are made where it is written and nowhere else. Chat state,
 * attachments and streaming stay owned by the caller.
 */
export function CommandBar({
  value, onChange, onSend, onStop, onAttach, busy, inputRef, placeholder, error, context, agent,
}: CommandBarProps) {
  const hintId = useId();
  const errorId = useId();
  const ready = busy || !!value.trim();

  function submit() {
    if (!busy && value.trim()) onSend();
  }

  return (
    <div>
      <div
        className="surface cursor-text rounded-3xl p-2 shadow-[0_6px_24px_-12px_rgb(0_0_0/0.18)]"
        onClick={event => { if (event.target === event.currentTarget) inputRef.current?.focus(); }}
      >
        <Textarea
          ref={inputRef}
          aria-label="Message"
          aria-describedby={`${hintId}${error ? ` ${errorId}` : ""}`}
          value={value}
          rows={1}
          autoFocus
          onChange={event => onChange(event.target.value)}
          onKeyDown={event => {
            // Enter accepts an IME candidate; it must never submit it.
            if (event.key === "Enter" && !event.shiftKey &&
                !event.nativeEvent.isComposing && event.keyCode !== 229) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder={placeholder}
          className="max-h-[min(220px,30dvh)] min-h-10 resize-none bg-transparent px-2.5 pt-2 pb-1 text-[16px] leading-6 hover:bg-transparent focus-visible:border-transparent focus-visible:bg-transparent focus-visible:ring-0 md:text-[15px] dark:bg-transparent"
        />
        <div className="mt-1 flex items-center gap-1">
          <button
            type="button"
            onClick={onAttach}
            aria-label="Attach a text file"
            title="Attach a text file"
            className="text-muted-foreground hover:bg-control hover:text-foreground focus-visible:ring-ring grid size-8 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2"
          >
            <Plus className="size-[18px]" strokeWidth={1.7} aria-hidden />
          </button>
          {context}
          <div className="ml-auto flex min-w-0 items-center gap-1.5">
            {agent}
            <button
              type="button"
              disabled={!ready}
              aria-label={busy ? "Stop" : "Send"}
              title={busy ? "Stop response" : "Send message"}
              onClick={() => {
                if (busy) onStop(); else submit();
                inputRef.current?.focus();
              }}
              className={cn(
                "focus-visible:ring-ring grid size-9 shrink-0 place-items-center rounded-full transition-colors outline-none focus-visible:ring-2",
                ready ? "bg-primary text-primary-foreground hover:bg-primary/85" : "bg-control text-muted-foreground",
              )}
            >
              {busy ? <Square className="size-3.5" fill="currentColor" strokeWidth={1.6} aria-hidden /> : <ArrowUp className="size-5" strokeWidth={1.9} aria-hidden />}
            </button>
          </div>
        </div>
      </div>
      <span id={hintId} className="sr-only">Enter to send. Shift and Enter for a new line.</span>
      {error && <p id={errorId} role="alert" className="type-meta text-bad-ink mt-2 px-3">{error}</p>}
    </div>
  );
}
