import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useState } from "react";
import { Loader2, Plus, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Disclosure } from "@/components/Disclosure";
import { Panel, PanelHeader } from "@/components/Panel";
import { Segmented } from "@/components/Segmented";
import { SettingField } from "@/components/studio/SettingField";
import { TabBody, ViewSwitch } from "@/components/studio/TabBody";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useApi } from "@/hooks/useApi";
import { useStore } from "@/lib/store";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { day } from "@/lib/format";
import { FinePrint, MailLoading } from "@/areas/mailflow/MailTab";
import { MAIL_ROW } from "@/areas/mailflow/mailRow";
import { Avatar, EmptyState, FilterChips, Problem } from "@/areas/mailflow/parts";
import {
  nurtureApi,
  type Enrollment,
  type Identity,
  type NurtureDoc,
  type Sequence,
  type StyleDoc,
} from "@/lib/api/nurture";

/**
 * NURTURE — four views over the one thing this area does: WRITE.
 *
 * NOTHING ON THIS PAGE CAN SEND ANYTHING, and the page says so at the top
 * rather than leaving it to be inferred from the absence of a button. A
 * sequence step becomes a card in the Outbox; the Outbox is where a person
 * approves it and sends it, in two presses, as it always was.
 *
 * THE THREE STATES A ROW CAN BE IN, drawn apart because folding any two of them
 * together is a lie the eye will not catch:
 *
 *   ACTIVE   — in a sequence, waiting for its next step to come due.
 *   HELD     — a stop condition could not be checked today (Gmail refused, no
 *              account connected), so NOTHING was written for that person. It
 *              is not stopped, it resumes on its own, and the reason is shown.
 *   STOPPED  — a condition fired. The reason names which and what the evidence
 *              was, and it is kept forever.
 *
 * AN IDENTITY'S `verified: null` IS ITS OWN STATE. It means Resend has not been
 * asked, which is not "unverified" — a page that showed both as one would send
 * the owner to fix a domain that is fine.
 */

const TABS = ["sequences", "enrollments", "identities", "style"] as const;
type Tab = (typeof TABS)[number];

const TAB_LABEL: Record<Tab, string> = {
  sequences: "Series",
  enrollments: "People in them",
  identities: "Send-from addresses",
  style: "Writing style",
};

/** Who joins a series, in words. */
const ENROL_LABEL: Record<string, string> = {
  manual: "People you add",
  signup: "New sign-ups",
  trial: "Trial users",
  churned: "People who cancelled",
};
const enrolLabel = (k: string) => ENROL_LABEL[k] ?? k;


/**
 * A state pill. FOUR TONES, AND THEY ARE THE SHARED ONES.
 *
 * This drew its own border-tinted pill while two other areas drew a
 * background-tinted one and a third drew a filled badge, so "ok" was three
 * colour languages for one idea. The tone names stay — they are what this
 * page's twelve call sites read as — and the drawing is `Badge`.
 */
const TONE = { ok: "ok", warn: "warn", bad: "destructive", muted: "muted" } as const;

function Tag({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) {
  return <Badge variant={TONE[tone]}>{children}</Badge>;
}

/* ------------------------------------------------------------- sequences */

function SequenceCard({ seq, onChanged }: { seq: Sequence; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState("");
  const cands = useApi(() => nurtureApi.candidates(seq.id), [seq.id, seq.enrolKind]);

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel as="article">
      <PanelHeader
        title={seq.name}
        level="h2"
        actions={
          <label className="type-small text-muted-foreground flex items-center gap-2">
            {busy ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : null}
            {seq.enabled ? "On" : "Off"}
            <Switch
              aria-label={`${seq.enabled ? "Turn off" : "Turn on"} ${seq.name}`}
              checked={seq.enabled}
              disabled={busy}
              onCheckedChange={() => void run(() => nurtureApi.patchSequence(seq.id, { enabled: !seq.enabled }))}
            />
          </label>
        }
      />
      <p className="type-small text-muted-foreground">
        {enrolLabel(seq.enrolKind)}{seq.ventureName && `, ${seq.ventureName}`}. Stops when: {seq.stopOn.map((s) => plain(s)).join(", ") || "the last email is written"}. Up to{" "}
        {seq.dailyCap} drafts a day.
      </p>

      <ol className="mt-3.5 flex flex-col gap-1.5">
        {seq.steps.map((s, i) => (
          <li key={i} className="type-body grid grid-cols-[56px_1fr] gap-x-2">
            <span className="text-muted-foreground tabular-nums">Day {s.dayOffset}</span>
            <span>{s.purpose}</span>
          </li>
        ))}
      </ol>

      <p className="type-small text-muted-foreground mt-3.5 tabular-nums">
        {seq.counts.active} in progress, {seq.counts.held} paused, {seq.counts.stopped} stopped, {seq.counts.done} finished
      </p>

      {seq.problems.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1">
          {seq.problems.map((p, i) => (
            <li key={i} className="type-small text-warn-ink">
              Can't write emails: {plain(p)}
            </li>
          ))}
        </ul>
      )}

      {cands.data && cands.data.items.length > 0 && (
        <p className="type-small text-muted-foreground mt-2">
          Next run would add {cands.data.items.length}:{" "}
          {cands.data.items.slice(0, 3).map((c) => c.address).join(", ")}
          {cands.data.items.length > 3 && " …"}
        </p>
      )}

      {error && <Problem className="mt-2">{plain(error)}</Problem>}

      <div className="mt-3.5 flex items-center gap-1.5">
        <Input
          aria-label={`Add somebody to ${seq.name}`}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="somebody@example.com"
          className="h-8 max-w-[260px] min-w-0"
        />
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !address.includes("@")}
          onClick={() => void run(async () => { await nurtureApi.enrol(seq.id, address.trim()); setAddress(""); })}
        >
          Add person
        </Button>
      </div>
    </Panel>
  );
}

function NewSequence({ doc, onCreated }: { doc: NurtureDoc; onCreated: () => void }) {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [venture, setVenture] = useState("");
  const [kind, setKind] = useState("manual");
  const [steps, setSteps] = useState("0 | Introduce yourself and ask what they are trying to do\n3 | Ask whether they got anywhere, and offer to help\n10 | A last note, and say you will leave it there");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open)
    return (
      <Button size="sm" variant="outline" className="self-start" onClick={() => setOpen(true)}>
        <Plus />
        New series
      </Button>
    );

  return (
    <Panel className="flex flex-col gap-4">
      <PanelHeader level="h2" title="New follow-up series" />
      <div className="grid gap-4 sm:grid-cols-2">
        <SettingField label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Welcome" />
        </SettingField>
        <SettingField label="Venture">
          <SelectField aria-label="Venture" value={venture} onValueChange={(value) => setVenture(value)} className="w-full justify-between">
            <SelectOption value="">No venture</SelectOption>
            {state.ventures.map((v) => (
              <SelectOption key={v.id} value={v.id}>{v.name}</SelectOption>
            ))}
          </SelectField>
        </SettingField>
      </div>
      <SettingField
        label="Who joins it"
        className="sm:max-w-[50%]"
        hint="Sign-ups, trial users and cancellations come from a product's user list (the Users integration). People you add means you or the AI add them by hand."
      >
        <SelectField aria-label="Enrolment kind" value={kind} onValueChange={(value) => setKind(value)} className="w-full justify-between">
          {doc.enrolKinds.map((k) => (
            <SelectOption key={k} value={k}>{enrolLabel(k)}</SelectOption>
          ))}
        </SelectField>
      </SettingField>
      <SettingField
        label={<>Emails, one on each line as <code>day | what the email is for</code></>}
        hint="Days count from when the person joins. The AI writes each email from the purpose you give it."
      >
        <Textarea rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} />
      </SettingField>
      {error && <Problem>{plain(error)}</Problem>}
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          disabled={busy || !name.trim() || !steps.trim()}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await nurtureApi.createSequence({
                name: name.trim(),
                venture: venture || null,
                enrolKind: kind,
                steps: steps
                  .split("\n")
                  .map((line) => line.trim())
                  .filter(Boolean)
                  .map((line) => {
                    const [day, ...rest] = line.split("|");
                    return { dayOffset: Number(day?.trim()) || 0, purpose: rest.join("|").trim() };
                  }),
              });
              setOpen(false);
              setName("");
              onCreated();
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? <Loader2 className="animate-spin" /> : null} Create (starts off)
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
        <span className="type-small text-muted-foreground max-sm:basis-full sm:ml-1.5">
          New series start turned off, so you can check them before anyone is added.
        </span>
      </div>
    </Panel>
  );
}

/* ----------------------------------------------------------- enrollments */

function Enrollments() {
  const [status, setStatus] = useState("");
  const doc = useApi(() => nurtureApi.enrollments(status ? { status } : {}), [status]);
  const [busy, setBusy] = useState<number | null>(null);

  return (
    <>
      <div className="mb-2 flex items-center gap-2">
        <FilterChips
          label="Show"
          className="-mx-2.5 min-w-0 flex-1 pb-0"
          value={status}
          onChange={setStatus}
          chips={[
            { key: "", label: "Everyone" },
            { key: "active", label: "In progress" },
            { key: "stopped", label: "Stopped" },
            { key: "done", label: "Finished" },
          ]}
        />
        <Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label="Refresh" title="Refresh" onClick={doc.reload}>
          <RefreshCw />
        </Button>
      </div>
      {doc.error && <Problem>{plain(doc.error)}</Problem>}
      {doc.data?.items.length === 0 && (
        <EmptyState title="Nobody here yet" body="Add people from a series in the Series view." />
      )}
      <ul className="-mx-2.5 flex flex-col gap-1">
        {doc.data?.items.map((e: Enrollment) => (
          <li key={e.id} className={cn(MAIL_ROW, "max-sm:flex-wrap")}>
            <Avatar name={e.name ?? e.address} address={e.address} size={32} className="mt-0.5" />
            <div className="min-w-0 flex-1 max-sm:basis-[calc(100%-44px)]">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="type-body min-w-0 truncate">{e.name ?? e.address}</span>
                {e.name && <span className="type-small text-muted-foreground min-w-0 truncate">{e.address}</span>}
                {e.status === "active" && !e.blocked && <Tag tone="ok">In progress</Tag>}
                {e.status === "active" && e.blocked && <Tag tone="warn">Paused</Tag>}
                {e.status === "stopped" && <Tag tone="muted">Stopped</Tag>}
                {e.status === "done" && <Tag tone="muted">Finished</Tag>}
              </p>
              <p className="type-small text-muted-foreground mt-0.5">
                {e.sequenceName}, {e.step} {e.step === 1 ? "email" : "emails"} written, joined {day(e.enrolledAt)}
                {e.nextDue && e.status === "active" && `, next email ${day(e.nextDue)}`}
                {e.lastDraftAt && `, last written ${day(e.lastDraftAt)}`}
              </p>
              {e.blocked && (
                <p className="type-small text-warn-ink mt-1">
                  Paused, nothing written today: {plain(e.blocked)}. It carries on by itself.
                </p>
              )}
              {e.stopReason && <p className="type-small text-muted-foreground mt-1">Stopped: {plain(e.stopReason)}</p>}
              {e.history.length > 0 && (
                <Disclosure summary={`History (${e.history.length})`} className="mt-1" bodyClassName="pt-1.5">
                  <ul className="type-small text-muted-foreground flex flex-col gap-1">
                    {e.history.map((h, i) => (
                      <li key={i} className="grid grid-cols-[64px_1fr] gap-x-2">
                        <span className="tabular-nums">{day(h.at)}</span>
                        <span>{plain(h.what)}</span>
                      </li>
                    ))}
                  </ul>
                </Disclosure>
              )}
            </div>
            {e.status === "active" && (
              <div className="flex shrink-0 gap-1 max-sm:w-full max-sm:pl-9">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === e.id}
                  onClick={async () => {
                    setBusy(e.id);
                    try {
                      await nurtureApi.stop(e.id, "stopped from the Nurture page");
                      doc.reload();
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  Stop
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="hover:bg-bad-bg hover:text-bad-ink"
                  disabled={busy === e.id}
                  onClick={async () => {
                    if (!confirm(`Record that ${e.address} asked not to be written to again? This is permanent and covers every sequence, including ones written later.`)) return;
                    setBusy(e.id);
                    try {
                      await nurtureApi.optOut(e.address, "asked not to be written to");
                      doc.reload();
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  They asked not to be emailed
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {doc.data && <FinePrint summary="Details" className="mt-6"><p>{plain(doc.data.note)}</p></FinePrint>}
    </>
  );
}

/* ------------------------------------------------------------ identities */

function Identities({ doc, onChanged }: { doc: NurtureDoc; onChanged: () => void }) {
  const { state } = useStore();
  const options = useApi(() => nurtureApi.identityOptions(), []);
  const [busy, setBusy] = useState<number | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<"resend" | "gmail">("resend");
  const [accountId, setAccountId] = useState("");
  const [fromAddress, setFromAddress] = useState("");
  const [fromName, setFromName] = useState("");
  const [venture, setVenture] = useState("");

  const tone = (i: Identity): "ok" | "warn" | "muted" =>
    i.verified === "verified" || i.verified === "mailbox" ? "ok" : i.verified === null ? "muted" : "warn";

  return (
    <div className="flex flex-col gap-3">
      {doc.identities.length > 0 && <Panel as="div">
        <ul className="flex flex-col gap-4">
          {doc.identities.map((i) => (
            <li key={i.id} className="flex flex-wrap items-start gap-x-3 gap-y-1.5">
              <div className="min-w-0 flex-1 max-sm:basis-full">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="type-card min-w-0 break-words">{i.fromName || i.fromAddress}</span>
                  {i.fromName && <span className="type-small text-muted-foreground min-w-0 break-all">{i.fromAddress}</span>}
                  <Tag tone={tone(i)}>{i.verified === null ? "Not checked" : i.verified === "mailbox" ? "Gmail mailbox" : i.verified[0]!.toUpperCase() + i.verified.slice(1)}</Tag>
                  {i.isDefault && <Tag tone="muted">Default</Tag>}
                </p>
                <p className="type-small text-muted-foreground mt-0.5">
                  {i.kind === "resend" ? "Resend" : "Gmail"}{i.ventureName && `, ${i.ventureName}`}{i.verifyNote && `. ${plain(i.verifyNote)}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-1 max-sm:-ml-2.5">
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy === i.id}
                  onClick={async () => {
                    setBusy(i.id);
                    setError(null);
                    try {
                      await nurtureApi.verifyIdentity(i.id);
                      onChanged();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : String(err));
                    } finally {
                      setBusy(null);
                    }
                  }}
                >
                  {busy === i.id ? <Loader2 className="animate-spin" /> : <RefreshCw />} Check again
                </Button>
                {!i.isDefault && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={async () => { await nurtureApi.makeDefault(i.id); onChanged(); }}
                  >
                    <ShieldCheck /> Make default
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  className="hover:bg-bad-bg hover:text-bad-ink"
                  onClick={async () => {
                    if (!confirm("Remove this sender? It cannot be used for new messages.")) return;
                    setError(null);
                    try {
                      await nurtureApi.deleteIdentity(i.id);
                      onChanged();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : String(err));
                    }
                  }}
                >
                  <Trash2 /> Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Panel>}

      <Panel className="flex flex-col gap-4">
        <PanelHeader
          level="h2"
          title="Add a send-from address"
          info={plain(options.data?.note ??
            "A Gmail identity may only claim the mailbox's own address. A Resend key here is scoped to one sending domain.")}
        />
        <div>
          <Segmented
            label="Send through"
            value={kind}
            onChange={(k) => { setKind(k); setAccountId(""); }}
            options={[{ key: "resend", label: "Resend" }, { key: "gmail", label: "Gmail" }]}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <SettingField label={kind === "resend" ? "Which Resend key (one per sending domain)" : "Which Gmail account"}>
            <SelectField
              aria-label="Account"
              value={accountId}
              onValueChange={(value) => {
                setAccountId(value);
                if (kind === "gmail") {
                  const found = options.data?.gmail.find((g) => String(g.id) === value);
                  if (found?.address) setFromAddress(found.address);
                }
              }}
              className="w-full justify-between"
            >
              <SelectOption value="">Choose one</SelectOption>
              {(kind === "resend" ? (options.data?.resend ?? []) : (options.data?.gmail ?? [])).map((a) => (
                <SelectOption key={a.id} value={a.id}>
                  {"domain" in a ? a.domain : (a.address ?? a.label)}
                </SelectOption>
              ))}
            </SelectField>
          </SettingField>
          <SettingField label="From address">
            <Input
              value={fromAddress}
              onChange={(e) => setFromAddress(e.target.value)}
              placeholder={kind === "resend" ? "hello@example.com" : "the mailbox's own address"}
              disabled={kind === "gmail"}
            />
          </SettingField>
          <SettingField label="Display name">
            <Input value={fromName} onChange={(e) => setFromName(e.target.value)} placeholder="Your product" />
          </SettingField>
          <SettingField label="Venture">
            <SelectField aria-label="Identity venture" value={venture} onValueChange={(value) => setVenture(value)} className="w-full justify-between">
              <SelectOption value="">No venture</SelectOption>
              {state.ventures.map((v) => (
                <SelectOption key={v.id} value={v.id}>{v.name}</SelectOption>
              ))}
            </SelectField>
          </SettingField>
        </div>
        {error && <Problem>{plain(error)}</Problem>}
        <Button
          size="sm"
          className="self-start"
          disabled={busy === "new" || !accountId || !fromAddress.includes("@")}
          onClick={async () => {
            setBusy("new");
            setError(null);
            try {
              await nurtureApi.createIdentity({
                kind,
                accountId: Number(accountId),
                fromAddress,
                fromName,
                venture: venture || null,
                isDefault: true,
              });
              setFromAddress("");
              setFromName("");
              onChanged();
            } catch (err) {
              setError(err instanceof Error ? err.message : String(err));
            } finally {
              setBusy(null);
            }
          }}
        >
          {busy === "new" ? <Loader2 className="animate-spin" /> : null} Add address
        </Button>
      </Panel>
    </div>
  );
}

/* ----------------------------------------------------------------- style */

function Style() {
  const doc = useApi<StyleDoc>(() => nurtureApi.style(), []);
  const [rule, setRule] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const d = doc.data;

  return (
    <>
      {doc.error && <Problem>{plain(doc.error)}</Problem>}
      {d && !d.on && (
        <p className="type-body text-muted-foreground mb-4">
          Style learning is off. Turn it on under Integrations, Nurture, and the AI will learn from how you edit
          its drafts.
        </p>
      )}
      {d && (
        <>
          <p className="type-small text-muted-foreground mb-3">
            Learned from {d.edits.count} edited draft{d.edits.count === 1 ? "" : "s"}
            {d.edits.newest && ` (latest ${day(d.edits.newest)})`}. These rules shape how the AI writes for you.
          </p>
          {d.rules.length === 0 && (
            <p className="type-body text-muted-foreground">No rules yet. Add one below, for example: keep the greeting to one word.</p>
          )}
          {d.rules.length > 0 && <Panel as="div">
            <ul className="flex flex-col gap-2">
              {d.rules.map((r) => (
                <li key={r.id} className="flex items-center gap-2">
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="type-body min-w-0 flex-1 max-sm:basis-full">{r.rule}</span>
                    <Tag tone={r.byOwner ? "ok" : "muted"}>{r.byOwner ? "Yours" : `Learned from ${r.evidence.length} edits`}</Tag>
                  </div>
                  <Button size="icon-sm" variant="ghost" className="text-muted-foreground hover:bg-bad-bg hover:text-bad-ink -mr-1.5" aria-label={`Remove the rule: ${r.rule}`} title="Remove this rule" onClick={async () => { if (!confirm(`Remove this rule?\n\n${r.rule}`)) return; await nurtureApi.removeRule(r.id); doc.reload(); }}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          </Panel>}
          {d.refusals.length > 0 && (
            <Disclosure className="mt-3" summary={`Rules that were refused (${d.refusals.length})`}>
              <ul className="type-small text-muted-foreground flex flex-col gap-1">
                {d.refusals.map((r) => (
                  <li key={r.id}>
                    <span className="text-foreground">{r.rule}</span>: {plain(r.why)}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <Input
              aria-label="A rule of your own"
              value={rule}
              onChange={(e) => setRule(e.target.value)}
              placeholder="keep the greeting to one word"
              className="h-8 max-w-[320px]"
            />
            <Button
              size="sm"
              variant="outline"
              disabled={busy || !rule.trim()}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await nurtureApi.addRule(rule.trim());
                  setRule("");
                  doc.reload();
                } catch (err) {
                  setError(err instanceof Error ? err.message : String(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Add a rule
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  const out = await nurtureApi.derive();
                  if (out.error) setError(out.error);
                  doc.reload();
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? <Loader2 className="animate-spin" /> : null} Learn from my edits
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="hover:bg-bad-bg hover:text-bad-ink"
              onClick={async () => {
                if (!confirm("Forget every rule, every refusal and every stored before/after pair?")) return;
                await nurtureApi.forget();
                doc.reload();
              }}
            >
              Forget everything learned
            </Button>
          </div>
          {error && <Problem className="mt-2">{plain(error)}</Problem>}
          <FinePrint summary="Details" className="mt-6"><p>{plain(d.note)}</p></FinePrint>
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ page */

export function Nurture() {
  const [tab, setTab] = useState<Tab>("sequences");
  const [running, setRunning] = useState(false);
  const [ran, setRan] = useState<string | null>(null);
  const doc = useApi<NurtureDoc>(() => nurtureApi.doc(), []);
  const d = doc.data;

  return (
    <TabBody>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        <ViewSwitch
          label="Which part of follow-ups"
          value={tab}
          onChange={setTab}
          options={TABS.map((t) => ({ key: t, label: TAB_LABEL[t] }))}
        />
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={running}
          title={d ? `Runs by itself every day at ${String(d.settings.hour).padStart(2, "0")}:00` : undefined}
          onClick={async () => {
            setRunning(true);
            try {
              const out = await nurtureApi.run(false);
              setRan(out.note);
              doc.reload();
            } catch (err) {
              setRan(err instanceof Error ? err.message : String(err));
            } finally {
              setRunning(false);
            }
          }}
        >
          {running ? <Loader2 className="animate-spin" /> : <RefreshCw />} Run now
        </Button>
      </div>

      {ran && <p role="status" className="type-small mb-3">{plain(ran)}</p>}
      {doc.error && <Problem className="mb-4">Follow-ups could not be read. {plain(doc.error)}</Problem>}
      {doc.loading && !d && <MailLoading>Reading the series…</MailLoading>}

      {d && tab === "sequences" && (
        <div className="flex flex-col gap-3">
          <NewSequence doc={d} onCreated={doc.reload} />
          {d.sequences.length === 0 && (
            <p className="type-body text-muted-foreground max-w-[72ch]">
              No series yet. A series is a few emails sent over days: a welcome, a check-in, a last note.
              Each one lands in Drafts for your OK.
            </p>
          )}
          {d.sequences.map((s) => (
            <SequenceCard key={s.id} seq={s} onChanged={doc.reload} />
          ))}
        </div>
      )}
      {tab === "enrollments" && <Enrollments />}
      {d && tab === "identities" && <Identities doc={d} onChanged={doc.reload} />}
      {tab === "style" && <Style />}

      {d && tab === "sequences" && d.optouts.length > 0 && (
        <Disclosure className="mt-6" summary={`People who asked not to be emailed (${d.optouts.length})`}>
          <ul className="type-small text-muted-foreground flex flex-col gap-1">
            {d.optouts.map((o) => (
              <li key={o.address}>
                <span className="text-foreground">{o.address}</span>, {day(o.at)}
                {o.reason && `. ${plain(o.reason)}`}
              </li>
            ))}
          </ul>
        </Disclosure>
      )}

      {d && (
        <FinePrint summary="How follow-ups work" className={tab === "sequences" && d.optouts.length > 0 ? "mt-2" : "mt-6"}>
          <p>
            Runs every day at {String(d.settings.hour).padStart(2, "0")}:00 and writes up to {d.settings.draftsPerPass}{" "}
            drafts each time, with at most {d.settings.maxActive} people in series at once.
          </p>
          <p>
            Drafts sends at most {d.settings.outboxDailyCap} emails a day and one per person every{" "}
            {d.settings.outboxGapDays} days. Style learning is {d.settings.styleLearning ? "on" : "off"}.
          </p>
          {d.passes[0] && (
            <p>
              Last run {day(d.passes[0].day)}: {d.passes[0].enrolled} added, {d.passes[0].drafted} written,{" "}
              {d.passes[0].stopped} stopped.
            </p>
          )}
          <p>{plain(d.note)}</p>
        </FinePrint>
      )}
    </TabBody>
  );
}
