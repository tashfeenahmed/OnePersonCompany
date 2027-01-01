import { useLive } from "@/lib/live";
import { Link } from "react-router-dom";
import { call } from "@/lib/api";
import type { InboxItem } from "@/lib/api/inbox";
import { ChevronRight } from "lucide-react";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";
import { useDetailDrawer } from "./DetailDrawer";
import { useUndoActions, type UndoResult } from "./UndoActions";

export function InboxItemDetails({ item }: { item: InboxItem }) {
  const { perform, busy, handled } = useUndoActions();
  const { inbox } = useLive();
  const closed = handled.has(item.id) || (inbox && !inbox.items.some(i => i.id === item.id));
  const act = (action: string) => perform({ key: item.id, label: action === "snooze" ? "Snoozed for one day" : item.resolution,
    run: () => call<UndoResult>(`/action-inbox/${encodeURIComponent(item.id)}/${action}`, { method: "POST" }) });
  return <div className="space-y-5 text-sm">
    <p className="text-xs text-muted-foreground">{item.source} · {ago(item.at)}</p>
    <p className="whitespace-pre-wrap break-words leading-relaxed">{item.title}</p>
    {item.detail && <p className="whitespace-pre-wrap break-words leading-relaxed text-muted-foreground">{item.detail}</p>}
    {closed ? <p role="status" className="text-ok">{handled.has(item.id) ? "Updated." : "This item is no longer open."}</p> : <div className="flex flex-wrap gap-2">
      <button className="rounded-lg bg-foreground px-4 py-2 text-background disabled:opacity-40" disabled={busy.has(item.id)} onClick={() => void act("resolve")}>{item.resolution}</button>
      <button className="rounded-lg bg-muted px-4 py-2 disabled:opacity-40" disabled={busy.has(item.id)} onClick={() => void act("snooze")}>Snooze 1 day</button>
    </div>}
    <Link className="inline-block text-xs underline underline-offset-4" to={item.href}>Open source</Link>
  </div>;
}
export function InboxItems({ items }: { items: InboxItem[] }) {
  const open = useDetailDrawer();
  const { handled } = useUndoActions();
  const visible = items.filter(i => !handled.has(i.id));
  return <div>
    {!visible.length && <p className="type-small text-muted-foreground py-2">Nothing needs your attention.</p>}
    {visible.slice(0, 8).map(item => <button key={item.id} type="button" className="hover:bg-control focus-visible:ring-ring -mx-2 flex w-[calc(100%+16px)] items-center gap-3 rounded-lg px-2 py-2 text-left outline-none focus-visible:ring-2" onClick={() => open({ title: item.source, description: "Review and handle this item.", content: <InboxItemDetails item={item}/> })}>
      <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${item.priority === 1 ? "bg-warn" : "bg-muted-foreground"}`}/>
      <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-baseline sm:gap-2"><span className="type-small max-w-full shrink-0 truncate font-medium sm:max-w-[60%]" title={plain(item.title)}>{plain(item.title)}</span>{item.detail && <span className="type-small text-muted-foreground min-w-0 truncate">{plain(item.detail)}</span>}</span>
      <span className="type-meta text-muted-foreground shrink-0">{item.source} · {ago(item.at)}</span>
      <ChevronRight aria-hidden className="text-muted-foreground size-3.5 shrink-0" strokeWidth={1.8}/>
    </button>)}
    {visible.length > 8 && <Link to="/action-inbox" className="type-small text-muted-foreground hover:text-foreground mt-2 inline-block underline underline-offset-2">View all {visible.length} actions</Link>}
  </div>;
}
