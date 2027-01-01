import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useState, type PointerEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, ChevronRight, Copy, GripVertical, Plus, Save, Trash2 } from "lucide-react";
import { Disclosure } from "@/components/Disclosure";
import { Panel, SectionHeading } from "@/components/Panel";
import { SettingField } from "@/components/studio/SettingField";
import { Badge } from "@/components/ui/badge";
import { useApi } from "@/hooks/useApi";
import { call } from "@/lib/api";
import { randomId } from "@/lib/id";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { StepGlyph } from "./WorkflowParts";
import { BLOCK_KINDS, BLOCK_LABELS, BLOCK_DESCRIPTIONS, newBlock, type WorkflowBlock, type WorkflowDefinition, type WorkflowDocument } from "../../../../shared/workflow";
import { BUSINESS_TYPES } from "../../../../shared/ventureJourney";

type EditorDoc = WorkflowDocument & { roles: { id: string; title: string }[]; ventures: { id: string; name: string }[] };
/** The same picture a step has on Overview and Runs. */
const Glyph = ({ block, size }: { block: Pick<WorkflowBlock, "id" | "title" | "kind"> & { agent?: WorkflowBlock["agent"] }; size?: "sm" | "md" }) =>
  <StepGlyph size={size} step={{ id:block.id,title:block.title,kind:block.kind,role:block.agent?.role ?? (block.kind === "agent" ? "researcher" : null) }} />;

export function WorkflowEditor({ onSaved, currentStage, info }: { onSaved: () => void; currentStage?: string | null; info?: ReactNode }) {
  const doc = useApi(() => call<EditorDoc>("/pipeline/workflow"), []);
  const [draft, setDraft] = useState<WorkflowDefinition | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; over: string | null } | null>(null);
  if (!doc.data) return <p className={cn("type-body", doc.error ? "text-bad-ink" : "text-muted-foreground")}>{plain(doc.error || "Loading workflow…")}</p>;
  const data = doc.data, definition = draft ?? data.definition;
  const changed = !data.saved || JSON.stringify(definition) !== JSON.stringify(data.definition);
  const edit = (next: WorkflowDefinition) => { setDraft(next); setMessage(null); setError(null); };
  const patch = (id: string, fields: Partial<WorkflowBlock>) => edit({ ...definition, blocks:definition.blocks.map(b => b.id === id ? { ...b,...fields } : b) });
  const move = (from: number, to: number) => {
    if (to < 0 || to >= definition.blocks.length || from === to) return;
    const blocks = [...definition.blocks]; const [b] = blocks.splice(from,1); blocks.splice(to,0,b!);
    const order = new Map(blocks.map((b,i) => [b.id,i]));
    if (blocks.some((b,i) => b.dependsOn.some(d => (order.get(d) ?? Infinity) >= i))) { setError("Move the steps it waits for first, or change its \"After these steps\" setting."); return; }
    edit({ ...definition,blocks }); setMessage(`${b!.title} moved to position ${to + 1}.`);
  };
  const dragMove = (e: PointerEvent) => {
    if (!drag) return;
    const target = document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-workflow-id]")?.dataset.workflowId ?? null;
    if (target !== drag.over) setDrag({ ...drag,over:target });
    let scroller = e.currentTarget.parentElement;
    while (scroller && !(scroller.scrollHeight > scroller.clientHeight && /auto|scroll/.test(getComputedStyle(scroller).overflowY))) scroller = scroller.parentElement;
    const top = scroller?.getBoundingClientRect().top ?? 0;
    const bottom = scroller?.getBoundingClientRect().bottom ?? window.innerHeight;
    const delta = e.clientY > bottom - 90 ? 20 : e.clientY < top + 90 ? -20 : 0;
    if (delta) (scroller ?? window).scrollBy(0, delta);
  };
  const finishDrag = (e: PointerEvent) => {
    if (!drag) return;
    const target = document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>("[data-workflow-id]")?.dataset.workflowId;
    if (target) move(definition.blocks.findIndex(b => b.id === drag.id),definition.blocks.findIndex(b => b.id === target));
    setDrag(null);
  };
  const selected = definition.blocks.find(b => b.id === editing);
  const on = definition.blocks.filter(b => b.enabled).length;
  return <section aria-label="Workflow builder">
    <SectionHeading className="mb-2" info={info} meta={`${on} on, run from top to bottom`} actions={<>
      <span role="status" className="type-small text-muted-foreground mr-1 max-sm:hidden">{message || (changed ? "Unsaved changes" : `Revision ${data.revision}`)}</span>
      <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus />Add a step</Button>
      <Button size="sm" disabled={!changed || saving} onClick={async () => {
        setSaving(true); setError(null);
        try {
          const saved = await call<WorkflowDocument>("/pipeline/workflow",{ method:"PUT",body:JSON.stringify({ revision:data.revision,definition }) });
          doc.setData({ ...data,...saved });
          setDraft(current => current === draft ? null : current);
          setMessage("Saved the submitted version. Any newer edits still need saving."); onSaved();
        } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
        finally { setSaving(false); }
      }}>{changed ? <Save /> : <Check />}{saving ? "Saving…" : changed ? "Save workflow" : "Saved"}</Button>
    </>}>Steps</SectionHeading>
    <p role="status" className="type-small text-muted-foreground mb-2 sm:hidden">{message || (changed ? "Unsaved changes" : `Revision ${data.revision}`)}</p>
    {(error || doc.error) && <div role="alert" className="type-small bg-bad-bg text-bad-ink mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-2"><span className="min-w-0 flex-1">{plain(error || doc.error || "")}</span><Button variant="ghost" size="sm" onClick={() => { setDraft(null); setError(null); doc.reload(); }}>Reload saved workflow</Button></div>}
    <Panel as="div" className="px-2 py-3 sm:px-2.5">
      <label className="mb-2 flex items-center gap-3 px-2.5">
        <span className="type-small text-muted-foreground shrink-0">Name</span>
        <Input aria-label="Workflow name" value={definition.name} onChange={e => edit({ ...definition,name:e.target.value })} className="max-w-sm" />
      </label>
      <ol>
        {definition.blocks.map((b,i) => {
          const active = currentStage === b.id;
          return <li key={b.id} data-workflow-id={b.id} className={cn("group/step hover:bg-control/60 flex items-center gap-2.5 rounded-xl px-1.5 py-2 sm:gap-3", drag?.over === b.id && "bg-control", drag?.id === b.id && "opacity-60")}>
            <button aria-label={`Move ${b.title}`} title="Drag to move. Alt and Up or Down also moves this step" className="text-muted-foreground focus-visible:ring-ring cursor-grab touch-none rounded-md p-1 outline-none focus-visible:ring-2 active:cursor-grabbing" onPointerDown={e => { if(e.button !== 0) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag({ id:b.id,over:b.id }); }} onPointerMove={dragMove} onPointerUp={finishDrag} onPointerCancel={() => setDrag(null)} onKeyDown={e => { if (e.altKey && ["ArrowUp","ArrowDown"].includes(e.key)) { e.preventDefault(); move(i,i + (e.key === "ArrowUp" ? -1 : 1)); } }}><GripVertical className="size-4" strokeWidth={1.6} /></button>
            <span className="type-small text-muted-foreground w-5 shrink-0 text-right tabular-nums max-sm:hidden">{i + 1}</span>
            <span className={cn("shrink-0", !b.enabled && "opacity-45 grayscale")}><Glyph block={b} /></span>
            <button className="focus-visible:ring-ring min-w-0 flex-1 rounded-md text-left outline-none focus-visible:ring-2" onClick={() => setEditing(b.id)} aria-label={`Edit ${b.title}`}>
              <span className={cn("type-card flex items-center gap-2", !b.enabled && "text-muted-foreground")}><span className="min-w-0">{b.title}</span>{active && <Badge variant="muted">Running now</Badge>}</span>
              <span className="type-small text-muted-foreground block">{b.kind === "agent" ? `${data.roles.find(r => r.id === b.agent!.role)?.title ?? b.agent!.role}, ${b.agent!.limit} ventures a run, ${b.agent!.daysBetween} days between reviews` : plain(BLOCK_DESCRIPTIONS[b.kind])}</span>
              <span className="type-meta text-muted-foreground block sm:hidden">{b.cadence}, {b.maxMinutes > 0 ? `up to ${b.maxMinutes} min` : "no time limit"}</span>
            </button>
            <span className="type-small text-muted-foreground w-36 shrink-0 max-sm:hidden"><span className="block first-letter:uppercase">{b.cadence}</span><span className="type-meta block">{b.maxMinutes > 0 ? `up to ${b.maxMinutes} min` : "no time limit"}</span></span>
            <Switch aria-label={`Enable ${b.title}`} checked={b.enabled} onCheckedChange={enabled => patch(b.id,{ enabled })} />
            <Button variant="ghost" size="icon-sm" className="text-muted-foreground max-sm:hidden" aria-label={`Configure ${b.title}`} onClick={() => setEditing(b.id)}><ChevronRight /></Button>
          </li>;
        })}
      </ol>
      <Button variant="ghost" size="sm" className="mt-1 ml-1" onClick={() => setAdding(true)}><Plus />Add another step</Button>
    </Panel>
    <Dialog open={adding} onOpenChange={setAdding}><DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>Add a step</DialogTitle><DialogDescription>Choose the work this step should do.</DialogDescription></DialogHeader>
      <div className="-mx-2 grid gap-1 sm:grid-cols-2">{BLOCK_KINDS.map(kind => <button key={kind} className="hover:bg-control focus-visible:ring-ring flex items-start gap-3 rounded-xl p-2.5 text-left outline-none focus-visible:ring-2" onClick={() => {
        const b = newBlock(kind,`wf-${randomId()}`), blocks = [...definition.blocks];
        let at = kind === "briefing" ? blocks.length : blocks.findIndex(v => v.kind === "briefing");
        if (kind === "agent") { const findings = blocks.findIndex(v => v.kind === "synthesis"); if(findings >= 0) at = findings; }
        blocks.splice(at < 0 ? blocks.length : at,0,b); edit({ ...definition,blocks }); setAdding(false); setEditing(b.id);
      }}><Glyph block={{ id:kind,title:BLOCK_LABELS[kind],kind }} /><span className="min-w-0"><span className="type-card block">{BLOCK_LABELS[kind]}</span><span className="type-meta text-muted-foreground mt-0.5 block">{plain(BLOCK_DESCRIPTIONS[kind])}</span></span></button>)}</div>
    </DialogContent></Dialog>
    <Dialog open={!!selected} onOpenChange={value => { if(!value) setEditing(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>Edit step</DialogTitle><DialogDescription>{selected ? plain(BLOCK_DESCRIPTIONS[selected.kind]) : ""}</DialogDescription></DialogHeader>
      {selected && <div className="flex flex-col gap-4">
        {error && <p role="alert" className="type-small bg-bad-bg text-bad-ink rounded-lg px-3 py-2">{plain(error)}</p>}
        <SettingField label="Name"><Input value={selected.title} onChange={e => patch(selected.id,{ title:e.target.value })} /></SettingField>
        <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2"><SettingField label="How often"><SelectField aria-label="Run cadence" className="w-full justify-between" value={selected.cadence} onValueChange={(value) => patch(selected.id,{ cadence:value as WorkflowBlock["cadence"] })}>{["daily","weekly","monthly"].map(c => <SelectOption key={c} value={c}>{c}</SelectOption>)}</SelectField></SettingField><SettingField label="Time limit in minutes" hint="0 means no limit"><Input type="number" min={0} max={1440} value={selected.maxMinutes} onChange={e => patch(selected.id,{ maxMinutes:Number(e.target.value) })} /></SettingField></div>
        {selected.agent && <>
          <SettingField label="Sub-agent role"><SelectField aria-label="Sub-agent role" className="w-full justify-between" value={selected.agent.role} onValueChange={(value) => patch(selected.id,{ agent:{ ...selected.agent!,role:value } })}>{data.roles.map(r => <SelectOption value={r.id} key={r.id}>{r.title}</SelectOption>)}</SelectField></SettingField>
          <SettingField label="Instructions"><Textarea rows={4} value={selected.agent.instructions} onChange={e => patch(selected.id,{ agent:{ ...selected.agent!,instructions:e.target.value } })} /></SettingField>
          <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2"><SettingField label="Ventures in each run"><Input type="number" min={1} max={20} value={selected.agent.limit} onChange={e => patch(selected.id,{ agent:{ ...selected.agent!,limit:Number(e.target.value) } })} /></SettingField><SettingField label="Days between reviews"><Input type="number" min={0} max={365} value={selected.agent.daysBetween} onChange={e => patch(selected.id,{ agent:{ ...selected.agent!,daysBetween:Number(e.target.value) } })} /></SettingField></div>
          <Choices label="Venture stages" options={[{ id:"idea",name:"Idea" },{ id:"pre-launch",name:"Pre-launch" },{ id:"launched",name:"Launched" }]} selected={selected.agent.stages} onChange={stages => patch(selected.id,{ agent:{ ...selected.agent!,stages } })} />
          <Choices label="Business types. None chosen means all" options={BUSINESS_TYPES.map(t => ({ id:t.id,name:t.label }))} selected={selected.agent.businessTypes} onChange={businessTypes => patch(selected.id,{ agent:{ ...selected.agent!,businessTypes } })} />
          <Disclosure summary={<>Ventures: {selected.agent.ventureIds.length ? `${selected.agent.ventureIds.length} selected` : "all matching ventures"}</>}><Choices label="Choose ventures, or leave empty to match automatically" options={data.ventures} selected={selected.agent.ventureIds} onChange={ventureIds => patch(selected.id,{ agent:{ ...selected.agent!,ventureIds } })} /></Disclosure>
        </>}
        <Disclosure summary="What it waits for, and what happens on a failure"><div className="flex flex-col gap-4"><Choices label="After these steps" options={definition.blocks.slice(0,definition.blocks.findIndex(b => b.id === selected.id)).map(b => ({ id:b.id,name:b.title }))} selected={selected.dependsOn} onChange={dependsOn => patch(selected.id,{ dependsOn })} /><label className="type-body flex items-center justify-between gap-3">Run only if those steps succeeded<Switch checked={selected.requireSuccess} onCheckedChange={requireSuccess => patch(selected.id,{ requireSuccess })} /></label></div></Disclosure>
        <div className="flex flex-wrap gap-1.5 pt-2">
          <Button variant="ghost" size="icon-sm" title="Move up" aria-label="Move step up" onClick={() => { const i=definition.blocks.findIndex(b => b.id===selected.id); move(i,i-1); }}><ArrowUp /></Button>
          <Button variant="ghost" size="icon-sm" title="Move down" aria-label="Move step down" onClick={() => { const i=definition.blocks.findIndex(b => b.id===selected.id); move(i,i+1); }}><ArrowDown /></Button>
          <Button variant="ghost" size="sm" onClick={() => { const b={ ...structuredClone(selected),id:`wf-${randomId()}`,title:`${selected.title} copy` }; const blocks=[...definition.blocks]; blocks.splice(blocks.findIndex(v => v.id===selected.id)+1,0,b); edit({ ...definition,blocks }); setEditing(b.id); }}><Copy />Duplicate</Button>
          <Button variant="ghost" size="sm" className="hover:bg-bad-bg hover:text-bad-ink" onClick={() => { edit({ ...definition,blocks:definition.blocks.filter(b => b.id!==selected.id).map(b => ({ ...b,dependsOn:b.dependsOn.filter(d => d!==selected.id) })) }); setEditing(null); }}><Trash2 />Remove</Button>
          <Button size="sm" className="ml-auto" onClick={() => setEditing(null)}>Done</Button>
        </div>
      </div>}
    </DialogContent></Dialog>
  </section>;
}
/** Any number out of a list. A tick says chosen, so the shade is not the only sign of it. */
function Choices({ label,options,selected,onChange }: { label:string;options:{id:string;name:string}[];selected:string[];onChange:(next:string[])=>void }) {
  return <fieldset className="min-w-0"><legend className="type-small mb-2">{label}</legend>{options.length ? <div className="-m-0.5 flex max-h-44 flex-wrap gap-1.5 overflow-y-auto p-0.5">{options.map(o => { const on = selected.includes(o.id); return <button type="button" key={o.id} aria-pressed={on} onClick={() => onChange(on ? selected.filter(v => v!==o.id) : [...selected,o.id])} className={cn("type-small focus-visible:ring-ring inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 outline-none focus-visible:ring-2", on ? "bg-control-hover text-foreground font-medium" : "bg-control text-muted-foreground hover:text-foreground")}>{on && <Check className="size-3.5" strokeWidth={2} aria-hidden />}{o.name}</button>; })}</div> : <p className="type-small text-muted-foreground">Nothing runs before this step.</p>}</fieldset>;
}
