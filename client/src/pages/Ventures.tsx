import { useState } from "react";
import type { InsightsReport } from "../../../shared/insights";
import { call } from "@/lib/api";
import { insightNumber } from "@/lib/insightFormat";
import { Link } from "react-router-dom";
import { Network, Plus, Waypoints } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoHint } from "@/components/InfoHint";
import { PageHeader } from "@/components/PageHeader";
import { StagePill, VentureMark } from "@/components/VentureChrome";
import { PageBody, Quiet } from "@/components/ventures/PageBody";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { ventureApi } from "@/lib/api/ventures";
import { useStore } from "@/lib/store";

/**
 * EVERY VENTURE, AS A CARD.
 *
 * A card rather than a row because a venture is now a thing with a face: the
 * icon its own site serves, the colour measured from it, a stage, a host. The
 * old list was four names and four coloured squares, which is what a venture
 * was when it lived in localStorage.
 *
 * THE WHOLE CARD IS A LINK, and there is no edit pencil on it any more.
 * Everything a venture has — its boards, its chats, what the agent knows about
 * it, what was read from the site — is at /ventures/<slug>, and a card that
 * opened a dialog instead was a door onto a form rather than onto the venture.
 * Editing is one press further in, where the rest of it is.
 *
 * The counts are the point of the card: how much of this thing exists. Boards
 * and chats come from the store; the open board cards come from the server, in
 * one fetch for the page rather than one per venture.
 */
export function Ventures() {
  const { state, sessionsFor, dashboardsIn } = useStore();

  /*
    THE BOARD, ONCE, FOR THE WHOLE PAGE. A failure is silent and the counts
    simply do not appear: "3 open" and no number at all are both honest, and
    an error banner about a work count would be louder than the fact deserves.
  */
  const { data: insights } = useApi(() => call<InsightsReport>("/insights"), []);
  const [showDormant, setShowDormant] = useState(false);
  const dormantIds = new Set(insights?.dormancy.filter(v => v.status === "dormant").map(v => v.id) ?? []);
  const { data: board } = useApi(() => api.board(), []);

  /*
    TWO MORE DOCUMENTS FOR THE WHOLE PAGE, AND BOTH FAIL QUIETLY. The map says
    how many things each venture has claimed; the capture table says which of
    them has a photograph. Neither is worth an error banner on a list of
    ventures — a missing count and a missing picture are both visibly nothing,
    which is what they are.
  */
  const { data: map } = useApi(() => ventureApi.map(), []);
  const { data: shots } = useApi(() => ventureApi.capture(), []);

  /* Null is "the map could not be read", which is not "nothing is linked". */
  const linksFor = (id: string) =>
    map ? map.edges.filter((e) => e.venture === id).length : null;
  const pictureFor = (slug: string) =>
    shots?.ventures.find((v) => v.slug === slug)?.picture ?? null;
  /*
    The strip appears on EVERY card or on none. Showing it only where a picture
    exists makes a grid of ragged cards out of a fact about the capture table,
    so a venture without one gets the space and a sentence saying why it is
    empty.
  */
  const anyPicture = !!shots?.ventures.some((v) => v.picture);

  /** Open cards for one venture — everything it carries that is not in Done.
   *  Counted by COLUMN rather than by `doneAt`, the same way the board's own
   *  totals are: the column is where a card is, and a stamp is a history. */
  const openFor = (id: string) =>
    board
      ? board.columns
          .filter((c) => c.key !== "done")
          .reduce(
            (n, c) => n + c.cards.filter((card) => card.ventureId === id).length,
            0,
          )
      : null;

  const filed = state.sessions.filter((s) => s.ventureId).length;
  const shown = state.ventures.filter((v) => showDormant || !dormantIds.has(v.id));

  return (
    <>
      <PageHeader
        title="Ventures"
        info={
          <>
            <p>Everything you are building or running. Open one for its plan, its figures and its dashboards.</p>
            <p className="text-muted-foreground">
              {filed} of {state.sessions.length} chat sessions are about one of them.
            </p>
          </>
        }
        meta={<span>{state.ventures.length} {state.ventures.length === 1 ? "venture" : "ventures"}</span>}
        actions={
          <>
            {/* TWO PICTURES OF THE SAME VENTURES, and they answer different
                questions. The map says what each venture OWNS (zones,
                properties, hosts) and the org says who WORKS for it. */}
            <Button asChild variant="ghost" size="sm" className="max-sm:px-2">
              <Link to="/subagents" aria-label="Org chart">
                <Network className="size-4" strokeWidth={1.7} />
                <span className="max-sm:hidden">Org chart</span>
              </Link>
            </Button>
            <Button asChild variant="ghost" size="sm" className="max-sm:px-2">
              <Link to="/ventures/map" aria-label="How it all connects">
                <Waypoints className="size-4" strokeWidth={1.7} />
                <span className="max-sm:hidden">How it all connects</span>
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/ventures/new">
                <Plus className="size-4" strokeWidth={1.9} />
                New<span className="max-sm:hidden"> venture</span>
              </Link>
            </Button>
          </>
        }
      />
      <PageBody className="gap-4">
        {/* Only when there is something dormant to talk about: a bar that
            says "0 dormant ventures" on every visit is noise. */}
        {insights && dormantIds.size > 0 && (
          <div className="surface type-small flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-4 py-2.5">
            <span>{dormantIds.size === 1 ? "1 dormant venture" : `${dormantIds.size} dormant ventures`}</span>
            <span className="text-muted-foreground">
              {insights.dormantCosts.map((c) => insightNumber(c.amount, c.currency)).join(" + ") || "No priced dormant costs"}
              {insights.dormantCosts.length ? "/month" : ""}
              {!insights.dormantCostsComplete && " · some costs unpriced"}
            </span>
            <InfoHint label="About dormant ventures" className="-ml-2">
              <p>A venture with enough history, little activity, no open work and no reported revenue.</p>
              <p><Link to="/insights" className="underline underline-offset-2">Criteria and data coverage</Link></p>
            </InfoHint>
            <Button variant="ghost" size="xs" className="ml-auto" aria-expanded={showDormant} onClick={() => setShowDormant(!showDormant)}>
              {showDormant ? "Hide dormant ventures" : "Show dormant ventures"}
            </Button>
          </div>
        )}

        <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr))]">
          {shown.map((v) => {
            const chats = sessionsFor(v.id);
            const boards = dashboardsIn(v.id);
            const open = openFor(v.id);
            const links = linksFor(v.id);
            const picture = pictureFor(v.slug);
            return (
              <Link
                key={v.id}
                to={`/ventures/${v.slug}`}
                className="surface hover:bg-card-hover focus-visible:ring-ring flex min-h-[148px] flex-col overflow-hidden transition-colors outline-none focus-visible:ring-2"
              >
                {/* The top of the page at 1280x800, not the whole page, so it
                    is anchored to the top, which is where the header of any
                    site actually is. */}
                {anyPicture && (
                  <div className="aspect-[16/8] shrink-0 overflow-hidden">
                    {picture ? (
                      <img src={picture.url} alt="" loading="lazy" className="h-full w-full object-cover object-top" />
                    ) : (
                      <div
                        className="type-meta text-muted-foreground grid h-full place-items-center"
                        style={{ background: `${v.color}12` }}
                      >
                        {v.website ? "No picture yet" : "No website"}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex items-center gap-2">
                    <VentureMark venture={v} size={18} />
                    <span className="type-card min-w-0 truncate">{v.name}</span>
                    {dormantIds.has(v.id) && <Badge variant="muted">Dormant</Badge>}
                    <StagePill stage={v.stage} className="ml-auto" />
                  </div>

                  <p className="type-small text-muted-foreground mt-2 line-clamp-2">
                    {v.description || "No description yet."}
                  </p>

                  {/* Null is "could not be read", which is not zero, so that
                      count is left out entirely. */}
                  <div className="type-meta text-muted-foreground mt-auto grid grid-cols-2 gap-x-4 gap-y-0.5 pt-3.5">
                    {/* The host, not the whole URL: nobody reads "https://". */}
                    {v.host && <span className="text-foreground col-span-2 truncate pb-0.5">{v.host}</span>}
                    {open !== null && <span>{open} open on the board</span>}
                    {links !== null && (
                      <span title="Things across the integrations that this venture has been linked to.">{links} linked</span>
                    )}
                    <span>{boards.length} {boards.length === 1 ? "dashboard" : "dashboards"}</span>
                    <span>{chats.length} {chats.length === 1 ? "chat" : "chats"}</span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {!state.ventures.length && (
          <div>
            <h2 className="type-section">Nothing here yet</h2>
            <Quiet className="mt-1 mb-4 max-w-[520px]">
              Ventures live on the server, so this list is what this browser last saw. If you have some already, the
              API may not have answered yet.
            </Quiet>
            <Button asChild variant="outline"><Link to="/ventures/new">Add your first venture</Link></Button>
          </div>
        )}
      </PageBody>
    </>
  );
}
