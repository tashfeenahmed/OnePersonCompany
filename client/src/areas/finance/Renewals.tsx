import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { cn } from "@/lib/utils";
import { Figure } from "@/components/DataPage";
import { Panel, PanelHeader } from "@/components/Panel";
import { Segmented } from "@/components/Segmented";
import { WindowPicker } from "@/components/WindowPicker";
import { InfoHint } from "@/components/InfoHint";
import { Loading } from "@/components/ui/state";
import { finance, type Renewal, type RenewalDecision } from "@/lib/api/finance";
import { inDays } from "@/lib/format";
import { plain } from "@/lib/plain";
import { amount, costName } from "./format";

/**
 * RENEWALS DUE — the only rows in the ledger with a decision date.
 *
 * A DOMAIN IS THE ONLY COST HERE WHERE DOING NOTHING GOES BOTH WAYS: with
 * auto-renew on, doing nothing spends money; with it off, doing nothing
 * destroys an asset. So the row leads with the distance, and the decision is
 * three buttons rather than a form.
 *
 * SETTING A DECISION CANCELS NOTHING, and the page says so beside the count
 * rather than leaving the owner to discover it on a statement. Nothing in this
 * app has a credential that could cancel a domain, and inventing the
 * impression that it does would be worse than not having the feature.
 */

const DECISIONS = [
  { key: "keep" as RenewalDecision, label: "Keep" },
  { key: "cancel" as RenewalDecision, label: "Cancel" },
  { key: "undecided" as RenewalDecision, label: "Undecided" },
];

/** The sentence that is different on each row is the one worth its line: what
 *  happens if nobody does anything. The rest of the note is one press away. */
function RenewalRow({ r, onChange }: { r: Renewal; onChange: () => void }) {
  const lapses = !!r.notes && /auto-renew is off/i.test(r.notes);
  return (
    <li className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-2 max-sm:grid-cols-[4.5rem_minmax(0,1fr)]">
      <span className={cn("type-body tabular-nums", r.inDays < 0 && "text-bad-ink", r.inDays >= 0 && r.inDays <= 14 && "font-medium")}>{inDays(r.inDays)}</span>
      <div className="min-w-0">
        <div className="flex min-w-0 items-center gap-1">
          <span className="type-body truncate font-medium" title={costName(r.label)}>{costName(r.label)}</span>
          {r.notes && <InfoHint label={`About the renewal of ${r.label}`}><p>{plain(r.notes)}</p></InfoHint>}
        </div>
        <p className="type-small text-muted-foreground tabular-nums">
          {r.amount === null ? "No price yet" : amount(r.amount, r.currency)}, {r.period} · {r.venture ?? "shared"}
          {lapses && <span className="text-warn-ink"> · auto-renew off</span>}
        </p>
      </div>
      <Segmented
        className="max-sm:col-start-2 max-sm:justify-self-start"
        label={`Decision for ${r.label}`}
        options={DECISIONS}
        value={r.renewalDecision}
        onChange={(decision) => void finance.setRenewal(r.id, decision).then(onChange)}
      />
    </li>
  );
}

export function Renewals() {
  const [days, setDays] = useState(90);
  const doc = useApi(() => finance.renewals(days), [days]);

  if (doc.error) return <p className="type-body text-muted-foreground">The API is not answering: {doc.error}</p>;
  if (!doc.data) return <Loading what="the renewals" />;
  const d = doc.data;

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <Figure value={d.count}>
          renew within {d.window.days} days · {d.undecided} undecided{d.overdue ? ` · ${d.overdue} already past` : ""}
        </Figure>
        <WindowPicker value={days} onChange={(v) => setDays(Number(v))} options={[30, 90, 180, 365]} label="How far ahead" />
      </div>

      <Panel>
        <PanelHeader
          className="mb-1.5"
          title="Due next"
          info={<>
            <p>Your decision is a note to yourself. It does not turn off auto-renew, so a name you mark “Cancel” is still charged until you turn auto-renew off at the registrar.</p>
            <p>A date that has already passed is the registrar's last reading, and can be out of date.</p>
          </>}
        />
        {d.renewals.length === 0
          ? <p className="type-body text-muted-foreground">Nothing renews in that window.</p>
          : <ul>{d.renewals.map((r) => <RenewalRow key={r.id} r={r} onChange={doc.reload} />)}</ul>}
      </Panel>
    </>
  );
}
