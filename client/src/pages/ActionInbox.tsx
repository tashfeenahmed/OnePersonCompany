import { useState } from "react";
import { Link } from "react-router-dom";
import { Inbox, RefreshCw } from "lucide-react";
import { EmptyState } from "@/areas/mailflow/parts";
import { PageHeader } from "@/components/PageHeader";
import { Panel } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useUndoActions, type UndoResult } from "@/components/interactions/UndoActions";
import { useApi } from "@/hooks/useApi";
import { call } from "@/lib/api";
import { when } from "@/lib/format";
import { inboxEmpty } from "@/lib/inboxView";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";

type Item = { id: string; source: string; title: string; detail: string; priority: number; at: string; href: string; venture: string | null; resolution: string };

const SOURCES = ["Alert", "Email", "Commitment", "Failed job", "Revenue"];

/** Mail and promises are quoted as they were written. The rest is this app's
 *  own wording, and that is tidied. */
const words = (item: Item, text: string) =>
  item.source === "Email" || item.source === "Commitment" ? text : plain(text);

export function ActionInbox() {
  const { data, error, loading, reload } = useApi(() => call<{ items: Item[]; asOf: string }>("/action-inbox"));
  const undo = useUndoActions();
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function act(item: Item, action: string) {
    if (action !== "board") {
      await undo.perform({
        key: item.id,
        label: action === "snooze" ? "Snoozed for one day" : item.resolution,
        run: () => call<UndoResult>(`/action-inbox/${encodeURIComponent(item.id)}/${action}`, { method: "POST" }),
        refresh: reload,
      });
      return;
    }
    setBusy(item.id);
    setNote(null);
    try {
      await call(`/action-inbox/${encodeURIComponent(item.id)}/${action}`, { method: "POST", body: "{}" });
      setNote(action === "board" ? "Added to the board with a source link." : "Updated.");
      reload();
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  }

  const items = data?.items.filter(i => !undo.handled.has(i.id) && (!source || i.source === source) && `${i.title} ${i.detail}`.toLowerCase().includes(query.toLowerCase())) ?? [];
  /* Which empty the page is in, decided by the tested helper: "every source
     is clear" and "your own view hides everything" read the same and are not
     the same fact. */
  const empty = inboxEmpty(items.length, { total: data?.items.length ?? 0, handled: data?.items.filter(i => undo.handled.has(i.id)).length ?? 0, filtered: !!query || !!source });
  const filtered = Boolean(query || source);
  const refresh = (
    <Button variant="outline" size="sm" disabled={loading} onClick={reload}>
      <RefreshCw className={cn("size-3.5", loading && "animate-spin motion-reduce:animate-none")} strokeWidth={1.8} />
      Refresh
    </Button>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Action inbox"
        info="Alerts, replies, commitments, failed jobs and payment issues, ordered by urgency."
        meta={data && items.length > 0 ? `${items.length} waiting` : undefined}
        actions={refresh}
      >
        <div className="mt-2 flex flex-wrap gap-2">
          <Input
            type="search"
            aria-label="Search action inbox"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search actions…"
            className="h-8 w-[240px] max-sm:w-auto max-sm:flex-1"
          />
          <SelectField aria-label="Filter by source" size="sm" value={source} onValueChange={setSource}>
            <SelectOption value="">All sources</SelectOption>
            {SOURCES.map(s => <SelectOption key={s} value={s}>{s}</SelectOption>)}
          </SelectField>
        </div>
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-16 md:px-7">
        <div className="w-full max-w-[1440px]">
          {(error || note) && (
            <p role="status" className={cn("type-small mb-3", error && "text-bad-ink")}>{plain(error || note || "")}</p>
          )}
          {loading && !data && <p role="status" className="type-body text-muted-foreground">Loading actions…</p>}
          {data && empty.kind === "clear" && (
            <EmptyState
              icon={Inbox}
              title="Nothing is waiting for you."
              body="No open alerts, replies, commitments, failed jobs or payment issues. New ones appear here as they arrive."
            />
          )}
          {data && empty.kind === "view-empty" && (
            <div role="status">
              <EmptyState
                icon={Inbox}
                title="Nothing in this view"
                body={
                  empty.hidden === 0
                    ? "Nothing left in this view. Refresh for anything new."
                    : filtered
                      ? `All ${empty.hidden} open ${empty.hidden === 1 ? "action is" : "actions are"} hidden by your search and filters.`
                      : `You have handled all ${empty.hidden} open ${empty.hidden === 1 ? "action" : "actions"} from this screen. Refresh for anything new.`
                }
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    {filtered && (
                      <Button variant="outline" size="sm" onClick={() => { setQuery(""); setSource(""); }}>Clear the view</Button>
                    )}
                    {refresh}
                  </div>
                }
              />
            </div>
          )}

          <div className="grid gap-3 xl:grid-cols-2">
            {items.map(item => {
              const working = busy === item.id || undo.busy.has(item.id);
              return (
                <Panel as="article" key={item.id}>
                  <div className="type-meta text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    <Badge variant="muted">{item.source}</Badge>
                    {item.priority === 1 ? <Badge variant="warn">High priority</Badge> : <span>Normal priority</span>}
                    <span className="ml-auto">{when(item.at, { year: true })}</span>
                  </div>
                  <h2 className="type-card mt-2.5 wrap-anywhere">{words(item, item.title)}</h2>
                  <p className="type-small text-muted-foreground mt-0.5 wrap-anywhere">{words(item, item.detail)}</p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Button asChild variant="outline" size="sm"><Link to={item.href}>Open source</Link></Button>
                    <Button variant="outline" size="sm" disabled={working} onClick={() => void act(item, "resolve")}>{item.resolution}</Button>
                    <Button variant="ghost" size="sm" disabled={working} onClick={() => void act(item, "snooze")}>Snooze 1 day</Button>
                    <Button variant="ghost" size="sm" disabled={working} onClick={() => void act(item, "board")}>Add to board</Button>
                  </div>
                </Panel>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
