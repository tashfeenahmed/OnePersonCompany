import { useEffect, useState } from "react";
import { Panel } from "@/components/Panel";
import { SaveNote } from "@/components/settings/SettingField";
import { Section } from "@/components/settings/Section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApi } from "@/hooks/useApi";
import { call } from "@/lib/api";
import { plain } from "@/lib/plain";

/** Three things a job can use up, and the four limits on each. */
const GROUPS: { title: string; fields: [key: string, label: string][] }[] = [
  {
    title: "Time and calls",
    fields: [
      ["runSeconds", "Maximum job runtime (seconds, 0 = no limit)"],
      ["runCalls", "Model calls per job"],
      ["dailyCalls", "Model calls per UTC day"],
      ["automationDailyCalls", "Scheduled model calls per UTC day"],
    ],
  },
  {
    title: "Tokens",
    fields: [
      ["maxOutputTokens", "Maximum output tokens per model call"],
      ["runTokens", "Token budget per job"],
      ["dailyTokens", "Daily token budget"],
      ["ventureDailyTokens", "Daily token budget per venture"],
    ],
  },
  {
    title: "Dollars",
    fields: [
      ["usdPerMillion", "Price ceiling: USD per million tokens"],
      ["runUsd", "Dollar budget per job"],
      ["dailyUsd", "Daily dollar budget"],
      ["ventureDailyUsd", "Daily dollar budget per venture"],
    ],
  },
];

type Doc = {
  budgets: Record<string, number>;
  usage: { runId: string; calls: number; tokens: number; usd: number; estimatedCalls: number }[];
};

export function BudgetSettings() {
  const doc = useApi(() => call<Doc>("/runs/controls"));
  const [form, setForm] = useState<Record<string, number> | null>(null);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  useEffect(() => { if (doc.data) setForm(doc.data.budgets); }, [doc.data]);

  async function save() {
    setBusy(true);
    setSaved(false);
    setProblem(null);
    try {
      await call("/runs/controls", { method: "PUT", body: JSON.stringify({ budgets: form }) });
      setSaved(true);
      doc.reload();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  const usage = doc.data?.usage ?? [];
  const rows = all ? usage : usage.slice(0, 12);

  return (
    <div className="grid gap-4">
      <Section
        title="Job and automation budgets"
        hint="Zero means no limit for tokens and dollars. Zero model calls stops model work."
        info={
          <>
            <p>Limits include requests already in progress. Failed requests keep their usage reservations.</p>
            <p>
              Dollar accounting uses your price ceiling, so set it at least as high as your model's
              input and output prices. These are estimates, not provider billing totals.
            </p>
            <p>
              Agents with unmetered tools, video jobs and screenshot QA cannot run with token or
              dollar limits enabled. Their costs cannot be bounded by this app.
            </p>
            <p>Daily allowances reset at midnight UTC.</p>
          </>
        }
      >
        {doc.error && <p role="alert" className="type-small text-bad-ink">{plain(doc.error)}</p>}
        {form && (
          <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <div className="grid gap-x-10 gap-y-8 lg:grid-cols-3">
              {GROUPS.map((g) => (
                <fieldset key={g.title} className="grid min-w-0 content-start gap-4">
                  <legend className="type-small text-muted-foreground mb-3 p-0">{g.title}</legend>
                  {g.fields.map(([key, label]) => (
                    <div key={key} className="grid gap-2">
                      <Label htmlFor={`budget-${key}`} className="leading-[18px]">{label}</Label>
                      <Input
                        id={`budget-${key}`}
                        type="number"
                        min={0}
                        step={key.toLowerCase().includes("usd") ? "0.01" : "1"}
                        required
                        className="tabular-nums"
                        value={form[key] ?? 0}
                        onChange={(e) => setForm((f) => ({ ...f, [key]: Number(e.target.value) }))}
                      />
                    </div>
                  ))}
                </fieldset>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button type="submit" variant="outline" disabled={busy}>{busy ? "Saving…" : "Save limits"}</Button>
              <SaveNote saved={saved} problem={problem}>Limits saved</SaveNote>
            </div>
          </form>
        )}
      </Section>

      <Panel>
        <h2 className="type-card">Today's usage</h2>
        {usage.length ? (
          <div className="mt-3">
            <table className="type-small w-full text-left tabular-nums">
              <thead className="max-sm:hidden">
                <tr className="type-meta text-muted-foreground">
                  <th scope="col" className="pb-1.5 font-normal">Job</th>
                  {["Calls", "Tokens", "Budgeted USD", "Estimated calls"].map((h) => (
                    <th key={h} scope="col" className="pb-1.5 pl-6 text-right font-normal">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((u) => (
                  <tr key={u.runId}>
                    <td className="py-1.5 wrap-anywhere">
                      {u.runId}
                      <span className="type-meta text-muted-foreground block sm:hidden">
                        {u.calls} {u.calls === 1 ? "call" : "calls"}, {u.tokens.toLocaleString()} tokens, {u.usd.toFixed(4)} budgeted
                        USD, {u.estimatedCalls} estimated
                      </span>
                    </td>
                    <td className="py-1.5 pl-6 text-right max-sm:hidden">{u.calls}</td>
                    <td className="py-1.5 pl-6 text-right max-sm:hidden">{u.tokens.toLocaleString()}</td>
                    <td className="py-1.5 pl-6 text-right max-sm:hidden">{u.usd.toFixed(4)}</td>
                    <td className="py-1.5 pl-6 text-right max-sm:hidden">{u.estimatedCalls}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {usage.length > 12 && (
              <Button variant="outline" size="sm" className="mt-2" aria-expanded={all} onClick={() => setAll(!all)}>
                {all ? "Show fewer" : `Show all ${usage.length}`}
              </Button>
            )}
          </div>
        ) : (
          <p className="type-small text-muted-foreground mt-1">
            {doc.data ? "No job has used a model today." : doc.error ? "Not available." : "Loading…"}
          </p>
        )}
      </Panel>
    </div>
  );
}
