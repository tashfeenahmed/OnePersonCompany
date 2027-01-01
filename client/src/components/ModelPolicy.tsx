/**
 * THE LOAD-BALANCING POLICY, AS FOUR CONTROLS AND A LIVE READOUT.
 *
 * It is a settings block rather than a dashboard card because it is the one
 * thing on these pages that CHANGES the machine's behaviour rather than
 * describing it: series or parallel, how many at once, which endpoint next,
 * and how long to wait. The server owns the rules — models/policy.ts refuses a
 * concurrency of 0 and a two-second timeout with a sentence each — and this
 * shows the refusal rather than duplicating the check, for the reason every
 * credential form here shows the provider's own words: a second copy of a rule
 * is a second thing to get out of step.
 *
 * WHY THE GATE READOUT SITS BESIDE THE CONTROLS AND NOT ON A DASHBOARD. "In
 * flight" and "queued" are the only way to tell that a setting DID something.
 * A concurrency raised from 1 to 4 looks identical to a concurrency that was
 * never saved, until four calls are in flight instead of one and the queue is
 * empty. It is polled while the panel is open, and the poll is cheap by
 * construction: the server answers it without decrypting anything.
 *
 * TWO NUMBERS RATHER THAN ONE, and it is the same distinction `queuedMs`
 * carries on every reply: "the model is slow" and "the queue is long" are
 * different complaints with different fixes, and a single "busy" figure
 * covering both would send the owner to buy a GPU when the answer was to raise
 * a number.
 */
import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { StateWord } from "@/components/integrations/Instance";
import { Choice } from "@/components/settings/Choice";
import { SaveNote } from "@/components/settings/SettingField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, type ModelPolicy, type ModelProvider, type ProviderId } from "@/lib/api";

/** How often the gate is re-read while a panel is open. Two seconds is fast
 *  enough that a completion fired from another tab is visible and slow enough
 *  that a page left open overnight is a few thousand indexed reads rather than
 *  a busy loop. */
export const GATE_POLL_MS = 2_000;

const MODES: { id: ModelPolicy["mode"]; label: string; note: string }[] = [
  {
    id: "series",
    label: "Series",
    note: "One at a time, across everything on this box: chat, runs, collectors and the managed agent, which calls the provider through this box's relay. The right default for a single GPU: two completions at once halve the speed of both and can run the card out of memory.",
  },
  {
    id: "parallel",
    label: "Parallel",
    note: "Up to the concurrency below, shared by everything on this box including the managed agent. What a hosted API such as FreeLLMAPI wants, and what two local boxes want.",
  },
];

const BALANCES: { id: ModelPolicy["balance"]; label: string; note: string }[] = [
  {
    id: "round-robin",
    label: "Round-robin",
    note: "The next endpoint in order, busy or not.",
  },
  {
    id: "least-busy",
    label: "Least-busy",
    note: "Whichever has the fewest calls in flight right now.",
  },
];

export function PolicyControls({
  provider,
  onChanged,
}: {
  provider: ModelProvider;
  /** Called with the whole providers document the server answers with, so the
   *  page above can redraw every provider — changing one policy changes the
   *  gate figures nothing else was watching. */
  onChanged: (id: ProviderId) => void;
}) {
  const p = provider.policy;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  /*
    THE TWO NUMERIC FIELDS ARE UNCONTROLLED, WITH A KEY OFF THE SERVER'S VALUE.

    A controlled input driven straight off the fetched document fights the
    owner for the caret: this panel polls every couple of seconds, and every
    poll would put the stored number back under a half-typed one. Holding a
    draft in state instead needs the draft RESET when the server's value
    changes — another tab, or this panel's own save — and doing that in an
    effect is a setState during render's aftermath, which is a cascading
    render and a lint warning that is right.

    So the field is uncontrolled and its `key` is the server's value. React
    remounts it — with the new number in it — exactly when that number changes,
    and leaves the draft alone the rest of the time. No effect, no second
    render, and the reset happens for the one reason it should.
  */
  const seconds = Math.round(p.timeoutMs / 1000);

  async function save(patch: Partial<ModelPolicy>) {
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      await api.setModelPolicy(provider.id, patch);
      setSaved(true);
      onChanged(provider.id);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      await api.clearModelPolicy(provider.id);
      onChanged(provider.id);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6">
      <div role="group" aria-label="How many at once">
        <div className="type-card mb-1.5">How many at once</div>
        <div className="-mx-3 grid gap-1 md:grid-cols-2">
          {MODES.map((m) => (
            <Choice
              key={m.id}
              disabled={busy}
              onClick={() => void save({ mode: m.id })}
              selected={p.mode === m.id}
              title={m.label}
              note={m.note}
            />
          ))}
        </div>
      </div>

      <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
        <div>
          <Label htmlFor={`${provider.id}-concurrency`} className="mb-1.5">Concurrency</Label>
          <Input
            key={`concurrency-${p.concurrency}`}
            id={`${provider.id}-concurrency`}
            inputMode="numeric"
            defaultValue={String(p.concurrency)}
            disabled={busy || p.mode === "series"}
            onBlur={(e) => {
              const n = Number(e.currentTarget.value);
              if (n !== p.concurrency) void save({ concurrency: n });
            }}
          />
          <p className="type-meta text-muted-foreground mt-1.5">
            {p.mode === "series"
              ? "Ignored in series: series is a ceiling of one."
              : "1 to 64. Not a limit of this box: the point past which a number is a typo."}
          </p>
        </div>

        <div>
          <Label htmlFor={`${provider.id}-timeout`} className="mb-1.5">Timeout (seconds)</Label>
          <Input
            key={`timeout-${seconds}`}
            id={`${provider.id}-timeout`}
            inputMode="numeric"
            defaultValue={String(seconds)}
            disabled={busy}
            onBlur={(e) => {
              const n = Math.round(Number(e.currentTarget.value) * 1000);
              if (n !== p.timeoutMs) void save({ timeoutMs: n });
            }}
          />
          <p className="type-meta text-muted-foreground mt-1.5">
            5 to 600. A local model warming up can take a while. Past ten minutes a hung endpoint is
            holding a socket nobody is waiting on.
          </p>
        </div>
      </div>

      {/* THE BALANCE ONLY MEANS ANYTHING WITH SEVERAL ENDPOINTS, and with one
          it is drawn disabled with the reason rather than hidden. Hiding it
          would make "how do I spread across two boxes" a question with no
          visible answer until the second box exists. */}
      <div role="group" aria-label="Which endpoint takes the next call">
        <div className="type-card mb-1.5">Which endpoint takes the next call</div>
        <div className="-mx-3 grid gap-1 md:grid-cols-2">
          {BALANCES.map((b) => (
            <Choice
              key={b.id}
              disabled={busy || provider.endpoints < 2}
              onClick={() => void save({ balance: b.id })}
              selected={p.balance === b.id}
              title={b.label}
              note={b.note}
            />
          ))}
        </div>
        {provider.endpoints < 2 && (
          <p className="type-meta text-muted-foreground mt-1.5">
            One endpoint, so both rules pick the same one. This matters from the second endpoint
            onwards.
          </p>
        )}
      </div>

      <div className="flex min-h-7 flex-wrap items-center gap-x-3 gap-y-1">
        <span className="type-small text-muted-foreground">
          {provider.policyIsDefault
            ? `Nothing set. These are the defaults for ${provider.id}: ` +
              `${provider.policyDefaults.mode}, ${provider.policyDefaults.concurrency} at once.`
            : "Your settings, not the defaults."}
        </span>
        {!provider.policyIsDefault && (
          <Button variant="outline" size="xs" disabled={busy} onClick={() => void reset()}>
            <RotateCcw className="size-3.5" strokeWidth={1.8} />
            Back to the default
          </Button>
        )}
        <SaveNote saved={saved} problem={problem} />
      </div>
    </div>
  );
}

/**
 * What the limiter is doing this second.
 *
 * `inFlight` counts calls that have a slot; `queued` counts calls waiting for
 * one. A provider with a queue and a low concurrency is a provider whose
 * setting is the bottleneck; a provider with calls in flight and no queue and
 * slow replies is a slow model. The page can say which, which is the whole
 * point of reporting both.
 */
export function GateReadout({ provider }: { provider: ModelProvider }) {
  const { inFlight, queued } = provider.gate;
  return (
    <StateWord tone={queued > 0 ? "warn" : inFlight > 0 ? "ok" : "idle"}>
      {inFlight === 0 && queued === 0
        ? "Idle"
        : `${inFlight} in flight${queued ? `, ${queued} queued` : ""}`}
    </StateWord>
  );
}
