import { businessTypesOf, toggleBusinessType } from "../../../../../shared/businessTypes";
import { lazy, Suspense, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, ChevronDown, Download, FileCheck2, FilePlus2, MessageSquare, PenLine, Phone, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { Segmented } from "@/components/Segmented";
import { RoleIcon } from "@/components/org/RoleIcon";
import { useApi } from "@/hooks/useApi";
import { journeyApi } from "@/lib/api/ventureJourney";
import { useStore } from "@/lib/store";
import { api } from "@/lib/api";
import type { Venture } from "@/lib/api";
import { appPage } from "../../../../../shared/navigation";
import { businessLabel, BUSINESS_TYPES, JOURNEY_STAGES, STAGE_LABELS, PROFILE_FIELDS, journeyTasks, journeyReadiness, journeyExport, type BusinessType, type JourneyCommand, type JourneyProfile, type JourneyStage, type JourneyTask, type NameCandidate } from "../../../../../shared/ventureJourney";
import { CustomTaskEditor, ErrorNotice, JourneyModal, NameEditor, ProfileEditor, StageEditor, TaskEditor } from "./JourneyForms";
import { JourneyPerformance } from "./JourneyPerformance";
import { IdeaAlternatives } from "./IdeaAlternatives";
/* Lazy, because the call brings three.js with it and most visits to this page
   never place one. */
const IdeaCall = lazy(() => import("@/components/ventures/ideacall/IdeaCall").then(m => ({ default: m.IdeaCall })));
import "./journey.css";
/* What each stage is for. The heading and the sentence are behind the "i" in
   the page's first row; the panel names are plain, because a panel is found by
   its name and not by its slogan. */
const COPY = {
  idea: { eyebrow: "Explore and validate", title: "Give the idea a little more shape.", sub: "Find the right customer, test the problem, and decide what is worth building.", plan: "The idea", focus: "A little evidence beats a lot of guessing.", focusText: "Choose one assumption that could change your decision. Test it with a real person before building more." },
  "pre-launch": { eyebrow: "Build and prepare", title: "Make the first day a good one.", sub: "Bring the essentials together. Know what is ready, what needs work, and what can wait.", plan: "The first week", focus: "A smaller launch can still be a complete launch.", focusText: "Prioritize a working customer experience, a reliable way to serve people, and a way to learn." },
  launched: { eyebrow: "Run and improve", title: "Know what needs you today.", sub: "Revenue, customer signals and your next useful action, just for this venture.", plan: "This week's focus", focus: "Keep the business healthy. Then make it better.", focusText: "Choose one customer problem and one improvement. Give the change a measure and a review date." },
};
const FIELDS: Record<JourneyStage, (keyof JourneyProfile)[]> = {
  idea: ["customer", "problem", "promise", "revenueModel", "experiment", "successMeasure"],
  "pre-launch": ["promise", "launchDate", "launchAudience", "firstWeek", "successMeasure", "reviewDate"],
  launched: ["weeklyFocus", "successMeasure", "reviewDate", "decision"],
};
const TOOL_HINTS: Record<BusinessType, string> = {
  web: "GitHub · Stripe · Umami or OpenPanel · GlitchTip · Uptime", mobile: "App Store Connect · Google Play · App users",
  desktop: "GitHub · Stripe · App users", website: "Search Console · Umami or OpenPanel · AdSense · Uptime",
  shop: "Calendar · Gmail · Imported sales & stock metrics", goods: "Stripe · Resend · Imported order & inventory metrics", service: "Calendar · Gmail · Stripe · Product knowledge",
};
type Editor = { kind: "profile"; fields: (keyof JourneyProfile)[] } | { kind: "task"; task: JourneyTask } | { kind: "custom" } | { kind: "name"; candidate?: NameCandidate } | { kind: "stage"; target: JourneyStage } | { kind: "review" } | { kind: "history"; id: number };
function download(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })), a = document.createElement("a");
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function VentureJourney({ venture, signals, children }: { venture: Venture; signals?: ReactNode; children: ReactNode }) {
  const request = useApi(() => journeyApi.read(venture.id), [venture.id]);
  const { updateVenture, reconcileVentures } = useStore();
  /* THE REFINE CALL. It writes into this page from the server — the plan's
     fields, the alternatives, the name shortlist, the venture's description —
     so hanging up re-reads all four rather than trusting what is on screen. */
  const [calling, setCalling] = useState(false), [alternativesKey, setAlternativesKey] = useState(0);
  const endCall = (changed: boolean) => {
    setCalling(false);
    if (!changed) return;
    request.reload(); setAlternativesKey(k => k + 1);
    void api.ventures.list().then(doc => reconcileVentures(doc.ventures)).catch(() => {});
  };
  const [busy, setBusy] = useState(false), saving = useRef(false);
  const [error, setError] = useState<string | null>(null), [editor, setEditor] = useState<Editor | null>(null);
  const [filter, setFilter] = useState("all");
  const doc = request.data, stage = venture.stage, types = businessTypesOf(venture), type = types[0] ?? null, copy = COPY[stage];
  async function mutate(action: () => Promise<void>) {
    if (saving.current) return false;
    saving.current = true; setBusy(true); setError(null);
    try { await action(); return true; } catch (e) { setError(e instanceof Error ? e.message : String(e)); return false; }
    finally { saving.current = false; setBusy(false); }
  }
  const save = (command: JourneyCommand) => mutate(async () => { if (!doc) throw new Error("Load the plan before saving."); request.setData(await journeyApi.update(venture.id, doc.revision, command)); });
  const close = () => { if (!saving.current) { setEditor(null); setError(null); } };
  const edit = (next: Editor) => { setError(null); setEditor(next); };
  const change = (target: JourneyStage, note: string, expectedUpdatedAt: string) => mutate(async () => {
    await updateVenture(venture.id, { stage: target, stageChangeNote: note, expectedUpdatedAt });
    setFilter("all"); request.reload();
  });
  const setType = (value: BusinessType) => mutate(async () => { await updateVenture(venture.id, { businessTypes: toggleBusinessType(types, value), expectedUpdatedAt: venture.updatedAt }); setFilter("all"); request.reload(); });
  if (!doc) return <div className="venture-journey p-6"><ErrorNotice error={request.error} />{request.loading ? "Loading your venture plan…" : <Button variant="outline" onClick={request.reload}>Retry</Button>}</div>;
  const tasks = journeyTasks(doc.state, stage, types), readiness = journeyReadiness(tasks, doc.state.tasks), profile = doc.state.profile;
  const evidence = tasks.filter(t => doc.state.tasks[t.key]?.evidence.trim()).length;
  const shown = tasks.filter(t => filter === "all" || (filter === "open" ? !doc.state.tasks[t.key] || doc.state.tasks[t.key]!.status === "todo" : t.required));
  const groups = [...new Set(shown.map(t => t.group))];
  const next = JOURNEY_STAGES[JOURNEY_STAGES.indexOf(stage) + 1];
  const formProps = { save, close, busy, error, reload: request.reload };
  const brief = `Venture: ${venture.name}. Stage: ${STAGE_LABELS[stage]}. Types: ${types.map(businessLabel).join(", ") || "Not chosen"}. Read its venture journey using venture ID ${venture.id} before making recommendations. Use the saved assumptions and evidence; distinguish unknowns from facts.`;
  const ask = (prompt: string) => `/?venture=${encodeURIComponent(venture.id)}&q=${encodeURIComponent(`${brief}\n\n${prompt}`)}`;
  const agentAsk = ask(stage === "idea" ? "Design one low-cost validation experiment for my riskiest assumption." : stage === "pre-launch" ? "Review my launch readiness. Prioritize blockers and suggest a small first launch." : "Review my linked business data and suggest one useful action this week.");
  const agentLink = <Link to={agentAsk} className="type-small text-muted-foreground hover:text-foreground mt-5 inline-flex items-center gap-2 underline-offset-2 hover:underline"><MessageSquare className="size-4" strokeWidth={1.7} aria-hidden />Think it through with the agent</Link>;
  return <div className="venture-journey min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-16 md:px-7"><div className="w-full max-w-[1440px]">
    {calling && <Suspense fallback={null}><IdeaCall venture={venture} onClose={endCall} /></Suspense>}
    <div className="mb-7 flex flex-wrap items-center gap-2">
      {/* Where the venture is. Pressing another stage asks first, in the same
          dialog the "Change status" button used to open. */}
      <Segmented label="Venture stage" value={stage} onChange={target => { if (!busy && target !== stage) edit({ kind: "stage", target }); }}
        options={JOURNEY_STAGES.map(key => ({ key, label: STAGE_LABELS[key], title: key === stage ? `${COPY[key].eyebrow}. The current status.` : `${COPY[key].eyebrow}. Change status.` }))} />
      <Popover>
        <PopoverTrigger asChild><Button variant="outline" size="sm" aria-label="Business types">{types.length ? types.map(businessLabel).join(", ") : "Business type"}<ChevronDown className="size-3.5" strokeWidth={1.8} /></Button></PopoverTrigger>
        <PopoverContent className="w-64"><p className="type-meta text-muted-foreground mb-2">Business types. Each adds its own steps.</p><div role="group" aria-label="Business types" className="flex flex-col">{BUSINESS_TYPES.map(t => <label key={t.id} className="hover:bg-control -mx-1.5 flex items-center gap-2.5 rounded-md px-1.5 py-1.5"><input type="checkbox" className="journey-check m-0!" checked={types.includes(t.id)} disabled={busy || request.loading} onChange={() => { void setType(t.id); }} />{t.label}</label>)}</div></PopoverContent>
      </Popover>
      <InfoHint label="About this stage"><p>{copy.title}</p><p className="text-muted-foreground">{copy.sub}</p></InfoHint>
      <div className="ml-auto flex flex-wrap items-center gap-2"><span className="type-meta text-muted-foreground" role="status">{busy ? "Saving…" : doc.updatedAt ? "Plan saved" : "Your plan is ready to start"}</span>
        <Button variant="ghost" size="sm" onClick={() => download(`${venture.slug}-journey.json`, journeyExport(venture.name, doc))}><Download className="size-3.5" />Export plan</Button>
        {stage === "idea" && <Button size="sm" onClick={() => setCalling(true)}><Phone className="size-4" />Refine idea</Button>}</div>
    </div>
    {!editor && <ErrorNotice error={error} />}<ErrorNotice error={request.error} />{(error || request.error) && <button className="journey-muted mb-4 underline" disabled={busy} onClick={() => { request.reload(); }}>Reload saved plan</button>}
    {stage === "launched" ? <JourneyPerformance key={venture.id} venture={venture} /> : <div className="journey-stats">
      <div className="journey-stat"><p className="type-small text-muted-foreground">{stage === "idea" ? "Evidence plan" : "Launch preparation"}</p><div className="journey-stat-value">{readiness.done}<span className="text-muted-foreground type-body font-normal tracking-normal"> / {readiness.total} complete</span></div><p className="type-meta text-muted-foreground">{readiness.requiredOpen.length} essentials open{readiness.skipped ? ` · ${readiness.skipped} do not apply` : ""}</p><div className="journey-progress" role="progressbar" aria-label="Checklist completion" aria-valuenow={readiness.percent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${readiness.percent}%` }} /></div></div>
      <div className="journey-stat"><p className="type-small text-muted-foreground">{stage === "idea" ? "Steps with evidence" : "Target launch"}</p><div className="journey-stat-value">{stage === "idea" ? evidence : profile.launchDate || "Not set"}</div><p className="type-meta text-muted-foreground">{stage === "idea" ? "Outcomes and notes you have recorded" : "Your intended date; change it as you learn"}</p></div>
      <div className="journey-stat"><p className="type-small text-muted-foreground">{stage === "idea" ? "Names in consideration" : "Next review"}</p><div className="journey-stat-value">{stage === "idea" ? doc.state.names.filter(n => n.status !== "ruled-out").length : profile.reviewDate || "Not set"}</div><p className="type-meta text-muted-foreground">{stage === "idea" ? "Availability checks are recorded manually" : "Review the launch with actual customer feedback"}</p></div>
    </div>}
    {stage !== "idea" && signals && <section className="mb-9" aria-label="Traffic and errors"><SectionHeading className="mb-3" info={<p>From your own analytics and error tracker, each figure with the product that counted it.</p>}>Traffic and errors</SectionHeading>{signals}</section>}
    <SectionHeading className="mb-3">Plan</SectionHeading>
    <div className="journey-grid"><div className="journey-stack">
      <Panel><PanelHeader className="mb-4" title={copy.plan} info={<><p>{copy.focus}</p><p className="text-muted-foreground">{copy.focusText}</p></>} actions={<Button variant="ghost" size="xs" onClick={() => edit({ kind: "profile", fields: FIELDS[stage] })}><PenLine className="size-3.5" strokeWidth={1.7} />Edit plan</Button>} /><dl className="journey-brief">{FIELDS[stage].map(field => <div key={field}><dt>{PROFILE_FIELDS[field]}</dt><dd>{profile[field] || <button className="text-muted-foreground text-left underline underline-offset-2" onClick={() => edit({ kind: "profile", fields: FIELDS[stage] })}>Add {PROFILE_FIELDS[field].toLowerCase()}</button>}</dd></div>)}</dl>{stage !== "pre-launch" && agentLink}</Panel>
      {stage === "idea" && <IdeaAlternatives venture={venture} refreshKey={alternativesKey} onCall={() => setCalling(true)} />}
      <Panel><PanelHeader className="mb-3" title="Checklist" meta={`${readiness.done} of ${readiness.total} done${readiness.skipped ? `, ${readiness.skipped} skipped` : ""}`} info={<><p>{types.length ? types.map(businessLabel).join(" + ") : "Common foundations"}: {readiness.done} complete{readiness.skipped ? `, ${readiness.skipped} skipped with a reason` : ""}.</p><p className="text-muted-foreground">Open a step to write down what you found. The page icon beside it says whether evidence is saved.</p></>} actions={<Button variant="ghost" size="xs" onClick={() => edit({ kind: "custom" })}><Plus className="size-3.5" />Add step</Button>} />
        {!type && <p className="journey-note">Choose a business type above to add the right steps for your venture.</p>}
        <Segmented label="Checklist filter" value={filter} onChange={setFilter} options={[{ key: "all", label: "All steps" }, { key: "open", label: "To do" }, { key: "required", label: "Essentials" }]} />
        {groups.map(group => <div key={group}><h3 className="journey-group">{group}</h3>{shown.filter(t => t.group === group).map(task => {
          const progress = doc.state.tasks[task.key], Evidence = progress?.evidence ? FileCheck2 : FilePlus2, evidenceWord = progress?.evidence ? "Evidence saved. Review it" : "Add evidence"; return <div className="journey-task" data-done={progress?.status === "done"} key={task.key}>
            <input className="journey-check" type="checkbox" aria-label={`Complete: ${task.title}`} checked={progress?.status === "done"} disabled={busy || request.loading} onChange={e => { void save({ kind: "task", key: task.key, status: e.target.checked ? "done" : "todo", evidence: progress?.evidence ?? "" }); }} />
            <button className="min-w-0 flex-1 text-left" title={progress?.evidence || task.detail} onClick={() => edit({ kind: "task", task })}><span className="journey-task-title">{task.title}</span><span className="journey-task-note">{progress?.evidence || task.detail}</span></button>
            {task.required && <Badge variant="muted" className="mt-0.5">Essential</Badge>}{progress?.status === "skipped" && <Badge variant="muted" className="mt-0.5">Does not apply</Badge>}
            <button type="button" className="text-muted-foreground hover:bg-control hover:text-foreground -my-0.5 grid size-7 shrink-0 place-items-center rounded-full" title={evidenceWord} aria-label={`${evidenceWord}: ${task.title}`} onClick={() => edit({ kind: "task", task })}><Evidence className={progress?.evidence ? "text-ok size-4" : "size-4 opacity-70"} strokeWidth={1.7} aria-hidden /></button>
          </div>;
        })}</div>)}
        {!shown.length && <p className="journey-muted mt-5">No steps in this view. Add your own or choose another filter.</p>}
        {stage === "launched" && <div className="mt-5 flex items-center gap-1.5"><Button variant="outline" size="sm" onClick={() => edit({ kind: "review" })} disabled={busy || (!readiness.done && !readiness.skipped)}>Start next review</Button><InfoHint label="About the next review"><p>Archives this review before reopening the operating checklist.</p></InfoHint></div>}
      </Panel>
    </div><aside className="journey-stack journey-stack-aside">
      {stage === "pre-launch" && <Panel><PanelHeader title="Next move" /><p className="type-body mt-2 whitespace-pre-wrap">{readiness.requiredOpen[0]?.title || "Review the experience end to end, then decide when to launch."}</p>{agentLink}</Panel>}
      {stage === "idea" && <Panel><PanelHeader title="Names" info={<><p>Keep a shortlist. Compare memorability, domain options and existing brands before committing.</p><p className="text-muted-foreground">Domain and brand checks need current evidence. Choosing a candidate here records your decision.</p></>} actions={<Button variant="ghost" size="icon-xs" aria-label="Add name candidate" onClick={() => edit({ kind: "name" })}><Plus className="size-4" /></Button>} />{doc.state.names.length ? doc.state.names.map(n => <button className="journey-name block w-full text-left" key={n.id} onClick={() => edit({ kind: "name", candidate: n })}><div className="flex items-center justify-between gap-2"><strong className="font-medium">{n.name}</strong><Badge variant="muted">{n.status}</Badge></div><div className="type-meta text-muted-foreground">{n.domain || "No domain noted"}</div></button>) : <p className="type-small text-muted-foreground mt-1">No candidates yet.</p>}<Link to={ask("Suggest distinctive venture names and candidate domains based on my brief. Do not claim availability without a current check. Present options for me to review; do not register anything.")} className="type-small text-muted-foreground hover:text-foreground mt-3 inline-flex items-center gap-2"><MessageSquare className="size-4" strokeWidth={1.7} aria-hidden />Explore names</Link></Panel>}
      <Panel><PanelHeader title="Get help" info={<p>Review the brief before starting agent work.</p>} /><div className="mt-1.5">{(stage === "idea" ? [["researcher", "Research the opportunity", "research"], ["competitors", "Understand the alternatives", "competitors"]] : stage === "pre-launch" ? [["writer", "Prepare the launch story", "chat"], ["seo", "Review discoverability", "seo"]] : [["people", "Understand your customers", "people"], ["chief-of-staff", "Choose the next improvement", "chat"]]).map(([role, title, slug]) => <Link className="journey-action" key={role} to={slug === "chat" || slug === "people" ? ask(`${title}. Use the saved journey and venture-linked evidence.`) : `${appPage(slug!)}?venture=${encodeURIComponent(venture.id)}`}><RoleIcon role={role!} className="size-9" /><span className="type-small min-w-0 flex-1">{title}</span><ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /></Link>)}{stage === "launched" && <Link className="journey-action" to="/activity/journal"><span className="grid size-9 shrink-0 place-items-center"><PenLine className="text-muted-foreground size-[18px]" strokeWidth={1.6} aria-hidden /></span><span className="type-small min-w-0 flex-1">Write in your work journal</span><ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden /></Link>}</div></Panel>
      <Panel><PanelHeader title="Connections" info={<p>{types.includes("shop") || types.includes("goods") ? "Sales, stock and order metrics can be imported in Insights. Native POS and inventory connections are not included." : "Link the relevant entities to this venture so its data stays specific."}</p>} /><p className="type-small text-muted-foreground mt-1.5">{types.length ? [...new Set(types.flatMap(type => TOOL_HINTS[type].split(" · ")))].join(", ") : "Choose a business type to see relevant tools."}</p><div className="type-small mt-3 flex flex-wrap gap-x-4 gap-y-1"><Link to={`/ventures/${venture.slug}/connections`} className="underline underline-offset-2">This venture</Link><Link to="/integrations" className="underline underline-offset-2">All integrations</Link></div></Panel>
      {next && <Panel><PanelHeader title={stage === "idea" ? "Ready to start building?" : "Ready to launch?"} /><p className="type-small text-muted-foreground mt-1.5">{readiness.requiredOpen.length} essentials still open. Move forward when the evidence supports your decision.</p><Button className="mt-4" variant="outline" size="sm" onClick={() => edit({ kind: "stage", target: next })}>Review {STAGE_LABELS[next].toLowerCase()} handoff<ArrowRight className="size-4" /></Button></Panel>}
      {(doc.history.length > 0 || doc.reviews.length > 0) && <Panel><PanelHeader title="Decisions and reviews" info={<p>Recent activity. Export the plan for more stage history.</p>} /><div className="mt-1">{doc.history.slice(0, 4).map(h => <div className="journey-name" key={h.id}><p className="type-small">{STAGE_LABELS[h.fromStage]} to {STAGE_LABELS[h.toStage]}</p><p className="type-meta text-muted-foreground">{new Date(h.at).toLocaleDateString()}{h.note ? ` · ${h.note}` : ""}</p></div>)}{doc.reviews.slice(0, 5).map(r => <button className="journey-name block w-full text-left" key={`review-${r.id}`} onClick={() => edit({ kind: "history", id: r.id })}><span className="type-small block">Review, {new Date(r.at).toLocaleDateString()}</span><span className="type-meta text-muted-foreground block">{r.done}/{r.total} complete · {businessTypesOf(r).map(businessLabel).join(" + ") || "Common foundations"}</span></button>)}</div></Panel>}
    </aside></div>
    {children && <Disclosure className="mt-6" summary="Work, team, chats and saved dashboards">{children}</Disclosure>}
    {editor?.kind === "profile" && <ProfileEditor profile={profile} fields={editor.fields} {...formProps} />}
    {editor?.kind === "task" && <TaskEditor task={editor.task} progress={doc.state.tasks[editor.task.key]} {...formProps} />}
    {editor?.kind === "custom" && <CustomTaskEditor stage={stage} businessType={types.length === 1 ? type : null} {...formProps} />}
    {editor?.kind === "name" && <NameEditor candidate={editor.candidate} {...formProps} />}
    {editor?.kind === "stage" && <StageEditor venture={venture} doc={doc} target={editor.target} change={change} close={close} busy={busy} error={error} />}
    {editor?.kind === "review" && <JourneyModal title="Start the next operating review" description="The current checklist and its evidence will be archived. Its steps will reopen for the next review; other stages and unselected business types stay saved." close={close}><ErrorNotice error={error} /><div className="journey-modal-footer"><Button variant="ghost" onClick={close}>Cancel</Button><Button disabled={busy} onClick={async () => { if (await save({ kind: "start-review", businessType: type, businessTypes: types })) close(); }}>Archive and start next review</Button></div></JourneyModal>}
    {editor?.kind === "history" && <ReviewHistory venture={venture} id={editor.id} close={close} />}
  </div></div>;
}
function ReviewHistory({ venture, id, close }: { venture: Venture; id: number; close: () => void }) {
  const request = useApi(() => journeyApi.review(venture.id, id), [venture.id, id]);
  return <JourneyModal title="Saved operating review" description="The checklist and evidence as they stood when you started the next review." close={close}><ErrorNotice error={request.error} />{request.loading ? <p>Loading review…</p> : request.data?.tasks.map(t => <div className="journey-name" key={t.key}><p>{t.title} · {request.data?.progress[t.key]?.status ?? "todo"}</p><p className="journey-muted whitespace-pre-wrap">{request.data?.progress[t.key]?.evidence || "No evidence recorded"}</p></div>)}{request.data && <Button variant="outline" onClick={() => download(`${venture.slug}-review-${id}.json`, request.data)}>Export review</Button>}</JourneyModal>;
}
