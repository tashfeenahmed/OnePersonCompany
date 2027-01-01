import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowUpRight,
  Cloud,
  Flame,
  FolderGit2,
  GitBranch,
  MessageSquare,
  Radio,
  RefreshCw,
  TriangleAlert,
  UserSearch,
  type LucideIcon,
} from "lucide-react";
import { InfoHint } from "@/components/InfoHint";
import { PageHeader } from "@/components/PageHeader";
import { Panel, SectionHeading } from "@/components/Panel";
import { Choice, Problem, Quiet } from "@/components/ventures/PageBody";
import { Markdown } from "@/components/Markdown";
import { ReportFrame } from "@/components/runs/ReportFrame";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { statusTone, statusWord } from "@/components/runs/format";
import { runAddress } from "@/components/org/roleLook";
import {
  Movement,
  PersonDialog,
  PersonHeader,
  PersonIntro,
  UNFILED,
  WatchlistButton,
  WatchlistDrawer,
  WatchRail,
} from "@/components/org/Watchlist";
import { useApi } from "@/hooks/useApi";
import { WORK_CHANGED } from "@/hooks/useRunQueue";
import { ago, count, day, when } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import type { DeltaKey } from "@/lib/watchDeltas";
import { isHtmlReport } from "@/lib/report";
import { readCards, runsApi } from "@/lib/api/runs";
import {
  peopleApi,
  SIGNAL_SOURCE,
  type PersonContact,
  type PersonEvent,
  type PersonFile,
  type PersonHistoryPoint,
  type WatchInput,
} from "@/lib/api/people";

/**
 * ONE WATCHED PERSON, AS A FILE.
 *
 * ---------------------------------------------------------------------------
 * THIS PAGE EXISTS BECAUSE A PERSON IS NOT A FILTER. Who was open used to be
 * `?person=<id>` on the analyst's own page: the same transcript, narrowed to
 * the runs whose titles named them. That was the right shape while a person
 * was nothing but a heading over some runs. They are not any more — there are
 * numbers pulled off the public internet, a timeline of what they have done,
 * the mailbox's opinion of how the correspondence is going, and a shelf of
 * every dossier ever written. None of that is a view of a conversation, so
 * none of it belongs in one, and the address says so: /team/people/<id>.
 *
 * FOUR SECTIONS, IN THE ORDER SOMEBODY ASKS THE QUESTIONS. Who are they and
 * what do I do about it (the header, with the button that writes a dossier);
 * where does this relationship stand (the mailbox); what are their numbers;
 * what have they been doing; and then, at the bottom because it is the long
 * read, everything that has been written about them.
 *
 * EVERY SECTION CAN BE EMPTY AND EACH ONE SAYS SO IN ITS OWN WORDS. "Not in
 * the mailbox" is a different fact from "nothing pulled yet", which is a
 * different fact from "no public activity on record", which is different again
 * from "no dossier yet". Four emptinesses drawn as one grey "nothing here"
 * would tell somebody their box is broken; drawn separately they tell them
 * which of four things to do next.
 *
 * NOTHING IS COMPUTED FROM A NULL. `metrics.hnKarma === null` means that site
 * had nothing to say, so no card is drawn — never a nought. `contact === null`
 * means this person's address has never appeared in the mailbox, so there is
 * no temperature, no gap and no rhythm — never "cold". `at === null` on an
 * event is an item with no date, and it keeps its place in the server's order
 * rather than being sorted to the bottom of a week it does not belong to.
 *
 * THE PULL IS A BUTTON AND NOT A SCHEDULE, on this page. It is four outbound
 * fetches to somebody else's servers, so it happens because a person asked for
 * it, it says it is happening, and it reports which of the four did not answer
 * instead of quietly showing three quarters of an answer.
 */
export function Person() {
  const { personId = "" } = useParams();
  const navigate = useNavigate();

  /* THE FILE IS ONE DOCUMENT. Four requests for one screen would be four
     polls on the same clock; the server composes it once. */
  const file = useApi(
    () => (personId ? peopleApi.personFile(personId) : Promise.resolve(null)),
    [personId],
  );
  const doc: PersonFile | null = file.data;
  const person = doc?.person ?? null;
  const setFile = file.setData;
  const reload = file.reload;

  /* The rail is the whole list, which this document deliberately does not
     carry: it is the file on ONE person, and a page that fetched eleven
     people's dossier counts to draw a sidebar would be paying for the rail on
     every poll. */
  const watch = useApi(() => peopleApi.watch(), []);
  const people = useMemo(() => watch.data?.people ?? [], [watch.data]);
  const watchReload = watch.reload;

  /* ------------------------------------------------------------- the shelf */

  /** Which dossier is being read. Null is "the newest", resolved below rather
   *  than written into state, so a run that finishes while the page is open
   *  becomes the shown one instead of the page staying on a stale pick. */
  const [picked, setPicked] = useState<string | null>(null);
  const dossiers = useMemo(() => doc?.dossiers ?? [], [doc]);
  const shown = dossiers.find((r) => r.id === picked) ?? dossiers[0] ?? null;
  const shownId = shown?.id ?? null;
  const report = useApi(
    () => (shownId ? runsApi.get(shownId) : Promise.resolve(null)),
    [shownId],
  );
  const reportReload = report.reload;
  const body = useMemo(
    () => (report.data ? readCards(report.data.output).body.trim() : ""),
    [report.data],
  );
  /* A DOSSIER IS A DESIGNED HTML DOCUMENT and goes in the sandboxed frame; an
     older one, written before that was true, is markdown and still renders.
     The question is asked of the text rather than of the run's kind — see
     `lib/report.ts` — so both shapes draw on the same shelf. */
  const bodyIsHtml = useMemo(() => isHtmlReport(body), [body]);

  /* -------------------------------------------------------------- the poll */

  /* THE SAME TWO CLOCKS THE RUN PAGES KEEP. A dossier flushes its markdown as
     it is written, so a page that asked every second and a half while one is
     moving reads as streaming; ten seconds otherwise, because a run dispatched
     from another tab should still turn up here. */
  const live =
    !!person && (person.dossiers.running || person.dossiers.queued > 0);
  useEffect(() => {
    if (!personId) return;
    const beat = () => {
      reload();
      reportReload();
    };
    const t = setInterval(beat, live ? 1500 : 10_000);
    const now = () => {
      beat();
      watchReload();
    };
    window.addEventListener(WORK_CHANGED, now);
    return () => {
      clearInterval(t);
      window.removeEventListener(WORK_CHANGED, now);
    };
  }, [personId, live, reload, reportReload, watchReload]);

  /* ------------------------------------------------------------ the writes */

  const [pulling, setPulling] = useState(false);
  const [writing, setWriting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState<"this" | "new" | null>(null);
  /** THE WHOLE LIST, FROM THIS PAGE TOO. The rail down the left is the same
   *  names, and it is the first thing a narrow window drops — so the drawer is
   *  what makes the list reachable rather than a second way to the same place
   *  on the one width that already had one. */
  const [watchOpen, setWatchOpen] = useState(false);
  const closeWatch = useCallback(() => setWatchOpen(false), []);
  const [saving, setSaving] = useState(false);
  const [formProblem, setFormProblem] = useState<string | null>(null);

  /** Read their public activity now. The route answers with the whole file
   *  already updated, so it is swapped in rather than polled for again. */
  const pull = useCallback(async () => {
    if (!personId) return;
    setPulling(true);
    setProblem(null);
    try {
      setFile(await peopleApi.pullPerson(personId));
      watchReload();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setPulling(false);
    }
  }, [personId, setFile, watchReload]);

  async function writeDossier(focus: string) {
    if (!person) return;
    setWriting(true);
    setProblem(null);
    try {
      await peopleApi.dossierFor(person.id, focus || undefined);
      /* The new run is the newest, and the newest is what the shelf shows. */
      setPicked(null);
      reload();
      watchReload();
      window.dispatchEvent(new Event(WORK_CHANGED));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setWriting(false);
    }
  }

  async function savePerson(input: WatchInput) {
    setSaving(true);
    setFormProblem(null);
    try {
      if (editing === "this" && person) {
        await peopleApi.updateWatch(person.id, input);
        reload();
      } else {
        const made = await peopleApi.addWatch(input);
        navigate(`/team/people/${encodeURIComponent(made.id)}`);
      }
      setEditing(null);
      watchReload();
    } catch (e) {
      setFormProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  /** Off the list, not out of the record: the dossiers already written stay
   *  and reappear as unfiled on the analyst's page. */
  async function removePerson() {
    if (!person) return;
    setRemoving(true);
    setProblem(null);
    try {
      await peopleApi.removeWatch(person.id);
      navigate("/team/people");
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
      setRemoving(false);
    }
  }

  /* --------------------------------------------------------------- render */

  const gone = !person && !file.loading;

  const ways = (
    <>
      <WatchlistButton
        open={watchOpen}
        total={people.length}
        onClick={() => setWatchOpen((was) => !was)}
      />
      <Button variant="ghost" size="sm" asChild>
        <Link to="/team/people" title="The People Analyst, and everyone on the list">
          <UserSearch className="size-4" strokeWidth={1.7} />
          <span className="max-sm:sr-only">The analyst</span>
        </Link>
      </Button>
    </>
  );

  return (
    <>
      {person ? (
        <PersonHeader
          /* KEYED, so an armed "Really remove" does not survive a switch to
             somebody else in the rail. */
          key={person.id}
          person={person}
          actions={ways}
          removing={removing}
          onEdit={() => {
            setFormProblem(null);
            setEditing("this");
          }}
          onRemove={() => void removePerson()}
        />
      ) : (
        <PageHeader title={gone && !file.error ? "Nobody at this address" : "…"} actions={ways} />
      )}

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <WatchRail
          people={people}
          current={personId}
          /* The unfiled pile belongs to the analyst's page and is counted
             there against its runs; this page has no ledger to count, so the
             row is not drawn rather than drawn with a made-up number. */
          unfiled={0}
          loading={watch.loading && !watch.data}
          onPick={(id) =>
            navigate(
              id === null
                ? "/team/people"
                : id === UNFILED
                  ? "/team/people?person=unfiled"
                  : `/team/people/${encodeURIComponent(id)}`,
            )
          }
          onAdd={() => {
            setFormProblem(null);
            setEditing("new");
          }}
        />

        <section className="min-h-0 flex-1 overflow-y-auto px-4 pt-2 pb-16 md:px-7">
          <div className="flex w-full max-w-[1100px] flex-col gap-8">
            {file.error && <Problem>This file could not be read. {file.error}</Problem>}

            {gone && !file.error && (
              <p className="type-body text-muted-foreground max-w-[60ch]">
                There is no watched person with that id. They may have been
                taken off the list. The dossiers written about them are kept;
                they are on{" "}
                <Link to="/team/people?person=unfiled" className="text-foreground underline underline-offset-2">
                  the unfiled pile
                </Link>
                .
              </p>
            )}

            {!person && !gone && !file.error && <Quiet>Opening the file…</Quiet>}

            {person && doc && (
              <>
                <div className="flex flex-col gap-4">
                  <PersonIntro
                    key={person.id}
                    person={person}
                    writing={writing}
                    onWrite={(focus) => void writeDossier(focus)}
                  />
                  {problem && <Problem>{problem}</Problem>}
                  <Relationship contact={doc.contact} />
                </div>

                <Numbers
                  person={person}
                  events={doc.events.length}
                  history={doc.history}
                />

                <Activity
                  events={doc.events}
                  pulledAt={person.metrics.at}
                  warnings={doc.warnings}
                  pulling={pulling}
                  onPull={() => void pull()}
                />

                {/* ------------------------------------------- the shelf */}
                <section>
                  <SectionHeading className="mb-2">Dossiers</SectionHeading>
                  {dossiers.length === 0 ? (
                    <Quiet>No dossier yet. The button at the top writes the first one.</Quiet>
                  ) : (
                    <>
                      <div className="mb-4 flex flex-wrap items-center gap-1.5">
                        {dossiers.map((r) => (
                          <Choice
                            key={r.id}
                            on={r.id === shownId}
                            onClick={() => setPicked(r.id)}
                            title={`${r.title} · ${statusWord(r.status)}`}
                            className={cn("type-small h-8 items-center gap-2 rounded-lg px-2.5", r.id === shownId && "font-medium")}
                          >
                            <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", statusTone(r.status))} />
                            {day(r.finishedAt ?? r.queuedAt, { nullText: "-" })}
                          </Choice>
                        ))}
                      </div>

                      {report.data ? (
                        <article>
                          {report.data.error && <Problem className="mb-3">{report.data.error}</Problem>}
                          {body &&
                            (bodyIsHtml ? (
                              <ReportFrame
                                html={body}
                                title={report.data.title}
                                fileName={report.data.title}
                              />
                            ) : (
                              <div className="max-w-[760px]"><Markdown text={body} /></div>
                            ))}
                          {report.data.status === "running" && <Quiet className="mt-2">Writing…</Quiet>}
                          {report.data.status === "queued" && <Quiet>Waiting its turn. One run goes at a time.</Quiet>}
                          {!body &&
                            !report.data.error &&
                            report.data.status !== "running" &&
                            report.data.status !== "queued" && <Quiet>Nothing was written.</Quiet>}
                          {report.data.status === "failed" && body && (
                            <Quiet className="mt-2">
                              <TriangleAlert className="text-warn-ink mr-1.5 inline size-3.5 align-[-2px]" strokeWidth={1.8} aria-hidden />
                              Stopped before it finished. This is what it had written.
                            </Quiet>
                          )}
                          <p className="type-meta text-muted-foreground mt-3 flex flex-wrap items-center gap-x-3">
                            {when(report.data.finishedAt ?? report.data.queuedAt)}
                            <Link
                              to={runAddress(report.data)}
                              className="hover:text-foreground flex items-center gap-0.5 underline underline-offset-2"
                            >
                              Full report
                              <ArrowUpRight className="size-3.5" strokeWidth={1.7} />
                            </Link>
                          </p>
                        </article>
                      ) : report.error ? (
                        <Problem>{report.error}</Problem>
                      ) : (
                        <Quiet>Reading the report…</Quiet>
                      )}
                    </>
                  )}
                </section>
              </>
            )}
          </div>
        </section>

        {/* THE LIST, OVER THE FILE. No "Add to chat" here: this page has no
            composer to add anybody to, so the button is not drawn rather than
            drawn dead. */}
        <WatchlistDrawer
          open={watchOpen}
          people={people}
          sweep={watch.data?.sweep ?? null}
          loading={watch.loading && !watch.data}
          onClose={closeWatch}
          onAdd={() => {
            setWatchOpen(false);
            setFormProblem(null);
            setEditing("new");
          }}
        />
      </div>

      <PersonDialog
        open={editing !== null}
        person={editing === "this" ? person : null}
        saving={saving}
        problem={formProblem}
        onOpenChange={(open) => !open && setEditing(null)}
        onSave={(input) => void savePerson(input)}
      />
    </>
  );
}

/* ------------------------------------------------------------ the mailbox */

/**
 * WHERE THIS RELATIONSHIP STANDS, FROM THE MAIL AND ONLY FROM THE MAIL.
 *
 * NULL IS A SENTENCE, NOT A COLD BADGE. A person with no address on file, or
 * one whose address has never appeared in the connected mailbox, has no
 * measured rhythm — and drawing that as "cold" would report a relationship as
 * broken when what actually happened is that nobody has ever emailed them.
 *
 * "warm" IS DRAWN AS "current" because that is what it means here: mail is
 * passing at about its usual rate. The other two keep their own words, which
 * are already plain.
 */
function Relationship({ contact }: { contact: PersonContact | null }) {
  if (!contact) return <Quiet>Not in the mailbox, so there is no correspondence rhythm to show.</Quiet>;

  const word =
    contact.temperature === "warm"
      ? "Current"
      : contact.temperature === "cooling"
        ? "Cooling"
        : contact.temperature === "cold"
          ? "Cold"
          : "No rhythm measured yet";
  const look =
    contact.temperature === "warm"
      ? "ok"
      : contact.temperature === "cooling"
        ? "warn"
        : contact.temperature === "cold"
          ? "destructive"
          : "muted";

  return (
    <div className="type-small flex flex-wrap items-center gap-x-3 gap-y-1">
      <Badge variant={look}>{word}</Badge>
      <span>
        {contact.quietDays === null
          ? "no gap measured yet"
          : `quiet ${contact.quietDays} ${contact.quietDays === 1 ? "day" : "days"}`}
      </span>
      {contact.cadenceDays !== null && (
        <span className="text-muted-foreground">usually every {contact.cadenceDays} days</span>
      )}
      {contact.lastAt && <span className="text-muted-foreground">last exchange {day(contact.lastAt)}</span>}
      <span className="text-muted-foreground">
        {contact.received} in, {contact.sent} out
      </span>
      {contact.why && (
        <InfoHint label="How this was worked out" className="-ml-2">
          <p>{plain(contact.why)}</p>
        </InfoHint>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ the numbers */

/** The size the shape is drawn at, beside the figure rather than under it. */
const SPARK_W = 60;
const SPARK_H = 28;

/**
 * THE SHAPE OF THE WEEKS BEHIND THE NUMBER.
 *
 * ITS OWN SMALL SVG RATHER THAN `Sparkline` FROM components/charts. That one
 * measures its container, stands 34px tall and carries a hover crosshair with
 * a tooltip — everything a card whose whole subject is one series should have,
 * and too much for a mark sitting in the corner of a tile beside the figure it
 * describes. The palette is the same: `--chart-line-1`, the app's first series
 * green, so this reads as the same family as every other line in the product.
 *
 * X IS TIME AND NOT POSITION IN THE ARRAY, which is the same rule the charts
 * keep and it matters more here than anywhere. `history` is one row per day the
 * box LOOKED, so a laptop shut for a week is a gap — and spreading the points
 * evenly would draw that week as one ordinary step and quietly restate a
 * fortnight as a fortnight of readings.
 *
 * SCALED FROM ITS OWN LOW TO ITS OWN HIGH, with no axis and no zero. At 28
 * pixels the honest thing a line can carry is the SHAPE; the magnitude is the
 * figure three centimetres to the left, in full, with separators.
 *
 * FEWER THAN TWO POINTS DRAWS NOTHING. One reading has no shape, and a flat
 * stub across a card would say "steady" about a person watched since Tuesday.
 */
function Spark({ points, label }: { points: { at: number; v: number }[]; label: string }) {
  if (points.length < 2) return null;

  const first = points[0]!;
  const last = points[points.length - 1]!;
  const span = last.at - first.at || 1;
  const values = points.map((p) => p.v);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const range = hi - lo || 1;
  const x = (at: number) => 1 + ((at - first.at) / span) * (SPARK_W - 2);
  const y = (v: number) => 2 + (1 - (v - lo) / range) * (SPARK_H - 4);

  return (
    <svg
      width={SPARK_W}
      height={SPARK_H}
      viewBox={`0 0 ${SPARK_W} ${SPARK_H}`}
      role="img"
      aria-label={`${label}: ${points.length} readings, low ${count(lo)}, high ${count(hi)}`}
      className="ml-auto shrink-0"
      style={{ color: "var(--chart-line-1)" }}
    >
      <title>{`${points.length} readings · low ${count(lo)} · high ${count(hi)}`}</title>
      <polyline
        points={points.map((p) => `${x(p.at).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ")}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={0.55}
      />
      {/* WHERE IT ENDS, because the eye should be able to find today's reading
          on a line that may have started above it. */}
      <circle cx={x(last.at)} cy={y(last.v)} r={2} fill="currentColor" />
    </svg>
  );
}

/** One metric's series, oldest first, with the days that read nothing dropped.
 *  A NULL IS A DAY THAT SOURCE DID NOT ANSWER and is skipped rather than
 *  plotted at zero — the same rule the tiles keep, and the reason a GitHub
 *  outage bends nobody's line down to the floor. */
function seriesOf(
  history: PersonHistoryPoint[],
  key: DeltaKey,
): { at: number; v: number }[] {
  const out: { at: number; v: number }[] = [];
  for (const row of history) {
    const v = row[key];
    if (v === null || !Number.isFinite(v)) continue;
    const at = Date.parse(row.at);
    if (!Number.isFinite(at)) continue;
    out.push({ at, v });
  }
  return out;
}

/**
 * THE FIVE FIGURES THE PUBLIC INTERNET WILL GIVE UP ABOUT SOMEBODY.
 *
 * A CARD IS DRAWN ONLY WHERE THERE IS A MEASUREMENT. A person with no GitHub
 * has no GitHub followers, and a card reading "0" would be this page inventing
 * a reading nobody took — the one thing every figure on this app is arranged
 * around not doing. Five nulls and no events is the state before anybody has
 * pressed Refresh, and it says exactly that instead of drawing five noughts.
 *
 * THREE THINGS PER CARD NOW, AND THE OTHER TWO CAN BOTH BE ABSENT. The figure
 * is what was measured; the movement is what a week did to it, and it is not
 * drawn at all for somebody with no week on record; the line is the shape of
 * however long this box has been watching, and it is not drawn under two
 * readings. Each of the three disappears on its own, so a person added
 * yesterday gets an honest tile rather than a tile with two apologies in it.
 *
 * AN ICON PER CARD, and it is a label rather than decoration — the tiles were
 * a wall of grey words and a number, and the mark is what lets somebody find
 * "the GitHub one" without reading five headings. The set has no brand marks,
 * so these are the nearest generic ones and the words stay beside them.
 */
function Numbers({
  person,
  events,
  history,
}: {
  person: { metrics: PersonFile["person"]["metrics"] };
  /** How many public events are on record — because five nulls with a
   *  timeline under them is "these sites had nothing", and five nulls with
   *  nothing under them is "nobody has looked yet". */
  events: number;
  /** Every reading this box has kept, oldest first, for the lines. */
  history: PersonHistoryPoint[];
}) {
  const m = person.metrics;
  const cards: {
    key: DeltaKey;
    label: string;
    icon: LucideIcon;
    value: number;
  }[] = [];
  if (m.ghFollowers !== null)
    cards.push({ key: "ghFollowers", label: "GitHub followers", icon: GitBranch, value: m.ghFollowers });
  if (m.ghRepos !== null)
    cards.push({ key: "ghRepos", label: "GitHub repos", icon: FolderGit2, value: m.ghRepos });
  if (m.bskyFollowers !== null)
    cards.push({ key: "bskyFollowers", label: "Bluesky followers", icon: Cloud, value: m.bskyFollowers });
  if (m.bskyPosts !== null)
    cards.push({ key: "bskyPosts", label: "Bluesky posts", icon: MessageSquare, value: m.bskyPosts });
  if (m.hnKarma !== null)
    cards.push({ key: "hnKarma", label: "HN karma", icon: Flame, value: m.hnKarma });

  if (cards.length === 0 && events === 0)
    return <Quiet>Nothing pulled yet. Press Refresh to read their public activity.</Quiet>;
  if (cards.length === 0) return null;

  return (
    <section>
      <SectionHeading className="mb-3" meta={m.at ? `measured ${ago(m.at)}` : undefined}>Tracked numbers</SectionHeading>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(190px,100%),1fr))] gap-4 max-sm:gap-2.5">
        {cards.map((c) => (
          <div key={c.key} className="surface p-4">
            <p className="type-small text-muted-foreground flex items-center gap-1.5">
              <c.icon className="size-3.5 shrink-0" strokeWidth={1.7} aria-hidden />
              {c.label}
            </p>
            <div className="mt-1 flex items-end justify-between gap-2">
              <div className="grid whitespace-nowrap">
                <span className="type-figure-sm">{count(c.value)}</span>
                <Movement n={m.deltas[c.key]} />
              </div>
              <Spark points={seriesOf(history, c.key)} label={c.label} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- the timeline */

/** Monday of the week a stamp falls in, as a key and a label. Weeks rather
 *  than days because public activity is lumpy — four commits on a Tuesday and
 *  nothing for nine days — and a day-grouped list of that is mostly headings. */
function weekOf(iso: string | null): { key: string; label: string } {
  if (!iso) return { key: "undated", label: "No date" };
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return { key: "undated", label: "No date" };
  const monday = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return {
    key: monday.toISOString().slice(0, 10),
    label: `Week of ${day(monday)}`,
  };
}

const WEEK_MS = 7 * 86_400_000;

/** First seen inside the last week. THE STAMP THAT MATTERS IS `firstSeenAt`
 *  and not `at`: "new" means the reader has not had a chance to see it, which
 *  is a fact about this box, not about the world. */
function isNew(e: PersonEvent): boolean {
  const seen = Date.parse(e.firstSeenAt);
  return Number.isFinite(seen) && Date.now() - seen < WEEK_MS;
}

/** A row this box wrote rather than a thing the person published — a bio
 *  rewritten, a follower count that jumped, a repository that appeared. */
const isSignal = (e: PersonEvent): boolean => e.source === SIGNAL_SOURCE;

/**
 * GitHub, Bluesky, Hacker News, RSS — as themselves. No icon set for those,
 * because a source the server adds tomorrow would have no icon and would draw
 * as a hole.
 *
 * A SIGNAL IS THE ONE EXCEPTION AND IT IS NOT A SOURCE. "watch" is this box's
 * own name for itself, and printing it in the chip would put the word next to
 * four sites as though a fifth had published something. It reads "signal",
 * carries the mark for one, and is coloured — because the whole reason these
 * rows are on the timeline is that they are the ones nobody announced.
 */
const SOURCE_NAME: Record<string, string> = {
  github: "GitHub",
  bluesky: "Bluesky",
  hn: "Hacker News",
  hackernews: "Hacker News",
  rss: "RSS",
  substack: "Substack",
  youtube: "YouTube",
};

function SourceChip({ source }: { source: string }) {
  if (source === SIGNAL_SOURCE)
    return (
      <Badge variant="ok" title="Something this box noticed. Nobody published it.">
        <Radio strokeWidth={1.8} />
        signal
      </Badge>
    );
  return <Badge variant="muted">{SOURCE_NAME[source] ?? source}</Badge>;
}

/** How many rows before the list stops being a page and starts being a log. */
const FIRST = 60;

function Activity({
  events,
  pulledAt,
  warnings,
  pulling,
  onPull,
}: {
  events: PersonEvent[];
  pulledAt: string | null;
  warnings: string[];
  pulling: boolean;
  onPull: () => void;
}) {
  const [all, setAll] = useState(false);
  const listed = all ? events : events.slice(0, FIRST);

  /* Grouped in the server's order rather than re-sorted. Its order is the
     claim that the top row is the newest, and a second sort here would be
     this page quietly disagreeing with it. */
  const weeks: { key: string; label: string; events: PersonEvent[] }[] = [];
  for (const e of listed) {
    const w = weekOf(e.at);
    const last = weeks[weeks.length - 1];
    if (last && last.key === w.key) last.events.push(e);
    else weeks.push({ ...w, events: [e] });
  }

  return (
    <section>
      <SectionHeading
        className="mb-3"
        meta={`pulled ${pulledAt ? ago(pulledAt) : "never"}`}
        actions={
          <Button size="sm" variant="outline" disabled={pulling} onClick={onPull}>
            <RefreshCw className={cn("size-3.5", pulling && "animate-spin")} strokeWidth={1.8} />
            {pulling ? "Reading…" : "Refresh"}
          </Button>
        }
      >
        Activity
      </SectionHeading>

      {/* A PULL THAT READ THREE OF FOUR SOURCES IS A PARTIAL SUCCESS, and what
          is on screen is still true. The line says how many are missing and
          opens on which, rather than the page throwing the others away. */}
      {warnings.length > 0 && (
        <p className="type-small text-warn-ink mb-3 flex items-center gap-1.5">
          <TriangleAlert className="size-3.5 shrink-0" strokeWidth={1.8} aria-hidden />
          {warnings.length === 1 ? "One reading did not come back." : `${warnings.length} readings did not come back.`}
          <InfoHint label="What did not come back" wide>
            {warnings.map((w) => <p key={w}>{plain(w)}</p>)}
          </InfoHint>
        </p>
      )}

      {events.length === 0 ? (
        <Quiet>No public activity on record yet.</Quiet>
      ) : (
        <Panel as="div" className="flex flex-col gap-4">
          {weeks.map((w) => (
            <div key={w.key}>
              <h3 className="type-meta text-muted-foreground mb-1">{w.label}</h3>
              {w.events.map((e) => (
                <div key={e.key} className="type-small flex min-h-8 items-center gap-2.5">
                  <SourceChip source={e.source} />
                  {e.url ? (
                    <a
                      href={e.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="decoration-foreground/25 hover:decoration-foreground/60 min-w-0 flex-1 truncate underline underline-offset-[3px]"
                    >
                      {e.title}
                    </a>
                  ) : (
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate",
                        /* A LITTLE HEAVIER, NOT A DIFFERENT COLOUR. These
                           rows sit among posts and commits and are the ones
                           worth stopping on; weight says that without
                           turning the timeline into two lists. */
                        isSignal(e) && "font-medium",
                      )}
                    >
                      {e.title}
                    </span>
                  )}
                  {isNew(e) && <Badge variant="ok">New</Badge>}
                  <span className="type-meta text-muted-foreground w-12 shrink-0 text-right tabular-nums">
                    {e.at ? day(e.at) : "-"}
                  </span>
                </div>
              ))}
            </div>
          ))}

          {!all && events.length > FIRST && (
            <Button size="sm" variant="outline" className="self-start" onClick={() => setAll(true)}>
              Show all {events.length}
            </Button>
          )}
        </Panel>
      )}
    </section>
  );
}
