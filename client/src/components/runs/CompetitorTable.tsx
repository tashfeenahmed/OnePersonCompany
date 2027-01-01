import { useState } from "react";
import { CircleCheck, CircleDashed, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { DataCell, DataRow, DataTable } from "@/components/DataPage";
import { Disclosure } from "@/components/Disclosure";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { useApi } from "@/hooks/useApi";
import { ago, day } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import {
  isStale,
  recentChange,
  verifiedLabel,
  type ChangeLike,
} from "@/lib/competitors";
import {
  runsApi,
  type CompetitorFocus,
  type CompetitorProfile,
} from "@/lib/api/runs";
import type { Venture } from "@/lib/store";

/**
 * THE RIVALS, AS THE SWEEPS HAVE THEM SO FAR — AND WHAT MOVED.
 *
 * THIS TABLE IS THE POINT OF THE COMPETITORS APP, and the reports above it are
 * the working. Every other kind of run writes a document and stops; this one
 * ACCUMULATES — the second sweep verifies and deepens what the first found
 * rather than starting again, so what is worth looking at is the standing list
 * of who exists, not the transcript of the afternoon it was assembled.
 *
 * THE REGISTER IS CUMULATIVE AND THE BADGES ARE NOT. Who is in this market is
 * everything every sweep has ever verified: it has no window, and cutting it to
 * a fortnight would report three rivals for a market with eleven. What CHANGED
 * is news, and news expires — see `recentChange` for the window and why a badge
 * that never clears is a badge nobody reads. The full history stays one click
 * away under each row rather than being thrown out.
 *
 * `verified N days ago` IS THE COLUMN THAT MATTERS AND IT IS NOT A TIMESTAMP OF
 * THE LAST RUN. A sweep that does not mention a company leaves that company's
 * date alone: silence is not verification, and a table that stamped every row
 * with the date of the last sweep would claim eight confirmations for one. Past
 * six weeks it is drawn as a warning, because a rival several sweeps in a row
 * failed to find is a finding rather than a stale cell.
 *
 * THE COUNT IS DONE ON THE SERVER. `verifiedAgo` arrives already computed, so a
 * browser with a skewed clock or one that has just crossed midnight cannot
 * disagree with the box that recorded the date about how old a row is.
 *
 * THE TWO LISTS ABOVE THE TABLE ARE THE OTHER HALF OF THE MEMORY. "Last time"
 * is what the previous sweep said to look at, with what became of each item;
 * "Next time" is what this one is leaving behind. They are what make a sweep a
 * SERIES rather than a set of unrelated afternoons, and they are drawn above
 * the register because they are the part that changed since the owner last
 * looked — the register is mostly the same table it was yesterday.
 *
 * POSITIONING AND PRICING ARE EDITABLE IN PLACE; the name is not. The name is
 * the primary key the row is stored under, so renaming it here would not
 * correct a profile, it would fork one. What the owner can do is fix the two
 * fields a model is most likely to get slightly wrong, and delete a row that is
 * not a competitor at all.
 *
 * WHAT AN EDIT MEANS AFTERWARDS. A row the owner typed over keeps its date; the
 * next sweep may overwrite the text again, because the sweep is the thing that
 * knows what is true today. That is a real limitation and the alternative — an
 * owner-edited row the run may not touch — is a table that quietly stops being
 * updated, which is worse for the one thing it is for.
 */
export function CompetitorTable({
  venture,
  refreshKey,
}: {
  venture: Venture | null;
  /** The id of the run that just settled, or "" — see `RunApp`'s `extras`.
   *  It changes exactly once per finished sweep, which is when this table has
   *  something new to read, and never on the ticks while one is writing. */
  refreshKey: string;
}) {
  const doc = useApi(
    () =>
      venture ? runsApi.competitors(venture.id) : Promise.resolve(null),
    [venture?.id ?? null, refreshKey],
  );
  const [busy, setBusy] = useState<string | null>(null);

  if (!venture)
    return (
      <p className="type-body text-muted-foreground">Pick a venture to see the rivals found for it.</p>
    );

  const profiles = doc.data?.profiles ?? [];
  const open = doc.data?.focus.open ?? [];
  const resolved = doc.data?.focus.resolved ?? [];

  /*
    BOTH WRITES SPLICE RATHER THAN REPLACE. The patch answers with the one
    profile as it now is and the delete answers with an acknowledgement, not
    with the document — so the alternative to splicing is a second GET after
    every keystroke that commits. `runs`, `lastRun` and `focus` are untouched by
    either of these (an owner's edit is not a sweep, and forgetting a rival does
    not unrun one), so nothing else on the document goes stale.
  */
  async function patch(
    name: string,
    field: "positioning" | "pricing",
    value: string,
  ) {
    if (!venture) return;
    setBusy(name + field);
    try {
      const saved = await runsApi.editCompetitor(venture.id, name, {
        [field]: value.trim() || null,
      });
      doc.setData((d) =>
        d
          ? {
              ...d,
              profiles: d.profiles.map((p) =>
                p.name === name ? saved : p,
              ),
            }
          : d,
      );
    } finally {
      setBusy(null);
    }
  }

  async function remove(profile: CompetitorProfile) {
    if (!venture) return;
    if (!confirm(`Forget ${profile.name}? The next sweep may find it again.`))
      return;
    setBusy(profile.name);
    try {
      await runsApi.removeCompetitor(venture.id, profile.name);
      doc.setData((d) =>
        d
          ? { ...d, profiles: d.profiles.filter((p) => p.name !== profile.name) }
          : d,
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-5 pt-2">
      {(resolved.length > 0 || open.length > 0) && (
        <div className="grid items-start gap-3 md:grid-cols-2">
          {/* LAST TIME first, because it is the answer to a question the owner
              already had. A list of new questions reads as work; a list of
              answered ones reads as progress, and the sweep earned it. */}
          {resolved.length > 0 && (
            <FocusList
              title="Last time"
              hint="What the sweep before asked to look at, and what this one found."
              items={resolved}
              resolved
            />
          )}
          {open.length > 0 && (
            <FocusList
              title="Next time"
              /* SAYS WHY AN ITEM CAN APPEAR IN BOTH PANELS. Anything the last
                 sweep raised and this one did not settle is still open, so it
                 is in both — marked "not got to" in one and waiting in the
                 other. Without the clause that reads as the same list
                 printed twice. */
              hint="Still open, including anything from last time this sweep did not settle. The next sweep gets all of it."
              items={open}
            />
          )}
        </div>
      )}

      <section>
        <SectionHeading
          className="mb-1.5"
          info={<><p>The list grows with each sweep. A sweep checks the rivals it already knows and adds new ones.</p><p>Press a positioning or a price to correct it. The next sweep can write over your text.</p></>}
          meta={doc.loading && !doc.data ? "Loading…" : doc.error ? undefined
            : profiles.length === 0 ? "Nothing found yet"
            : `${profiles.length} ${profiles.length === 1 ? "rival" : "rivals"} from ${doc.data?.runs ?? 0} ${(doc.data?.runs ?? 0) === 1 ? "sweep" : "sweeps"}${doc.data?.lastRun ? `, last ${ago(doc.data.lastRun)}` : ""}`}
        >
          Who else is in this market
        </SectionHeading>
        {profiles.length === 0 ? (
          <p className="type-body text-muted-foreground max-w-[76ch]">
            {doc.error
              ? <>The profiles could not be read. <span className="text-bad-ink">{doc.error}</span></>
              : `No rivals have been recorded for ${venture.name}. A sweep builds this list and the next one adds to it.`}
          </p>
        ) : (
          <Panel as="div" className="p-2! sm:p-2!">
            <DataTable
              label="Rivals"
              columns={[
                { label: "Name", className: "md:w-[25%]" },
                { label: "Positioning" },
                { label: "Pricing", className: "md:w-[22%]" },
                { label: "Verified", right: true },
                { label: "Actions", hidden: true },
              ]}
            >
              {profiles.map((p) => (
                <Row
                  key={p.name}
                  profile={p}
                  busy={busy}
                  onPatch={patch}
                  onRemove={remove}
                />
              ))}
            </DataTable>
          </Panel>
        )}
      </section>
    </div>
  );
}

/** One rival. Its strong and weak points sit under the positioning, which is
 *  the column with the width for a sentence. */
function Row({
  profile: p,
  busy,
  onPatch,
  onRemove,
}: {
  profile: CompetitorProfile;
  busy: string | null;
  onPatch: (name: string, field: "positioning" | "pricing", value: string) => void;
  onRemove: (p: CompetitorProfile) => void;
}) {
  const recent = recentChange(p.changes);
  const stale = isStale(p.verifiedAgo);

  return (
    <DataRow className={cn("relative max-md:px-2", busy === p.name && "opacity-50")}>
      <DataCell className="max-md:w-full max-md:pr-9 md:py-2">
        <div className="font-medium">
          {p.url ? (
            <a href={p.url} target="_blank" rel="noreferrer" className="hover:underline">{p.name}</a>
          ) : (
            p.name
          )}
        </div>
        {p.domain && <div className="type-small text-muted-foreground break-all">{p.domain}</div>}
        {/* THE NOTE IS THE BADGE. It names what moved — "price moved, $14 →
            $19" — and it is written by the server at merge time, because it
            compares against a value this side never sees. The field name is
            the fallback for a change recorded before the notes existed. */}
        {recent && (
          <Badge variant="warn" title={`${recent.field}, ${ago(recent.at)}`} className="mt-1 h-auto max-w-full py-0.5 whitespace-normal">
            <span className="inline-block first-letter:uppercase">{plain(recent.note || `${recent.field} changed`)}</span>
          </Badge>
        )}
      </DataCell>
      <DataCell className="max-md:w-full md:py-2">
        <Cell
          label={`Positioning of ${p.name}`}
          value={p.positioning}
          busy={busy === p.name + "positioning"}
          onSave={(v) => onPatch(p.name, "positioning", v)}
        />
        {p.strengths.length > 0 && <p className="type-small text-muted-foreground mt-1"><span className="text-foreground">Strong:</span> {plain(p.strengths.join("; "))}</p>}
        {p.weaknesses.length > 0 && <p className="type-small text-muted-foreground mt-0.5"><span className="text-foreground">Weak:</span> {plain(p.weaknesses.join("; "))}</p>}
        {/* THE HISTORY IS ONE CLICK AWAY RATHER THAN GONE. The badge shows the
            newest movement while it is still news; everything the register has
            ever recorded about this rival is here, oldest first, which is the
            shape a story reads in. */}
        {p.changes.length > 0 && (
          <Disclosure className="mt-1" bodyClassName="pt-1" summary={`${p.changes.length} ${p.changes.length === 1 ? "change" : "changes"}`}>
            <ul className="type-small text-muted-foreground space-y-0.5">
              {p.changes.map((c: ChangeLike, i: number) => (
                <li key={`${c.at}-${i}`}>
                  <span className="text-foreground tabular-nums">{day(c.at, { year: true })}</span>{" "}
                  {plain(c.note || `${c.field} changed`)}
                </li>
              ))}
            </ul>
          </Disclosure>
        )}
      </DataCell>
      <DataCell className="max-md:w-full md:py-2">
        <Cell
          label={`Pricing of ${p.name}`}
          value={p.pricing}
          busy={busy === p.name + "pricing"}
          onSave={(v) => onPatch(p.name, "pricing", v)}
        />
      </DataCell>
      <DataCell right className="max-md:w-full md:py-2 md:whitespace-nowrap">
        <span
          className={cn("type-small", stale ? "text-warn-ink" : "text-foreground")}
          title={
            stale
              ? "No sweep has confirmed this one in over six weeks. Read what it says as what was true then, not as what is true now."
              : verifiedLabel(p.verifiedAgo)
          }
        >
          <span className="md:hidden">Verified </span>{ago(p.lastVerified)}{stale && <span className="sr-only">, not confirmed in over six weeks</span>}
        </span>
        <span className="type-small text-muted-foreground max-md:ml-2 md:block">first seen {ago(p.firstSeen)}</span>
      </DataCell>
      <DataCell className="max-md:absolute max-md:top-2 max-md:right-1 md:w-8 md:py-1.5">
        <Button size="icon-sm" variant="ghost" onClick={() => onRemove(p)} aria-label={`Forget ${p.name}`} title={`Forget ${p.name}`} className="text-muted-foreground hover:text-bad-ink">
          <Trash2 className="size-3.5" strokeWidth={1.6} />
        </Button>
      </DataCell>
    </DataRow>
  );
}

/**
 * One of the two focus lists.
 *
 * THE TICK AND THE DASHED CIRCLE MEAN DIFFERENT THINGS AND BOTH ARE ANSWERS.
 * A ticked item was settled — the note says what was found, INCLUDING "we
 * looked and could not establish it", which is a finding and is why the item is
 * closed rather than asked again for the next three sweeps. A dashed one is a
 * question nothing has reached yet, and it stays open on purpose: the same rule
 * the verified dates follow, because silence is not an answer.
 */
function FocusList({
  title,
  hint,
  items,
  resolved,
}: {
  title: string;
  hint: string;
  items: CompetitorFocus[];
  resolved?: boolean;
}) {
  return (
    <Panel>
      <PanelHeader title={title} info={<p>{hint}</p>} />
      <ul className="mt-2 space-y-2.5">
        {items.map((f) => {
          const Mark = resolved && f.done ? CircleCheck : CircleDashed;
          return (
            <li key={f.id} className="flex gap-2.5">
              <Mark aria-hidden className={cn("mt-[3px] size-3.5 shrink-0", resolved && f.done ? "text-ok-ink" : "text-muted-foreground")} strokeWidth={1.8} />
              <div className="min-w-0">
                <p className="type-body">{plain(f.title)}</p>
                {(f.note ?? f.detail) && <p className="type-small text-muted-foreground mt-0.5">{plain((f.note ?? f.detail)!)}</p>}
                {resolved && !f.done && <p className="type-small text-muted-foreground mt-0.5">Not got to. It stays open.</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/**
 * One editable cell: text until it is clicked, a field until it is left.
 *
 * NO SAVE BUTTON, because a table of two editable columns and eight rows would
 * grow sixteen of them. Escape abandons the edit and blur or Enter commits it,
 * which is the contract a spreadsheet already taught everybody. An unchanged
 * value does not write — a stray click should not stamp a row.
 */
function Cell({
  label,
  value,
  busy,
  onSave,
}: {
  label: string;
  value: string | null;
  busy: boolean;
  onSave: (v: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");

  if (!editing)
    return (
      <button
        type="button"
        onClick={() => {
          setDraft(value ?? "");
          setEditing(true);
        }}
        disabled={busy}
        title="Press to correct it"
        className={cn(
          "hover:bg-control-hover focus-visible:ring-ring -mx-1.5 -my-0.5 w-[calc(100%+0.75rem)] rounded-md px-1.5 py-0.5 text-left transition-colors duration-150 outline-none focus-visible:ring-2",
          !value && "text-muted-foreground",
        )}
      >
        {value || "Not recorded"}
      </button>
    );

  return (
    <Textarea
      autoFocus
      aria-label={label}
      value={draft}
      rows={2}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
      onBlur={() => {
        setEditing(false);
        if (draft !== (value ?? "")) onSave(draft);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
        if (e.key === "Escape") {
          setDraft(value ?? "");
          setEditing(false);
        }
      }}
      className="min-h-0"
    />
  );
}
