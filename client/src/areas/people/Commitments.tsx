import { useState } from "react";
import { Handshake, Loader2, Search } from "lucide-react";
import { TabBody } from "@/components/studio/TabBody";
import { Button } from "@/components/ui/button";
import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useApi } from "@/hooks/useApi";
import { peopleApi, type ScanResult } from "@/lib/api/people";
import { humanizeStamps, plural } from "@/lib/mailText";
import { plain } from "@/lib/plain";
import { FinePrint, MailLoading } from "@/areas/mailflow/MailTab";
import { EmptyState, FilterChips, Problem } from "@/areas/mailflow/parts";
import { CommitmentRow } from "./parts";

/**
 * PROMISES (route /mail/commitments) — what the owner said they would do,
 * lifted out of their own sent mail. Each row is the promise, the sentence it
 * came from, who it was to and when it's due; Done / Dismiss / Reopen decide it.
 *
 * "Look for new promises" scans the last N days of sent mail. Its full tally
 * (how many sentences were judged, refused, unjudged…) is folded under the
 * one-line result, because an unjudged count must stay visible to anyone who
 * wants it — a scan with no model behind it looks like a quiet fortnight.
 */
type Status = "open" | "done" | "dismissed" | "all";

export function Commitments() {
  const [status, setStatus] = useState<Status>("open");
  const [days, setDays] = useState("14");
  const [busy, setBusy] = useState<string | null>(null);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const doc = useApi(() => peopleApi.commitments({ status, limit: 300 }), [status]);
  const d = doc.data;

  async function runScan() {
    setBusy("scan");
    setProblem(null);
    setScan(null);
    try {
      setScan(await peopleApi.scan(Number(days) || 14));
      doc.reload();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  async function decide(id: string, action: "done" | "dismiss" | "reopen") {
    setBusy(id);
    setProblem(null);
    try {
      await peopleApi.decide(id, action);
      doc.reload();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <TabBody>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <FilterChips
          label="Show"
          value={status}
          onChange={setStatus}
          className="-mx-2.5 pb-0"
          chips={[
            { key: "open", label: "To do", count: d?.counts.open, urgent: true },
            { key: "done", label: "Done", count: d?.counts.done },
            { key: "dismissed", label: "Dismissed", count: d?.counts.dismissed },
            { key: "all", label: "All" },
          ]}
        />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <span className="type-small text-muted-foreground">Check sent mail from the last</span>
          <SelectField aria-label="How far back to look" size="sm" value={days} onValueChange={setDays}>
            <SelectOption value="7">7 days</SelectOption>
            <SelectOption value="14">14 days</SelectOption>
            <SelectOption value="30">30 days</SelectOption>
            <SelectOption value="90">90 days</SelectOption>
          </SelectField>
          <Button size="sm" variant="outline" onClick={runScan} disabled={busy === "scan"}>
            {busy === "scan" ? <Loader2 className="animate-spin" /> : <Search />}
            {busy === "scan" ? "Looking…" : "Look for new promises"}
          </Button>
        </div>
      </div>

      {d && d.overdue > 0 && status !== "done" && status !== "dismissed" && (
        <p className="type-small text-bad-ink mb-2">{plural(d.overdue, "promise")} past the date you gave.</p>
      )}

      {problem && <Problem className="mb-3">{plain(problem)}</Problem>}

      {scan && (
        <div role="status" className="bg-card type-small mb-4 rounded-xl px-3.5 py-2.5">
          {scan.ok ? (
            <p>
              Checked {plural(scan.scanned, "sent email")} from the last {scan.days} days,{" "}
              {scan.filed ? `found ${plural(scan.filed, "new promise")}.` : "no new promises."}
              {!scan.judgeModel && (
                <span className="text-warn-ink"> The AI didn't answer, so nothing could be checked.</span>
              )}
            </p>
          ) : (
            <p className="text-bad-ink">{plain(scan.error ?? "The check failed.")}</p>
          )}
          {scan.ok && (
            <FinePrint summary="Details" className="mt-1">
              <p>
                {scan.scanned} of {scan.listed} sent emails read, {scan.candidates} sentences checked, {scan.filed} added,{" "}
                {scan.alreadyKnown} already known, {scan.notPromise} not a promise, {scan.refusedSpans} refused as not
                word-for-word, {scan.noRecipient} with no readable recipient
                {scan.unshown ? `, ${scan.unshown} past the per-email limit, not checked` : ""}.
              </p>
              <p>
                {scan.judgeModel
                  ? `Checked by ${scan.judgeModel}.`
                  : `No AI answered, so ${scan.unjudged} sentences went unchecked and nothing was added.`}
                {scan.unjudged && scan.judgeModel ? ` ${scan.unjudged} sentences went unchecked and were not added.` : ""}
                {scan.model ? ` Wording tightened by ${scan.model}.` : ""}
              </p>
              {scan.note && <p>{plain(scan.note)}</p>}
            </FinePrint>
          )}
        </div>
      )}

      {doc.error && <Problem>{plain(doc.error)}</Problem>}
      {doc.loading && !d && <MailLoading />}

      {d && d.commitments.length > 0 && (
        <ul className="-mx-2.5 flex flex-col gap-1">
          {d.commitments.map((c) => (
            <CommitmentRow
              key={c.id}
              c={c}
              busy={busy === c.id}
              onDecide={(action) => decide(c.id, action)}
            />
          ))}
        </ul>
      )}

      {!doc.loading && d && !d.commitments.length && (
        <EmptyState
          icon={Handshake}
          title={status === "open" ? "No open promises" : "Nothing here"}
          body={
            (d.note ? plain(humanizeStamps(d.note)) : null) ??
            (status === "open"
              ? "Nothing you've promised in your sent mail is waiting. Use Look for new promises to check recent emails."
              : "Pick another filter above.")
          }
        />
      )}

      <FinePrint summary="How this works" className="mt-8">
        <p>
          Promises are found in your own sent mail. Only the sentence you wrote, who it was to and the date are kept.
          The rest of the email is read and thrown away. A promise without a date is never marked overdue.
        </p>
      </FinePrint>
    </TabBody>
  );
}
