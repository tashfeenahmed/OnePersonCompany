import { useState } from "react";
import { Loader2, Newspaper, RefreshCw } from "lucide-react";
import { Panel } from "@/components/Panel";
import { TabBody } from "@/components/studio/TabBody";
import { Markdown } from "@/components/Markdown";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { ago } from "@/lib/format";
import { peopleApi } from "@/lib/api/people";
import { humanizeStamps, weekLabel } from "@/lib/mailText";
import { plain } from "@/lib/plain";
import { FinePrint, MailLoading } from "@/areas/mailflow/MailTab";
import { EmptyState, FilterChips, Problem } from "@/areas/mailflow/parts";

/**
 * WEEKLY NOTE (route /mail/brief) — once a week, what changed between the
 * owner and the people they write with: counts the server measures, plus a
 * paragraph an AI writes over them when one is reachable. Earlier weeks are
 * chips at the top; "Write it again" rewrites the current week only.
 */
export function Brief() {
  const [writing, setWriting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [week, setWeek] = useState<string | null>(null);
  const doc = useApi(() => peopleApi.brief(week ?? undefined), [week]);
  const d = doc.data;
  const weeks = d?.weeks ?? [];
  const current = weeks[0]?.week ?? d?.week ?? null;

  async function write() {
    setWriting(true);
    setProblem(null);
    try {
      const out = await peopleApi.writeBrief(true);
      if (out.error) setProblem(out.error);
      setWeek(null);
      doc.reload();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setWriting(false);
    }
  }

  return (
    <TabBody>
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        {weeks.length > 1 && (
          <FilterChips
            label="Week"
            className="-mx-2.5 min-w-0 pb-0 max-sm:basis-full"
            value={d?.week ?? current ?? ""}
            onChange={(k) => setWeek(k === current ? null : k)}
            chips={weeks.slice(0, 12).map((w) => ({ key: w.week, label: weekLabel(w.week) }))}
          />
        )}
        {d?.markdown && (
          <p className="type-small text-muted-foreground">
            {weeks.length > 1 ? "" : weekLabel(d.week)}
            {d.writtenAt ? `${weeks.length > 1 ? "Written" : ", written"} ${ago(d.writtenAt)}` : ""}
          </p>
        )}
        <Button variant="outline" size="sm" className="ml-auto" onClick={write} disabled={writing} title="Rewrite this week's note now">
          {writing ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          {writing ? "Writing…" : "Write it again"}
        </Button>
      </div>

      {problem && <Problem className="mb-3">{plain(problem)}</Problem>}
      {doc.loading && !d && <MailLoading />}

      {/* A 404 here is "no note yet", an ordinary state rather than a failure. */}
      {(doc.error || (d && !d.markdown)) && !doc.loading && (
        <EmptyState
          icon={Newspaper}
          title="No weekly note yet"
          body="One is written automatically each week. Press Write it again to make this week's now."
        />
      )}

      {d?.markdown && (
        <Panel as="article" className="sm:px-7 sm:py-6">
          <div className="type-body max-w-[76ch]">
            <Markdown text={plain(humanizeStamps(d.markdown))} />
          </div>
        </Panel>
      )}

      {d?.error && d.markdown && (
        <p className="type-small text-muted-foreground mt-3">
          The AI summary couldn't be written this week, so this note has the numbers only.
        </p>
      )}
      {d?.figures?.firstBrief && (
        <p className="type-small text-muted-foreground mt-3">
          This is the first note, so there's nothing to compare with yet. Next week's can say what changed.
        </p>
      )}

      {(d?.error || doc.error) && (
        <FinePrint summary="Details" className="mt-6">
          {d?.error && <p>{plain(d.error)}</p>}
          {doc.error && <p>{plain(doc.error)}</p>}
          {d?.model && <p>Written by {d.model}.</p>}
        </FinePrint>
      )}
    </TabBody>
  );
}
