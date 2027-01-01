import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/state";
import { Figure } from "@/components/DataPage";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader } from "@/components/Panel";
import { finance, type Allocation, type AllocationsDoc, type Basis } from "@/lib/api/finance";
import { pct } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { amount, costName, shownShare } from "./format";

/**
 * THE ALLOCATION EDITOR — how a shared bill reaches a business.
 *
 * THE UNALLOCATED REMAINDER IS DRAWN, ALWAYS. A split that covers 60% of a
 * server is a real and useful state, and a UI that normalised it to 100%
 * behind the owner's back would move a third of the control plane onto three
 * ventures that were never charged for it. The bar shows the assigned part and
 * the remainder, and the remainder has a figure on it.
 *
 * THE THREE COMPUTED BASES WRITE SHARES AND THEN STOP. Pressing "equal" or
 * "by revenue" computes a split once, from today's evidence, and stores it —
 * it does not install a rule that re-evaluates. The explanation the server
 * returns says which month it weighed and how many ventures it had to leave
 * out, and it is shown rather than swallowed.
 */

const BASES: { key: Basis; label: string; hint: string }[] = [
  { key: "equal", label: "Split equally", hint: "One share each, across every venture. A convention, not a measurement." },
  { key: "revenue", label: "By revenue", hint: "Weighted by measured net revenue this month, in each venture's largest currency. A venture with no measured revenue is left out, not given a zero share." },
  { key: "traffic", label: "By traffic", hint: "Weighted by Cloudflare edge requests this month on each venture's linked zones. Requests are not people: this only measures size." },
];

/** The ventures of one bar, told apart. The last colour is never used for the
 *  remainder, which is always the track itself. */
const SHARE_COLOURS = ["var(--chart-line-1)", "var(--chart-line-2)", "var(--chart-line-3)", "var(--chart-line-4)"];
const shareColour = (i: number) => i < SHARE_COLOURS.length
  ? SHARE_COLOURS[i]!
  : `color-mix(in oklab, ${SHARE_COLOURS[i % SHARE_COLOURS.length]} 48%, var(--card))`;

type Shared = AllocationsDoc["shared"][number];

export function Allocation() {
  const doc = useApi(() => finance.allocations(), []);
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState<{ id: string; text: string } | null>(null);
  const [manual, setManual] = useState<Record<string, string>>({});

  if (doc.error) return <p className="type-body text-muted-foreground">The API is not answering: {doc.error}</p>;
  if (!doc.data) return <Loading what="the shared costs" />;
  const d = doc.data;

  const auto = async (id: string, basis: Basis) => {
    try {
      const r = await finance.autoAllocate(id, basis);
      setMessage({ id, text: `${r.explanation}${r.skipped.length ? ` (${r.skipped.length} venture${r.skipped.length === 1 ? "" : "s"} left out)` : ""}` });
      doc.reload();
    } catch (err) {
      setMessage({ id, text: err instanceof Error ? err.message : String(err) });
    }
  };

  /** The field and the save read the SAME answer — see `shownShare`, which is
   *  where the reason lives and where the regression test points. */
  const shown = (expenseId: string, ventureId: string, allocations: Allocation[]) =>
    shownShare(manual[`${expenseId}:${ventureId}`], allocations, ventureId);

  const saveManual = async (id: string, allocations: Allocation[]) => {
    const bad = d.ventures
      .map((v) => shown(id, v.id, allocations))
      .find((raw) => raw.trim() !== "" && !Number.isFinite(Number(raw)));
    if (bad !== undefined) {
      setMessage({ id, text: `“${bad}” is not a percentage. Type a number, or leave the field empty for none.` });
      return;
    }
    const shares = d.ventures
      .map((v) => ({ ventureId: v.id, share: Number(shown(id, v.id, allocations) || "0") / 100 }))
      .filter((s) => Number.isFinite(s.share) && s.share > 0);
    try {
      await finance.setAllocations(id, shares, "manual");
      setMessage({ id, text: "Saved." });
      doc.reload();
    } catch (err) {
      setMessage({ id, text: err instanceof Error ? err.message : String(err) });
    }
  };

  const split = d.shared.filter((e) => e.allocations.length > 0);
  const unsplit = d.shared.filter((e) => e.allocations.length === 0);

  /* One colour per venture on the whole page, so a venture can be followed
     down the list. */
  const colourOf = (ventureId: string) => shareColour(Math.max(0, d.ventures.findIndex((v) => v.id === ventureId)));

  const row = (e: Shared) => {
    const isOpen = open === e.id;
    return (
      <li key={e.id} className={e.allocations.length ? "py-2" : "py-0.5"}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className={cn("flex flex-wrap items-baseline gap-x-2", !e.allocations.length && "min-h-8 items-center")}>
              <span className="type-body min-w-0 font-medium break-words">{costName(e.label)}</span>
              <span className="type-small text-muted-foreground">{e.category}</span>
            </div>
          </div>
          <span className="type-body shrink-0 leading-8 tabular-nums">{e.monthly === null ? <span className="text-muted-foreground">No price yet</span> : <>{amount(e.monthly, e.currency)}<span className="type-small text-muted-foreground"> / mo</span></>}</span>
          <Button variant="outline" size="sm" aria-expanded={isOpen} aria-label={`${isOpen ? "Close" : e.allocations.length ? "Edit the split of" : "Split"} ${costName(e.label)}`}
            onClick={() => { setOpen(isOpen ? null : e.id); setMessage(null); }}>
            {isOpen ? "Close" : e.allocations.length ? "Edit" : "Split"}
          </Button>
        </div>
        {/* The bar: assigned on the left, unallocated on the right, and
            the remainder always visible rather than normalised away. */}
        {e.allocations.length > 0 && (
          <>
            <div aria-hidden className="bg-control mt-1 flex h-2 max-w-[560px] gap-0.5 overflow-hidden rounded-[3px]">
              {e.allocations.map((a) => (
                <div key={a.ventureId} style={{ width: `${a.share * 100}%`, background: colourOf(a.ventureId) }} />
              ))}
            </div>
            <p className="type-small text-muted-foreground mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5">
              {e.allocations.map((a) => (
                <span key={a.ventureId} className="inline-flex items-center gap-1.5" title={`Split ${a.basis === "manual" ? "by hand" : `by ${a.basis}`}`}>
                  <i aria-hidden className="size-2 rounded-[2px]" style={{ background: colourOf(a.ventureId) }} />
                  {a.venture} {pct(a.share)}
                </span>
              ))}
              {e.unallocatedShare > 0.0005 && <span>{pct(e.unallocatedShare)} unallocated</span>}
              <span>{e.allocations.every((a) => a.basis === e.allocations[0]!.basis) && (e.allocations[0]!.basis === "manual" ? "set by hand" : `split by ${e.allocations[0]!.basis === "equal" ? "equal shares" : e.allocations[0]!.basis}`)}</span>
            </p>
          </>
        )}

        {isOpen && (
          <div className="dashboard-enter pt-3 pb-2">
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {BASES.map((b) => (
                <Button key={b.key} variant="outline" size="sm" title={b.hint} onClick={() => void auto(e.id, b.key)}>{b.label}</Button>
              ))}
              <InfoHint label="About the three ways to split">
                {BASES.map((b) => <p key={b.key}><span className="font-medium">{b.label}.</span> {b.hint}</p>)}
                <p>Each one computes the shares once, from today's figures, and stores them. It does not run again by itself.</p>
              </InfoHint>
            </div>
            <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {d.ventures.map((v) => {
                const key = `${e.id}:${v.id}`;
                return (
                  <label key={v.id} className="type-body flex min-w-0 items-center gap-2">
                    <Input
                      inputMode="decimal"
                      value={shown(e.id, v.id, e.allocations)}
                      onChange={(ev) => setManual({ ...manual, [key]: ev.target.value })}
                      placeholder="0"
                      className="h-8 w-16 text-right tabular-nums"
                    />
                    <span className="text-muted-foreground">%</span>
                    <span className="truncate">{v.name}</span>
                  </label>
                );
              })}
            </div>
            <div className="mt-3 flex items-center gap-1.5">
              <Button size="sm" onClick={() => void saveManual(e.id, e.allocations)}>Save these shares</Button>
              <InfoHint label="About the shares">
                <p>Shares can add up to less than 100%. What is left over stays unallocated, and the Profit tab shows it.</p>
                <p>More than 100% is refused, because that counts money twice.</p>
              </InfoHint>
            </div>
          </div>
        )}

        {message?.id === e.id && <p role="status" className="type-small mt-1.5">{plain(message.text)}</p>}
      </li>
    );
  };

  return (
    <>
      <Figure value={d.shared.length}>
        shared cost{d.shared.length === 1 ? "" : "s"} that belong to no single venture · {unsplit.length} with no split of {unsplit.length === 1 ? "its" : "their"} own
      </Figure>

      {split.length > 0 && (
        <Panel>
          <PanelHeader className="mb-1" title="Split between ventures" info={<p>Each share is a part of the real bill. What is not assigned stays unallocated.</p>} />
          <ul>{split.map(row)}</ul>
        </Panel>
      )}

      {unsplit.length > 0 && (
        <Panel>
          <PanelHeader
            className="mb-1"
            title="No split yet"
            info={<>
              <p>{d.defaultRule === "equal"
                ? "The default rule is “equal”: a cost with no split of its own is spread evenly over every venture when the page is read. No rule is stored for it."
                : "The default rule is “none”: a cost with no split of its own is in no venture's margin. The Profit tab shows it as unallocated."}</p>
              <p>You can change the default rule in the settings of the Finance integration.</p>
            </>}
            meta={d.defaultRule === "equal" ? "Spread evenly by default" : "In no venture's margin"}
          />
          <ul>{unsplit.map(row)}</ul>
        </Panel>
      )}
      {d.shared.length === 0 && <p className="type-body text-muted-foreground">Every cost belongs to one venture, so there is nothing to split.</p>}
    </>
  );
}
