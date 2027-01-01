import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { InfoHint } from "@/components/InfoHint";
import { calm } from "@/components/settings/hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { VentureSelect } from "@/components/VentureSelect";
import { useStore } from "@/lib/store";
import { plain } from "@/lib/plain";
import {
  alertsApi,
  type AlertRule,
  type CatalogueSkill,
  type Operator,
  type OperatorInfo,
  type RuleWrite,
} from "@/lib/api/proactive";

/**
 * WRITING A RULE, WITH THE NUMBER IN FRONT OF YOU.
 *
 * THE PREVIEW IS THE WHOLE POINT OF THIS FORM. A rule is a path into a JSON
 * document that this page has never seen, typed by hand, and the failure mode
 * of getting it wrong is silent: `summary.dowm` does not throw, it produces an
 * "unreadable" event once every half hour that most people will read as "all
 * quiet". So the path field reads the real document as you type and shows what
 * it resolves to — or the route's own sentence about why it does not, which
 * names the keys the document actually has.
 *
 * THE PICKERS ARE THE LIVE CATALOGUE AND NOT A LIST IN THIS FILE. Skills,
 * views and each view's parameters come from `GET /api/skills`, which is the
 * same document the server validates against — so the form cannot offer
 * something the server will refuse, and an integration added next year appears
 * here with no client release.
 *
 * WHAT IS DELIBERATELY NOT HERE: any notion of severity, priority or urgency.
 * A rule is a comparison the owner configured. Adding a "critical" flag would
 * be this form inviting somebody to grade a fact.
 */

const BLANK: RuleWrite = {
  name: "",
  skill: "",
  view: "",
  params: {},
  path: "",
  op: ">",
  threshold: 0,
  windowMinutes: null,
  ventureId: null,
  enabled: true,
  cooldownMinutes: 360,
  forMinutes: 0,
  consecutive: 1,
};

type Form = Required<Omit<RuleWrite, "params">> & { params: Record<string, string> };

function toForm(r: AlertRule | null): Form {
  if (!r)
    return {
      ...(BLANK as Required<Omit<RuleWrite, "params">>),
      params: {},
    };
  return {
    name: r.name,
    skill: r.skill,
    view: r.view,
    params: { ...r.params },
    path: r.path,
    op: r.op,
    threshold: r.threshold,
    windowMinutes: r.windowMinutes,
    ventureId: r.ventureId,
    enabled: r.enabled,
    cooldownMinutes: r.cooldownMinutes,
    forMinutes: r.forMinutes ?? 0,
    consecutive: r.consecutive ?? 1,
  };
}

/** An answer from the preview route, tagged with the probe it answers. See
 *  `probeKey` below: an answer whose key is not the current one is a stale
 *  read and is never drawn. */
type Preview = { key: string } & (
  | { state: "ok"; value: number }
  | { state: "bad"; why: string }
);

export function RuleEditor({
  rule,
  skills,
  operators,
  onSaved,
  onCancel,
}: {
  /** Null for a new rule. */
  rule: AlertRule | null;
  skills: CatalogueSkill[];
  operators: OperatorInfo[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { state } = useStore();
  const [form, setForm] = useState<Form>(() => toForm(rule));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const chosen = skills.find((s) => s.id === form.skill) ?? null;
  const view = chosen?.views.find((v) => v.key === form.view) ?? chosen?.views[0] ?? null;
  const opInfo = operators.find((o) => o.op === form.op) ?? null;

  /* Choosing a skill resets the view and the parameters: last skill's `hours`
     is not this skill's, and carrying it over would send a parameter the new
     view does not take — a 400 the owner did not cause. */
  function chooseSkill(id: string) {
    const s = skills.find((x) => x.id === id) ?? null;
    setForm((f) => ({ ...f, skill: id, view: s?.views[0]?.key ?? "", params: {} }));
  }

  /* ------------------------------------------------------------ preview */

  const [preview, setPreview] = useState<Preview | null>(null);

  /*
    WHICH READ THE ANSWER ON SCREEN BELONGS TO.

    The probe is identified by everything it depends on, and the stored answer
    carries that identity. Rendering compares the two, so an answer for a path
    the owner has already changed is simply not the current one and is drawn as
    "reading" — which is what it is. The alternative, a sequence number and a
    synchronous reset, has the same effect and needs a setState inside the
    effect to get there; this derives it during render instead, and makes
    "reading, with a stale value still on screen" unrepresentable.
  */
  const ready = !!form.skill && !!form.path.trim();
  const probeKey = ready
    ? JSON.stringify([form.skill, form.view, form.params, form.path.trim()])
    : "";
  const shown = preview && preview.key === probeKey ? preview : null;

  /* Debounced: a keystroke in the path field is not a request, a pause is. */
  useEffect(() => {
    if (!ready) return;
    const skill = form.skill;
    const view = form.view;
    const params = form.params;
    const path = form.path.trim();
    const key = probeKey;
    const t = setTimeout(() => {
      void alertsApi
        .preview({ skill, view, params, path })
        .then((r) =>
          setPreview(
            r.readable && r.value !== null
              ? { key, state: "ok", value: r.value }
              : { key, state: "bad", why: r.why ?? "That path could not be read." },
          ),
        )
        .catch((e: unknown) =>
          setPreview({ key, state: "bad", why: e instanceof Error ? e.message : String(e) }),
        );
    }, 450);
    return () => clearTimeout(t);
  }, [ready, probeKey, form.skill, form.view, form.params, form.path]);

  /* ------------------------------------------------------------- saving */

  async function save() {
    setSaving(true);
    setError(null);
    const body: RuleWrite = {
      name: form.name.trim(),
      skill: form.skill,
      view: form.view || undefined,
      params: form.params,
      path: form.path.trim(),
      op: form.op,
      /* `changed` takes no threshold, and the two windowed operators take a
         percentage rather than an absolute — the server checks both, and
         sending the wrong shape here would be an error message about
         something the form already knows. */
      threshold: opInfo && !opInfo.needsThreshold ? null : Number(form.threshold ?? 0),
      windowMinutes: opInfo?.needsWindow ? Number(form.windowMinutes ?? 10080) : null,
      ventureId: form.ventureId,
      enabled: form.enabled,
      cooldownMinutes: Number(form.cooldownMinutes ?? 360),
      forMinutes: Number(form.forMinutes ?? 0),
      consecutive: Number(form.consecutive ?? 1),
    };
    try {
      if (rule) await alertsApi.update(rule.id, body);
      else await alertsApi.create(body);
      onSaved();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const ventures = useMemo(() => state.ventures, [state.ventures]);

  return (
    <div className="grid gap-4">
      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <Field label="Name" hint="One line. It is what every event this raises is called.">
          {(id) => (
            <Input
              id={id}
              autoFocus
              value={form.name}
              placeholder="A payment failed today"
              onChange={(e) => set("name", e.target.value)}
            />
          )}
        </Field>

        <Field label="For which venture" hint="A label on the finding, not a filter on the document: the figure still comes from wherever the document takes it from.">
          {() => (
            <VentureSelect
              ventures={ventures}
              value={form.ventureId}
              onChange={(id) => set("ventureId", id)}
              none="The whole business"
              label="For which venture"
              className="h-9 w-full"
            />
          )}
        </Field>

        <Field label="Which document" hint="From the live skills catalogue, the same list the agent reads.">
          {(id) => (
            <SelectField id={id} value={form.skill} onValueChange={(value) => chooseSkill(value)} className="w-full">
              <SelectOption value="">Choose a document…</SelectOption>
              {skills.map((s) => (
                <SelectOption key={s.id} value={s.id}>
                  {s.id}: {s.title.split("—")[1]?.trim() ?? s.title}
                </SelectOption>
              ))}
            </SelectField>
          )}
        </Field>

        <Field label="Which view" hint="Most documents have one. Some are several cuts of the same data.">
          {(id) => (
            <SelectField
              id={id}
              value={form.view}
              onValueChange={(value) => setForm((f) => ({ ...f, view: value, params: {} }))}
              className="w-full"
              disabled={!chosen}
            >
              {(chosen?.views ?? []).map((v) => (
                <SelectOption key={v.key} value={v.key}>
                  {v.key}
                </SelectOption>
              ))}
            </SelectField>
          )}
        </Field>

        {/* The view's own parameters, drawn from the catalogue. Each one's
            `about` carries the clamp the route applies, which is the sentence an
            owner needs before they type 5000 into a field that means 400. */}
        {view?.params.map((p) => (
          <Field
            key={p.name}
            label={p.name[0].toUpperCase() + p.name.slice(1)}
            hint={`${calm(p.about)}${p.default !== null ? ` Default ${p.default}.` : ""}`}
          >
            {(id) => (
              <Input
                id={id}
                value={form.params[p.name] ?? ""}
                placeholder={p.default !== null ? String(p.default) : ""}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    params: { ...f.params, [p.name]: e.target.value },
                  }))
                }
              />
            )}
          </Field>
        ))}
      </div>

      <div>
        <Field
          label="Path into the document"
          hint="Dots between keys, [0] for an array index, @count(list) for how many items a list has."
        >
          {(id) => (
            <Input
              id={id}
              value={form.path}
              placeholder="charges[0].failed"
              onChange={(e) => set("path", e.target.value)}
              className="font-mono"
            />
          )}
        </Field>
        {/* THE LIVE READING. It is the reason to trust the rule before saving
            it, and the failure sentence is the route's own — it names the keys
            the document really has. */}
        <div role="status" className="type-small mt-1.5">
          {!ready ? (
            <span className="text-muted-foreground">
              Choose a document and type a path to see what it reads right now.
            </span>
          ) : !shown ? (
            <span className="text-muted-foreground inline-flex items-center gap-1.5">
              <Loader2 className="size-3 animate-spin" strokeWidth={1.6} aria-hidden /> Reading…
            </span>
          ) : shown.state === "ok" ? (
            <>
              Reads <span className="font-medium tabular-nums">{shown.value}</span>{" "}
              <span className="text-muted-foreground">right now.</span>
            </>
          ) : (
            <span className="text-bad-ink wrap-anywhere">{plain(shown.why)}</span>
          )}
        </div>
      </div>

      <div className="grid gap-x-5 gap-y-4 sm:grid-cols-2">
        <Field label="Trips when" hint={opInfo?.about ? calm(opInfo.about) : ""}>
          {(id) => (
            <SelectField id={id} value={form.op} onValueChange={(value) => set("op", value as Operator)} className="w-full">
              {operators.map((o) => (
                <SelectOption key={o.op} value={o.op}>
                  {o.op}
                </SelectOption>
              ))}
            </SelectField>
          )}
        </Field>

        {opInfo?.needsThreshold ? (
          <Field
            label={opInfo.needsWindow ? "Percent" : "Threshold"}
            hint={
              opInfo.needsWindow
                ? "How far it has to have moved, in percent."
                : "The number the reading is compared against."
            }
          >
            {(id) => (
              <Input
                id={id}
                type="number"
                value={form.threshold ?? ""}
                onChange={(e) => set("threshold", e.target.value === "" ? 0 : Number(e.target.value))}
              />
            )}
          </Field>
        ) : (
          <Field label="Threshold" hint="This operator compares with the previous reading, so it takes none.">
            {() => <div className="type-small text-muted-foreground flex h-9 items-center">Not used</div>}
          </Field>
        )}

        {opInfo?.needsWindow && (
          <Field label="Window (minutes)" hint="How far back to compare. 1440 is a day, 10080 a week. It waits until a reading that old exists.">
            {(id) => <Input id={id} type="number" value={form.windowMinutes ?? 10080} onChange={e => set("windowMinutes", Number(e.target.value) || 10080)} />}
          </Field>
        )}

        <Field label="Must persist for (minutes)" hint="Wait until the condition has held this long across successful checks. Zero requires no waiting time.">
          {(id) => <Input id={id} type="number" min={0} max={43200} value={form.forMinutes} onChange={e => set("forMinutes", Number(e.target.value))} />}
        </Field>
        <Field label="Consecutive failing checks" hint="Both requirements must be met. An unreadable check breaks the streak without clearing an existing incident.">
          {(id) => <Input id={id} type="number" min={1} max={1000} value={form.consecutive} onChange={e => set("consecutive", Number(e.target.value))} />}
        </Field>
      </div>

      <p className="type-meta text-muted-foreground max-w-[640px]">
        One incident stays active until a successful check confirms recovery. Acknowledging it marks it as
        seen. A later failure opens a new incident.
      </p>

      {error && <p role="alert" className="type-small text-bad-ink">{plain(error)}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() => void save()}
          disabled={saving || !form.name.trim() || !form.skill || !form.path.trim()}
        >
          {saving ? "Saving…" : rule ? "Save changes" : "Create rule"}
        </Button>
        <Button variant="ghost" onClick={onCancel}>Cancel</Button>
        {shown?.state === "bad" && (
          <span className="type-small text-muted-foreground">
            You can still save it. It will report as unreadable rather than trip.
          </span>
        )}
      </div>
    </div>
  );
}

/** A label, its explanation behind the "i", and the control that takes the id. */
function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <div className="mb-1 flex min-h-6 items-center gap-1">
        <Label htmlFor={id}>{label}</Label>
        {hint && <InfoHint label={`About ${label}`}>{hint}</InfoHint>}
      </div>
      {children(id)}
    </div>
  );
}
