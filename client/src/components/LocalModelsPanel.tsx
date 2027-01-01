/**
 * THE LOCAL MODELS PANEL — what each endpoint is serving, and the policy that
 * decides which of them takes the next call.
 *
 * It sits under the credentials on the Local models page, where the Telegram
 * bridge's panel sits under its bot token, and for the same reason: the
 * credential list answers "is this stored", and the thing the owner actually
 * came to find out is "is it working, and what is behind it".
 *
 * THE MODEL LIST IS FETCHED LIVE ON EVERY OPEN, never stored. A model is
 * pulled and deleted by a person at a terminal — `ollama pull`, a click in LM
 * Studio — so a catalog written down when the endpoint was connected is wrong
 * within a day, and wrong in the direction that matters: it would offer a
 * model that has been deleted and fail every completion with "model not
 * found".
 *
 * EACH ENDPOINT REPORTS ITS OWN FAILURE. A laptop that is closed shows its own
 * line saying so and takes nothing off the GPU box's row — the per-account
 * degradation every collector in this app keeps, in the one place where it is
 * most obviously right: these are literally different machines.
 *
 * AND THE GATE IS POLLED WHILE THIS IS OPEN. Without it, raising the
 * concurrency from 1 to 4 looks exactly like not having saved it. See
 * ModelPolicy.tsx.
 */
import { useEffect } from "react";
import { Link } from "react-router-dom";
import { StateWord } from "@/components/integrations/Instance";
import { Note, PanelSection, Row, Rows } from "@/components/integrations/Panel";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { api, type ModelProvider, type ProviderId } from "@/lib/api";
import { plain } from "@/lib/plain";
import { GATE_POLL_MS, GateReadout, PolicyControls } from "@/components/ModelPolicy";

/** The providers document, re-read on a timer so the gate figures move. Shared
 *  by both panels below, because both want the same document and a page with
 *  two of them open should not fetch it twice. */
function useProviders() {
  const doc = useApi(() => api.modelProviders(), []);
  const { reload } = doc;
  useEffect(() => {
    const t = setInterval(reload, GATE_POLL_MS);
    return () => clearInterval(t);
  }, [reload]);
  return doc;
}

/** The line every one of these panels closes on: whether this provider is the
 *  one that actually answers, and where to change that. */
function DefaultLine({
  provider,
  chosen,
  onChoose,
}: {
  provider: ModelProvider;
  chosen: ProviderId | null;
  onChoose: () => void;
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="type-small min-w-0 flex-1 basis-72">
        <span className="font-medium">
          {provider.default ? "This is the default provider." : "Connected, not the default."}
        </span>{" "}
        <span className="text-muted-foreground">
          {provider.default
            ? "Every agent started here is pointed at it, and a chat with no agent in front of it talks to it directly."
            : chosen
              ? `${chosen} is what completes at the moment. One provider is the default at a time.`
              : "No provider is the default, so nothing completes until one is chosen."}
        </span>
      </p>
      {!provider.default && (
        <Button variant="outline" size="sm" onClick={onChoose}>Make this the default provider</Button>
      )}
    </div>
  );
}

export function LocalModelsPanel() {
  const providers = useProviders();
  const models = useApi(() => api.localModels(), []);

  const local = providers.data?.providers.find((p) => p.id === "local") ?? null;
  if (!local) return null;

  const choose = async (id: ProviderId | null) => {
    await api.setModelProvider(id);
    providers.reload();
  };

  return (
    <>
      <PanelSection title="Endpoints" meta={<GateReadout provider={local} />}>
        {models.error && <p className="type-small text-bad-ink">{plain(models.error)}</p>}

        {!!models.data?.endpoints.length && (
          <Rows>
            {models.data.endpoints.map((e) => {
              const inFlight =
                local.gate.byEndpoint.find((g) => g.baseUrl === e.baseUrl)?.inFlight ?? 0;
              return (
                <Row key={e.accountId}>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span className="type-card">{e.label}</span>
                    <span className="text-muted-foreground min-w-0 wrap-anywhere">{e.baseUrl}</span>
                    <StateWord tone={e.error ? "bad" : inFlight ? "ok" : "idle"} className="ml-auto">
                      {/* A key or no key, never the key. A loopback runner with
                          no auth is the ordinary case and worth being able to
                          see without opening the vault. */}
                      {e.error ? "Failed, " : ""}
                      {e.hasKey ? (e.error ? "key sent" : "Key sent") : e.error ? "no key" : "No key"}
                      {inFlight ? `, ${inFlight} in flight` : ""}
                    </StateWord>
                  </div>

                  {e.error ? (
                    <p className="text-bad-ink mt-1">{plain(e.error)}</p>
                  ) : e.models.length ? (
                    <ul className="text-muted-foreground mt-1.5 flex flex-wrap gap-x-4 gap-y-1">
                      {e.models.map((m) => (
                        <li
                          key={m}
                          aria-current={m === models.data?.model || undefined}
                          className={m === models.data?.model ? "text-foreground font-medium wrap-anywhere" : "wrap-anywhere"}
                        >
                          {m}
                          {m === models.data?.model && <span className="type-meta font-normal"> (asked for)</span>}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-muted-foreground mt-1">This endpoint answered and listed no models.</p>
                  )}
                </Row>
              );
            })}
          </Rows>
        )}

        <Note>
          {models.data?.model
            ? `Asking for ${models.data.model}. You set it under Settings above, and it has to exist on whichever endpoint takes the call.`
            : "No model named, so each endpoint is asked for whichever it lists first. That is a real answer read from the endpoint rather than a guess. Name one under Settings above to pin it."}
        </Note>
      </PanelSection>

      <PanelSection
        title="Policy"
        meta={`${local.endpoints} endpoint${local.endpoints === 1 ? "" : "s"}`}
      >
        <Panel>
          <PolicyControls provider={local} onChanged={() => providers.reload()} />
          <DefaultLine
            provider={local}
            chosen={providers.data?.chosen ?? null}
            onChoose={() => void choose("local")}
          />
        </Panel>
        <Note>
          Every provider has its own policy, and they are all on{" "}
          <Link to="/settings?tab=models" className="text-foreground underline underline-offset-2">
            Settings → Models
          </Link>
          .
        </Note>
      </PanelSection>
    </>
  );
}

/**
 * The same policy block, smaller, for a provider that is not primarily a model
 * provider.
 *
 * OpenAI and OpenRouter are cost integrations that CAN also complete, so their
 * pages lead with the bill and this is a section near the bottom. It draws
 * nothing at all when no inference key has been pasted — an empty policy panel
 * on a page whose owner only wants their spend chart would be a control for a
 * feature they have not switched on.
 */
export function ProviderPolicyPanel({ id }: { id: ProviderId }) {
  const providers = useProviders();
  const provider = providers.data?.providers.find((p) => p.id === id) ?? null;
  if (!provider?.connected) return null;

  const choose = async () => {
    await api.setModelProvider(id);
    providers.reload();
  };

  return (
    <PanelSection
      title="As a model provider"
      meta={<GateReadout provider={provider} />}
      info="The inference key is stored, so this can answer completions as well as report its bill. The two keys are separate on purpose and neither can do the other's job. See the credentials above."
    >
      <Panel>
        <PolicyControls provider={provider} onChanged={() => providers.reload()} />
        <DefaultLine
          provider={provider}
          chosen={providers.data?.chosen ?? null}
          onChoose={() => void choose()}
        />
      </Panel>
    </PanelSection>
  );
}
