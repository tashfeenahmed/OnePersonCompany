import { useState } from "react";
import { Eye, Loader2, ScanEye } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Panel, SectionHeading } from "@/components/Panel";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";
import { seoopsApi } from "@/lib/api/seoops";

/**
 * WHAT A MODEL SEES — kept in its own block under the measured checks, and
 * never in the same table.
 *
 * The Shots QA table above is arithmetic: a variance over the PNG's pixels, a
 * pair of dimensions, a title matched against a list of error wordings. It can
 * be wrong about a page and it cannot be wrong about what it measured. What is
 * below is an opinion. Drawing them in one row of dots would make the second
 * look like more of the first, so this is a separate section with its own
 * words — ok, broken, unsure — and its own reminder of what it is.
 *
 * THREE STATES FOR THE CAPABILITY AND THE MIDDLE ONE IS THE POINT. `true` is
 * "images accepted", `false` is "the model refused an image", and `null` is
 * "the probe did not complete, so nothing is known either way". A page that
 * drew null as "not supported" would send the owner off to change a model that
 * was never the problem.
 */
const TONE: Record<string, { tone: "ok" | "destructive" | "warn"; word: string }> = {
  ok: { tone: "ok", word: "OK" },
  broken: { tone: "destructive", word: "Broken" },
  unsure: { tone: "warn", word: "Unsure" },
};

const Spinner = () => <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" strokeWidth={1.8} />;

export function VisualQaSection() {
  const doc = useApi(() => seoopsApi.vision(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function act(fn: () => Promise<unknown>, key: string) {
    setBusy(key);
    setProblem(null);
    try {
      await fn();
      doc.reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">Visual QA is not answering: {doc.error}</p>;
  if (!doc.data) return null;
  const d = doc.data;
  const opted = d.ventures.filter((v) => v.optedIn);
  const judged = d.ventures.filter((v) => v.verdict);
  const kept = judged.length - opted.filter((v) => v.verdict).length;

  return (
    <section className="pt-3">
      <SectionHeading
        info={<><p>These are a model's opinions of the same pictures, not measurements.</p>{d.notes.map((n) => <p key={n}>{plain(n)}</p>)}</>}
      >
        What a model sees
      </SectionHeading>

      <p className="type-small text-muted-foreground mt-1 mb-3 max-w-[84ch]">
        <Badge className="mr-1.5" variant={d.capability.supportsImages === true ? "ok" : d.capability.supportsImages === false ? "destructive" : "muted"}>
          {d.capability.supportsImages === true
            ? "Images accepted"
            : d.capability.supportsImages === false
              ? "Images refused"
              : "Images: not known"}
        </Badge>
        {plain(d.capability.detail)}
        {d.capability.probedAt && ` Probed ${ago(d.capability.probedAt)}.`}
      </p>

      <div className="mb-3 flex flex-wrap gap-1.5">
            <Button variant="outline" size="sm" disabled={busy === "probe"} onClick={() => void act(() => seoopsApi.probe(), "probe")}>
              {busy === "probe" ? <Spinner /> : <ScanEye className="size-3.5" strokeWidth={1.8} />}
              Probe for image input
            </Button>
            <Button variant="outline" size="sm" disabled={busy === "run" || !opted.length} onClick={() => void act(() => seoopsApi.runVision(), "run")}>
              {busy === "run" ? <Spinner /> : <Eye className="size-3.5" strokeWidth={1.8} />}
              Look at {opted.length} opted-in venture{opted.length === 1 ? "" : "s"}
            </Button>
      </div>

      {problem && <p role="alert" className="type-body text-bad-ink mb-3">{problem}</p>}

      {!opted.length ? (
        <p className="type-body text-muted-foreground max-w-[76ch]">
          No venture is opted in, so nothing is looked at and nothing is spent. Add slugs to “Vision ventures” under
          Integrations, SEO Ops.
        </p>
      ) : (
        <Panel as="div" className="space-y-3">
          {opted.map((v) => (
            <div key={v.ventureId}>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span className="type-body font-medium">{v.venture}</span>
                <Badge variant={(v.verdict && TONE[v.verdict]?.tone) || "muted"}>{v.verdict ? (TONE[v.verdict]?.word ?? v.verdict) : "Not judged"}</Badge>
                <span className="type-small text-muted-foreground sm:ml-auto">
                  {v.shotTs ? `about the capture of ${ago(v.shotTs)}` : "no capture"}
                  {v.model ? ` · ${v.model}` : ""}
                </span>
              </div>
              {v.issues.map((issue) => (
                <p key={`${issue.kind}-${issue.where}`} className="type-small text-muted-foreground mt-0.5">
                  <span className="text-foreground">{plain(issue.kind)}:</span> {plain(issue.where)} (confidence {issue.confidence})
                </p>
              ))}
              {v.error && <p className="type-small text-bad-ink mt-0.5">{v.error}</p>}
            </div>
          ))}
        </Panel>
      )}

      {judged.length > 0 && opted.length !== judged.length && (
        <p className="type-small text-muted-foreground mt-2">
          {kept} {kept === 1 ? "venture has" : "ventures have"} a stored verdict but {kept === 1 ? "is" : "are"} no longer
          opted in. {kept === 1 ? "The verdict is" : "Their verdicts are"} kept, about the capture named on each.
        </p>
      )}
    </section>
  );
}
