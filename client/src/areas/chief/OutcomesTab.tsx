import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useMemo, useState } from "react";
import { Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { count, day, pct } from "@/lib/format";
import { Panel, SectionHeading } from "@/components/Panel";
import { Fact } from "@/areas/pipeline/WorkflowParts";
import { SettingField } from "@/components/studio/SettingField";
import { logLine } from "@/components/studio/sentence";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useApi } from "@/hooks/useApi";
import { plain } from "@/lib/plain";
import { outcomesApi, type Outcome } from "@/lib/api/chief";
import { alertsApi } from "@/lib/api/proactive";

/**
 * DID THE THING HE DID ACTUALLY DO ANYTHING?
 *
 * THE CAVEAT IS ON THE PAGE AND NOT IN A TOOLTIP. Everything here is two
 * figures either side of a date; nothing controls for anything else that
 * happened in the window. "Correlation, not causation" is printed beside the
 * heading rather than hidden behind a question mark, because a page of green arrows with the
 * disclaimer one hover away is a page that teaches the opposite of what it
 * says.
 *
 * A NULL READING IS A GAP IN THE LINE, NEVER A ZERO. The sparkline below is
 * written here rather than borrowed from `components/charts` for exactly that
 * reason: the shared one takes `number[]` and has nowhere to put "the plugin
 * was disconnected that day". A floor drawn at zero would read as a collapse in
 * the business.
 *
 * THE METRIC PICKER READS THE LIVE CATALOGUE. A hard-coded list of trackable
 * figures would be out of date the first time an area shipped a route, so the
 * form offers what `/api/skills` says exists, connected ones first, and the
 * path is typed — because only the owner looking at the document knows which
 * field in it is the one they mean.
 */
export function OutcomesTab() {
  const doc = useApi(() => outcomesApi.all(), []);
  const cat = useApi(() => alertsApi.catalogue(), []);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  if (doc.error) return <p role="alert" className="type-body text-bad-ink">{plain(doc.error)}</p>;
  if (!doc.data) return <p role="status" className="type-body text-muted-foreground">Reading the outcomes…</p>;

  const { outcomes, summary, schedule } = doc.data;

  return (
    <section className="flex flex-col gap-3">
      <SectionHeading
        meta="This is correlation, not causation."
        info={
          <>
            <p>
              One thing you did, one metric, a baseline taken when the link was made, and readings at{" "}
              {schedule.offsetsDays.join(", ")} days after the action.
            </p>
            <p>
              That is two figures either side of a date, with nothing controlled for. Anything inside plus or minus{" "}
              {schedule.flatBandPct}% reads as flat, because a small site's numbers move that much between Tuesdays.
            </p>
          </>
        }
        actions={
          <Button size="sm" variant={adding ? "outline" : "default"} aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
            {adding ? <X /> : <Plus />}
            {adding ? "Close the form" : "Track something"}
          </Button>
        }
      >
        Outcomes
      </SectionHeading>
      <p className="type-small text-muted-foreground tabular-nums">
        {summary.up} up, {summary.down} down, {summary.flat} flat, {summary.pending} too early, {summary.unreadable} unreadable
      </p>

      {adding && (
        <TrackForm
          skills={cat.data?.skills ?? []}
          onDone={() => {
            setAdding(false);
            doc.reload();
          }}
        />
      )}

      {failure && <p role="alert" className="type-small bg-bad-bg text-bad-ink rounded-lg px-3 py-2">{plain(failure)}</p>}

      {outcomes.length === 0 ? (
        <p className="type-body text-muted-foreground">
          Nothing is being tracked. Link a thing you did to a number and this
          page will read it again in a week.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          {outcomes.map((o) => (
            <OutcomeCard
              key={o.id}
              outcome={o}
              busy={busy !== null}
              onRead={() => {
                setBusy(o.id);
                setFailure(null);
                outcomesApi
                  .read(o.id)
                  .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)))
                  .finally(() => {
                    setBusy(null);
                    doc.reload();
                  });
              }}
              onRemove={() => {
                if (!confirm("Remove this outcome? Its readings go with it.")) return;
                setBusy(o.id);
                setFailure(null);
                outcomesApi
                  .remove(o.id)
                  .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)))
                  .finally(() => {
                    setBusy(null);
                    doc.reload();
                  });
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}

const VERDICT: Record<Outcome["verdict"], { word: string; tone: "ok" | "destructive" | "muted" | "warn" }> = {
  up: { word: "Up", tone: "ok" },
  down: { word: "Down", tone: "destructive" },
  flat: { word: "Flat", tone: "muted" },
  /* NOT "no change". Too early and no change are different findings and the
     one thing this page must never do is turn the first into the second. */
  pending: { word: "Too early", tone: "muted" },
  unreadable: { word: "Not measured", tone: "warn" },
};

function OutcomeCard({
  outcome,
  busy,
  onRead,
  onRemove,
}: {
  outcome: Outcome;
  busy: boolean;
  onRead: () => void;
  onRemove: () => void;
}) {
  const v = VERDICT[outcome.verdict];
  const nextDue = outcome.due.find((d) => !d.overdue) ?? null;

  return (
    <Panel as="article">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="type-card min-w-0">{outcome.title}</h3>
        <Badge variant={v.tone}>{v.word}</Badge>
        {outcome.ventureName && (
          <span className="type-small text-muted-foreground ml-auto">{outcome.ventureName}</span>
        )}
      </div>

      <p className="type-small text-muted-foreground mt-0.5">
        {outcome.action.text}, done {day(outcome.action.at, { year: true, utc: true })} ({outcome.action.daysAgo} days ago). Metric{" "}
        <code className="type-meta break-all">{outcome.metric.address}</code>
        {outcome.metric.unit && `, ${outcome.metric.unit}`}
      </p>

      <dl className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3">
        <Figure label="Before" value={outcome.before} />
        <Figure label="After" value={outcome.after} />
        <Fact label="Change">
          <span className="type-figure-sm tabular-nums">
            {outcome.delta === null ? (
              "-"
            ) : (
              <>
                {outcome.delta > 0 ? "+" : ""}
                {fmt(outcome.delta)}
                {/* Null pct is a real answer: a percentage of a zero baseline
                    is not a percentage, and the delta stands on its own. */}
                {outcome.pct !== null && (
                  <span className="type-small text-muted-foreground ml-1.5">
                    {outcome.pct > 0 ? "+" : ""}
                    {pct(outcome.pct / 100)}
                  </span>
                )}
                {outcome.pct === null && outcome.before === 0 && (
                  <span className="type-small text-muted-foreground ml-1.5">
                    from nothing, so no percentage
                  </span>
                )}
              </>
            )}
          </span>
        </Fact>
        <div className="max-w-[260px] min-w-[140px] flex-1 sm:ml-auto">
          <Gapline readings={outcome.readings} />
        </div>
      </dl>

      <p className="type-meta text-muted-foreground mt-3">
        {logLine(outcome.window)}{" "}
        {nextDue &&
          `Next reading due ${day(nextDue.dueAt, { year: true, utc: true })} (day ${nextDue.dayOffset}).`}
      </p>
      {outcome.baseline?.error && (
        <p className="type-meta text-warn-ink mt-1">
          Baseline: {plain(outcome.baseline.error)}
        </p>
      )}

      <div className="mt-2.5 -ml-2 flex gap-1">
        <Button size="sm" variant="ghost" disabled={busy} onClick={onRead}>
          {busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Read it now
        </Button>
        <Button size="sm" variant="ghost" className="hover:bg-bad-bg hover:text-bad-ink" disabled={busy} onClick={onRemove}>
          <Trash2 />
          Stop tracking
        </Button>
      </div>
    </Panel>
  );
}

/** NOT ZERO. A hyphen for a figure nothing here could read. */
function Figure({ label, value }: { label: string; value: number | null }) {
  return (
    <Fact label={label}>
      <span className="type-figure-sm tabular-nums">{value === null ? "-" : fmt(value)}</span>
    </Fact>
  );
}

/**
 * An outcome reading, which is NOT always a count — a conversion ratio is 3.14
 * and rounding it to "3" would be this page deciding what was measured. So
 * small figures keep two decimals; above a thousand the decimals are noise and
 * it is `count` from `@/lib/format`, the same separators as everywhere else.
 */
function fmt(n: number): string {
  return Math.abs(n) >= 1000 ? count(n) : String(Number(n.toFixed(2)));
}

/**
 * A SPARKLINE WITH HOLES IN IT.
 *
 * Every reading in order, with a null drawn as a BREAK in the line rather than
 * as a point on the floor. That is the whole reason this is twenty lines here
 * instead of the shared `Sparkline`, which takes `number[]` and has nowhere to
 * put "not measured". Fewer than two readable points draws nothing at all: one
 * dot is not a shape, and a line that implies a trend from a single value is
 * the same lie in a different medium.
 */
function Gapline({ readings }: { readings: { value: number | null }[] }) {
  const pts = useMemo(() => {
    const values = readings.map((r) => r.value);
    const real = values.filter((v): v is number => v !== null);
    if (real.length < 2) return null;
    const min = Math.min(...real);
    const max = Math.max(...real);
    const span = max - min || 1;
    const W = 140;
    const H = 26;
    const segments: string[] = [];
    let current: string[] = [];
    values.forEach((v, i) => {
      if (v === null) {
        if (current.length > 1) segments.push(current.join(" "));
        current = [];
        return;
      }
      const x = values.length > 1 ? (i / (values.length - 1)) * W : W / 2;
      const y = H - ((v - min) / span) * H;
      current.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    });
    if (current.length > 1) segments.push(current.join(" "));
    return { segments, W, H, count: real.length, gaps: values.length - real.length };
  }, [readings]);

  if (!pts)
    return (
      <span className="type-meta text-muted-foreground">
        Not enough readings to draw a shape yet.
      </span>
    );

  return (
    <div>
      {/* Readings with a gap on both sides make no line, so there is none to leave room for. */}
      {pts.segments.length > 0 && <svg
        width="100%"
        height={pts.H}
        viewBox={`0 0 ${pts.W} ${pts.H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${pts.count} readings${pts.gaps ? `, ${pts.gaps} not measured` : ""}`}
        className="text-foreground/60 block"
      >
        {pts.segments.map((s, i) => (
          <polyline
            key={i}
            points={s}
            fill="none"
            stroke="currentColor"
            strokeWidth={1.4}
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>}
      {pts.gaps > 0 && (
        <p className="type-meta text-muted-foreground mt-1">
          {pts.gaps} reading{pts.gaps === 1 ? "" : "s"} could not be taken. The
          line breaks rather than dropping to zero.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ the form */

function TrackForm({
  skills,
  onDone,
}: {
  skills: { id: string; title: string; connected: boolean; views: { key: string }[] }[];
  onDone: () => void;
}) {
  const [form, setForm] = useState({
    title: "",
    actionText: "",
    actionAt: new Date().toISOString().slice(0, 10),
    venture: "",
    skill: "",
    view: "default",
    params: "",
    path: "",
    unit: "",
  });
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const chosen = skills.find((s) => s.id === form.skill) ?? null;

  return (
    <Panel as="div" className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <SettingField label="What you did" hint="The line you will read in a month.">
          <Input value={form.title} onChange={(e) => set("title", e.target.value)} />
        </SettingField>
        <SettingField label="The day you did it" hint="YYYY-MM-DD. Every reading is offset from this, not from today.">
          <Input value={form.actionAt} onChange={(e) => set("actionAt", e.target.value)} />
        </SettingField>
        <SettingField label="Venture" hint="Its slug, or leave empty for work that is not about one.">
          <Input value={form.venture} onChange={(e) => set("venture", e.target.value)} />
        </SettingField>
        <SettingField label="Unit" hint="What the figure is counted in. Left empty it stays unknown, nothing here will guess it.">
          <Input value={form.unit} onChange={(e) => set("unit", e.target.value)} />
        </SettingField>
        <SettingField label="Metric: which document" hint="From the live skills catalogue. A disconnected one will fail its baseline and say so.">
          <SelectField aria-label="Metric document"
            className="w-full justify-between"
            value={form.skill}
            onValueChange={(value) => set("skill", value)}
          >
            <SelectOption value="">Choose a skill…</SelectOption>
            {skills.map((s) => (
              <SelectOption key={s.id} value={s.id}>
                {s.id}
                {s.connected ? "" : " (not connected)"}
              </SelectOption>
            ))}
          </SelectField>
        </SettingField>
        <SettingField label="Which view" hint="Most documents have one. Some have several cuts of the same data.">
          <SelectField aria-label="Metric view"
            className="w-full justify-between"
            value={form.view}
            onValueChange={(value) => set("view", value)}
          >
            {(chosen?.views ?? [{ key: "default" }]).map((v) => (
              <SelectOption key={v.key} value={v.key}>
                {v.key}
              </SelectOption>
            ))}
          </SelectField>
        </SettingField>
        <SettingField
          label="The field in it"
          hint="Dotted, with [n] for arrays: portfolio.window.visits. Open the document first and copy the path. A guessed one records a baseline that says the field does not exist."
        >
          <Input value={form.path} onChange={(e) => set("path", e.target.value)} placeholder="totals.visitors" />
        </SettingField>
        <SettingField label="Parameters" hint='JSON, sent on every reading so the window never changes: {"days":"30"}'>
          <Input value={form.params} onChange={(e) => set("params", e.target.value)} placeholder="{}" />
        </SettingField>
      </div>

      <SettingField label="What was done, at more length" hint="Optional. Defaults to the title.">
        <Input value={form.actionText} onChange={(e) => set("actionText", e.target.value)} />
      </SettingField>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          size="sm"
          disabled={saving || !form.title.trim() || !form.skill || !form.path.trim()}
          onClick={() => {
            setSaving(true);
            setFailure(null);
            let params: Record<string, string> | undefined;
            if (form.params.trim()) {
              try {
                params = JSON.parse(form.params) as Record<string, string>;
              } catch {
                setFailure("Parameters must be JSON, like {\"days\":\"30\"}.");
                setSaving(false);
                return;
              }
            }
            outcomesApi
              .track({
                title: form.title.trim(),
                actionText: form.actionText.trim() || undefined,
                actionAt: form.actionAt.trim(),
                venture: form.venture.trim() || undefined,
                skill: form.skill,
                view: form.view,
                params,
                path: form.path.trim(),
                unit: form.unit.trim() || undefined,
              })
              .then(() => onDone())
              .catch((e: unknown) => setFailure(e instanceof Error ? e.message : String(e)))
              .finally(() => setSaving(false));
          }}
        >
          {saving && <Loader2 className="animate-spin" />}
          Take the baseline and track it
        </Button>
        {failure && <span role="alert" className="type-small text-bad-ink">{plain(failure)}</span>}
      </div>
    </Panel>
  );
}
