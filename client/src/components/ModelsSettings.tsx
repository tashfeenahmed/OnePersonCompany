/** Provider details and policies. The quick workspace switch lives in the account menu. */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Send } from "lucide-react";
import { StateWord } from "@/components/integrations/Instance";
import { Panel } from "@/components/Panel";
import { Choice } from "@/components/settings/Choice";
import { Section } from "@/components/settings/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useModelProviders } from "@/hooks/useModelProviders";
import { plain } from "@/lib/plain";
import { api, type ModelProvider, type ProviderReply, type ProviderId } from "@/lib/api";
import { GATE_POLL_MS } from "@/components/ModelPolicy";
import { ToolModeNote } from "@/areas/runtime/ToolModeNote";
import { duration } from "@/lib/format";

/** The four, with the sentence that says what each one IS — because "local"
 *  and "openrouter" are ids rather than descriptions, and a page listing four
 *  ids makes the owner remember which is which. */
const ABOUT: Record<ProviderId, { name: string; note: string; page: string }> = {
  freellmapi: {
    name: "FreeLLMAPI",
    note: "A gateway you run that sends each call to a provider with a free tier.",
    page: "/plugins/freellmapi",
  },
  local: {
    name: "Local models",
    note: "Ollama, LM Studio, vLLM. One account per endpoint, and they all answer.",
    page: "/plugins/local",
  },
  openai: {
    name: "OpenAI",
    note: "Needs its own inference key: the admin key that reads the bill cannot complete.",
    page: "/plugins/openai",
  },
  openrouter: {
    name: "OpenRouter",
    note: "Needs its own inference key: the management key that reads the bill cannot complete.",
    page: "/plugins/openrouter",
  },
};

function policyLine(p: ModelProvider): string {
  const how =
    p.policy.mode === "series"
      ? "one at a time"
      : `up to ${p.policy.concurrency} at once`;
  const where = p.endpoints > 1 ? `, ${p.policy.balance}` : "";
  const timeout = `, ${Math.round(p.policy.timeoutMs / 1000)}s timeout`;
  return `${how}${where}${timeout}${p.policyIsDefault ? " (default)" : ""}`;
}

export function ModelsSettings() {
  const doc = useModelProviders();
  const { reload } = doc;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  /* Polled so the gate figures move while this is open — see ModelPolicy.tsx
     for why "in flight" and "queued" are what make a saved setting visible. */
  useEffect(() => {
    const t = setInterval(reload, GATE_POLL_MS);
    return () => clearInterval(t);
  }, [reload]);

  async function choose(id: ProviderId | null) {
    setBusy(true);
    setProblem(null);
    try {
      await doc.choose(id);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (doc.error)
    return (
      <Panel className="type-small">
        <p className="text-muted-foreground">
          The API did not answer, so there is nothing to say about providers.{" "}
          <span className="text-bad-ink">{plain(doc.error)}</span>
        </p>
      </Panel>
    );

  const providers = doc.data?.providers ?? [];
  const chosen = doc.data?.chosen ?? null;

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <Section
        title="The default provider"
        hint="It powers chat, managed assistants, sub-agents and built-in AI jobs."
        info={
          <>
            <p>
              You can also switch it from your account menu on any page. New requests use the saved
              choice; answers already running finish first.
            </p>
            <p>
              Remote assistants manage their own models. Use a managed Hermes or OpenClaw instance to
              inherit this choice. Image, voice and rendering engines keep their own settings.
            </p>
          </>
        }
      >
        {doc.data?.why && <p className="type-small text-muted-foreground">{plain(doc.data.why)}</p>}

        <div className="-mx-3 flex flex-col gap-1">
          {providers.map((p) => {
            const about = ABOUT[p.id];
            return (
              <Choice
                key={p.id}
                disabled={busy || doc.saving || !p.connected}
                onClick={() => void choose(p.id)}
                selected={p.default}
                title={about.name}
                note={about.note}
                aside={
                  /* THREE STATES, NOT TWO. Connected and not the default is the
                     middle one and is the common one: folding it into either
                     neighbour is how a page ends up saying "not connected"
                     about a key that is in the vault. */
                  <StateWord tone={p.live ? "ok" : "idle"}>
                    {!p.connected ? "Not connected" : p.default ? "Default" : "Ready, not the default"}
                  </StateWord>
                }
              >
                {p.connected && (
                  <span className="type-meta text-muted-foreground mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>{p.endpoints} endpoint{p.endpoints === 1 ? "" : "s"}</span>
                    <span>{policyLine(p)}</span>
                    <span>{p.model ? `model ${p.model}` : "model: whatever the endpoint lists first"}</span>
                    <span>
                      {p.gate.inFlight === 0 && p.gate.queued === 0
                        ? "idle"
                        : `${p.gate.inFlight} in flight${p.gate.queued ? `, ${p.gate.queued} queued` : ""}`}
                    </span>
                  </span>
                )}
              </Choice>
            );
          })}
        </div>

        {(chosen || problem) && (
          <div className="flex flex-wrap items-center gap-2.5">
            {chosen && (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || doc.saving}
                onClick={() => void choose(null)}
              >
                No default, so nothing completes
              </Button>
            )}
            {problem && <span role="alert" className="type-small text-bad-ink">{plain(problem)}</span>}
          </div>
        )}

        <p className="type-meta text-muted-foreground">
          Endpoints, keys and each provider's policy are on its own page:{" "}
          {providers.map((p, i) => (
            <span key={p.id}>
              {i > 0 && ", "}
              <Link to={ABOUT[p.id].page} className="text-foreground underline underline-offset-2">
                {ABOUT[p.id].name}
              </Link>
            </span>
          ))}
          .
        </p>
      </Section>

      <div className="grid min-w-0 gap-4">
        {/* WHAT THE CHOSEN CONNECTION ACTUALLY GIVES: text, or tools. A chat
            with no agent in front of it can READ this box's data, but only
            where the model has been measured to support function calling. */}
        <ToolModeNote />
        <TestCompletion live={doc.data?.live ?? null} label={doc.data?.liveLabel ?? null} />
      </div>
    </div>
  );
}

/**
 * One completion, down the same path everything else uses.
 *
 * IT IS NOT A MOCK AND IT IS NOT A PING. `POST /api/models/complete` goes
 * through `complete()` and therefore through the limiter, under whatever
 * policy is set — so this button proves the thing the owner actually cares
 * about ("can it answer") rather than the thing a health check proves ("is the
 * port open"). It writes no transcript row, which is the only difference
 * between it and sending the same words on the Chat page.
 *
 * The reply carries `queuedMs` beside `ms` and both are shown, because a
 * two-second answer that spent 1.9 of them waiting is a queue rather than a
 * slow model.
 */
function TestCompletion({ live, label }: { live: ProviderId | null; label: string | null }) {
  const [text, setText] = useState("Reply with one short sentence: are you there?");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<ProviderReply | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setProblem(null);
    setReply(null);
    try {
      setReply(await api.complete(text));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section
      title="Ask it something"
      hint={
        live
          ? `Goes to ${label}, through the same limiter every other completion goes through. Nothing is written to a transcript.`
          : "Nothing is the default, so this will come back with the server's own sentence saying so."
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={text}
          disabled={busy}
          aria-label="Question"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void send()}
          className="min-w-[200px] flex-1"
        />
        <Button disabled={busy || !text.trim()} onClick={() => void send()}>
          <Send className="size-3.5" strokeWidth={1.8} />
          {busy ? "Asking…" : "Send"}
        </Button>
      </div>

      {problem && <p role="alert" className="type-small text-bad-ink">{plain(problem)}</p>}

      {reply && (
        <div role="status">
          <p className="type-body whitespace-pre-wrap">{reply.text.trim()}</p>
          <p className="type-meta text-muted-foreground mt-1.5">
            {[
              reply.provider,
              reply.endpoint,
              reply.model,
              duration(reply.ms),
              reply.queuedMs > 0 && `queued ${duration(reply.queuedMs)}`,
              reply.usage && `${reply.usage.prompt + reply.usage.completion} tokens`,
            ].filter(Boolean).join(", ")}
          </p>
        </div>
      )}
    </Section>
  );
}
