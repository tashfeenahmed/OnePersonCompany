import type { AlertSummary } from "@/lib/dashboardAlerts";
import { cn } from "@/lib/utils";
/** A dot for how bad, a figure for how many. The dot is the only colour: a
 *  column of filled red labels in the navigation shouts louder than the page. */
export function AlertBadge({summary,stale=false,className}:{summary:AlertSummary;stale?:boolean;className?:string}) {
  if(!summary.count && !stale)return null;
  const label=stale?`${summary.count?`${summary.count} last known alerts. `:""}Alert status unavailable`: `${summary.count} alert${summary.count===1?"":"s"}${summary.critical?`, ${summary.critical} critical`:""}`;
  return <span role="img" aria-label={label} title={stale?`${label}${summary.count?`\n${summary.title}`:""}`:summary.title} data-alert-count={summary.count} className={cn("text-muted-foreground inline-flex shrink-0 items-center gap-1.5 text-[12px] font-normal tabular-nums",className)}><span aria-hidden="true" className={cn("size-1.5 rounded-full",summary.critical?"bg-destructive":"bg-warn")}/><span aria-hidden="true">{stale?`${summary.count || ""}!`:summary.count}</span></span>;
}
