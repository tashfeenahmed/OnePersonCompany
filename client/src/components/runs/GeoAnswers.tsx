import { useState } from "react";
import { useApi } from "@/hooks/useApi";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Panel, SectionHeading } from "@/components/Panel";
import { runsApi, type GeoAnswer } from "@/lib/api/runs";
import type { Venture } from "@/lib/store";

/**
 * WHAT THE MODELS ALREADY BELIEVE ABOUT THIS BUSINESS.
 *
 * The GEO run asks the active provider a handful of plain questions with NO
 * TOOLS AND NO WEB and keeps the answers. The point is not to find out
 * anything true; it is to find out what a model says to somebody who asks it
 * about you, which is now a real distribution channel and is invisible from
 * every analytics product on this box.
 *
 * THE QUESTIONS COME IN THREE KINDS AND THE PANEL SAYS WHICH. A `direct`
 * question names the product — "What is X?" — and a model that answers it well
 * has heard of you; that is worth knowing and it is not what sends anybody. A
 * `generic` one is what a stranger with the problem actually types — "what's
 * the best tool for X" — and those are GENERATED per run from the venture
 * record, never naming the product, because a question carrying the name tells
 * the model the answer. `extra` is what the owner typed into the form. The
 * per-run line counts the generic ones and only those: "mentioned in 4 of 5"
 * over questions that all contained the name is not a finding.
 *
 * THREE PILLS, AND THEY ARE THREE DIFFERENT KINDS OF CLAIM.
 *
 *   MENTIONED is mechanical and certain: the venture's name or its host
 *   appeared in the answer, decided by string presence and nothing cleverer.
 *   It is the only one of the three this box can be sure of.
 *
 *   ACCURATE and RECOMMENDED are one model's judgement of another model's
 *   answer, and they are NULL when that judgement was not made. Null says "not
 *   judged" in words and is never drawn as a no. The distinction is the whole reason
 *   there are three pills instead of a score out of ten: a composite would
 *   silently turn "nobody checked" into "it failed".
 *
 * FOUR PARTS PER ANSWER, IN THE ORDER SOMEBODY READS THEM. The prompt as it
 * was asked, the response verbatim, what the judge made of it, and the one
 * thing to do so that this prompt's answer improves. The response is clamped
 * because a page of six full answers is the wall of text this panel replaced —
 * but it is clamped, never summarised, and the whole of it is one click away.
 *
 * ROWS FROM BEFORE THE RUN RECORDED ANY OF THIS (migration 077) have no kind
 * and no reading, and they say "not recorded" rather than drawing a blank or
 * guessing a kind from the wording of the question.
 */
export function GeoAnswers({
  venture,
  refreshKey,
}: {
  venture: Venture | null;
  /** The id of the run that just settled — see `RunApp`'s `extras`. */
  refreshKey: string;
}) {
  const doc = useApi(
    () => (venture ? runsApi.geo(venture.id) : Promise.resolve(null)),
    [venture?.id ?? null, refreshKey],
  );
  /* Which responses have been opened out, by row. State rather than a details
     element because the toggle sits in the card's own layout and the closed
     state is a line clamp, not a hidden block — the first lines stay on
     screen, which is what makes six answers skimmable at all. */
  const [open, setOpen] = useState<Record<string, boolean>>({});

  if (!venture)
    return (
      <p className="type-body text-muted-foreground">Pick a venture to see what the models say about it.</p>
    );

  const answers = doc.data?.answers ?? [];

  /* GROUPED BY RUN, NEWEST FIRST, THEN BY PROVIDER INSIDE IT. The server
     already returns the rows newest-first, so encounter order is run order and
     nothing here re-sorts by date. A run is the unit because the generic
     questions are generated fresh each time: two runs asked different things,
     and interleaving them would put a tally over questions that were never a
     set. Provider is the split inside it because "which model does not know
     you exist" is the question this data answers. */
  const runs: { runId: string; rows: GeoAnswer[] }[] = [];
  for (const a of answers) {
    const last = runs.find((r) => r.runId === a.runId);
    if (last) last.rows.push(a);
    else runs.push({ runId: a.runId, rows: [a] });
  }

  return (
    <section className="pt-2">
      <SectionHeading
        className="mb-1.5"
        info={<>
          <p><b className="font-medium">Generic</b> questions are what a stranger with the problem would type. They are made for each run and never name the product. <b className="font-medium">Direct</b> questions name the product or its site. <b className="font-medium">Extra</b> ones are what you typed in the form.</p>
          <p><b className="font-medium">Mentioned</b> is certain: the name or the site is in the answer. <b className="font-medium">Accurate</b> and <b className="font-medium">recommended</b> are a second model's judgement of the answer.</p>
        </>}
        meta={doc.loading && !doc.data ? "Loading…" : doc.error ? undefined
          : answers.length === 0 ? "Nothing asked yet"
          : `${answers.length} ${answers.length === 1 ? "answer" : "answers"} from ${runs.length} ${runs.length === 1 ? "run" : "runs"}`}
      >
        What the models say
      </SectionHeading>
      {doc.error && <p role="alert" className="type-body text-bad-ink">{doc.error}</p>}

      {answers.length === 0 ? (
        <p className="type-body text-muted-foreground max-w-[76ch]">
          Nothing has been asked about {venture.name} yet. A run asks the active provider the
          questions a stranger would ask, and a few that name the product. The provider has a web
          search tool. The run keeps every answer, and what was searched.
        </p>
      ) : (
        <div className="space-y-8">
          {runs.map(({ runId, rows }) => (
            <div key={runId}>
              <RunTally rows={rows} />
              <div className="space-y-5">
                {[...byProvider(rows)].map(([provider, prows]) => (
                  <div key={provider}>
                    <p className="type-small text-muted-foreground mb-2">
                      <span className="text-foreground font-medium">{provider}</span>{" · "}
                      {prows[0]?.model ?? "model not recorded"}{" · "}
                      {prows.filter((r) => r.mentioned).length} of {prows.length} mentioned it
                    </p>
                    <div className="space-y-3">
                      {ordered(prows).map((a, i) => {
                        const key = `${a.runId}:${provider}:${i}`;
                        return (
                          <AnswerCard
                            key={key}
                            a={a}
                            open={open[key] === true}
                            onToggle={() =>
                              setOpen((o) => ({ ...o, [key]: !o[key] }))
                            }
                          />
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** Generic first — the ones a buyer who has never heard of the product would
 *  type — then the ones that name it, then the owner's own. Rows written
 *  before the kind was recorded keep their place at the end. */
function ordered(rows: GeoAnswer[]): GeoAnswer[] {
  const rank = (k: GeoAnswer["kind"]) =>
    k === "generic" ? 0 : k === "direct" ? 1 : k === "extra" ? 2 : 3;
  return [...rows].sort((a, b) => rank(a.kind) - rank(b.kind));
}

function byProvider(rows: GeoAnswer[]): Map<string, GeoAnswer[]> {
  const map = new Map<string, GeoAnswer[]>();
  for (const a of rows) {
    const list = map.get(a.provider);
    if (list) list.push(a);
    else map.set(a.provider, [a]);
  }
  return map;
}

/**
 * THE ONE LINE THAT IS THE RUN'S FINDING, and it counts generic asks only.
 * Where the judge never answered it says so instead of printing a zero: "0 of
 * 5" and "nobody scored the 5" are different facts and the first is the one a
 * failed judge would otherwise be reported as.
 */
function RunTally({ rows }: { rows: GeoAnswer[] }) {
  const generic = rows.filter((r) => r.kind === "generic");
  const judged = generic.filter((r) => r.recommended !== null);
  const rec = generic.filter((r) => r.recommended === true).length;
  return (
    <div className="mb-3">
      <h3 className="type-card">
        {generic.length === 0
          ? "No generic questions recorded for this run"
          : judged.length === 0
            ? `${generic.length} generic ${generic.length === 1 ? "question" : "questions"}, none judged for recommendation`
            : `Recommended in ${rec} of ${judged.length} generic ${judged.length === 1 ? "question" : "questions"}`}
      </h3>
      <p className="type-small text-muted-foreground">
        {ago(rows[0]?.ts ?? null)}, {rows.length} {rows.length === 1 ? "question" : "questions"} in the run
      </p>
    </div>
  );
}

/** THE FOUR PARTS, IN THE ORDER SOMEBODY READS THEM. The same four the run's
 *  own HTML report draws, so the panel and the report do not disagree about
 *  what an answer is. */
function AnswerCard({
  a,
  open,
  onToggle,
}: {
  a: GeoAnswer;
  open: boolean;
  onToggle: () => void;
}) {
  /* Long enough that the clamp actually hides something. Below this the
     toggle would open a card that was already whole, which reads as a
     control that does nothing. */
  const clampable = a.answer.length > 260 || a.answer.split("\n").length > 5;
  /* "not recorded" is a row from before the reading was stored; "not judged"
     is a row the judge was asked about and did not answer for. Same blank on
     screen, entirely different thing to do about it. */
  const missing = a.kind === null ? "Not recorded" : "Not judged";

  return (
    <Panel as="article">
      <h4 className="type-card text-balance">{a.question}</h4>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <KindBadge kind={a.kind} />
        <Verdict label="mentioned" value={a.mentioned} />
        <Verdict label="accurate" value={a.accurate} />
        <Verdict label="recommended" value={a.recommended} />
      </div>

      <div className="mt-3 max-w-[84ch]">
        <Label>Response</Label>
        <p className={cn("type-body text-muted-foreground whitespace-pre-wrap", clampable && !open && "line-clamp-4")}>{a.answer}</p>
        {clampable && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            className="type-small text-muted-foreground hover:text-foreground focus-visible:ring-ring mt-1 rounded-sm underline underline-offset-2 outline-none focus-visible:ring-2"
          >
            {open ? "Show less" : "Show more"}
          </button>
        )}
      </div>

      <div className="mt-4 grid gap-x-8 gap-y-4 md:grid-cols-2">
        <div>
          <Label>What this means</Label>
          <p className={cn("type-body", !a.explanation && "text-muted-foreground")}>{a.explanation ? plain(a.explanation) : missing}</p>
        </div>
        <div>
          <Label>What to do</Label>
          <p className={cn("type-body", !a.action && "text-muted-foreground")}>{a.action ? plain(a.action) : missing}</p>
        </div>
        {a.rivals && a.rivals.length > 0 && (
          <div>
            <Label>Named instead</Label>
            <p className="type-body">{a.rivals.join(", ")}</p>
          </div>
        )}
        {a.searches !== null && (
          <div className="min-w-0">
            <Label>Searched</Label>
            {a.searches.length === 0 ? (
              <p className="type-body text-muted-foreground">It had the tool and did not search</p>
            ) : (
              <div className="space-y-1">
                {a.searches.map((s, i) => (
                  <p key={`${i}-${s.query}`} className="type-small text-muted-foreground break-words">
                    <span className="text-foreground">“{s.query}”</span>
                    {s.results.length === 0 ? ", no results" : (
                      <>
                        {": "}
                        {s.results.slice(0, 5).map((r, j) => (
                          <span key={r.url}>
                            {j > 0 && ", "}
                            <a
                              href={r.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={r.title}
                              className="hover:text-foreground underline underline-offset-2"
                            >
                              {hostOf(r.url)}
                            </a>
                          </span>
                        ))}
                        {s.results.length > 5 && ` and ${s.results.length - 5} more`}
                      </>
                    )}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

function Label({ children }: { children: string }) {
  return <p className="type-small text-muted-foreground mb-0.5">{children}</p>;
}

const KINDS: Record<NonNullable<GeoAnswer["kind"]>, string> = { generic: "Generic", direct: "Direct", extra: "Extra" };

/** Generic is the kind that matters, so it is the one that stands out. */
function KindBadge({ kind }: { kind: GeoAnswer["kind"] }) {
  return (
    <Badge
      variant={kind === "generic" ? "default" : "muted"}
      title={
        kind === "generic"
          ? "A question a stranger with this problem would ask, generated for this run and never naming the product"
          : kind === "direct"
            ? "A question that names the product or its host"
            : kind === "extra"
              ? "A question the owner typed into the form"
              : "Asked before the run recorded what each question was for"
      }
    >
      {kind ? (KINDS[kind] ?? kind) : "Kind not recorded"}
    </Badge>
  );
}

/** Green for yes, grey for no, and words for a judgement nobody made. Three
 *  states because there are three. */
function Verdict({ label, value }: { label: string; value: boolean | null }) {
  const Label = label[0]!.toUpperCase() + label.slice(1);
  return (
    <Badge variant={value ? "ok" : "muted"} title={value === null ? "No second turn scored this answer" : undefined}>
      {value === null ? `${Label}: not judged` : value ? Label : `Not ${label}`}
    </Badge>
  );
}

/** The host of a result, which is what a reader scanning a search wants to
 *  know: which SITES ranked. The full URL is on the link. */
function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
