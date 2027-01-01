import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Download, FolderClosed, Monitor, Moon, Sun, Upload } from "lucide-react";
import { BudgetSettings } from "@/components/settings/BudgetSettings";
import { Choice } from "@/components/settings/Choice";
import { SetupChecklist } from "@/components/settings/SetupChecklist";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/PageHeader";
import { SubTabs } from "@/components/TabStrip";
import { cn } from "@/lib/utils";
import { isStoreState, useStore, type StoreState } from "@/lib/store";
import { useTheme, type Theme } from "@/lib/theme";
import { ModelsSettings } from "@/components/ModelsSettings";
import { Section } from "@/components/settings/Section";
import { PaletteSettings } from "@/components/settings/PaletteSettings";
import { BackupsSettings } from "@/components/settings/BackupsSettings";
import { CaptureSettings } from "@/components/settings/CaptureSettings";
import { CurrencySettings } from "@/components/settings/CurrencySettings";
import { StudioSettings } from "@/components/settings/StudioSettings";
import { SecuritySettings } from "@/areas/security/SecuritySettings";
import { MigrationSettings } from "@/areas/migrate/MigrationSettings";
import { DeploymentSettings } from "@/areas/deploy/DeploymentSettings";

const THEMES: { id: Theme; label: string; note: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", note: "Always light", icon: Sun },
  { id: "dark", label: "Dark", note: "Always dark", icon: Moon },
  { id: "system", label: "System", note: "Follows your computer", icon: Monitor },
];

/**
 * NINE TABS, AND WHY SOME OF THEM ARE NOT ONE.
 *
 * Models is not under General: which provider completes is the one setting
 * here that changes what the server DOES. Server is what the machine does with
 * its own disk: backups, the screenshot browser, the image model. Security is
 * the lock on the API itself, and it is the page somebody looks for by name.
 * Deployment is whether the machine runs this app when nobody is watching.
 * Migration is data arriving from ANOTHER application. Data is this browser's
 * own preferences, as a file.
 */
const TABS = [
  { key: "general", label: "General" },
  { key: "models", label: "Models" },
  { key: "budgets", label: "Usage limits" },
  { key: "appearance", label: "Appearance" },
  { key: "server", label: "Server" },
  { key: "security", label: "Security" },
  { key: "deployment", label: "Deployment" },
  { key: "migration", label: "Migration" },
  { key: "data", label: "Data" },
].map((t) => ({ ...t, to: `/settings?tab=${t.key}` }));

/** Two columns of blocks on a wide screen, one on a phone. */
const COLUMNS = "grid items-start gap-4 xl:grid-cols-2";

export function Settings() {
  const [query] = useSearchParams();
  const asked = query.get("tab");
  const tab = TABS.some((t) => t.key === asked) ? asked! : "general";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Settings"
        info={
          <>
            <p>Your workspace, appearance, models, backups and security.</p>
            <p>
              Credentials and integrations are not here. Each one lives on{" "}
              <Link to="/integrations" className="text-foreground underline underline-offset-2">
                Integrations
              </Link>
              , beside the service it belongs to.
            </p>
          </>
        }
        actions={
          <Button asChild variant="ghost" size="sm">
            <Link to="/integrations">Integrations</Link>
          </Button>
        }
      >
        <SubTabs tabs={TABS} activeKey={tab} className="mt-1.5 mb-0 -ml-2.5" />
      </PageHeader>

      <div key={tab} className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-16 md:px-7">
        <div className="w-full max-w-[1440px]">
          {tab === "general" && <GeneralSettings />}
          {tab === "models" && <ModelsSettings />}
          {tab === "budgets" && <BudgetSettings />}
          {tab === "appearance" && <AppearanceSettings />}
          {tab === "server" && (
            /* Backups first: it is the only one of the three whose absence
               can cost anything that cannot be made again. */
            <div className={COLUMNS}>
              <BackupsSettings />
              <div className="grid min-w-0 gap-4">
                <CaptureSettings />
                <StudioSettings />
              </div>
            </div>
          )}
          {tab === "security" && <SecuritySettings />}
          {tab === "deployment" && <DeploymentSettings />}
          {tab === "migration" && <MigrationSettings />}
          {tab === "data" && <DataSettings />}
        </div>
      </div>
    </div>
  );
}

/* ----------------------------------------------------------------- general */

function GeneralSettings() {
  const { state, setWorkspace } = useStore();
  const ventures = [{ id: null, name: "No venture", color: null }, ...state.ventures];
  return (
    <div className={COLUMNS}>
      <SetupChecklist />

      <div className="grid min-w-0 gap-4">
        <Section title="Workspace" hint="Your name, and the name shown for your workspace.">
          <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="owner">Your name</Label>
              <Input
                id="owner"
                value={state.workspace.owner}
                onChange={(e) => setWorkspace({ owner: e.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="ws-name">Workspace</Label>
              <Input
                id="ws-name"
                value={state.workspace.name}
                onChange={(e) => setWorkspace({ name: e.target.value })}
              />
            </div>
          </div>
        </Section>

        <CurrencySettings />

        <Section title="New chats" hint="The venture a new chat starts with.">
          <div role="group" aria-label="Default venture" className="flex flex-wrap gap-1.5">
            {ventures.map((v) => {
              const chosen = state.workspace.defaultVentureId === v.id;
              return (
                <button
                  key={v.id ?? "none"}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => setWorkspace({ defaultVentureId: v.id })}
                  className={cn(
                    "type-small focus-visible:ring-ring flex h-8 items-center gap-2 rounded-lg px-2.5 transition-colors outline-none focus-visible:ring-2",
                    chosen ? "bg-foreground text-background font-medium" : "bg-control hover:bg-control-hover",
                  )}
                >
                  {v.color ? (
                    <span className="size-2 shrink-0 rounded-[3px]" style={{ background: v.color }} aria-hidden />
                  ) : (
                    <FolderClosed className="size-3.5" strokeWidth={1.6} aria-hidden />
                  )}
                  {v.name}
                </button>
              );
            })}
          </div>
        </Section>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- appearance */

function AppearanceSettings() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="grid gap-4">
      <Section
        title="Theme"
        info="System follows your computer and keeps following it, so a machine that switches at sunset switches this too."
      >
        <div className="-mx-3 grid gap-1 sm:grid-cols-3">
          {THEMES.map(({ id, label, note, icon: Icon }) => (
            <Choice
              key={id}
              selected={theme === id}
              onClick={() => setTheme(id)}
              title={
                <span className="inline-flex items-center gap-2">
                  <Icon className="size-4" strokeWidth={1.6} aria-hidden />
                  {label}
                </span>
              }
              note={note}
            />
          ))}
        </div>
      </Section>

      <PaletteSettings />

      <Section title="Type and density" hint="The interface uses one type scale and one spacing everywhere.">
        <ul className="type-small text-muted-foreground flex flex-wrap gap-x-5 gap-y-1">
          <li>Body 14px</li>
          <li>Small text 13px</li>
          <li>Page title 22px</li>
          <li>Corner radius 10px</li>
        </ul>
      </Section>
    </div>
  );
}

/* -------------------------------------------------------------------- data */

function DataSettings() {
  const { state, importState, reset } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);

  const recovery = (() : StoreState | null => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem("opc-workspace-recovery") || "null");
      return isStoreState(saved) ? saved : null;
    } catch { return null; }
  })();

  function exportJson(value: StoreState = state, prefix = "one-person-company") {
    const blob = new Blob([JSON.stringify(value, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${prefix}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function importJson(file: File) {
    try {
      const parsed: unknown = JSON.parse(await file.text());
      // Refuse a foreign file rather than half-loading it into a blank page.
      if (!isStoreState(parsed)) {
        setNote("That file is not a workspace export.");
        return;
      }
      if (!window.confirm(`Replace preferences with “${parsed.workspace.name}”: ${parsed.dashboards.length} dashboards and ${parsed.sessions.length} session labels? Your current preferences will be saved for recovery. Ventures and integration connections stay in the server database.`)) return;
      importState(parsed);
      setNote("Preferences imported. The previous version is available below.");
    } catch (error) {
      setNote(error instanceof SyntaxError ? "That file could not be read as JSON." : "Import could not be completed. Check browser storage space; your current preferences have been kept.");
    }
  }

  function resetAll() {
    if (!window.confirm("Reset workspace preferences and dashboard layouts? A recovery copy will be saved first.")) return;
    try {
      reset();
      setNote("Workspace reset to defaults.");
    } catch {
      setNote("The recovery copy could not be saved. Free browser storage space before resetting; your preferences have been kept.");
    }
  }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem("opc-workspace-recovery") || "null");
      if (!isStoreState(saved)) { setNote("No valid recovery copy is available."); return; }
      if (!window.confirm("Restore the previous preferences? The current version will become the recovery copy.")) return;
      importState(saved); setNote("Previous preferences restored.");
    } catch { setNote("The recovery copy could not be read."); }
  }

  const stored: [number, string][] = [
    [state.ventures.length, "Ventures"],
    [state.sessions.length, "Sessions"],
    [state.dashboards.length, "Dashboards"],
    [state.dashboards.reduce((n, d) => n + d.widgets.length, 0), "Placed widgets"],
  ];

  return (
    <div className="grid gap-4">
      {note && (
        <p role="status" className="type-small bg-control rounded-xl px-4 py-2.5">{note}</p>
      )}
      <div className="grid gap-4 xl:grid-cols-2">
        <Section
          title="What is stored"
          hint="Your preferences, kept on your own server and included in its backups."
          info="This browser keeps a cached copy. Ventures and connected accounts are managed separately."
        >
          <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
            {stored.map(([value, label]) => (
              <div key={label}>
                <dt className="type-meta text-muted-foreground">{label}</dt>
                <dd className="type-figure-sm mt-0.5">{value}</dd>
              </div>
            ))}
          </dl>
        </Section>

        <Section
          title="Export and import"
          hint="Save your preferences as a file, or load them from one."
          info="An import replaces dashboard layouts and session labels. The file is checked first, and you are asked to confirm."
        >
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => exportJson()}>
              <Download className="size-[15px]" strokeWidth={1.8} />
              Export JSON
            </Button>
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <Upload className="size-[15px]" strokeWidth={1.8} />
              Import JSON
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              aria-label="Workspace export to import"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void importJson(f);
                e.target.value = "";
              }}
            />
          </div>
        </Section>

        <Section
          title="Saved recovery copy"
          hint={recovery ? "Your previous preferences. Look at them or export them before you restore." : undefined}
        >
          {recovery ? (
            <>
              <p className="type-small text-muted-foreground">
                {recovery.dashboards.map((d) => `${d.name} (${d.widgets.length} widgets)`).join(" · ")}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" onClick={() => exportJson(recovery, "one-person-company-recovery")}>
                  <Download className="size-[15px]" strokeWidth={1.8} />
                  Export recovery JSON
                </Button>
                <Button variant="outline" onClick={restore}>Restore previous preferences</Button>
              </div>
            </>
          ) : (
            <>
              <p className="type-small text-muted-foreground">No recovery copy has been saved in this browser.</p>
              <div>
                <Button variant="outline" onClick={restore}>Restore previous preferences</Button>
              </div>
            </>
          )}
        </Section>

        <Section
          title="Reset"
          hint="Go back to the default workspace name and dashboard layouts."
          info="Your ventures, chats and accounts are kept. A recovery copy is saved first."
        >
          <div>
            <Button variant="outline" className="text-bad-ink hover:text-bad-ink hover:bg-bad-bg" onClick={resetAll}>
              Reset to defaults
            </Button>
          </div>
        </Section>
      </div>
    </div>
  );
}
