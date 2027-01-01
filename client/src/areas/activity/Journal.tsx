import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { call } from "@/lib/api";
import { day as dayText } from "@/lib/format";
import { useStore } from "@/lib/store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/state";
import { Textarea } from "@/components/ui/textarea";
import { Figure } from "@/components/DataPage";
import { Panel, PanelHeader } from "@/components/Panel";
import { JOURNAL_KINDS, type JournalEntry, type JournalKind, type JournalReport } from "../../../../shared/workJournal";

const KIND_NAME: Record<JournalKind, string> = { did: "Did", shipped: "Shipped", dismissed: "Dismissed", note: "Note" };

/** One square per day, darker for more. The days are columns of seven, so a
 *  habit shows up as a shape. */
function Heatmap({ days }: { days: JournalReport["stats"]["heatmap"] }) {
  const worked = days.filter((d) => d.n > 0).length;
  return (
    <div role="img" aria-label={`Work logged on ${worked} of the last ${days.length} days`} className="grid w-fit grid-flow-col grid-rows-7 gap-1">
      {days.map((d) => (
        <span key={d.day} title={`${dayText(d.day)}: ${d.n} work ${d.n === 1 ? "entry" : "entries"}`} className="bg-control size-3.5 rounded-[3px]"
          style={d.n ? { background: `color-mix(in oklab, var(--chart-line-1) ${Math.min(100, 35 + d.n * 16)}%, var(--control))` } : undefined} />
      ))}
    </div>
  );
}

export function Journal() {
  const { state } = useStore();
  const [venture, setVenture] = useState("");
  const [offset, setOffset] = useState(0);
  const { data, error, reload } = useApi(() => call<JournalReport>(`/journal?offset=${offset}&venture=${encodeURIComponent(venture)}`), [venture, offset]);
  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const [kind, setKind] = useState<JournalKind>("did");
  const [day, setDay] = useState("");
  const [text, setText] = useState("");
  const [entryVenture, setEntryVenture] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [deleting, setDeleting] = useState<number | null>(null);
  const reset = () => { setEditing(null); setText(""); setDay(""); setKind("did"); setEntryVenture(""); };
  async function write(fn: () => Promise<unknown>) {
    setBusy(true); setFailure("");
    try { await fn(); reload(); } catch (e) { setFailure(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }
  if (!data) return error ? <p role="alert" className="type-body text-muted-foreground">{error}</p> : <Loading what="your journal" />;

  const days = [...new Set(data.entries.map((e) => e.day))];

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <Panel>
        <PanelHeader className="mb-3" level="h2" title={editing ? "Edit this entry" : "What did you work on?"} />
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); void write(async () => { await call(`/journal${editing ? `/${editing.id}` : ""}`, { method: editing ? "PATCH" : "POST", body: JSON.stringify({ day: day || data.today, kind, text, ventureId: entryVenture || null }) }); reset(); }); }}>
          <Textarea aria-label="Journal entry" placeholder="Shipped a release, talked with a customer, fixed a bug…" maxLength={8000} value={text} onChange={e => setText(e.target.value)} required className="min-h-20" />
          <div className="flex flex-wrap items-center gap-2">
            <SelectField aria-label="Entry type" className="h-9 w-32" value={kind} onValueChange={(value) => setKind(value as JournalKind)}>{JOURNAL_KINDS.map(k => <SelectOption key={k} value={k}>{KIND_NAME[k]}</SelectOption>)}</SelectField>
            <Input aria-label="Work date" type="date" className="w-auto" max={data.today} value={day || data.today} onChange={e => setDay(e.target.value)} required />
            <SelectField aria-label="Entry venture" className="h-9 w-40" value={entryVenture} onValueChange={(value) => setEntryVenture(value)}><SelectOption value="">No venture</SelectOption>{state.ventures.map(v => <SelectOption key={v.id} value={v.id}>{v.name}</SelectOption>)}</SelectField>
            <div className="ml-auto flex items-center gap-1.5">
              {editing && <Button type="button" variant="ghost" onClick={reset}>Cancel</Button>}
              <Button disabled={busy || !text.trim()} type="submit">{busy ? "Saving…" : editing ? "Save changes" : "Log work"}</Button>
            </div>
          </div>
        </form>
        {failure && <p role="alert" className="type-small text-bad-ink mt-3">{failure}</p>}
      </Panel>

      <Panel as="div" className="lg:row-span-2">
        <PanelHeader className="mb-3" title="Streak" info={<>
          <p>“Did” and “Shipped” entries count toward a streak. Notes and dismissals stay in the journal and do not count.</p>
          <p>Dates use {data.timezone}. You can change the workspace time zone in the Briefing settings.</p>
        </>} />
        <div className="grid grid-cols-3 gap-3">
          <Figure small value={data.stats.today}>logged today</Figure>
          <Figure small value={data.stats.current}>day streak</Figure>
          <Figure small value={data.stats.best}>best streak</Figure>
        </div>
        <div className="mt-4"><Heatmap days={data.stats.heatmap} /></div>
        <p className="type-small text-muted-foreground mt-2">Last {data.stats.heatmap.length} days</p>
      </Panel>

      <Panel>
        <PanelHeader className="mb-3" title="Entries" actions={
          <SelectField aria-label="Show entries for" className="h-8 w-40" value={venture} onValueChange={(value) => { setVenture(value); setOffset(0); }}><SelectOption value="">All ventures</SelectOption>{state.ventures.map(v => <SelectOption key={v.id} value={v.id}>{v.name}</SelectOption>)}</SelectField>
        } />
        {!data.total && <p className="type-body text-muted-foreground">{venture ? "No entries for this venture yet." : "Your work journal starts with your first entry."}</p>}
        <div className="space-y-4">
          {days.map((d) => (
            <section key={d} aria-label={dayText(d, { long: true })}>
              <h3 className="type-small text-muted-foreground mb-0.5">{d === data.today ? "Today" : dayText(d, { long: true })}</h3>
              <ul>
                {data.entries.filter((e) => e.day === d).map((entry) => {
                  const of = state.ventures.find((v) => v.id === entry.ventureId)?.name;
                  return (
                    <li key={entry.id} className="flex items-start gap-3 py-1.5">
                      <div className="min-w-0 flex-1">
                        <p className="type-body break-words whitespace-pre-wrap">{entry.text}</p>
                        <p className="type-small text-muted-foreground mt-1 flex flex-wrap items-center gap-x-2">
                          <Badge variant={entry.kind === "shipped" ? "ok" : "muted"}>{KIND_NAME[entry.kind]}</Badge>{of}
                        </p>
                      </div>
                      {deleting === entry.id ? (
                        <span className="flex shrink-0 items-center gap-1">
                          <Button size="sm" variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button>
                          <Button size="sm" variant="destructive" disabled={busy} onClick={() => void write(async () => { await call(`/journal/${entry.id}`, { method: "DELETE" }); setDeleting(null); if (editing?.id === entry.id) reset(); })}>Delete</Button>
                        </span>
                      ) : (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon-sm" variant="ghost" aria-label={`Actions for the entry “${entry.text.slice(0, 40)}”`}><MoreHorizontal className="size-4" strokeWidth={1.7} /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => { setEditing(entry); setKind(entry.kind); setText(entry.text); setDay(entry.day); setEntryVenture(entry.ventureId ?? ""); document.querySelector("[aria-label='Journal entry']")?.scrollIntoView({ block: "center" }); }}>Edit</DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(entry.id)}>Delete…</DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        {data.total > 100 && (
          <div className="mt-4 flex gap-2"><Button variant="outline" size="sm" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 100))}>Newer</Button><Button variant="outline" size="sm" disabled={offset + data.entries.length >= data.total} onClick={() => setOffset(offset + 100)}>Older</Button></div>
        )}
      </Panel>
    </div>
  );
}
