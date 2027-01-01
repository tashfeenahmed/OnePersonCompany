import { useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, X } from "lucide-react";
import { PageBody } from "@/components/DataPage";
import { Disclosure } from "@/components/Disclosure";
import { PageHeader } from "@/components/PageHeader";
import { Panel, SectionHeading } from "@/components/Panel";
import { VentureSelect } from "@/components/VentureSelect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DASHBOARD_PRESETS, SOURCES, WIDGETS, presetWidgetType } from "@/data/widgets";
import { plain } from "@/lib/plain";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * MAKING A DASHBOARD IS A PAGE, NOT A DIALOG.
 *
 * It was a 420-pixel dialog with a name box and a scrolling list of preset
 * names — "Money", "Servers", "Domains" — with nothing to say what any of
 * them would put on the board. Choosing between twelve templates you cannot
 * see is not a choice; it is a guess followed by a delete. So this is a page:
 * every template is a card that lists the widgets it places, grouped by the
 * plugin they read from, and every existing board is a card that can be
 * copied, wherever it lives. The widgets of the one that is chosen are listed
 * in full beside the cards, not on every card: thirty cards of widget names
 * were a wall, and the cut at "and 9 more" hid the end of every long one. The
 * page has an address, so "make a dashboard
 * for this venture" is a link the venture page can hand out.
 *
 * ONE CHOICE, TWO KINDS OF THING. A template or a copy — never both, which is
 * why they are one piece of state rather than two. Picking a copy with no
 * name typed takes the source board's name, which is what somebody copying a
 * board nearly always wants and can still type over.
 *
 * A TEMPLATE CAN BE CHOSEN BY THE ADDRESS. `?preset=<id>` opens the page with
 * that template already picked and its name in the box, which is what makes
 * "make me an Email stats board" a link. The four reports that used to be
 * fixed tabs on the Dashboards page redirect here that way — see
 * pages/Dashboards — so an old bookmark becomes an offer to make the board.
 * An id naming no template is ignored rather than argued with: the page still
 * opens, on Blank, which is where somebody who typed a bad link would rather
 * be than on an error.
 *
 * IT SEEDS THE CHOICE AND THEN GETS OUT OF THE WAY. The query is read once,
 * into the initialiser; pressing another template does not rewrite the
 * address, because the choice on this page is a draft and not a destination.
 *
 * WHERE IT LANDS IS THE FORM'S TO SAY. The global page offers a venture
 * dropdown with "Everything" at the top; the venture's own page arrives with
 * that venture chosen. Either way the board is made in the scope shown, and
 * the page navigates to it in edit mode, so the first thing after "Create" is
 * the board itself with its widget panel open.
 */
export function NewDashboard() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { state, addDashboard, copyDashboard } = useStore();

  const here = slug ? (state.ventures.find((v) => v.slug === slug) ?? null) : null;
  const asked = DASHBOARD_PRESETS.find((p) => p.id === params.get("preset")) ?? null;
  const [ventureId, setVentureId] = useState<string | null>(here?.id ?? null);
  /* The asked-for template's own label, typed for you. It is a board name
     somebody would have typed anyway, and it is over-typeable — which is the
     difference between a default and a decision. */
  const [name, setName] = useState(asked?.label ?? "");
  /* "preset:<id>" or "copy:<board id>" — see the header. */
  const [from, setFrom] = useState(`preset:${asked?.id ?? "blank"}`);
  const presetId = from.startsWith("preset:") ? from.slice(7) : null;
  const copyId = from.startsWith("copy:") ? from.slice(5) : null;

  /* Every board that exists, grouped by where it lives, in the owner's order.
     A venture with no boards is not drawn: an empty heading says nothing. */
  const groups = useMemo(
    () =>
      [
        { key: "global", name: "Everything", boards: state.dashboards.filter((d) => !d.ventureId) },
        ...state.ventures.map((v) => ({
          key: v.id,
          name: v.name,
          boards: state.dashboards.filter((d) => d.ventureId === v.id),
        })),
      ].filter((g) => g.boards.length),
    [state.dashboards, state.ventures],
  );

  const scope = ventureId ? state.ventures.find((v) => v.id === ventureId) : null;
  const basePath = scope ? `/ventures/${scope.slug}/dashboards` : "/dashboards";

  function create() {
    const title = name.trim();
    if (!title) return;
    const made = copyId
      ? copyDashboard(copyId, { name: title, ventureId })
      : addDashboard(title, presetId ?? "blank", ventureId);
    if (made) navigate(`${basePath}/${made.slug}`, { state: { editing: true } });
  }

  const back = here ? `/ventures/${here.slug}/dashboards` : "/dashboards";
  const source = copyId ? state.dashboards.find((d) => d.id === copyId) : null;
  const preset = DASHBOARD_PRESETS.find((p) => p.id === presetId);
  const chosen = source
    ? { label: source.name, widgets: source.widgets.map((w) => w.type) }
    : { label: preset?.label ?? "Blank", widgets: preset?.widgets.map(presetWidgetType) ?? [] };

  return (
    <>
      <PageHeader
        title="New dashboard"
        meta={here?.name}
        info={<>
          <p>Start from a template, or copy a board that already exists.</p>
          <p>Widgets read from the plugins you have connected. A widget for a plugin that is not connected says so on the board, and shows no number.</p>
        </>}
        actions={<>
          <Button variant="ghost" size="sm" className="max-sm:px-2" asChild><Link to={back} aria-label="Cancel"><X className="sm:hidden" strokeWidth={1.8} /><span className="max-sm:hidden">Cancel</span></Link></Button>
          <Button size="sm" onClick={create} disabled={!name.trim()}>Create</Button>
        </>}
      />
      <PageBody>
        <div className="grid items-start gap-x-6 gap-y-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Panel as="div" className="lg:sticky lg:top-0 lg:order-2">
            <label htmlFor="board-name" className="type-small text-muted-foreground mb-1 block">Name</label>
            <Input
              id="board-name"
              value={name}
              autoFocus
              autoComplete="off"
              placeholder="Morning check"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && create()}
            />
            {/* A board is either about everything or about one venture,
                where it is narrowed to that venture's host. The address it
                gets follows from this, so it is chosen before the name is
                taken. */}
            <p className="type-small text-muted-foreground mt-3 mb-1">For</p>
            <VentureSelect ventures={state.ventures} value={ventureId} onChange={setVentureId} none="Everything" />

            <p className="type-small text-muted-foreground mt-4">{source ? "Copy of" : "Starts from"}</p>
            <p className="type-card" aria-live="polite">{chosen.label}</p>
            {chosen.widgets.length > 0
              ? <WidgetList key={from} widgets={chosen.widgets} />
              : <p className="type-small text-muted-foreground mt-1">Nothing on it yet.</p>}
            <p className="type-small text-muted-foreground mt-3">The board opens in edit mode, so you can add and remove widgets straight away.</p>
          </Panel>

          <div className="min-w-0 space-y-8">
            <section>
              <SectionHeading className="mb-2" meta={`${DASHBOARD_PRESETS.length} to start from`}>Templates</SectionHeading>
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {DASHBOARD_PRESETS.map((p) => (
                  <Choice
                    key={p.id}
                    label={p.label}
                    note={plain(p.note).replace(/^[a-z]/, (c) => c.toUpperCase())}
                    count={p.widgets.length}
                    chosen={presetId === p.id}
                    onChoose={() => setFrom(`preset:${p.id}`)}
                  />
                ))}
              </div>
            </section>

            {groups.length > 0 && (
              <section>
                <SectionHeading className="mb-2" info={<p>The copy has the same widgets in the same order. Changes to one do not change the other.</p>}>Copy an existing dashboard</SectionHeading>
                <div className="space-y-4">
                  {groups.map((g) => (
                    <div key={g.key}>
                      <h3 className="type-small text-muted-foreground mb-1.5">{g.name}</h3>
                      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                        {g.boards.map((d) => (
                          <Choice
                            key={d.id}
                            label={d.name}
                            count={d.widgets.length}
                            chosen={copyId === d.id}
                            onChoose={() => {
                              setFrom(`copy:${d.id}`);
                              if (!name.trim()) setName(d.name);
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>
      </PageBody>
    </>
  );
}

/** One thing to start from: what it is called, how much is on it, and what it
 *  is for. What exactly is on it is listed beside the cards once chosen. */
function Choice({ label, note, count, chosen, onChoose }: { label: string; note?: string; count: number; chosen: boolean; onChoose: () => void }) {
  return (
    <button
      type="button"
      onClick={onChoose}
      aria-pressed={chosen}
      className={cn(
        "focus-visible:ring-ring flex flex-col items-start rounded-xl px-3.5 py-3 text-left transition-colors duration-150 outline-none focus-visible:ring-2",
        chosen ? "bg-control-hover" : "bg-card hover:bg-card-hover",
      )}
    >
      <span className="flex w-full items-center gap-2">
        <span className="type-body min-w-0 flex-1 truncate font-medium">{label}</span>
        <span className="type-meta text-muted-foreground shrink-0">{count === 0 ? "empty" : `${count} widget${count === 1 ? "" : "s"}`}</span>
        {chosen && <span className="bg-primary text-primary-foreground grid size-4 shrink-0 place-items-center rounded-full"><Check className="size-2.5" strokeWidth={3} aria-hidden /></span>}
      </span>
      {note && <span className="type-small text-muted-foreground mt-0.5">{note}</span>}
    </button>
  );
}

/** Everything a template or a board places, under the plugin each reads. */
function WidgetList({ widgets }: { widgets: string[] }) {
  const bySource = useMemo(() => {
    const out = new Map<string, string[]>();
    for (const type of widgets) {
      const w = WIDGETS[type];
      if (!w) continue;
      const src = SOURCES[w.src]?.name ?? w.src;
      out.set(src, [...(out.get(src) ?? []), plain(w.name)]);
    }
    return [...out.entries()];
  }, [widgets]);

  const list = (
    <dl className="max-h-[46vh] space-y-2 overflow-y-auto">
      {bySource.map(([src, names]) => (
        <div key={src}>
          <dt className="type-small font-medium">{src}</dt>
          <dd className="type-small text-muted-foreground">{names.join(", ")}</dd>
        </div>
      ))}
    </dl>
  );
  return (
    <>
      <div className="mt-2 max-lg:hidden">{list}</div>
      <Disclosure className="mt-1 lg:hidden" summary={`${widgets.length} widget${widgets.length === 1 ? "" : "s"}`}>{list}</Disclosure>
    </>
  );
}
