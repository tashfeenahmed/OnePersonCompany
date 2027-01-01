import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Settings2 } from "lucide-react";
import { Panel, SectionHeading } from "@/components/Panel";
import { ViewSwitch } from "@/components/studio/TabBody";
import { SettingField } from "@/components/studio/SettingField";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApi } from "@/hooks/useApi";
import { useStore } from "@/lib/store";
import { VentureMark } from "@/components/VentureChrome";
import { plain } from "@/lib/plain";
import { synthesisApi, type SynthesisDoc } from "./api";
import { humanWhen, relative } from "./explain";
import { Fact } from "./WorkflowParts";

const VIEWS = [
  { key: "all", label: "All" },
  { key: "filed", label: "Filed" },
  { key: "dropped", label: "Refused" },
] as const;

/**
 * THE PROPOSALS THE "FIND THE NEXT ACTIONS" STEP MADE, BOTH HALVES.
 *
 * The refused ideas are shown beside the filed ones, and that is the point of
 * the tab: a pass that files two out of nine and hides the seven is one the
 * owner cannot calibrate — he cannot tell whether it considered the obvious
 * thing and refused it, or never thought of it.
 */
export function ProposalsTab() {
  const doc = useApi(() => synthesisApi.all({ limit: 60 }), []);
  const { state } = useStore();
  const [view, setView] = useState<(typeof VIEWS)[number]["key"]>("all");

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">{plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-body text-muted-foreground">Reading the proposals…</p>;
  const { proposals, next, coverage, notes, filed, dropped } = doc.data;
  const shown = view === "all" ? proposals : proposals.filter((p) => (p.verdict === "filed") === (view === "filed"));
  const off = coverage.filter((c) => !c.proposalsOn).length;

  return (
    <div className="flex flex-col gap-8">
      <Panel as="div" className="flex flex-wrap items-start gap-x-10 gap-y-4">
        <dl className="contents">
          <Fact label="Filed to the board"><span className="type-figure-sm">{filed}</span></Fact>
          <Fact label="Refused by the checks"><span className="type-figure-sm">{dropped}</span></Fact>
          <Fact label="Ventures reviewed so far">
            <span className="type-figure-sm">{coverage.filter((c) => c.lastPassAt).length} of {coverage.length}</span>
            {off > 0 && <span className="type-meta text-muted-foreground block">{off} with proposals switched off</span>}
          </Fact>
          <Fact label="Next in line">{next.map((n) => n.name).join(", ") || "Nothing"}</Fact>
        </dl>
        <Button asChild variant="ghost" size="sm" className="ml-auto">
          <Link to="/workflows/editor">
            <Settings2 />
            Proposal settings
          </Link>
        </Button>
      </Panel>

      <section>
        <SectionHeading
          className="mb-2"
          info={plain(notes.dropped, ". ")}
          actions={<ViewSwitch label="Which proposals" value={view} onChange={setView} options={VIEWS} />}
        >
          Proposals
        </SectionHeading>
        {shown.length === 0 ? (
          <p className="type-body text-muted-foreground">
            {proposals.length
              ? "None of the latest proposals are in this list."
              : "Nothing has been proposed yet. The Find-the-next-actions step proposes ideas each night, and it can be run for one venture from that venture's page."}
          </p>
        ) : (
          <Panel as="div">
            <ul className="flex flex-col gap-6">
              {shown.map((p) => {
                const v = state.ventures.find((x) => x.id === p.ventureId);
                return (
                  <li key={p.id} className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <h3 className="type-card min-w-0">{p.title}</h3>
                      <Badge variant={p.verdict === "filed" ? "ok" : "muted"}>{p.verdict === "filed" ? "Filed" : "Refused"}</Badge>
                      <span className="type-meta text-muted-foreground ml-auto flex shrink-0 items-center gap-1.5 max-sm:order-last max-sm:ml-0 max-sm:basis-full" title={humanWhen(p.at)}>
                        {v && <VentureMark venture={v} size={14} />}
                        {p.venture ?? "venture deleted"}, {relative(p.at)}
                      </span>
                    </div>
                    <div className="mt-1 flex max-w-[84ch] flex-col gap-1">
                      {p.why && <p className="type-small">{plain(p.why)}</p>}
                      {p.evidenceLine && <p className="type-small text-muted-foreground">Evidence: {plain(p.evidenceLine.replace(/^-\s+/, ""))}</p>}
                      {p.reason && <p className="type-small text-muted-foreground">Refused because: {plain(p.reason)}</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Panel>
        )}
      </section>
    </div>
  );
}

/**
 * THE DIALS, ON THE STEPS & SCHEDULE TAB. They are settings on the
 * `synthesis` pseudo-plugin, which has no entry on the Integrations page
 * because it holds no credential — so they live beside the workflow step
 * they govern.
 */
export function SynthesisSettings() {
  const doc = useApi(() => synthesisApi.all({ limit: 1 }), []);
  if (doc.error) return <p role="alert" className="type-small text-bad-ink">{plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-small text-muted-foreground">Reading…</p>;
  const { config } = doc.data;
  return (
    <SynthesisForm
      key={`${config.venturesPerNight}:${config.perVenture}:${config.perNight}:${config.repeatDays}:${config.model}`}
      config={config}
      onSaved={() => doc.reload()}
    />
  );
}

/**
 * THE SYNTHESIS DIALS.
 *
 * Four values, all of them decisions rather than credentials, all of them about
 * how much of the owner's morning this pass is allowed to fill. They are stored
 * on the `synthesis` pseudo-plugin and validated once on the server, which is
 * why this form does no checking of its own beyond keeping the boxes small —
 * a second validator here would be a second set of rules to keep in step.
 */
function SynthesisForm({
  config,
  onSaved,
}: {
  config: SynthesisDoc["config"];
  onSaved: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({
    "ventures-per-night": String(config.venturesPerNight),
    "per-venture": String(config.perVenture),
    "per-night": String(config.perNight),
    "repeat-days": String(config.repeatDays),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState<boolean | null>(null);
  const set = (k: string, v: string) => setValues((old) => ({ ...old, [k]: v }));

  return (
    <fieldset disabled={saving} className="flex min-w-0 flex-col items-start gap-4">
      <div className="grid w-full grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-4">
        <SettingField label="Ventures a night" hint={`Default ${config.defaults.venturesPerNight}`}>
          <Input value={values["ventures-per-night"]} onChange={(e) => set("ventures-per-night", e.target.value)} />
        </SettingField>
        <SettingField label="Most for one venture" hint={`Default ${config.defaults.perVenture}`}>
          <Input value={values["per-venture"]} onChange={(e) => set("per-venture", e.target.value)} />
        </SettingField>
        <SettingField label="Most in one night" hint={`Default ${config.defaults.perNight}`}>
          <Input value={values["per-night"]} onChange={(e) => set("per-night", e.target.value)} />
        </SettingField>
        <SettingField label="Days before repeating an idea" hint={`Default ${config.defaults.repeatDays}`}>
          <Input value={values["repeat-days"]} onChange={(e) => set("repeat-days", e.target.value)} />
        </SettingField>
      </div>
      <p className="type-small text-muted-foreground max-w-[84ch]">
        Each venture in the rotation costs one model call over its whole evidence packet, so the first box is the main
        dial on what a night spends. Uses your shared LLM selection from the sidebar.
      </p>
      <Button
        size="sm"
        disabled={saving}
        onClick={() => {
          setSaving(true);
          setError(null);
          synthesisApi
            .saveConfig(values)
            .then((r) => {
              setConnected(r.connected);
              onSaved();
            })
            .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
            .finally(() => setSaving(false));
        }}
      >
        {saving && <Loader2 className="animate-spin" />}
        Save
      </Button>
      {error && <p role="alert" className="type-small text-bad-ink">{plain(error)}</p>}
      {connected === false && (
        <p role="alert" className="type-small text-warn-ink">
          Saved, but the synthesis plugin still reads as not connected. No venture will be read until it is.
        </p>
      )}
    </fieldset>
  );
}
