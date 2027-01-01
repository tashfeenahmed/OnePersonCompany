import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Check, Pencil, Play, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { Tiles } from "@/components/integrations/Panel";
import { useUndoActions } from "@/components/interactions/UndoActions";
import { PageHeader } from "@/components/PageHeader";
import { Panel, SectionHeading } from "@/components/Panel";
import { SubTabs } from "@/components/TabStrip";
import { Button } from "@/components/ui/button";
import { SelectField, SelectOption } from "@/components/ui/select-field";
import { Switch } from "@/components/ui/switch";
import { useApi } from "@/hooks/useApi";
import { announceAlerts } from "@/hooks/useOpenAlerts";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import {
  alertsApi,
  type AlertEvent,
  type AlertRule,
  type TestResult,
} from "@/lib/api/proactive";
import { RuleEditor } from "@/areas/proactive/RuleEditor";
import { BriefingPanel } from "@/areas/proactive/Briefing";

/**
 * ALERTS — the page for the half of this dashboard that speaks first.
 *
 * WHAT IT IS FOR. Everything else here answers a question you thought to ask.
 * This is the list of comparisons you asked to be told about, the ledger of
 * what they said, and the daily assembly of everything at once. Two tabs
 * because they are read at different moments: the rules when you are setting
 * something up, the briefing when you are drinking coffee.
 *
 * TWO THINGS THIS PAGE REFUSES TO DO, and they are the same refusal twice.
 *
 * It does not colour a trip as a problem. A trip means a number crossed a line
 * somebody drew by hand, and the page says which number and which line. Whether
 * that is bad news is a judgement the owner makes; a red banner would be this
 * page making it for them.
 *
 * And it draws `unreadable` in its own row, with its own word, never mixed in
 * with the trips. A rule that cannot read its document has not found anything
 * out about the business — it has stopped working — and those two findings
 * looking alike is the failure mode the whole feature exists to prevent.
 */

const REFRESH_MS = 30_000;

export function Alerts() {
  const { pathname } = useLocation();
  const onBriefing = pathname.startsWith("/alerts/briefing");

  const [tick, setTick] = useState(0);
  const summary = useApi(() => alertsApi.summary(), [tick]);
  const reload = () => {
    setTick((n) => n + 1);
    announceAlerts();
  };

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
    return () => clearInterval(t);
  }, []);

  const s = summary.data;
  const stats: [string, string][] = [
    [s ? String(s.rules.enabled) : "-", s?.rules.enabled === 1 ? "rule watching" : "rules watching"],
    [s ? String(s.open.trips) : "-", s?.open.trips === 1 ? "open trip" : "open trips"],
    [s ? String(s.open.unreadable) : "-", "unreadable"],
    [s?.lastPassAt ? ago(s.lastPassAt) : "Never", "last checked"],
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Alerts"
        info={
          <>
            <p>
              Comparisons you wrote down, checked against this box's own documents a minute after every
              collection.
            </p>
            <p>
              A trip is a figure crossing a line you drew, not a judgement. A document that could not be
              read is said so in its own words rather than reported as a fall to zero.
            </p>
          </>
        }
        actions={<Checker onDone={reload} />}
      >
        <SubTabs
          tabs={[
            { key: "rules", to: "/alerts", label: "Rules and events" },
            { key: "briefing", to: "/alerts/briefing", label: "Briefing" },
          ]}
          activeKey={onBriefing ? "briefing" : "rules"}
          className="mt-1.5 mb-0 -ml-2.5"
        />
      </PageHeader>

      <div key={onBriefing ? "briefing" : "rules"} className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-16 md:px-7">
        <div className="w-full max-w-[1440px]">
          {onBriefing ? (
            <BriefingPanel />
          ) : (
            <>
              <Tiles items={stats.map(([v, k]) => ({ v, k }))} className="max-sm:grid max-sm:grid-cols-2" />
              <div className="mt-6 grid items-start gap-x-4 gap-y-9 xl:grid-cols-2">
                <Rules onChanged={reload} refreshTick={tick} />
                <Events onChanged={reload} tick={tick} />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Run the evaluator now — the same pass the timer runs, so what it reports is
 *  what the timer would have done. */
function Checker({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  return (
    <>
      {said && <span role="status" className="type-meta text-muted-foreground max-w-[60vw] text-right">{plain(said)}</span>}
      <Button
        variant="outline"
        size="sm"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setSaid(null);
          void alertsApi
            .evaluate()
            .then((r) =>
              setSaid(
                `${r.evaluated} checked, ${r.tripped} tripped, ${r.unreadable} unreadable`,
              ),
            )
            .catch((e: unknown) => setSaid(e instanceof Error ? e.message : String(e)))
            .finally(() => {
              setBusy(false);
              onDone();
            });
        }}
      >
        <RefreshCw className={cn("size-3.5", busy && "animate-spin")} strokeWidth={1.8} />
        Check now
      </Button>
    </>
  );
}

/* ------------------------------------------------------------------- rules */

function Rules({ onChanged, refreshTick }: { onChanged: () => void; refreshTick: number }) {
  const [tick, setTick] = useState(0);
  const doc = useApi(() => alertsApi.rules(), [tick, refreshTick]);
  const cat = useApi(() => alertsApi.catalogue(), []);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [tested, setTested] = useState<Record<number, TestResult | string>>({});

  const rules = doc.data?.rules ?? [];
  const operators = doc.data?.operators ?? [];
  const skills = cat.data?.skills ?? [];

  const refresh = () => {
    setTick((n) => n + 1);
    onChanged();
  };

  return (
    <section className="min-w-0">
      <SectionHeading
        className="mb-3"
        actions={
          <Button
            variant="outline"
            size="sm"
            aria-expanded={editing === "new"}
            onClick={() => setEditing(editing === "new" ? null : "new")}
          >
            <Plus className="size-3.5" strokeWidth={1.8} />
            New rule
          </Button>
        }
      >
        Rules{rules.length > 0 && <span className="type-small text-muted-foreground ml-2">{rules.length}</span>}
      </SectionHeading>

      {editing === "new" && (
        <Panel className="mb-3">
          <h3 className="type-card mb-3">New rule</h3>
          <RuleEditor
            rule={null}
            skills={skills}
            operators={operators}
            onSaved={() => {
              setEditing(null);
              refresh();
            }}
            onCancel={() => setEditing(null)}
          />
        </Panel>
      )}

      {doc.error ? (
        <p className="type-body text-muted-foreground">
          The rules could not be read.{" "}
          <span className="text-bad-ink">{plain(doc.error)}</span>
        </p>
      ) : !rules.length ? (
        <p className="type-body text-muted-foreground">
          {doc.loading
            ? "Reading the rules…"
            : "No rules yet. This box suggests a few on first start for plugins that are connected; if there are none here, none of those plugins is connected."}
        </p>
      ) : (
        <div className="surface px-1.5 py-2">
          {rules.map((r) => (
            <div key={r.id}>
              <RuleRow
                rule={r}
                tested={tested[r.id]}
                editing={editing === r.id}
                onToggle={(on) => {
                  void alertsApi.update(r.id, { enabled: on }).then(refresh);
                }}
                onEdit={() => setEditing(editing === r.id ? null : r.id)}
                onTest={() => {
                  void alertsApi
                    .test(r.id)
                    .then((t) => setTested((m) => ({ ...m, [r.id]: t })))
                    .catch((e: unknown) =>
                      setTested((m) => ({
                        ...m,
                        [r.id]: e instanceof Error ? e.message : String(e),
                      })),
                    );
                }}
                onDelete={() => {
                  if (
                    !confirm(
                      `Delete “${r.name}”? Every event it ever raised goes with it. To stop it firing without losing the history, switch it off instead.`,
                    )
                  )
                    return;
                  void alertsApi.remove(r.id).then(refresh);
                }}
              />
              {editing === r.id && (
                <div className="px-3 pt-1 pb-4">
                  <RuleEditor
                    rule={r}
                    skills={skills}
                    operators={operators}
                    onSaved={() => {
                      setEditing(null);
                      refresh();
                    }}
                    onCancel={() => setEditing(null)}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** How a rule reads, in one line of the owner's own vocabulary. */
function sentence(r: AlertRule): string {
  if (r.managedSource) return "Complete daily observations compared with their measured baseline";
  const params = Object.entries(r.params)
    .map(([k, v]) => `${k}=${v}`)
    .join(" ");
  const head = `${r.skill}${r.view && r.view !== "default" ? `/${r.view}` : ""}${params ? ` (${params})` : ""}: ${r.path}`;
  if (r.op === "changed") return `${head} changes`;
  if (r.op === "dropped_by_pct")
    return `${head} falls ${r.threshold}% below its reading ${minutes(r.windowMinutes)} earlier`;
  if (r.op === "rose_by_pct")
    return `${head} rises ${r.threshold}% above its reading ${minutes(r.windowMinutes)} earlier`;
  return `${head} ${r.op} ${r.threshold}`;
}

function minutes(m: number | null): string {
  if (!m) return "-";
  if (m % 1440 === 0) return `${m / 1440}d`;
  if (m % 60 === 0) return `${m / 60}h`;
  return `${m}m`;
}

function RuleRow({
  rule,
  tested,
  editing,
  onToggle,
  onEdit,
  onTest,
  onDelete,
}: {
  rule: AlertRule;
  tested: TestResult | string | undefined;
  editing: boolean;
  onToggle: (on: boolean) => void;
  onEdit: () => void;
  onTest: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 px-3 py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <Switch checked={rule.enabled} onCheckedChange={onToggle} aria-label={`${rule.name}: enabled`} className="mt-0.5" />
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span className={cn("type-card", !rule.enabled && "text-muted-foreground")}>{rule.name}</span>
          {rule.seeded && (
            <InfoHint label={`Why “${rule.name}” is here`} text={rule.managedSource ? "automatic" : "suggested"}>
              {rule.managedSource
                ? "Automatically watches complete daily data. Configure it in Insights or disable this watch."
                : "Suggested by this box on first start, not chosen by you. Edit or delete it like any other."}
            </InfoHint>
          )}
        </div>

        <p className="type-small text-muted-foreground wrap-anywhere">{plain(sentence(rule))}</p>

        <p className="type-meta text-muted-foreground mt-0.5 tabular-nums">
          {/* THE LAST VALUE READ, WHICH IS NOT THE LAST VALUE THAT TRIPPED. A
              null with an error beside it is a rule that cannot read its
              document; a null with no error is a rule nothing has asked yet. */}
          {rule.lastError ? (
            <span className="text-bad-ink">Unreadable</span>
          ) : rule.lastValue !== null ? (
            <>Reads <span className="text-foreground font-medium">{rule.lastValue}</span></>
          ) : (
            "Not read yet"
          )}
          {rule.lastEvaluatedAt && `, ${ago(rule.lastEvaluatedAt)}`}
          {!rule.managedSource && (rule.forMinutes > 0 || rule.consecutive > 1) && `. Must persist ${rule.forMinutes}m and ${rule.consecutive} checks`}
          {rule.pendingSince && `. Condition present since ${ago(rule.pendingSince)} (${rule.pendingHits} checks)`}
        </p>

        {rule.lastError && <p className="type-small text-bad-ink mt-1 wrap-anywhere">{plain(rule.lastError)}</p>}

        {tested !== undefined && (
          <p role="status" className="type-small mt-1">
            {typeof tested === "string" ? (
              <span className="text-bad-ink">{plain(tested)}</span>
            ) : !tested.readable ? (
              <span className="text-bad-ink">{plain(tested.why ?? "")}</span>
            ) : (
              <>
                Read {tested.value}
                {tested.undecidable
                  ? `: ${plain(tested.undecidable)}, so it cannot be judged yet.`
                  : tested.wouldTrip
                    ? ". This would trip."
                    : ". This would not trip."}
              </>
            )}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-0.5 max-sm:col-start-2 max-sm:mt-1 max-sm:-ml-1.5 sm:-mr-1">
        {!rule.managedSource && (
          <>
            <Button variant="ghost" size="icon-sm" title="Read it now" aria-label={`Read “${rule.name}” now`} onClick={onTest}>
              <Play className="size-3.5" strokeWidth={1.6} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              title={editing ? "Close" : "Edit"}
              aria-label={editing ? `Close “${rule.name}”` : `Edit “${rule.name}”`}
              aria-expanded={editing}
              onClick={onEdit}
            >
              {editing ? <X className="size-3.5" strokeWidth={1.6} /> : <Pencil className="size-3.5" strokeWidth={1.6} />}
            </Button>
          </>
        )}
        {rule.managedSource && (
          <Button asChild variant="ghost" size="xs">
            <Link to="/insights">Anomaly settings</Link>
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          title="Delete this rule and its events"
          aria-label={`Delete “${rule.name}” and its events`}
          onClick={onDelete}
        >
          <Trash2 className="size-3.5" strokeWidth={1.6} />
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ events */

function Events({ onChanged, tick }: { onChanged: () => void; tick: number }) {
  const undo = useUndoActions();
  const [status, setStatus] = useState("all");
  const [days, setDays] = useState(30);
  const [offset, setOffset] = useState(0);
  const [own, setOwn] = useState(0);
  const doc = useApi(
    () => alertsApi.events({ days, limit: 50, offset, open: status === "unseen", status: status === "active" || status === "recovered" ? status : undefined }),
    [status, days, offset, own, tick],
  );
  const events = doc.data?.events ?? [];

  return (
    <section className="min-w-0">
      <SectionHeading
        className="mb-3"
        actions={
          <>
            <SelectField
              aria-label="Incident status"
              size="sm"
              value={status}
              onValueChange={(value) => { setStatus(value); setOffset(0); }}
            >
              <SelectOption value="all">All events</SelectOption>
              <SelectOption value="active">Active incidents</SelectOption>
              <SelectOption value="unseen">Active, unacknowledged</SelectOption>
              <SelectOption value="recovered">Recovered incidents</SelectOption>
            </SelectField>
            <SelectField
              aria-label="Incident history period"
              size="sm"
              value={days}
              onValueChange={(value) => { setDays(Number(value)); setOffset(0); }}
            >
              <SelectOption value={14}>14 days</SelectOption>
              <SelectOption value={30}>30 days</SelectOption>
              <SelectOption value={90}>90 days</SelectOption>
              <SelectOption value={400}>400 days</SelectOption>
            </SelectField>
          </>
        }
      >
        Incident history
      </SectionHeading>

      {doc.error ? (
        <p className="type-body text-muted-foreground">
          The events could not be read.{" "}
          <span className="text-bad-ink">{plain(doc.error)}</span>
        </p>
      ) : !events.length ? (
        <p className="type-body text-muted-foreground">
          {doc.loading
            ? "Reading the ledger…"
            : "No incidents match this period and status."}
        </p>
      ) : (
        <div className="surface px-1.5 py-2">
          {events.map((e) => (
            <EventRow
              key={e.id}
              event={undo.handled.has(`alert:${e.id}`) ? { ...e, acknowledgedAt: new Date().toISOString() } : e}
              onAck={() => {
                void undo.perform({ key: `alert:${e.id}`, label: "Alert acknowledged", run: () => alertsApi.ack(e.id), refresh: () => { setOwn(n => n + 1); onChanged(); } });
              }}
            />
          ))}
        </div>
      )}
      {(offset > 0 || events.length >= 50) && (
        <div className="mt-3 flex gap-2">
          <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Newer events</Button>
          <Button variant="outline" size="sm" disabled={events.length < 50} onClick={() => setOffset(offset + 50)}>Older events</Button>
        </div>
      )}
    </section>
  );
}

const KIND_WORD: Record<AlertEvent["kind"], string> = {
  trip: "Tripped",
  unreadable: "Could not be read",
  test: "Tested by hand",
};

const STORE: Record<string, string> = { play: "Android", appstore: "iOS" };

function EventRow({ event, onAck }: { event: AlertEvent; onAck: () => void }) {
  return (
    <div className="grid grid-cols-[6px_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 px-3 py-2.5 sm:grid-cols-[6px_minmax(0,1fr)_auto]">
      {/* The dot says which of the three kinds this is, and the word beside
          it says it in words — a colour alone would make "could not be read"
          and "tripped" a thing to decode. */}
      <span
        aria-hidden
        className={cn(
          "mt-[7px] size-1.5 shrink-0 rounded-full",
          event.clearedAt ? "bg-ok" : event.kind === "trip"
            ? "bg-warn"
            : event.kind === "unreadable"
              ? "bg-destructive"
              : "bg-muted-foreground",
        )}
      />
      <div className="type-small min-w-0">
        <p className="type-card wrap-anywhere">{plain(event.context?.title ?? event.ruleName ?? `Rule ${event.ruleId}`)}</p>
        <p className="type-meta text-muted-foreground">
          {event.clearedAt ? `Recovered, opened ${ago(event.ts)}` : `${KIND_WORD[event.kind]} ${ago(event.ts)}`}
          {event.acknowledgedAt && ", acknowledged"}
        </p>
        <p className="text-muted-foreground mt-1 wrap-anywhere">{plain(event.context?.summary ?? event.message)}</p>
        {event.clearedAt && (
          <p className="type-meta text-muted-foreground mt-1">
            Cleared {ago(event.clearedAt)}{event.recoveryMessage ? `. ${plain(event.recoveryMessage)}` : ""}
          </p>
        )}
        {event.context && event.context.apps.length > 0 && (
          <ul className="mt-2 grid gap-1">
            {event.context.apps.map(app => (
              <li key={`${app.store}:${app.app}`} className="wrap-anywhere">
                <span title={app.app}>{app.name}</span>
                {app.store && <span className="text-muted-foreground"> ({STORE[app.store] ?? app.store})</span>}
                {app.reason && <span className="text-muted-foreground">: {plain(app.reason)}</span>}
              </li>
            ))}
          </ul>
        )}
        {event.context?.summary && (
          <Disclosure summary="Rule details" className="mt-1" bodyClassName="pt-1">
            <p>{event.ruleName}</p>
            <p className="text-muted-foreground wrap-anywhere">{plain(event.message)}</p>
          </Disclosure>
        )}
        {/* THE NARRATION, AND THE HONEST ABSENCE OF ONE. A model wrote the
            first from figures that were read; the second says why there is
            none. Neither is ever filled in from memory. */}
        {event.narration ? (
          <div className="mt-2">
            <p className="type-meta text-muted-foreground">Written by a model from these figures</p>
            <p>{event.narration}</p>
          </div>
        ) : event.narrationNote ? (
          <p className="type-meta text-muted-foreground mt-1.5">
            No narration: {plain(event.narrationNote)}
          </p>
        ) : null}
      </div>
      {event.kind !== "test" && !event.acknowledgedAt && !event.clearedAt && (
        <Button
          variant="outline"
          size="xs"
          onClick={onAck}
          title="Mark as seen. The rule keeps watching."
          className="col-start-2 justify-self-start sm:col-start-3 sm:row-start-1 sm:justify-self-end"
        >
          <Check className="size-3.5" strokeWidth={1.8} />
          Acknowledge
        </Button>
      )}
    </div>
  );
}
