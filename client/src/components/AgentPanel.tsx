import { useEffect, useState } from "react";
import { Facts, LogLines, StateWord, type Tone } from "@/components/integrations/Instance";
import { PanelSection } from "@/components/integrations/Panel";
import { Panel } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { api, type AgentId, type AgentReport, type AgentsDoc } from "@/lib/api";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";

/**
 * RUN ONE HERE — the second way to connect an agent, under the first one.
 *
 * TWO PATHS ON ONE PAGE, AND THE ORDER IS THE ARGUMENT. Above this panel is
 * the form that has always been there: paste the address of an agent that is
 * already running somewhere and a bearer for it. That is the right answer when
 * there IS one — a Hermes on a Pi, a gateway on a work laptop — and nothing
 * here changes it. This is the answer when there is not, which is the ordinary
 * case: a form asking for the URL of a thing that does not exist is a dead end
 * dressed as a step.
 *
 * ONE COMPONENT FOR BOTH AGENTS, parameterised by id, because everything the
 * owner does here is the same on both sides — install, start, stop, make live,
 * see what it is pointed at — and the differences (a port, a version string, a
 * model name) are values the server already sends. Two components would be two
 * copies of the polling and the button states, and they would drift.
 *
 * IT POLLS WHILE SOMETHING IS HAPPENING AND NOT OTHERWISE. An install is
 * minutes of somebody else's output and a start is up to a minute of silence
 * followed by a health check; both need a live view. `installed`, `running`
 * and `stopped` are settled states that change only when this page presses a
 * button, so the timer stops. A dashboard that polls a finished thing forever
 * is a fan that never spins down.
 *
 * NO SECRET IS ON THIS PAGE AND NONE COULD BE. The provider's key and the
 * bearer this app generated for the agent's own door are written to files at
 * mode 0600 on the server; `AgentReport` has no field that could carry either,
 * so there is nothing here to accidentally render.
 */

const BUSY: AgentReport["state"][] = ["installing", "starting"];

const STATE_WORD: Record<AgentReport["state"], string> = {
  absent: "Not installed",
  installing: "Installing",
  installed: "Installed, stopped",
  starting: "Starting",
  running: "Running",
  stopped: "Stopped",
  failed: "Failed",
};

export function AgentPanel({ id }: { id: AgentId }) {
  const doc = useApi(() => api.agents(), []);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const agent = doc.data?.agents.find((a) => a.id === id) ?? null;
  const active = agent !== null && BUSY.includes(agent.state);

  /*
    The poll. Two seconds while something is moving — an install prints a step
    a second and a start is worth watching — and nothing at all once it has
    settled. `doc.reload` is stable; `active` is what turns it on and off.
  */
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => doc.reload(), 2000);
    return () => clearInterval(timer);
  }, [active, doc]);

  if (doc.error || !doc.data || !agent) return null;

  async function act(name: string, fn: () => Promise<unknown>) {
    setBusy(name);
    setProblem(null);
    try {
      await fn();
    } catch (e: unknown) {
      /* The server's own sentence, verbatim. Every refusal it can give here —
         no model provider, the other agent is running, the port is taken — is
         written to be read by a person and names the thing to do next. */
      setProblem(e instanceof Error ? e.message : "That did not work, and nothing said why.");
    } finally {
      setBusy(null);
      doc.reload();
    }
  }

  return (
    <PanelSection
      title="Or run one here"
      info={
        <>
          This installs {agent.label} into the app's own data directory, points it at whichever
          model provider is the default, runs it as a child of this server and connects it. There is
          no URL and no key to paste. It binds to 127.0.0.1:{agent.port} and stops when this server
          stops.
        </>
      }
    >
      <Panel>
        <Head agent={agent} live={doc.data.live} />

        {/* What it is pointed at, which is the whole reason the model provider
            layer exists: one decision, inherited by whichever agent is up. */}
        <Pointed agent={agent} doc={doc.data} />

        {agent.step && (
          <p className="type-small text-muted-foreground mt-2">{plain(agent.step)}…</p>
        )}

        {agent.lastError && (
          <p
            className={
              agent.state === "failed"
                ? "type-small text-bad-ink mt-2"
                : "type-small text-muted-foreground mt-2"
            }
          >
            {plain(agent.lastError)}
          </p>
        )}

        <AgentFacts agent={agent} />

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {agent.state === "absent" || agent.state === "failed" ? (
            <Button
              size="sm"
              disabled={busy !== null}
              onClick={() => void act("install", () => api.agentInstall(id))}
            >
              {agent.version ? "Reinstall" : "Install here"}
            </Button>
          ) : null}

          {agent.version && agent.state !== "running" && agent.state !== "starting" && (
            <Button
              size="sm"
              disabled={busy !== null || !doc.data.provider}
              onClick={() => void act("start", () => api.agentStart(id))}
            >
              {busy === "start" ? "Starting…" : "Start"}
            </Button>
          )}

          {(agent.state === "running" || agent.state === "starting") && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void act("stop", () => api.agentStop(id))}
            >
              {busy === "stop" ? "Stopping…" : "Stop"}
            </Button>
          )}

          {agent.state === "running" && !agent.live && (
            <Button
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void act("live", () => api.agentMakeLive(id))}
            >
              Make it the live agent
            </Button>
          )}

          {agent.state === "running" && (
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() => void act("reconfigure", () => api.agentReconfigure(id))}
            >
              {busy === "reconfigure" ? "Reconfiguring…" : "Re-point at the provider"}
            </Button>
          )}

          {agent.managedAccount !== null && (
            /* The two credentials this plugin can hold, and which one answers.
               Only offered once there IS a managed one — before that there is
               nothing to switch between and the button would be a puzzle. */
            <Button
              variant="ghost"
              size="sm"
              disabled={busy !== null}
              onClick={() =>
                void act("mode", () =>
                  api.agentMode(id, agent.mode === "managed" ? "remote" : "managed"),
                )
              }
            >
              {agent.mode === "managed"
                ? "Use the pasted credentials instead"
                : "Use the instance here instead"}
            </Button>
          )}
        </div>

        {problem && <p role="alert" className="type-small text-bad-ink mt-3">{plain(problem)}</p>}

        {!doc.data.provider && doc.data.why && (
          <p className="type-small text-warn-ink mt-3">{plain(doc.data.why)}</p>
        )}

        <LogLines lines={agent.log} />
      </Panel>
    </PanelSection>
  );
}

/* -------------------------------------------------------------------- head */

const TONE: Record<AgentReport["state"], Tone> = {
  absent: "idle",
  installing: "warn",
  installed: "idle",
  starting: "warn",
  running: "ok",
  stopped: "idle",
  failed: "bad",
};

function Head({ agent, live }: { agent: AgentReport; live: AgentId | null }) {
  return (
    <div className="flex min-h-7 flex-wrap items-center gap-2">
      <h3 className="type-card">{agent.label} here</h3>
      {agent.live ? (
        <Badge variant="ok">Live</Badge>
      ) : live !== null && agent.state === "running" ? (
        /* Running and not chosen is a real state and worth a word, because it
           is exactly the one somebody stares at wondering why their message
           went somewhere else. */
        <Badge variant="muted">Ready, not live</Badge>
      ) : null}
      <StateWord tone={TONE[agent.state]} className="ml-auto">{STATE_WORD[agent.state]}</StateWord>
    </div>
  );
}

/* ----------------------------------------------------------------- pointed */

function Pointed({ agent, doc }: { agent: AgentReport; doc: AgentsDoc }) {
  if (agent.pointed)
    return (
      <p className="type-small mt-1 wrap-anywhere">
        Thinking with {agent.pointed.model} on {agent.pointed.providerLabel}.{" "}
        <span className="text-muted-foreground">
          At {agent.pointed.endpointUrl} ({agent.pointed.endpoint})
          {agent.pointed.relay && ", through this box's relay, so the provider's policy queues its calls"}.
        </span>
      </p>
    );

  if (doc.provider)
    return (
      <p className="type-small text-muted-foreground mt-1">
        It will use {doc.provider.label}
        {doc.provider.defaultModel ? `, ${doc.provider.defaultModel},` : ""} when it starts.
      </p>
    );

  return null;
}

/* ------------------------------------------------------------------- facts */

/** Version, where, port, and the two counters worth seeing. */
function AgentFacts({ agent }: { agent: AgentReport }) {
  const items: [string, string][] = [];
  if (agent.version) items.push(["Version", agent.version]);
  if (agent.commit) items.push(["Commit", agent.commit.slice(0, 12)]);
  if (agent.installedAt || agent.installSeconds !== null)
    items.push([
      "Installed",
      [
        agent.installedAt && ago(agent.installedAt),
        agent.installSeconds !== null && `in ${agent.installSeconds}s`,
      ].filter(Boolean).join(", "),
    ]);
  if (agent.healthyAt && agent.state === "running") items.push(["Up since", ago(agent.healthyAt)]);
  if (agent.pid !== null) items.push(["Process", `pid ${agent.pid}`]);
  if (agent.restarts) items.push(["Restarts", String(agent.restarts)]);
  if (items.length && agent.state === "running") {
    items.push(["Address", agent.url]);
    items.push(["Model name it serves", agent.advertises]);
  }
  return <Facts items={items} className="mt-4" />;
}
