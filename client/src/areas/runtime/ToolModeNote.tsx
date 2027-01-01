import { useState } from "react";
import { Link } from "react-router-dom";
import { StateWord, type Tone } from "@/components/integrations/Instance";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { useModelProviders } from "@/hooks/useModelProviders";
import { runtimeApi } from "@/lib/api/runtime";
import { plain } from "@/lib/plain";

/**
 * WHAT THIS CONNECTION ACTUALLY GIVES YOU — text, or tools.
 *
 * WHY THIS SENTENCE HAS TO BE ON THIS PAGE. Connecting a model key used to
 * give a chat that could talk and could not look anything up, and nothing said
 * so: the owner pasted a key, asked "what did Stripe collect last week", and
 * got a confident answer assembled out of the model's own head. The gap
 * analysis called that out as its own row. Half the fix is the tool loop; the
 * other half is this line, because a model that CANNOT call tools still exists
 * and an owner is entitled to know which one they have before they trust an
 * answer.
 *
 * IT IS A MEASUREMENT, NOT A CLAIM ABOUT THE PROVIDER. "OpenAI supports
 * function calling" is true of the company and useless about the model behind
 * a router. So the page prints what a probe found, when, and says "not
 * measured" when there has been none — never the flattering guess.
 *
 * THE THIRD STATE IS NOT A VERDICT. A probe that could not be run (endpoint
 * down, key refused) says so and offers the button again. Drawing that as
 * "text-only" would blame a model for a network.
 */
const TONE: Record<string, Tone> = { tools: "ok", text: "warn", error: "idle" };

const WORD: Record<string, string> = {
  tools: "Tools",
  text: "Text only",
  error: "Not measured",
};

export function ToolModeNote() {
  const { data: providers } = useModelProviders();
  const current = providers?.providers.find(p => p.live);
  const doc = useApi(() => runtimeApi.tools(), [current?.id, current?.model]);
  const { reload } = doc;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (doc.error || !doc.data) return null;
  const d = doc.data;
  const mode = d.mode ?? null;

  async function measure() {
    setBusy(true);
    setProblem(null);
    try {
      await runtimeApi.probe();
      reload();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel className="type-small">
      <div className="flex min-h-7 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h3 className="type-card">What this connection gives</h3>
        <StateWord tone={mode ? TONE[mode] ?? "idle" : "idle"}>{mode ? WORD[mode] : "Not measured"}</StateWord>
        {d.stale && <span className="type-meta text-muted-foreground">measured over a week ago</span>}
        <Button
          variant="outline"
          size="sm"
          className="ml-auto"
          disabled={busy || !d.provider}
          onClick={() => void measure()}
        >
          {busy ? "Checking…" : mode ? "Check again" : "Check now"}
        </Button>
      </div>

      <p className="text-muted-foreground mt-1">{plain(d.why)}</p>
      {d.detail && <p className="text-muted-foreground mt-1">{plain(d.detail)}</p>}
      {problem && <p role="alert" className="text-bad-ink mt-1">{plain(problem)}</p>}

      <p className="type-meta text-muted-foreground mt-2">
        {d.model ? `${mode ? "Measured for" : "For"} ${d.provider}, ${d.model}` : "No model named on this provider"}
        {d.measuredAt ? `, ${d.measuredAt.slice(0, 16).replace("T", " ")} UTC` : ""}.{" "}
        {d.settings.tools
          ? `At most ${d.settings.maxToolCalls} tool calls and ${d.settings.toolSeconds}s per turn, ` +
            (d.settings.actions ? "writes allowed (irreversible actions refused)" : "reads only")
          : "Tool use switched off"}
        .{" "}
        <Link className="text-foreground underline underline-offset-2" to="/plugins/runtime">
          Change
        </Link>
      </p>
    </Panel>
  );
}
