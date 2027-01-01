import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useApi } from "@/hooks/useApi";
import { call } from "@/lib/api";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { PageHeader } from "@/components/PageHeader";
import { Panel, PanelHeader } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { PacePanel, DormantPanel } from "@/components/insights/InsightPanels";
import { Field, PageBody, Problem, Quiet } from "@/components/ventures/PageBody";
import { day as shortDay } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import type { InsightSettings, InsightsReport } from "../../../shared/insights";

type FieldRow = [keyof Omit<InsightSettings, "anomalyEnabled">, string, number, number, number];
const GROUPS: { title: string; fields: FieldRow[] }[] = [
  {
    title: "Unusual changes",
    fields: [
      ["baselineDays", "Baseline days", 14, 90, 1],
      ["minSamples", "Minimum measured days", 7, 90, 1],
      ["sensitivity", "Sensitivity (higher means fewer alerts)", 1.5, 10, 0.5],
      ["minChangePercent", "Minimum change (%)", 0, 1000, 1],
      ["minAbsoluteChange", "Minimum change (units)", 0, 1000000, 1],
    ],
  },
  {
    title: "Dormant ventures",
    fields: [
      ["dormantDays", "Lookback (days)", 7, 90, 1],
      ["dormantViews", "Active if views reach", 1, 100000000, 1],
      ["dormantSignups", "Active if signups reach", 1, 1000000, 1],
    ],
  },
  {
    title: "Infrastructure timeline",
    fields: [
      ["diskPercent", "Disk threshold (%)", 1, 100, 1],
      ["gpuBusyPercent", "GPU busy threshold (%)", 1, 100, 1],
    ],
  },
];

const reading = (n: number | null) =>
  n === null ? "-" : new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(n);

/** What came of a save, kept beside the form it was pressed in. */
type Outcome = { form: "settings" | "import"; text: string; failed?: boolean };

export function Insights() {
  const { data, error, reload } = useApi(() => call<InsightsReport>("/insights"), []);
  const [settings, setSettings] = useState<InsightSettings | null>(null);
  const [json, setJson] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [busy, setBusy] = useState(false);
  const current = settings ?? data?.settings;

  async function write(form: Outcome["form"], fn: () => Promise<unknown>, success: string) {
    setBusy(true);
    setOutcome(null);
    try {
      await fn();
      reload();
      setOutcome({ form, text: success });
      window.dispatchEvent(new Event("opc:data-changed"));
    } catch (e) {
      setOutcome({ form, text: e instanceof Error ? e.message : String(e), failed: true });
    } finally {
      setBusy(false);
    }
  }

  const saveSettings = (e: FormEvent) => {
    e.preventDefault();
    void write("settings", async () => {
      await call("/insights/settings", { method: "PATCH", body: JSON.stringify(current) });
      setSettings(null);
    }, "Settings saved.");
  };
  const importSeries = (e: FormEvent) => {
    e.preventDefault();
    void write("import", async () => {
      const source = JSON.parse(json);
      await call("/insights/sources", { method: "POST", body: JSON.stringify(source) });
      setJson("");
    }, "Daily series imported. The next alert check will evaluate it.");
  };
  const said = (form: Outcome["form"]) => outcome?.form === form && (
    outcome.failed
      ? <Problem>{outcome.text}</Problem>
      : <p role="status" className="type-small text-muted-foreground">{outcome.text}</p>
  );

  /* What is off its usual range comes first, or there is no reason to read
     past the heading. */
  const watched = data?.anomalies ?? [];
  const unusual = watched.filter((a) => a.result.state === "anomaly");

  return (
    <>
      <PageHeader
        title="Workspace insights"
        info={<p>Measured trends, quiet ventures and unusual changes from your connected data.</p>}
        actions={
          <>
            <Button asChild variant="ghost" size="sm"><Link to="/alerts">Alert incidents</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link to="/activity/journal">Work journal</Link></Button>
            <Button asChild variant="ghost" size="sm"><Link to="/activity/infrastructure" title="Infrastructure timeline">Infrastructure</Link></Button>
          </>
        }
      />
      <PageBody className="gap-4">
        {error && <Problem>{error}</Problem>}
        {!data && !error && <Quiet>Loading insights…</Quiet>}
        {data && (
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <Panel>
                <PanelHeader level="h2" title="At this pace" className="mb-2" />
                <PacePanel pace={data.pace} />
              </Panel>

              <Panel>
                <PanelHeader
                  level="h2"
                  title="Unusual changes"
                  info={
                    <>
                      <p>Complete daily traffic, signup and custom measurements are checked after collection.</p>
                      <p className="text-muted-foreground">Active incidents retain their original baseline until recovery. Disable individual watches in Alerts.</p>
                    </>
                  }
                  meta={watched.length > 0 && `${watched.length} watched, ${unusual.length ? `${unusual.length} unusual` : "none unusual"}`}
                  className="mb-2"
                />
                {watched.length === 0 ? (
                  <Quiet>Connect analytics or user data, or import a daily series.</Quiet>
                ) : (
                  <ul>
                    {[...unusual, ...watched.filter((a) => !unusual.includes(a))].map((a) => {
                      const off = unusual.includes(a);
                      return (
                        <li key={a.id} className="type-small flex min-h-8 items-baseline gap-3 py-1">
                          <span className="min-w-0 flex-1 truncate">{plain(a.label, ": ")}</span>
                          {a.result.reason ? (
                            <span className="text-muted-foreground min-w-0 text-right">{plain(a.result.reason)}</span>
                          ) : (
                            <span className={cn("shrink-0 tabular-nums", off && "font-medium")}>{reading(a.result.value)}</span>
                          )}
                          <span className={cn("shrink-0 sm:w-16", off ? "text-warn-ink" : "text-muted-foreground")}>{off ? "unusual" : a.result.state}</span>
                          <span className="text-muted-foreground w-14 shrink-0 text-right tabular-nums max-sm:hidden">{shortDay(a.result.day, { nullText: "-" })}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Panel>
            </div>

            <div className="flex min-w-0 flex-col gap-4">
              <Panel>
                <PanelHeader
                  level="h2"
                  title="Dormant ventures"
                  info={
                    <>
                      <p>Ventures with enough measured history, low activity, no tracked work and no reported revenue.</p>
                      <p className="text-muted-foreground">Unknown data stays visible. Revenue checks conservatively include the months touched by the lookback.</p>
                    </>
                  }
                  className="mb-1.5"
                />
                <DormantPanel ventures={data.dormancy} costs={data.dormantCosts} complete={data.dormantCostsComplete} />
              </Panel>

              {current && (
                <Panel>
                  <form className="grid gap-5" onSubmit={saveSettings}>
                    <PanelHeader
                      level="h2"
                      title="Detection settings"
                      info={<p>Existing incident bounds stay fixed when sensitivity changes.</p>}
                    />
                    <label className="type-small flex items-center gap-3">
                      <span className="min-w-0 flex-1">Automatically watch daily data for unusual changes</span>
                      <Switch checked={current.anomalyEnabled} onCheckedChange={(on) => setSettings({ ...current, anomalyEnabled: on })} />
                    </label>
                    {GROUPS.map((group) => (
                      <fieldset key={group.title} className="grid gap-2.5">
                        <legend className="type-card mb-2.5">{group.title}</legend>
                        {group.fields.map(([key, label, min, max, step]) => (
                          <label key={key} className="type-small text-muted-foreground flex items-center justify-between gap-3">
                            <span className="min-w-0">{label}</span>
                            <Input
                              type="number"
                              min={min}
                              max={max}
                              step={step}
                              value={current[key]}
                              onChange={(e) => setSettings({ ...current, [key]: Number(e.target.value) })}
                              required
                              className="text-foreground h-8 w-24 shrink-0 text-right tabular-nums"
                            />
                          </label>
                        ))}
                      </fieldset>
                    ))}
                    <div className="flex flex-wrap items-center gap-3">
                      <Button disabled={busy || !settings}>Save settings</Button>
                      {said("settings")}
                    </div>
                  </form>
                </Panel>
              )}

              <Panel>
                <PanelHeader level="h2" title="Connected series" />
                <Disclosure className="mt-1" summary={`${data.sources.length} daily data sources`}>
                  <ul className="flex flex-col gap-3">
                    {data.sources.map((s) => (
                      <li key={s.id} className="type-small">
                        <p>{plain(s.label, ": ")}</p>
                        <p className="type-meta text-muted-foreground">
                          {s.source}, {s.unit}. {s.completeThrough ? `Complete through ${shortDay(s.completeThrough, { nullText: "-" })}` : "Complete through not reported"}
                          {s.unavailable ? `. ${plain(s.unavailable)}` : ""}
                        </p>
                      </li>
                    ))}
                  </ul>
                </Disclosure>
              </Panel>

              <Panel>
                <form className="grid gap-3" onSubmit={importSeries}>
                  <Field
                    label="Bring your own daily data"
                    htmlFor="daily-json"
                    hint={
                      <InfoHint label="The format" text="The format, and how to send it from a script" wide>
                        <p>Use the same source id for later updates. Metric: mrr, users, signups, pageviews or custom.</p>
                        <p>Supply actual collection time, complete days, and null for missing values. MRR sources each use one currency.</p>
                        <p className="text-muted-foreground">Scripts can send the same JSON to POST /api/insights/sources with your normal API authentication.</p>
                      </InfoHint>
                    }
                  >
                    <Textarea
                      id="daily-json"
                      aria-label="Daily data JSON"
                      rows={7}
                      value={json}
                      onChange={(e) => setJson(e.target.value)}
                      className="type-small font-mono"
                      placeholder={'{"id":"my-product-users","label":"My product users","metric":"users","unit":"users","ventureId":null,"observedAt":"ISO collection timestamp","completeThrough":"YYYY-MM-DD","points":[{"day":"YYYY-MM-DD","value":123}]}'}
                    />
                  </Field>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button variant="outline" disabled={busy || !json.trim()}>Import daily series</Button>
                    {said("import")}
                  </div>
                </form>
              </Panel>

              {data.notes.length > 0 && <div className="type-meta text-muted-foreground space-y-1">{data.notes.map((n) => <p key={n}>{plain(n)}</p>)}</div>}
            </div>
          </div>
        )}
      </PageBody>
    </>
  );
}
