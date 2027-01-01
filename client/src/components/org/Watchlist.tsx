import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BellDot,
  Cloud,
  FileText,
  Flame,
  GitBranch,
  Pencil,
  Plus,
  Radio,
  Search,
  Trash2,
  Users,
  type LucideIcon,
} from "lucide-react";
import { PageHeader } from "@/components/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { statusWord } from "@/components/runs/format";
import { SidePanel } from "@/components/org/SidePanel";
import { Field, Problem } from "@/components/ventures/PageBody";
import { PersonAvatar } from "@/components/org/PersonAvatar";
import { personAddress } from "@/components/org/roleLook";
import { ago, count } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deltaLabel, deltaTone, sweepLine } from "@/lib/watchDeltas";
import {
  hrefFor,
  LINK_SITES,
  said,
  type WatchInput,
  type WatchLinks,
  type WatchPerson,
  type WatchSweep,
} from "@/lib/api/people";

/**
 * THE PEOPLE THE OWNER IS WATCHING, AND THE FILE ON EACH OF THEM.
 *
 * ---------------------------------------------------------------------------
 * A WATCHLIST IS A LIST OF NAMES, NOT A LIST OF RUNS, and everything about
 * this file follows from that. The Dossiers app already draws the runs — it
 * groups them by the words in their titles and calls the groups people, which
 * is the strongest claim a pile of free text can support. But it can only ever
 * show somebody the owner has ALREADY written about. A person of interest the
 * owner has not got round to is invisible there, and that is exactly the
 * person a watchlist is for: the founder they mean to look up, the customer
 * they are about to meet, the correspondent whose last three emails changed
 * tone. So the list exists on the server, independent of any run, and a
 * dossier is something that happens TO a name on it.
 *
 * A PERSON IS A PLACE NOW. Picking a name used to narrow the analyst's
 * transcript in place; it opens their file at /team/people/<id> instead —
 * numbers, public activity, correspondence and every dossier ever written.
 * That is a page rather than a filter, so it has an address, and the cards
 * here are the way in to it.
 *
 * AN EMPTY LIST IS ONE SENTENCE AND ONE BUTTON. The form used to stand open
 * under an explanation, which made the first thing a new owner saw a nine-box
 * form rather than the one gesture they needed. The button sits beside the
 * heading over the cards, in the same place whether the list is empty or not.
 *
 * THE STATUS DOT IS THREE STATES AND NOT TWO. Amber while a dossier is being
 * written or is waiting its turn; green when there is a file to read; grey
 * when there is not. "No dossier yet" is not a failure and is never drawn as
 * red — it is the ordinary condition of somebody added five seconds ago.
 *
 * NOTHING HERE INVENTS A FIELD. A person with no company has no company: the
 * meta line drops the separator rather than printing "role · ". `said()` is
 * the one place a null becomes "", so no component below has to remember.
 */

/* ------------------------------------------------------------------ bits */

/** Where the rail's two non-person rows point. `null` is everyone; the unfiled
 *  pile is a place rather than a person, so it gets a name of its own rather
 *  than an id that could one day collide with a real one. */
export const UNFILED = "unfiled";

/** Amber while something is moving, green when there is a file, grey when
 *  there is not. Work in flight beats "has a dossier" for the reason every
 *  status on this app does: what is happening now is the more urgent fact. */
function tone(p: WatchPerson): string {
  if (p.dossiers.running) return "bg-warn animate-pulse";
  if (p.dossiers.queued > 0) return "bg-warn";
  if (p.dossiers.count > 0) return "bg-ok opacity-60";
  return "bg-line-strong";
}

/** One line under a name: what is happening, then who they are, then the
 *  honest fallback. Never a fabricated blank. */
function meta(p: WatchPerson): string {
  const flight = p.dossiers.running
    ? "writing dossier, "
    : p.dossiers.queued > 0
      ? "queued, "
      : "";
  const who = [said(p.role), said(p.company)].filter(Boolean).join(" · ");
  return flight + (who || said(p.email) || "no dossier yet");
}

/** Role and company, or the address, or the fact that neither was typed. */
function whoLine(p: WatchPerson): string {
  return (
    [said(p.role), said(p.company)].filter(Boolean).join(" · ") ||
    said(p.email) ||
    "no role or company on file"
  );
}

/** How thick the file is, in words. A count with no date is half an answer —
 *  three dossiers, the newest from March, is a different situation to three
 *  from this morning. */
function fileLine(p: WatchPerson): string {
  const n = p.dossiers.count;
  const last = p.dossiers.last;
  /* No finished dossier, but an attempt on record: say what became of it
     rather than "no dossier yet", which reads as "nobody has tried". */
  if (n === 0 && last) {
    const at = last.finishedAt ?? last.queuedAt;
    if (last.status === "running") return "writing the first dossier…";
    if (last.status === "queued") return "first dossier queued";
    return `last attempt ${statusWord(last.status)}, ${ago(at)}`;
  }
  if (n === 0) return "no dossier yet";
  const newest = p.dossiers.last;
  const at = newest ? (newest.finishedAt ?? newest.queuedAt) : null;
  return `${n} ${n === 1 ? "dossier" : "dossiers"}${at ? `, newest ${ago(at)}` : ""}`;
}

/* ----------------------------------------------------------- the figures */

/**
 * WHICH WAY A SEVEN-DAY MOVEMENT IS PAINTED.
 *
 * AMBER IS NOT "BAD". `deltaTone` deliberately refuses to score anybody — on a
 * watchlist four thousand followers lost is the more interesting week, not the
 * worse one — so these two colours mean "climbing" and "the other way", and
 * what that is worth is left to the person reading. Flat is a measured nought
 * and is grey. A null tone never reaches here: `deltaLabel` answered null
 * first and nothing was drawn at all.
 */
function deltaClass(tone: "up" | "down" | "flat" | null): string {
  return tone === "up"
    ? "text-ok-ink"
    : tone === "down"
      ? "text-warn-ink"
      : "text-muted-foreground";
}

/**
 * HOW FAR A FIGURE HAS MOVED IN SEVEN DAYS, with the arrow that says which way.
 *
 * NOTHING AT ALL WHEN THERE IS NO WEEK TO SUBTRACT. `deltaLabel` answers null
 * for a figure with no reading seven days old, and this draws no chip — a flat
 * arrow beside somebody added on Tuesday would be a measurement nobody took.
 *
 * IT LIVES HERE RATHER THAN ON THE FILE PAGE because the cards and the tiles
 * are two sizes of one claim, and a second copy of it would be the place the
 * colours drift apart.
 */
export function Movement({ n, className }: { n?: number; className?: string }) {
  const label = deltaLabel(n);
  if (!label) return null;
  const tone = deltaTone(n);
  const Arrow = tone === "up" ? ArrowUp : tone === "down" ? ArrowDown : null;
  return (
    <span
      title="Movement over the last seven days"
      className={cn(
        "type-meta flex items-baseline gap-0.5 tabular-nums",
        deltaClass(tone),
        className,
      )}
    >
      {Arrow && <Arrow className="size-3 shrink-0 translate-y-[2px]" strokeWidth={2} aria-hidden />}
      {label}
      <span className="text-muted-foreground">in 7d</span>
    </span>
  );
}

/**
 * ONE READING, AS AN ICON AND A NUMBER.
 *
 * THE ICON IS NEVER THE ONLY LABEL. Every stat carries a `title` spelling out
 * in words what the mark stands for and over what window — an icon row is a
 * dense summary for somebody who already knows this page and a puzzle for
 * everybody else, and the tooltip is the whole of what stops it being the
 * second thing.
 *
 * TABULAR FIGURES, so a grid of cards keeps its numbers in a column instead of
 * jittering by the width of a 1.
 */
function Stat({
  icon: Icon,
  title,
  value,
  delta,
}: {
  icon: LucideIcon;
  title: string;
  value: number;
  /** The seven-day movement, or undefined for a figure with no week behind it
   *  — an absent key is never drawn as a nought. See lib/watchDeltas. */
  delta?: number;
}) {
  const moved = deltaLabel(delta);
  return (
    <span title={title} className="flex shrink-0 items-center gap-1">
      <Icon className="size-3.5 shrink-0" strokeWidth={1.6} />
      <span className="tabular-nums">{count(value)}</span>
      {moved && (
        <span className={cn("tabular-nums", deltaClass(deltaTone(delta)))}>{moved}</span>
      )}
    </span>
  );
}

/**
 * THE ROW OF FIGURES UNDER A NAME, WHICH USED TO BE A SENTENCE.
 *
 * "1 dossier · newest 40m ago · 3 new" said three things in one grey line and
 * had nowhere to put a fourth. The icons are what make room for the numbers
 * that matter on a watchlist — how much has turned up, how much of it this box
 * noticed rather than the person publishing it, and which way their public
 * figures moved this week — in the same strip of a card.
 *
 * A STAT IS DRAWN ONLY WHERE THERE IS A READING. Somebody with no Bluesky has
 * no Bluesky cell rather than a nought, which is the house rule everywhere on
 * this app, and the reason this is a list built up by pushes rather than six
 * cells with fallbacks in them.
 *
 * THE DOSSIER COUNT LOOKS LIKE THE EXCEPTION AND IS NOT ONE. This box knows
 * exactly how many it has written, so nought of them is a measurement. Its
 * tooltip carries the sentence the cards used to print — "1 dossier · newest
 * 40m ago" — so the swap to icons spread that line between the glance and the
 * hover rather than throwing half of it away.
 *
 * NO BRAND MARKS, because the icon set has none: GitHub's readings get the git
 * branch, Bluesky's the cloud and Hacker News's the flame. Near enough at
 * fourteen pixels, and the titles say the rest.
 */
export function PersonStats({
  person,
  /** The public figures. Off in the drawer, where the rows are narrow and the
   *  question is who has something new rather than how big they are. */
  figures = true,
  className,
}: {
  person: WatchPerson;
  figures?: boolean;
  className?: string;
}) {
  const m = person.metrics;
  const d = m.deltas;
  const flight = person.dossiers.running
    ? "Writing…"
    : person.dossiers.queued > 0
      ? "Queued…"
      : null;

  return (
    <div
      className={cn(
        "type-meta text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1",
        className,
      )}
    >
      <Stat icon={FileText} title={fileLine(person)} value={person.dossiers.count} />
      {person.newEvents > 0 && (
        <Stat
          icon={BellDot}
          title={`${person.newEvents} thing${person.newEvents === 1 ? "" : "s"} new to this box in the last week`}
          value={person.newEvents}
        />
      )}
      {person.signals > 0 && (
        <Stat
          icon={Radio}
          title={`${person.signals} signal${person.signals === 1 ? "" : "s"} in the last week: changes this box noticed rather than anything they published`}
          value={person.signals}
        />
      )}
      {figures && m.ghFollowers !== null && (
        <Stat
          icon={GitBranch}
          title="GitHub followers"
          value={m.ghFollowers}
          delta={d.ghFollowers}
        />
      )}
      {figures && m.bskyFollowers !== null && (
        <Stat
          icon={Cloud}
          title="Bluesky followers"
          value={m.bskyFollowers}
          delta={d.bskyFollowers}
        />
      )}
      {figures && m.hnKarma !== null && (
        <Stat
          icon={Flame}
          title="Hacker News karma"
          value={m.hnKarma}
          delta={d.hnKarma}
        />
      )}
      {flight && <span className="text-warn-ink shrink-0">{flight}</span>}
    </div>
  );
}

/** THE OWNER'S OWN WORDS, drawn as themselves. No colour per tag and no
 *  taxonomy: "investor" and "rude on the phone" are the same kind of thing
 *  here, which is a note somebody wrote. */
export function Tags({ tags, className }: { tags: string[]; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {tags.map((t) => (
        <Badge key={t} variant="muted">{t}</Badge>
      ))}
    </div>
  );
}

/** The links somebody filled in, as chips that leave this app. Built through
 *  `hrefFor` so a handle, a bare domain and a pasted URL all land in the same
 *  place — see `@/lib/personLinks`. */
export function LinkChips({ links }: { links: WatchLinks }) {
  const drawn = LINK_SITES.map((site) => ({
    key: site.key,
    label: site.label,
    url: hrefFor(site.key, links?.[site.key]),
  })).filter((l) => l.url !== null);
  if (drawn.length === 0) return null;
  return (
    <>
      {drawn.map((l) => (
        <a
          key={l.key}
          href={l.url!}
          target="_blank"
          rel="noreferrer noopener"
          className={LINK}
        >
          {l.label}
          <ArrowUpRight className="size-3" strokeWidth={1.8} />
        </a>
      ))}
    </>
  );
}

/** A way out of this app: an address or a handle on another site. */
const LINK =
  "type-small bg-card hover:bg-card-hover focus-visible:ring-ring flex h-8 items-center gap-1 rounded-lg px-2.5 transition-colors outline-none focus-visible:ring-2";

/* ------------------------------------------------------------------ rail */

/**
 * THE PEOPLE, DOWN THE SIDE, INSTEAD OF THE RUNS.
 *
 * The other workers' rail lists what the worker has done, because on those
 * pages a run is the unit somebody navigates by. Here it is not: the owner
 * thinks "what do we know about Jane", and the three dossiers on Jane are the
 * answer to that question rather than three separate things to find. So this
 * rail lists the names, and a name is a page.
 *
 * "EVERYONE" IS A ROW AND NOT AN X. It is the state the page opens in, it is
 * where the cards are, and a rail whose only way back was deselecting the
 * current row would be a rail with a mode nobody can see.
 *
 * WHITE, RATHER THAN THE SIDEBAR'S TINT, and so is the runs rail beside it.
 * Two greys stacked — the app's own rail, then the page's — read as one
 * gutter with a seam down it; the page's rail is a surface the reader works
 * on, and on paper that surface is paper.
 */
export function WatchRail({
  people,
  current,
  unfiled,
  loading,
  onPick,
  onAdd,
}: {
  people: WatchPerson[];
  /** A person's id, `UNFILED`, or null for everyone. */
  current: string | null;
  /** How many runs on this worker name nobody who is being watched. */
  unfiled: number;
  loading: boolean;
  onPick: (id: string | null) => void;
  onAdd: () => void;
}) {
  const row =
    "focus-visible:ring-ring flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset";

  return (
    <aside className="hidden w-[272px] shrink-0 flex-col pl-4.5 lg:flex">
      <div className="min-h-0 flex-1 overflow-y-auto pt-2 pb-3">
        <button
          onClick={() => onPick(null)}
          className={cn(row, "type-small min-h-9", current === null ? "bg-card font-medium" : "hover:bg-control")}
        >
          <Users className="text-muted-foreground mx-0.5 size-4 shrink-0" strokeWidth={1.6} />
          <span className="min-w-0 flex-1 truncate">Everyone</span>
          <span className="type-meta text-muted-foreground shrink-0 font-normal tabular-nums">{people.length}</span>
        </button>

        <div className="mt-1 flex flex-col gap-0.5">
          {people.map((p) => (
            <button
              key={p.id}
              onClick={() => onPick(p.id)}
              aria-current={current === p.id ? "page" : undefined}
              className={cn(row, current === p.id ? "bg-card" : "hover:bg-control")}
            >
              <PersonAvatar person={p} size={26} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className={cn("type-small min-w-0 flex-1 truncate", current === p.id && "font-medium")}>{p.name}</span>
                  {/* WHAT HAS TURNED UP SINCE THEY WERE LAST LOOKED AT. A
                      count rather than a dot, because "three new things" and
                      "one new thing" are different reasons to open a file. */}
                  {p.newEvents > 0 && (
                    <Badge variant="ok" title={`${p.newEvents} new in the last week`} className="h-[18px] px-1 text-[11px] tabular-nums">
                      {p.newEvents}
                    </Badge>
                  )}
                  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", tone(p))} />
                </span>
                <span className="type-meta text-muted-foreground block truncate">{meta(p)}</span>
              </span>
            </button>
          ))}
        </div>

        {/* NOBODY ON THE LIST IS NOT NOBODY LOADING. Until the read is back
            this says so rather than claiming the list is empty. */}
        {people.length === 0 && (
          <p className="type-small text-muted-foreground px-2.5 py-2">
            {loading ? "Reading the list…" : "Nobody on the list yet."}
          </p>
        )}

        {/* THE RUNS THAT BELONG TO NOBODY, at the bottom because that is what
            they are: dossiers written before the list existed, or on people who
            have since been taken off it. They are not hidden and they are not
            filed under somebody they are not about. */}
        {unfiled > 0 && (
          <button
            onClick={() => onPick(UNFILED)}
            className={cn(row, "type-small mt-2 min-h-9", current === UNFILED ? "bg-card" : "hover:bg-control")}
          >
            <span aria-hidden className="bg-line-strong mx-2 size-1.5 shrink-0 rounded-full" />
            <span className="text-muted-foreground min-w-0 flex-1 truncate">Unfiled</span>
            <span className="type-meta text-muted-foreground shrink-0 tabular-nums">{unfiled}</span>
          </button>
        )}

        <button onClick={onAdd} className={cn(row, "type-small text-muted-foreground hover:bg-control hover:text-foreground mt-1 min-h-9")}>
          <Plus className="mx-0.5 size-4 shrink-0" strokeWidth={1.7} />
          Add person
        </button>
      </div>
    </aside>
  );
}

/* --------------------------------------------------------------- the one */

/**
 * WHO IS OPEN, at the top of their own file.
 *
 * THE PRIMARY ACTION IS ON THE HEADER because there is exactly one thing this
 * page is for: writing a dossier on this person. The focus box beside it is
 * one line and optional — empty means the standard profile, which is what the
 * server writes when nothing is said — and it is a box rather than a second
 * page because "what has changed since June?" is six words, not a form.
 *
 * TWO PRESSES TO REMOVE, because one press deletes something the owner typed.
 */
export function PersonHeader({
  person,
  actions,
  onEdit,
  onRemove,
  removing,
}: {
  person: WatchPerson;
  /** The page's own ways out, before Edit and Remove. */
  actions?: ReactNode;
  onEdit: () => void;
  onRemove: () => void;
  removing: boolean;
}) {
  const [sure, setSure] = useState(false);
  useEffect(() => {
    if (!sure) return;
    const t = setTimeout(() => setSure(false), 4000);
    return () => clearTimeout(t);
  }, [sure]);

  const line = [said(person.role), said(person.company)].filter(Boolean).join(" · ");

  return (
    <PageHeader
      mark={<PersonAvatar person={person} size={34} />}
      title={person.name}
      meta={
        <>
          <span>{line || said(person.email) || "Nothing said about them yet."}</span>
          <Tags tags={person.tags} />
        </>
      }
      actions={
        <>
          {actions}
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <Pencil className="size-4" strokeWidth={1.7} />
            Edit
          </Button>
          <Button
            variant={sure ? "destructive" : "ghost"}
            size="sm"
            disabled={removing}
            title="Take them off the list. The dossiers already written are kept."
            onClick={() => (sure ? onRemove() : setSure(true))}
          >
            {!sure && <Trash2 className="size-4" strokeWidth={1.7} />}
            {removing ? "Removing…" : sure ? "Really remove" : "Remove"}
          </Button>
        </>
      }
    />
  );
}

/** Where to find them, why they are on the list, and the way to ask for a
 *  dossier. The first things on their file. */
export function PersonIntro({
  person,
  onWrite,
  writing,
}: {
  person: WatchPerson;
  onWrite: (focus: string) => void;
  writing: boolean;
}) {
  const [focus, setFocus] = useState("");
  const flight = writing || person.dossiers.running || person.dossiers.queued > 0;
  const email = said(person.email);

  return (
    <div className="flex flex-col gap-4">
      {said(person.note) && <p className="type-body text-muted-foreground max-w-[75ch] whitespace-pre-wrap">{said(person.note)}</p>}

      {(email || Object.keys(person.links ?? {}).length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {email && <a href={`mailto:${email}`} className={LINK}>{email}</a>}
          <LinkChips links={person.links ?? {}} />
        </div>
      )}

      {/* ASK FOR ONE, FROM HERE. The focus box is beside the button rather
          than under it: it is an argument to the press, and a box on its own
          row reads as a second thing to do. */}
      <form
        className="surface flex flex-wrap items-center gap-2 p-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!flight) onWrite(focus.trim());
        }}
      >
        <Input
          aria-label="What the dossier should look into"
          value={focus}
          disabled={flight}
          onChange={(e) => setFocus(e.target.value)}
          placeholder="What should it look into? Optional"
          className="h-10 min-w-0 flex-1 basis-56 bg-transparent px-2.5 hover:bg-transparent focus-visible:bg-transparent focus-visible:ring-0 dark:bg-transparent"
        />
        <span className="type-meta text-muted-foreground px-1.5 max-sm:basis-full">{fileLine(person)}</span>
        <Button type="submit" disabled={flight} className="max-sm:w-full">
          {flight
            ? person.dossiers.queued > 0 && !person.dossiers.running
              ? "Queued…"
              : "Writing…"
            : person.dossiers.count > 0
              ? "Write another dossier"
              : "Write a dossier"}
        </Button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------- the cards */

/**
 * EVERYONE, AS CARDS.
 *
 * TWO ACTIONS AND THEY ARE DIFFERENT VERBS. "Open" goes to the file — the
 * numbers, the activity, everything ever written. "Add to chat" brings the
 * person BACK to the composer on this page, which is the other thing an owner
 * looking at a grid of names wants: to say something about one of them without
 * leaving the eleven others. One card, two destinations, both named.
 */
export function PersonGrid({
  people,
  attached,
  onAttach,
}: {
  people: WatchPerson[];
  /** Whose chip is currently in the composer, so the card can say so rather
   *  than offering to attach somebody who already is. */
  attached: string | null;
  onAttach: (person: WatchPerson) => void;
}) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(min(300px,100%),1fr))] gap-4 max-sm:gap-2.5">
      {people.map((p) => (
        <div key={p.id} className="surface hover:bg-card-hover relative flex flex-col p-4 transition-colors">
          <div className="flex items-start gap-3">
            <PersonAvatar person={p} size={34} className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <h3 className="type-card flex items-center gap-2">
                <Link
                  to={personAddress(p.id)}
                  className="focus-visible:after:ring-ring min-w-0 truncate outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-2"
                >
                  {p.name}
                </Link>
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", tone(p))} />
              </h3>
              <p className="type-small text-muted-foreground truncate">{whoLine(p)}</p>
            </div>
          </div>

          <Tags tags={p.tags} className="mt-3" />

          {/* THE FIGURES, NOT A SENTENCE ABOUT THEM. See `PersonStats`: the
              dossier count keeps its old line as a tooltip, and everything
              beside it is a reading that would not have fitted in prose. */}
          <div className="mt-auto flex flex-wrap items-end gap-x-2 gap-y-2 pt-3">
            <PersonStats person={p} className="relative z-10 min-w-0 flex-1 pb-1" />
            <Button
              size="xs"
              variant="outline"
              className="relative z-10"
              disabled={attached === p.id}
              onClick={() => onAttach(p)}
            >
              {attached === p.id ? "In the box" : "Add to chat"}
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- the drawer */

/**
 * THE WAY IN, IN THE TOP RIGHT, WHEREVER YOU ARE.
 *
 * A count rather than an icon on its own: "Watchlist · 6" is the answer to
 * half the question before anybody presses it, and a bare silhouette in a row
 * of header buttons is one more thing to hover over to find out.
 */
export function WatchlistButton({
  open,
  total,
  onClick,
}: {
  open: boolean;
  total: number;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      title={open ? "Hide the watchlist" : "Everyone you are watching"}
      aria-pressed={open}
      aria-expanded={open}
      className={cn(open && "bg-control")}
    >
      <Users className="size-4" strokeWidth={1.7} />
      <span className="max-sm:sr-only">Watchlist</span>
      <span className="text-muted-foreground font-normal tabular-nums">{total}</span>
    </Button>
  );
}

/**
 * EVERYONE BEING WATCHED, OVER WHATEVER IS OPEN.
 *
 * ---------------------------------------------------------------------------
 * THE LIST WAS ONLY REACHABLE WHERE IT WAS ALREADY DRAWN, and that is the
 * whole reason this exists. The analyst's grid of people disappears the moment
 * a run is opened or the unfiled pile is on; the file page's rail is hidden
 * under a laptop's width. So from two of the three screens this feature has,
 * "who am I watching" was two or three presses and a guess — on the page whose
 * entire subject is the watchlist.
 *
 * A DRAWER RATHER THAN A SECOND RAIL, because the answer this page already
 * gave for the settings panel is the right one twice: parked off the right
 * edge, one press away, and it opens OVER what is on screen rather than
 * instead of it. Reading a dossier and checking who else has moved this week
 * are not two destinations.
 *
 * THE SAME MECHANICS AS THAT PANEL, deliberately — kept mounted and slid, so
 * opening is a transform rather than a mount; `inert` and `aria-hidden` while
 * it is off screen so nothing inside can be tabbed into from the page behind;
 * Escape to shut. Two drawers on one page that behaved differently would read
 * as two features. Only one is ever open, and that rule lives with the pages
 * that own both pieces of state.
 *
 * ONE COMPONENT, BOTH PAGES. The analyst has a composer, so its rows offer
 * "Add to chat"; a person's file has none, so `onAttach` is left off there and
 * the button is not drawn rather than drawn dead.
 *
 * THE SWEEP LINE IS THE HEADER'S SECOND SENTENCE, because the question that
 * brings somebody here — "is it really pulling for all of them?" — is about
 * the list as a whole. `sweepLine` refuses to say "for everyone" until it is
 * true of every row underneath it.
 *
 * THE SEARCH BOX FILTERS NAME AND COMPANY AND NOTHING ELSE. Tags and notes are
 * where the owner's own words are, and a box that quietly matched them would
 * make "investor" find people whose names contain no such word — a filter that
 * has to be explained is a filter that lies at a glance.
 */
export function WatchlistDrawer({
  open,
  people,
  sweep,
  loading,
  unfiled = 0,
  attached = null,
  onClose,
  onAttach,
  onAdd,
}: {
  open: boolean;
  people: WatchPerson[];
  /** Where the twenty-hourly refresh has got to, or null before the read is
   *  back. Null draws no sentence rather than an optimistic one. */
  sweep: WatchSweep | null;
  loading: boolean;
  /** Runs naming nobody on the list. Zero hides the row rather than offering a
   *  pile that is not there. */
  unfiled?: number;
  /** Whose chip is in the composer, on a page that has one. */
  attached?: string | null;
  onClose: () => void;
  onAttach?: (person: WatchPerson) => void;
  onAdd: () => void;
}) {
  const [q, setQ] = useState("");
  /* A SHUT DRAWER FORGETS ITS FILTER. Re-opening onto three of six people,
     because of a word typed yesterday, is a list that looks like it lost
     somebody.

     ADJUSTED DURING RENDER RATHER THAN IN AN EFFECT, which is React's own
     answer for state that has to follow a prop: an effect would paint the
     stale list for a frame first, and the box is not an external system to
     synchronise with. */
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) setQ("");
  }

  const needle = q.trim().toLowerCase();
  const shown = useMemo(
    () =>
      needle
        ? people.filter((p) =>
            `${p.name} ${said(p.company)}`.toLowerCase().includes(needle),
          )
        : people,
    [people, needle],
  );

  const foot =
    "type-small text-muted-foreground hover:bg-control hover:text-foreground focus-visible:ring-ring flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors outline-none focus-visible:ring-2";

  return (
    <SidePanel
      open={open}
      label="The watchlist"
      onClose={onClose}
      title={
        <>
          Watchlist <span className="text-muted-foreground font-normal tabular-nums">{people.length}</span>
        </>
      }
      head={
        <>
          {/* WHEN EVERYBODY WAS LAST PULLED. Nothing is claimed before the read
              is back: a stamp is a promise about rows that are not on screen
              yet. */}
          <p className="type-meta text-muted-foreground">
            {sweep ? sweepLine(sweep).replace(" · ", ", ") : loading ? "Reading the list…" : ""}
          </p>
          <div className="relative mt-3">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
              strokeWidth={1.7}
            />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search the watchlist"
              placeholder="Search by name or company"
              className="pl-9"
            />
          </div>
        </>
      }
      foot={
        <>
          <button onClick={onAdd} className={foot}>
            <Plus className="size-4 shrink-0" strokeWidth={1.7} />
            Add a person
          </button>
          {/* THE PILE THAT BELONGS TO NOBODY, from here too. It is part of the
              list's story — dossiers written before somebody was on it, or after
              they came off — and it is otherwise only reachable from the one
              view this drawer exists to be independent of. */}
          {unfiled > 0 && (
            <Link to={`/team/people?person=${UNFILED}`} onClick={onClose} className={foot}>
              <span aria-hidden className="bg-line-strong mx-1 size-1.5 shrink-0 rounded-full" />
              Unfiled dossiers
              <span className="ml-auto tabular-nums">{unfiled}</span>
            </Link>
          )}
        </>
      }
    >
      <ul className="flex flex-col gap-4">
        {shown.map((p) => (
          <li key={p.id} className="flex items-start gap-3">
            <PersonAvatar person={p} size={30} className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="type-card flex items-center gap-2">
                <span className="min-w-0 truncate">{p.name}</span>
                <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", tone(p))} />
              </p>
              <p className="type-small text-muted-foreground truncate">{whoLine(p)}</p>
              {/* THE FIGURES STAY OFF THESE ROWS, AND THE BUTTONS SHARE A
                  LINE WITH WHAT IS LEFT. In this width beside a face, six
                  numbers wrap onto three lines and the drawer becomes the
                  grid it exists to reach past; the file count, what is new
                  and what moved are the three that answer "who should I look
                  at", which is the question that opened this panel. */}
              <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                <PersonStats person={p} figures={false} className="min-w-0 flex-1" />
                {onAttach && (
                  <Button size="xs" variant="outline" disabled={attached === p.id} onClick={() => onAttach(p)}>
                    {attached === p.id ? "In the box" : "Add to chat"}
                  </Button>
                )}
                <Button size="xs" variant="ghost" asChild>
                  <Link to={personAddress(p.id)} onClick={onClose}>Open</Link>
                </Button>
              </div>
            </div>
          </li>
        ))}
      </ul>

      {shown.length === 0 && (
        <p className="type-small text-muted-foreground">
          {loading
            ? "Reading the list…"
            : needle
              ? `Nobody on the list matches “${q.trim()}”.`
              : "Nobody on the list yet."}
        </p>
      )}
    </SidePanel>
  );
}

/* -------------------------------------------------------------- the form */

/**
 * THE ONE FORM, FOR ADDING AND FOR EDITING, IN A DIALOG.
 *
 * IT WAS A CARD AND IT IS A DIALOG NOW, and the argument that kept it inline
 * has expired. The old note said a dialog would cover the list somebody is
 * adding to, and that the thing they most want while typing a name is to see
 * whether it is already there — but the server answers that question properly
 * with a 409 on the name, and it is shown right here under the box. What the
 * inline card actually cost was the grid: a nine-field form pushing eleven
 * people down the page every time somebody fixed a typo, and, on an empty
 * list, a form as the first thing anybody ever saw.
 *
 * THE SERVER'S 409 IS SHOWN WHERE IT HAPPENED. A duplicate name is a real
 * answer — somebody is already on the list — and it belongs under the name box
 * rather than in a toast that has gone by the time the owner looks up.
 *
 * TAGS ARE COMMA-SEPARATED TEXT and not a chip editor. They are the owner's
 * own words, they are written once and read many times, and a box that turns
 * "investor, met at YC" into two tags is a thing anybody can predict.
 */
export function PersonDialog({
  open,
  person,
  saving,
  problem,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  /** The person being edited, or null for a new one. */
  person: WatchPerson | null;
  saving: boolean;
  problem: string | null;
  onOpenChange: (open: boolean) => void;
  onSave: (input: WatchInput) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[86dvh] overflow-y-auto sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>
            {person ? `Edit ${person.name}` : "Add a person of interest"}
          </DialogTitle>
          <DialogDescription>
            Only the name is required. Everything else is what the analyst has to
            go on, and the links are where it reads them in public.
          </DialogDescription>
        </DialogHeader>
        {/* KEYED ON WHO IS BEING EDITED so re-opening on somebody else starts
            from their fields rather than from the last person's. */}
        <PersonFields
          key={person?.id ?? "new"}
          person={person}
          saving={saving}
          problem={problem}
          onCancel={() => onOpenChange(false)}
          onSave={onSave}
        />
      </DialogContent>
    </Dialog>
  );
}

function PersonFields({
  person,
  saving,
  problem,
  onCancel,
  onSave,
}: {
  person: WatchPerson | null;
  saving: boolean;
  problem: string | null;
  onCancel: () => void;
  onSave: (input: WatchInput) => void;
}) {
  const [form, setForm] = useState(() => ({
    name: person?.name ?? "",
    role: said(person?.role),
    company: said(person?.company),
    email: said(person?.email),
    note: said(person?.note),
    tags: (person?.tags ?? []).join(", "),
    links: Object.fromEntries(
      LINK_SITES.map((s) => [s.key, said(person?.links?.[s.key])]),
    ) as Record<string, string>,
  }));

  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const named = form.name.trim().length > 0;

  const submit = () =>
    onSave({
      name: form.name.trim(),
      role: form.role.trim(),
      company: form.company.trim(),
      email: form.email.trim(),
      note: form.note,
      /* SPLIT, TRIMMED, AND THE BLANKS DROPPED. "a, b, " is two tags. */
      tags: form.tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean),
      links: Object.fromEntries(
        LINK_SITES.map((s) => [s.key, (form.links[s.key] ?? "").trim()]),
      ) as WatchLinks,
    });

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor="watch-name">
          <Input
            id="watch-name"
            autoFocus
            value={form.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Jane Doe"
          />
        </Field>
        <Field label="Role" optional htmlFor="watch-role">
          <Input id="watch-role" value={form.role} onChange={(e) => set({ role: e.target.value })} placeholder="Founder" />
        </Field>
        <Field label="Company" optional htmlFor="watch-company">
          <Input id="watch-company" value={form.company} onChange={(e) => set({ company: e.target.value })} placeholder="Acme" />
        </Field>
        <Field label="Email" optional htmlFor="watch-email">
          <Input id="watch-email" value={form.email} onChange={(e) => set({ email: e.target.value })} placeholder="jane@example.com" />
        </Field>
      </div>

      <Field label="Tags" optional htmlFor="watch-tags" hint="Your own words, separated by commas.">
        <Input
          id="watch-tags"
          value={form.tags}
          onChange={(e) => set({ tags: e.target.value })}
          placeholder="investor, met at the conference"
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        {LINK_SITES.map((site) => (
          /* WHERE IT WILL ACTUALLY GO, as they type. A handle box that
             silently becomes a URL should show the URL rather than making
             somebody save and click to find out. */
          <Field
            key={site.key}
            label={site.label}
            optional
            htmlFor={`watch-${site.key}`}
            hint={hrefFor(site.key, form.links[site.key]) && (
              <span className="block truncate">{hrefFor(site.key, form.links[site.key])}</span>
            )}
          >
            <Input
              id={`watch-${site.key}`}
              value={form.links[site.key] ?? ""}
              onChange={(e) => set({ links: { ...form.links, [site.key]: e.target.value } })}
              placeholder={site.hint}
            />
          </Field>
        ))}
      </div>

      <Field label="Note" optional htmlFor="watch-note" hint="Why they are on the list. It goes to the analyst with every dossier.">
        <Textarea
          id="watch-note"
          rows={3}
          value={form.note}
          onChange={(e) => set({ note: e.target.value })}
          placeholder="Met at the conference; considering a partnership."
        />
      </Field>

      {problem && <Problem>{problem}</Problem>}

      <DialogFooter>
        <Button variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button disabled={!named || saving} onClick={submit}>
          {saving ? "Saving…" : person ? "Save" : "Add"}
        </Button>
      </DialogFooter>
    </div>
  );
}
