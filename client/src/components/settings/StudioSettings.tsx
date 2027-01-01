import { useApi } from "@/hooks/useApi";
import { plain } from "@/lib/plain";
import { StateWord } from "@/components/integrations/Instance";
import { Section } from "@/components/settings/Section";
import { PluginSettingsForm } from "@/components/settings/PluginSettingsForm";
import { studioApi } from "@/lib/api/studio";

/** One image model setting shared by Studio posts and UGC stills. */
export function StudioSettings() {
  const doc = useApi(() => studioApi.readiness(), []);
  const r = doc.data;

  return (
    <Section
      title="Studio"
      hint="The image model behind the Studio app."
      info="Captions come from whichever model provider is live. Only the picture is a setting."
    >
      {doc.error && (
        <p className="text-muted-foreground type-small">
          The API did not answer, so this cannot say which model is in use.{" "}
          <span className="text-bad-ink">{plain(doc.error)}</span>
        </p>
      )}

      {r && (
        <div className="grid gap-1">
          <StateWord tone={r.image.ready ? "ok" : "warn"}>
            {r.image.ready
              ? `${r.image.label} through ${r.image.providerLabel}`
              : `Connect ${r.image.providerLabel} to create images`}
            {r.image.ready && r.image.isDefault && " (the default)"}
          </StateWord>
          <p className="text-muted-foreground type-meta">
            {plain(r.image.note)}
          </p>
          <p className="text-muted-foreground type-meta">
            {plain(r.caption.note)}
          </p>
        </div>
      )}

      <PluginSettingsForm
        plugin="studio"
        onSaved={() => doc.reload()}
        saveLabel="Save image model"
      />
    </Section>
  );
}
