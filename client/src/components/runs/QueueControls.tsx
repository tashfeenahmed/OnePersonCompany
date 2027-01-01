import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, PanelHeader } from "@/components/Panel";
import { plain } from "@/lib/plain";
import { useApi } from "@/hooks/useApi";
import { call } from "@/lib/api";
import { runPage } from "../../../../shared/runRoutes";
type QueueDoc = { paused: boolean; queue: { id: string; title: string; kind: string; paused: number }[] };
export function QueueControls() {
  const doc = useApi(() => call<QueueDoc>("/runs/controls"));
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  useEffect(() => { const timer = setInterval(doc.reload, 10000); return () => clearInterval(timer); }, [doc.reload]);
  async function change(path: string, body: unknown, method = "PUT") {
    setBusy(true); setError(null);
    try { await call(path, { method, body: JSON.stringify(body) }); doc.reload(); }
    catch (error) { setError(error instanceof Error ? error.message : String(error)); }
    finally { setBusy(false); }
  }
  const move = (jobs: QueueDoc["queue"], index: number, direction: number) => {
    const ids = jobs.map(j => j.id);
    const [id] = ids.splice(index, 1);
    ids.splice(index + direction, 0, id!);
    void change("/runs/order", { ids });
  };
  const queue = doc.data?.queue ?? [];
  return <Panel className="mb-4">
    <PanelHeader level="h2" title="Queue controls" info={<p>Pausing holds the waiting jobs. The current job can finish.</p>} infoLabel="What pausing does"
      actions={<>
        <Button asChild size="sm" variant="ghost" className="text-muted-foreground font-normal"><Link to="/settings?tab=budgets">Usage limits</Link></Button>
        <Button size="sm" variant="outline" disabled={!doc.data || busy} onClick={() => void change("/runs/controls", { paused: !doc.data?.paused })}>
          {doc.data?.paused ? <Play className="size-3.5" strokeWidth={1.7} /> : <Pause className="size-3.5" strokeWidth={1.7} />}{doc.data?.paused ? "Resume queue" : "Pause queue"}
        </Button>
      </>} />
    {doc.data?.paused && <p className="type-small text-warn-ink mt-1">The queue is paused. Waiting jobs stay where they are.</p>}
    {(error || doc.error) && <p role="alert" className="type-small text-bad-ink mt-1">{error || doc.error}</p>}
    {queue.length > 0 && <ol className="mt-2 space-y-0.5">
      {queue.map((job, index, jobs) => <li key={job.id} className="flex items-center gap-1">
        <span className="type-small text-muted-foreground w-5 shrink-0 tabular-nums">{index + 1}</span>
        <Link className="type-body min-w-0 flex-1 truncate hover:underline" to={runPage(job.kind, job.id)}>{plain(job.title)}</Link>
        <Button size="sm" variant="ghost" disabled={busy} className="text-muted-foreground font-normal" onClick={() => void change(`/runs/${job.id}/pause`, { paused: !job.paused }, "POST")}>{job.paused ? "Resume job" : "Hold job"}</Button>
        {[-1, 1].map(direction => <Button key={direction} size="icon-sm" variant="ghost" aria-label={`${direction === -1 ? "Move earlier" : "Move later"}: ${plain(job.title)}`} disabled={busy || index + direction < 0 || index + direction >= jobs.length} onClick={() => move(jobs, index, direction)}>{direction === -1 ? <ArrowUp className="size-3.5" strokeWidth={1.7} /> : <ArrowDown className="size-3.5" strokeWidth={1.7} />}</Button>)}
      </li>)}
    </ol>}
  </Panel>;
}
