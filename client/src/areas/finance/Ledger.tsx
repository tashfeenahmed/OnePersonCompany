import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useState } from "react";
import { Pencil, Plus, RefreshCw } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/state";
import { Switch } from "@/components/ui/switch";
import { DataCell, DataRow, DataTable, Field, Figure } from "@/components/DataPage";
import { Panel, PanelHeader } from "@/components/Panel";
import { finance, type Expense } from "@/lib/api/finance";
import { day } from "@/lib/format";
import { amount, costName, currencies, parseAmount } from "./format";

/**
 * THE LEDGER TABLE — every recurring cost, editable in place.
 *
 * INLINE EDIT RATHER THAN A DIALOG, because the common task here is typing a
 * price into a row that a registrar could not supply, twenty-three times. A
 * dialog per row would make that an afternoon. A field commits on blur or
 * Enter and reverts on Escape, and the row shows what happened.
 *
 * THE SEEDED ROWS LOOK DIFFERENT FROM THE TYPED ONES and that is the point. A
 * row with a source is refreshed from a provider every half hour; a column the
 * owner has corrected wears a mark, because "will this be overwritten" is the
 * question somebody asks before they bother typing.
 *
 * A NULL PRICE IS A PROMPT, never a zero. See ./format.
 */

const CATEGORIES = ["server", "domain", "service", "subscription", "salary", "other"] as const;
const PERIODS = ["monthly", "yearly", "once"] as const;

/** What a select looks like in a row: the value, and a shade once pointed at. */
const QUIET = "hover:bg-control data-[state=open]:bg-control relative -left-2 flex data-[size=default]:h-7 w-max gap-1 py-0 bg-transparent px-2 text-[14px] dark:bg-transparent dark:hover:bg-control [&>svg]:opacity-0 hover:[&>svg]:opacity-100 focus-visible:[&>svg]:opacity-100 max-md:[&>svg]:opacity-100";

function Cell({
  value,
  shown,
  name,
  placeholder,
  owned,
  numeric,
  onSave,
}: {
  value: string;
  /** How the value reads while nobody is changing it. */
  shown?: string;
  /** What is being changed, for the field's accessible name. */
  name: string;
  placeholder?: string;
  owned?: boolean;
  numeric?: boolean;
  onSave: (next: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [busy, setBusy] = useState(false);

  if (!editing)
    return (
      <button
        type="button"
        aria-label={`${name}: ${(value && (shown ?? value)) || "not set"}. Change`}
        onClick={() => { setDraft(value); setEditing(true); }}
        className={cn(
          "hover:bg-control focus-visible:ring-ring relative -left-1.5 inline-flex min-h-7 max-w-full items-center gap-1 rounded-md px-1.5 text-left outline-none focus-visible:ring-2",
          numeric && "tabular-nums md:left-1.5",
          !value && "text-muted-foreground",
        )}
        title={owned ? "You typed this. A provider refresh will not overwrite it." : undefined}
      >
        <span className={cn("min-w-0", name === "Name" ? "break-words" : "whitespace-nowrap")}>{(value && (shown ?? value)) || placeholder || "-"}</span>
        {owned && <Pencil className="text-muted-foreground size-3 shrink-0" strokeWidth={1.7} role="img" aria-label="You typed this" />}
      </button>
    );

  return (
    <Input
      autoFocus
      aria-label={name}
      value={draft}
      disabled={busy}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setEditing(false);
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={async () => {
        if (draft === value) { setEditing(false); return; }
        setBusy(true);
        try { await onSave(draft); } finally { setBusy(false); setEditing(false); }
      }}
      className={cn("relative -left-1.5 h-7 rounded-md px-1.5", numeric ? "w-24 text-right tabular-nums md:left-1.5" : name !== "Name" && "w-28")}
    />
  );
}

function Row({ e, onChange }: { e: Expense; onChange: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const owned = new Set(e.ownerFields);

  const patch = async (body: Record<string, unknown>) => {
    setError(null);
    try {
      await finance.updateExpense(e.id, body);
      onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <>
      {/* On a phone a cost is three lines: its name and monthly price, then
          what it is, then what was typed. The columns hold down the list. */}
      <DataRow className="max-md:grid max-md:grid-cols-[5.75rem_minmax(0,1fr)_8.25rem] max-md:gap-x-2">
        <DataCell className="max-md:col-span-2 max-md:min-w-0">
          <Cell name="Name" value={e.label} shown={costName(e.label)} owned={owned.has("label")} onSave={(v) => patch({ label: v })} />
          <span className="type-small text-muted-foreground inline-flex flex-wrap items-center gap-x-1.5 pl-0.5">
            {e.source === "manual" ? "typed" : e.source}
            {e.confidence ? ` · ${e.confidence}` : ""}
            {e.archived && <Badge variant="muted">archived</Badge>}
          </span>
        </DataCell>
        <DataCell>
          <SelectField aria-label="Expense category" value={e.category} onValueChange={(value) => void patch({ category: value })} className={QUIET}>
            {CATEGORIES.map((c) => <SelectOption key={c} value={c}>{c}</SelectOption>)}
          </SelectField>
        </DataCell>
        <DataCell className="max-md:min-w-0">{e.shared ? <span className="text-muted-foreground leading-7">shared</span> : <span className="leading-7">{e.venture}</span>}</DataCell>
        <DataCell name="Renews">
          <Cell
            name="Renewal date"
            value={e.renewalOn ?? ""}
            shown={day(e.renewalOn, { year: "2-digit" })}
            owned={owned.has("renewal_on")}
            onSave={(v) => patch({ renewalOn: v.trim() || null })}
          />
        </DataCell>
        <DataCell right>
          <Cell
            numeric
            name="Amount"
            value={e.amount === null ? "" : String(e.amount)}
            placeholder="Set a price"
            owned={owned.has("amount")}
            /* A typo must not look like "the price is unknown" — see
               `parseAmount`, which carries the reason and the test. */
            onSave={async (v) => {
              const parsed = parseAmount(v);
              if ("error" in parsed) {
                setError(parsed.error);
                return;
              }
              return patch({ amount: parsed.amount });
            }}
          />
        </DataCell>
        <DataCell>
          <Cell name="Currency" value={e.currency} owned={owned.has("currency")} onSave={(v) => patch({ currency: v })} />
        </DataCell>
        <DataCell>
          <SelectField aria-label="Expense period" value={e.period} onValueChange={(value) => void patch({ period: value })} className={QUIET}>
            {PERIODS.map((p) => <SelectOption key={p} value={p}>{p}</SelectOption>)}
          </SelectField>
        </DataCell>
        <DataCell right className="leading-7 max-md:col-start-3 max-md:row-start-1 max-md:text-right">
          {amount(e.monthly, e.currency)}
          <span className="type-small text-muted-foreground md:hidden"> / mo</span>
        </DataCell>
      </DataRow>
      {error && (
        <tr className="max-md:block"><td colSpan={8} role="alert" className="type-small text-bad-ink px-3 pb-2 max-md:block max-md:px-0">{error}</td></tr>
      )}
    </>
  );
}

const COLUMNS = [
  { label: "Cost" },
  { label: "Category" },
  { label: "Venture" },
  { label: "Renews" },
  { label: "Amount", right: true },
  { label: "Currency" },
  { label: "Period" },
  { label: "Per month", right: true },
];

export function Ledger() {
  const [showArchived, setShowArchived] = useState(false);
  const doc = useApi(() => finance.expenses({ archived: showArchived }), [showArchived]);
  const [adding, setAdding] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [draft, setDraft] = useState({ label: "", category: "service", currency: "EUR", period: "monthly", amount: "" });
  const [addError, setAddError] = useState<string | null>(null);

  if (doc.error) return <p className="type-body text-muted-foreground">The API is not answering: {doc.error}</p>;
  if (!doc.data) return <Loading what="the ledger" />;
  const d = doc.data;

  return (
    <>
      <div className="flex flex-wrap items-end gap-x-10 gap-y-3">
        <Figure value={currencies(d.monthly)}>
          per month · {d.count} row{d.count === 1 ? "" : "s"}{d.monthly.unpriced ? ` · ${d.monthly.unpriced} with no price yet` : ""}
        </Figure>
        <Figure value={currencies(d.annual)}>per year, each bill at its own cadence</Figure>
        <div className="ml-auto flex flex-wrap items-center gap-1.5 max-sm:ml-0">
          <Button variant="ghost" size="sm" disabled={refreshing}
            onClick={() => { setRefreshing(true); void finance.refresh().then(() => doc.reload()).finally(() => setRefreshing(false)); }}
            title="Read the servers, volumes and domain renewals again now. Your own corrections are never overwritten."
          >
            <RefreshCw className={cn("size-3.5", refreshing && "animate-spin motion-reduce:animate-none")} strokeWidth={1.7} />
            Refresh from providers
          </Button>
          <Button size="sm" variant={adding ? "outline" : "default"} aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
            {!adding && <Plus className="size-3.5" strokeWidth={1.8} />}
            {adding ? "Cancel" : "Add a cost"}
          </Button>
        </div>
      </div>

      {adding && (
        <Panel aria-label="Add a cost">
          <form className="flex flex-wrap items-end gap-3" onSubmit={async (ev) => {
            ev.preventDefault();
            setAddError(null);
            try {
              await finance.createExpense({
                ...draft,
                amount: draft.amount.trim() === "" ? null : Number(draft.amount),
              });
              setDraft({ label: "", category: "service", currency: "EUR", period: "monthly", amount: "" });
              setAdding(false);
              doc.reload();
            } catch (err) {
              setAddError(err instanceof Error ? err.message : String(err));
            }
          }}>
            <Field label="What the bill is for" className="w-64 max-sm:w-full">
              <Input autoFocus value={draft.label} onChange={(e) => setDraft({ ...draft, label: e.target.value })} />
            </Field>
            <Field label="Category">
              <SelectField aria-label="New expense category" value={draft.category} onValueChange={(value) => setDraft({ ...draft, category: value })} className="h-9 w-36">
                {CATEGORIES.map((c) => <SelectOption key={c} value={c}>{c}</SelectOption>)}
              </SelectField>
            </Field>
            <Field label="Amount" className="w-44">
              <Input inputMode="decimal" value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} placeholder="Empty if unknown" />
            </Field>
            <Field label="Currency" className="w-20">
              <Input value={draft.currency} onChange={(e) => setDraft({ ...draft, currency: e.target.value })} />
            </Field>
            <Field label="Period">
              <SelectField aria-label="New expense period" value={draft.period} onValueChange={(value) => setDraft({ ...draft, period: value })} className="h-9 w-28">
                {PERIODS.map((p) => <SelectOption key={p} value={p}>{p}</SelectOption>)}
              </SelectField>
            </Field>
            <Button type="submit">Add</Button>
          </form>
          <p className="type-small text-muted-foreground mt-3 max-w-[72ch]">
            Leave the amount empty if you do not know the price. The cost is then listed and counted as having no price, and no total includes it.
          </p>
          {addError && <p role="alert" className="type-small text-bad-ink mt-1">{addError}</p>}
        </Panel>
      )}

      <Panel>
        <PanelHeader
          className="mb-3"
          title="Costs"
          info={<>
            <p>Select a value to change it. Press Enter to save, or Escape to leave it as it was.</p>
            <p>A cost with no price is in no total. It is counted as having no price yet.</p>
            <p>A row that names a provider is read again from that provider. A pencil marks a value you corrected, and a refresh never overwrites it.</p>
          </>}
          actions={
            <label className="type-small text-muted-foreground flex cursor-pointer items-center gap-2">
              Show archived
              <Switch size="sm" checked={showArchived} onCheckedChange={setShowArchived} />
            </label>
          }
        />
        {d.expenses.length ? (
          <DataTable label="Costs" columns={COLUMNS} className="md:-mx-3 md:w-[calc(100%+1.5rem)]">
            {d.expenses.map((e) => <Row key={e.id} e={e} onChange={doc.reload} />)}
          </DataTable>
        ) : (
          <p className="type-body text-muted-foreground">No costs yet. Add one, or connect a provider and refresh.</p>
        )}
      </Panel>
    </>
  );
}
