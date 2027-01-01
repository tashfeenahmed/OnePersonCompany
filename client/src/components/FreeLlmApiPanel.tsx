import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { Facts, LogLines, StateWord, type Tone } from "@/components/integrations/Instance";
import { PanelSection, Row, Rows } from "@/components/integrations/Panel";
import { Panel } from "@/components/Panel";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { api, type FreeLlmApiAccount, type FreeLlmApiDoc } from "@/lib/api";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";

/**
 * FreeLLMAPI, under the credentials on its own plugin page.
 *
 * TWO WAYS IN, AND THE PANEL HAS TO HOLD BOTH AT ONCE. FreeLLMAPI is an
 * OpenAI-compatible gateway that fronts the providers with a free tier; there
 * is no hosted one to sign up for, so an instance is either somebody else's
 * machine (the credential form above this panel) or this one (the Install
 * button in it). Both end up as accounts of the same plugin, because they are
 * the same wire — and that is what makes switching a click rather than a
 * re-paste.
 *
 * THE THREE FACTS PEOPLE CONFUSE, KEPT APART:
 *
 *   INSTALLED  something is on disk under `data/freellmapi/`
 *   RUNNING    a child process is answering on 127.0.0.1:3001
 *   IN USE     a completion sent right now would go there
 *
 * All three can differ. A running local instance beside a deliberately chosen
 * hosted account is a legitimate state, and the panel says "running, and not
 * the one answering" rather than implying the words have moved.
 *
 * AND ONE MORE, WHICH IS THE MODELS PAGE'S: whether FreeLLMAPI is the DEFAULT
 * PROVIDER at all. A perfectly connected gateway with a local model chosen
 * over it completes nothing, and this is the page somebody is standing on when
 * they wonder why — so the button that fixes it is here, writing the same
 * setting that page writes.
 *
 * NO KEY IS DRAWN ANYWHERE. The managed instance mints its own and the server
 * reads it out of the gateway's database straight into the vault; the log tail
 * below is scrubbed on the server before it is even written to a file, because
 * that install deliberately prints the key to stdout once. `hasKey` is a
 * boolean and that is the whole of what this component knows.
 */
export function FreeLlmApiPanel() {
  const doc = useApi(() => api.freellmapi(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const data = doc.data;
  /*
    POLLED ONLY WHILE SOMETHING IS MOVING. An install is minutes and a start is
    seconds, and both change under the reader with nothing to click — but a
    settled panel asking every two seconds forever would ask the endpoint for
    its catalog on a timer nobody is watching. `reload` is stable per fetch
    closure, so the interval is torn down and rebuilt only when the state
    actually stops moving.
  */
  const moving =
    data?.instance.state === "installing" || data?.instance.state === "starting";
  const reload = doc.reload;
  useEffect(() => {
    if (!moving) return;
    const timer = setInterval(reload, 2000);
    return () => clearInterval(timer);
  }, [moving, reload]);

  if (doc.error || !data) return null;

  async function act(name: string, run: () => Promise<unknown>) {
    setBusy(name);
    setProblem(null);
    try {
      await run();
      doc.reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "That did not work.");
    } finally {
      setBusy(null);
    }
  }

  const i = data.instance;

  return (
    <>
      <PanelSection title="Which endpoint answers">
        {data.accounts.length ? (
          <Rows>
            {data.accounts.map((a) => (
              <AccountRow
                key={a.id}
                account={a}
                automatic={data.chosenAccountId === null}
                busy={busy === `use:${a.id}`}
                onUse={() => act(`use:${a.id}`, () => api.freellmapiUseAccount(a.id))}
              />
            ))}
          </Rows>
        ) : (
          <p className="type-small text-muted-foreground max-w-[640px]">
            No endpoint yet. Paste the base URL and key of a FreeLLMAPI you already run above, or
            install one here. There is no hosted one, so the address is always somebody's own.
          </p>
        )}

        {!!data.accounts.length && data.chosenAccountId !== null && (
          <div className="type-small text-muted-foreground mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            One endpoint is pinned, so the local instance starting will not move the completions.
            <Button
              variant="outline"
              size="xs"
              disabled={busy === "auto"}
              onClick={() => act("auto", () => api.freellmapiUseAccount(null))}
            >
              {busy === "auto" ? "Clearing…" : "Automatic"}
            </Button>
          </div>
        )}

        {/* THE DEFAULT-PROVIDER LINE. Connected and chosen are two different
            things, and only the second one makes a chat turn arrive here. */}
        <div className="type-small mt-2.5">
          {data.provider.isDefault ? (
            <span className="text-muted-foreground">
              FreeLLMAPI is the default provider. Every agent completes through it,{" "}
              {data.provider.model ? `asking for ${data.provider.model}` : "letting the gateway route"},{" "}
              {data.provider.policy.concurrency} calls at a time.
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-warn-ink">
                {data.accounts.length ? "Connected, and not" : "Not"} the default provider. Nothing
                completes through it yet.
              </span>
              {!!data.inUse && (
                <Button
                  variant="outline"
                  size="xs"
                  disabled={busy === "default"}
                  onClick={() => act("default", () => api.freellmapiMakeDefault())}
                >
                  {busy === "default" ? "Setting…" : "Use as default provider"}
                </Button>
              )}
            </span>
          )}
        </div>
      </PanelSection>

      {/* ---------------------------------------------------------- instance */}

      <PanelSection title="Instance on this machine" meta={<StateWord tone={TONE[i.state]}>{STATE_WORD[i.state]}</StateWord>}>
        <Panel>
          <Instance instance={i} />

          <div className="mt-4 flex flex-wrap items-center gap-2">
            {i.state === "absent" && (
              <Button
                size="sm"
                disabled={busy === "install"}
                onClick={() => act("install", () => api.freellmapiInstall())}
              >
                {busy === "install" ? "Starting the install…" : "Install here"}
              </Button>
            )}
            {(i.state === "installed" || i.state === "stopped" || i.state === "failed") && (
              <Button
                size="sm"
                disabled={busy === "start"}
                onClick={() => act("start", () => api.freellmapiStart())}
              >
                {busy === "start" ? "Starting…" : "Start"}
              </Button>
            )}
            {(i.state === "running" || i.state === "starting") && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy === "stop"}
                  onClick={() => act("stop", () => api.freellmapiStop())}
                >
                  {busy === "stop" ? "Stopping…" : "Stop"}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy === "reconnect"}
                  onClick={() => act("reconnect", () => api.freellmapiReconnect())}
                >
                  {busy === "reconnect" ? "Re-reading…" : "Re-read its key"}
                </Button>
              </>
            )}
            {i.state === "running" && i.dashboard && (
              <Button asChild variant="ghost" size="sm">
                <a href={i.dashboardUrl} target="_blank" rel="noreferrer">
                  <ExternalLink className="size-3.5" strokeWidth={1.8} />
                  Open its dashboard
                </a>
              </Button>
            )}
          </div>

          {problem && <p role="alert" className="type-small text-bad-ink mt-3">{plain(problem)}</p>}
          {i.lastError && (
            <p className={i.state === "failed" ? "type-small text-bad-ink mt-3" : "type-small text-warn-ink mt-3"}>
              {plain(i.lastError)}
            </p>
          )}

          {/* The log tail, which during an install is the only honest thing to
              show for several minutes. Scrubbed on the server. */}
          {(i.state === "installing" || i.state === "failed") && <LogLines lines={i.log.slice(-24)} open />}
        </Panel>
      </PanelSection>

      {/* ------------------------------------------------------------ models */}

      {!!data.models.count && (
        <PanelSection
          title="Models"
          meta={`${data.models.count} on ${data.inUse?.label ?? "the endpoint"}, read ${ago(data.models.readAt)}`}
          info={
            <>
              Read from the endpoint itself. The first id is what an empty Model setting asks for. On
              this gateway that is its own router rather than a guess made here. The model that
              actually answered comes back on every reply, because it moves between providers when one
              fails.
            </>
          }
        >
          <ul className="type-small grid gap-x-6 gap-y-1.5 [grid-template-columns:repeat(auto-fill,minmax(180px,1fr))]">
            {data.models.ids.slice(0, 40).map((id) => (
              <li key={id} className="min-w-0 wrap-anywhere">{id}</li>
            ))}
            {data.models.count > 40 && (
              <li className="text-muted-foreground">+{data.models.count - 40} more</li>
            )}
          </ul>
        </PanelSection>
      )}
      {data.models.error && (
        <p className="type-small text-warn-ink mt-3">
          Its catalog could not be read: {plain(data.models.error)}
        </p>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ pieces */

const STATE_WORD: Record<FreeLlmApiDoc["instance"]["state"], string> = {
  absent: "Not installed",
  installing: "Installing",
  installed: "Installed, not running",
  starting: "Starting",
  running: "Running",
  stopped: "Stopped",
  failed: "Failed",
};

const TONE: Record<FreeLlmApiDoc["instance"]["state"], Tone> = {
  absent: "idle",
  installing: "warn",
  installed: "idle",
  starting: "warn",
  running: "ok",
  stopped: "warn",
  failed: "bad",
};

function Instance({ instance: i }: { instance: FreeLlmApiDoc["instance"] }) {
  if (i.state === "absent")
    return (
      <p className="type-small text-muted-foreground max-w-[640px]">
        Nothing installed here yet. This clones the gateway at a commit it writes down, builds it,
        and runs it as a child of this API on 127.0.0.1:{i.port}. It is loopback only and stops when
        this API stops. It makes its own key, so nothing has to be pasted, and it needs no Docker.
      </p>
    );

  if (i.state === "installing")
    return (
      <p className="type-small max-w-[640px]">
        {plain(i.step ?? "working")}… A clone, its dependencies, two builds and the migration that
        makes the key. This takes minutes and keeps going if you leave the page.
      </p>
    );

  const items: [string, React.ReactNode][] = [];
  if (i.commit || i.installedAt) items.push(["Commit", i.commit?.slice(0, 12) ?? "-"]);
  if (i.installedAt)
    items.push(["Installed", `${ago(i.installedAt)}${i.installSeconds !== null ? `, in ${i.installSeconds}s` : ""}`]);
  items.push(["Node", i.node?.version ?? "-"]);
  if (i.pid !== null) {
    items.push(["Process", `pid ${i.pid}`], ["Address", i.url]);
    if (i.healthyAt) items.push(["Healthy", ago(i.healthyAt)]);
    if (i.restarts) items.push(["Restarted", <span key="restarts" className="text-warn-ink">{i.restarts}×</span>]);
  }
  items.push(["Comes back at boot", i.autostart ? "Yes" : "No"]);

  return (
    <>
      <Facts items={items} />
      <div className="type-small text-muted-foreground mt-4 flex max-w-[640px] flex-col gap-1.5">
        <p>
          <span className="text-foreground">Key:</span>{" "}
          {i.hasKey
            ? "made by the gateway itself and sealed in the vault. It was never printed or shown."
            : "not made yet. It arrives with the database the install creates."}
        </p>
        {/* The two facts that decide whether a fresh gateway can answer at all,
            and both are ordinary states rather than failures. */}
        <p>
          <span className="text-foreground">Providers:</span>{" "}
          {i.seeded
            ? "the two that need no key were switched on at the first start. Add your own on its Keys page and they stay as you set them."
            : "none switched on yet. A gateway with no provider keys routes to nothing."}
        </p>
        {!i.dashboard && (
          <p className="text-warn-ink">
            Dashboard: its web bundle did not build, so {i.dashboardUrl} will not render. The API is
            unaffected.
          </p>
        )}
      </div>
    </>
  );
}

function AccountRow({
  account,
  automatic,
  busy,
  onUse,
}: {
  account: FreeLlmApiAccount;
  automatic: boolean;
  busy: boolean;
  onUse: () => void;
}) {
  return (
    <Row>
      <div className="flex min-h-7 flex-wrap items-center gap-x-2.5 gap-y-0.5">
        <span className="type-card">{account.label}</span>
        <span className="type-small text-muted-foreground min-w-0 wrap-anywhere">
          {account.baseUrl ?? "no endpoint stored"}
        </span>
        {account.inUse ? (
          <StateWord tone="ok" className="ml-auto">{automatic ? "Answering" : "Answering, pinned"}</StateWord>
        ) : (
          <Button
            variant="outline"
            size="xs"
            className="ml-auto"
            disabled={busy || !account.connected}
            onClick={onUse}
          >
            {busy ? "Switching…" : "Use this one"}
          </Button>
        )}
      </div>
      <p className="type-meta text-muted-foreground">
        {account.local ? "The instance on this machine" : "An instance somewhere else"},{" "}
        {account.lastOkAt ? `last answered ${ago(account.lastOkAt)}` : "has not answered yet"}
      </p>
      {account.lastError && <p className="type-small text-bad-ink mt-0.5">{plain(account.lastError)}</p>}
    </Row>
  );
}
