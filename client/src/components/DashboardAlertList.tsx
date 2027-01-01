import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useDashboardAlerts } from "@/hooks/useDashboardAlerts";
import { useDetailDrawer } from "./interactions/DetailDrawer";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
function AlertDetails({ boardId }: { boardId: string }) {
  const { byBoard } = useDashboardAlerts();
  const open = useDetailDrawer();
  const alerts = byBoard[boardId]?.alerts ?? [];
  return <div className="-mx-2">{!alerts.length && <p className="text-sm text-muted-foreground">No active alerts on this dashboard.</p>}{alerts.map(alert => <button key={alert.id} type="button" className="flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-control" onClick={() => open({ title: alert.title, description: `${alert.severity === "critical" ? "Needs action" : "Needs attention"} · ${alert.sources.join(", ")}`, content: <div className="space-y-5 text-sm"><p className="whitespace-pre-wrap break-words leading-relaxed">{alert.detail || "The latest check reported this issue."}</p><p className="text-xs text-muted-foreground">Health alerts clear after a successful check confirms recovery.</p>{alert.href && <Link to={alert.href} className="inline-block underline underline-offset-4">Open source →</Link>}</div> })}>
    <span aria-hidden className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", alert.severity === "critical" ? "bg-destructive" : "bg-warn")}/><span className="min-w-0 flex-1"><span className="type-card">{plain(alert.title)}</span><span className="type-small line-clamp-2 text-muted-foreground">{alert.detail && plain(alert.detail)}</span></span><ChevronRight className="mt-1 size-3.5 shrink-0 text-muted-foreground"/>
  </button>)}</div>;
}
export function DashboardAlertList({ boardId }: { boardId: string }) {
  const { byBoard, error, refresh } = useDashboardAlerts();
  const open = useDetailDrawer();
  const summary = byBoard[boardId];
  if (!summary || (!summary.count && !error)) return null;
  return <div className="mb-4" data-dashboard-alerts>
    {error && <p role="status" className="type-small mb-2 text-warn-ink">{error} <button type="button" onClick={refresh} className="underline underline-offset-2">Retry</button></p>}
    {summary.count > 0 && <button type="button" className="surface hover:bg-card-hover focus-visible:ring-ring flex h-11 w-full items-center gap-2.5 px-4 text-left outline-none focus-visible:ring-2 sm:px-5" title={summary.title} onClick={() => open({ title: "Dashboard alerts", description: "Current health issues and open rules.", content: <AlertDetails boardId={boardId}/> })}>
      <span aria-hidden className={cn("size-2 shrink-0 rounded-full", summary.critical ? "bg-destructive" : "bg-warn")}/>
      <span className="type-card">{summary.count} alert{summary.count === 1 ? "" : "s"} need{summary.count === 1 ? "s" : ""} attention</span>
      {summary.critical > 0 && <span className="type-small text-muted-foreground hidden sm:inline">{summary.critical} critical</span>}
      <span className="type-small text-muted-foreground ml-auto">Review</span><ChevronRight aria-hidden className="text-muted-foreground size-3.5"/>
    </button>}
  </div>;
}
