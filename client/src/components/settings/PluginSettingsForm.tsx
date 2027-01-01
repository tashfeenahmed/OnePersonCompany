import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SaveNote, SettingField } from "@/components/settings/SettingField";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * THE SETTINGS OF ONE PSEUDO-PLUGIN, RENDERED FROM WHAT THE SERVER SAYS IT
 * ACCEPTS.
 *
 * `backups`, `capture` and `studio` have no catalog entry and no credential —
 * they are three settings registries hanging off a foreign key. The keys, the
 * labels and the hints all come off `GET /api/plugins/<id>/config`, which is
 * also the thing that refuses a key it does not know: a form that offered a
 * setting the route would reject would be this page inventing a feature.
 *
 * VALUES READ BACK, unlike anything in the vault, and that is the whole
 * difference. A backup directory or a model name is a thing the owner
 * maintains by hand, and a write-only field you can never check is a field
 * that holds a typo forever.
 *
 * THE EMPTY STRING IS A REAL ANSWER HERE and the placeholder says what it
 * means — "leave it empty and this looks for a browser itself", "empty means
 * flux-schnell". So a blank field is never drawn as unset-and-broken, and
 * saving a blank one is how a setting is taken back off.
 */
export function PluginSettingsForm({
  plugin,
  onSaved,
  saveLabel = "Save settings",
}: {
  plugin: string;
  onSaved?: () => void;
  saveLabel?: string;
}) {
  const settings = useApi(() => api.pluginConfig(plugin), [plugin]);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const keys = settings.data?.keys ?? [];

  if (settings.error)
    return (
      <p className="type-small text-muted-foreground">
        The API did not answer, so these settings cannot be read or changed.{" "}
        <span className="text-bad-ink">{settings.error}</span>
      </p>
    );
  if (!keys.length) return null;

  const value = (key: string) =>
    typed[key] ?? keys.find((k) => k.key === key)?.value ?? "";

  async function save() {
    setSaving(true);
    setProblem(null);
    setSaved(false);
    try {
      await api.savePluginConfig(
        plugin,
        Object.fromEntries(keys.map((k) => [k.key, value(k.key)])),
      );
      setTyped({});
      setSaved(true);
      settings.reload();
      onSaved?.();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <div className={cn("grid gap-x-8 gap-y-5", keys.length > 1 ? "md:grid-cols-2" : "max-w-[520px]")}>
        {keys.map((k) => (
          <SettingField
            key={k.key}
            id={`${plugin}-cfg-${k.key}`}
            label={k.label}
            hint={k.hint}
            ph={k.ph}
            value={value(k.key)}
            onChange={(next) => setTyped((v) => ({ ...v, [k.key]: next }))}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <Button onClick={() => void save()} disabled={saving} variant="outline">
          {saving ? "Saving…" : saveLabel}
        </Button>
        <SaveNote saved={saved} problem={problem} />
      </div>
    </>
  );
}
