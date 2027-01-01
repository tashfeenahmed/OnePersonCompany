/**
 * SOURCES AND HISTORY — the two panels the Autopilot page grew when the gate
 * landed.
 *
 * THEY ARE HERE RATHER THAN IN THE AUTOPILOT PAGE because they are this area's
 * data and this area's vocabulary; the Autopilot page imports them and adds the
 * switch. That keeps every sentence about refusals in one place.
 *
 * A REFUSAL IS DRAWN IN THE MUTED TONE AND NOT THE DESTRUCTIVE ONE, which is
 * the whole design of both panels. "Refused: 62% of this topic's words were
 * already used on 12 August" is the feature working — a duplicate video was
 * not made and nothing was spent — and colouring it red would turn a correctly
 * quiet week into what looks like an outage. Only a `failed` is red, and
 * neither of these panels has one, because a gate cannot fail: it can only
 * allow or refuse.
 */
import { when } from "@/lib/format";
import { useState } from "react";
import { Archive, ExternalLink, Loader2, RotateCcw, Search } from "lucide-react";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VentureSelect } from "@/components/VentureSelect";
import { VentureTag } from "@/areas/mailflow/parts";
import { useApi } from "@/hooks/useApi";
import { useStore } from "@/lib/store";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { socialfeedApi, type Candidate, type HistoryEntry, type SourcingDoc, type Verdict } from "./api";

const DASH = { nullText: "-" } as const;
const mins = (s: number | null) => (s === null ? null : `${Math.round(s / 60)} min`);

/* ------------------------------------------------------------- the sources */

export function Sources() {
  const { state } = useStore();
  const ventures = state.ventures;
  const [ventureId, setVentureId] = useState<string | null>(null);
  const slug = ventures.find((v) => v.id === ventureId)?.slug;
  const doc = useApi(() => socialfeedApi.sourcing({ venture: slug, limit: 120 }), [slug]);
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  async function search() {
    if (!slug) {
      setSaid("Choose a venture. Discovery searches for footage this business's audience would watch.");
      return;
    }
    setBusy(true);
    setSaid(null);
    try {
      const res = await socialfeedApi.discover(slug, topic);
      setSaid(
        res.error ??
          `${res.why}${res.enginesRefused.length ? `. Engines that refused: ${res.enginesRefused.map((e) => `${e.engine} (${e.reason})`).join(", ")}` : ""}`,
      );
      doc.reload();
    } catch (err) {
      setSaid(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const d = doc.data;
  return (
    <>
      <Panel className="grid gap-3">
        <PanelHeader
          title="Find source videos"
          info={<>
            <p>
              One or two searches on your own SearXNG node and a handful of yt-dlp metadata reads. Nothing is downloaded and no
              model is called, so this costs nothing.
            </p>
            {d && <SettingsLine doc={d} />}
          </>}
        />
        <div className="flex flex-wrap items-center gap-2">
          <VentureSelect ventures={ventures} value={ventureId} onChange={setVentureId} none="Every venture" />
          <Input
            value={topic}
            aria-label="What the footage should be about"
            onChange={(e) => setTopic(e.target.value)}
            placeholder="What should the footage be about? The problem, not the product."
            className="min-w-56 flex-1"
          />
          <Button variant="outline" disabled={busy} onClick={() => void search()}>
            {busy ? <Loader2 className="animate-spin" /> : <Search />}
            Find sources
          </Button>
        </div>
        {said && <p role="status" className="type-small">{plain(said)}</p>}
      </Panel>

      {doc.error && (
        <p role="alert" className="type-small bg-bad-bg text-bad-ink mt-3 rounded-lg px-3 py-2">
          The sourcing API did not answer. {plain(doc.error)}
        </p>
      )}

      {d && (
        <>
          <SectionHeading
            className="mt-7 mb-1.5"
            info={<p>
              Ranked by duration fit, recency where a date exists and how many engines carried the link: arithmetic, not a
              model. A duration marked <code>searxng</code> is the engine's own string and is sometimes wrong;{" "}
              <code>yt-dlp</code> is the file's real metadata and is only read for the top few.
            </p>}
          >
            {`${d.candidates.length} candidate${d.candidates.length === 1 ? "" : "s"} from the last search`}
          </SectionHeading>
          {d.candidates.length === 0 ? (
            <p className="type-body text-muted-foreground">
              No search has been run yet. A shorts job needs a source video, and this is where one is found.
            </p>
          ) : (
            <ul className="-mx-2.5">
              {d.candidates.map((c) => (
                <CandidateLine key={c.id} candidate={c} />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

function SettingsLine({ doc: d }: { doc: SourcingDoc }) {
  return (
    <p className="text-muted-foreground">
      Sources between {d.settings.minMinutes} and {d.settings.maxMinutes} minutes; the top {d.settings.probeTop} get
      their real duration read with yt-dlp.{" "}
      {d.settings.channels.length
        ? `Own channels named for: ${d.settings.channels.map((c) => c.venture).join(", ")}.`
        : "No venture names its own video channel, so every search is of the open web only."}
    </p>
  );
}

function CandidateLine({ candidate: c }: { candidate: Candidate }) {
  const refused = c.verdict === "refused";
  return (
    <li>
      <a
        href={c.url}
        target="_blank"
        rel="noreferrer"
        className="hover:bg-control/60 focus-visible:ring-ring flex items-start gap-3 rounded-xl px-2.5 py-2 outline-none focus-visible:ring-2"
      >
        <span className={cn("type-small w-6 shrink-0 text-right tabular-nums", refused && "text-muted-foreground")} title="Rank">{c.rank ?? "-"}</span>
        <span className="min-w-0 flex-1">
          <span className={cn("type-body flex items-center gap-1.5", refused && "text-muted-foreground")}>
            <span className="truncate">{c.title ?? c.url}</span>
            <ExternalLink className="text-muted-foreground size-3 shrink-0" strokeWidth={1.8} aria-hidden />
          </span>
          <span className="type-meta text-muted-foreground block">
            {[
              c.author,
              `${mins(c.durationS) ?? "length unknown"}${c.durationFrom ? ` (${c.durationFrom})` : ""}`,
              c.engine,
              /* A REFUSAL IS MUTED AND NEVER RED: see the header. */
              refused && `refused: ${plain(c.reason ?? "")}`,
            ].filter(Boolean).join(", ")}
          </span>
        </span>
        {refused
          ? <Badge variant="muted">Refused</Badge>
          : <span className="type-small text-ok-ink shrink-0 tabular-nums" title="Score">{c.score !== null ? c.score.toFixed(2) : "-"}</span>}
      </a>
    </li>
  );
}

/* ------------------------------------------------------------- the history */

export function History() {
  const { state } = useStore();
  const ventures = state.ventures;
  const [ventureId, setVentureId] = useState<string | null>(null);
  const slug = ventures.find((v) => v.id === ventureId)?.slug;
  const doc = useApi(() => socialfeedApi.sourcing({ venture: slug, limit: 120 }), [slug]);
  const [said, setSaid] = useState<string | null>(null);
  /* THE ROW THE NEXT CLICK WILL ARCHIVE. One click arms, the second acts —
     because this changes what the gate will let through, and a single click
     beside a sentence explaining the consequence is not a decision. */
  const [arming, setArming] = useState<number | null>(null);

  async function archive(id: number) {
    setSaid(null);
    setArming(null);
    try {
      const res = await socialfeedApi.forget(id);
      setSaid(res.already ? "That entry was already archived." : res.note);
      doc.reload();
    } catch (err) {
      setSaid(err instanceof Error ? err.message : String(err));
    }
  }

  async function restore(id: number) {
    setSaid(null);
    try {
      const res = await socialfeedApi.restore(id);
      setSaid(res.note);
      doc.reload();
    } catch (err) {
      setSaid(err instanceof Error ? err.message : String(err));
    }
  }

  const d = doc.data;
  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2">
        <VentureSelect ventures={ventures} value={ventureId} onChange={setVentureId} none="Every venture" />
        {said && <p role="status" className="type-small min-w-0 flex-1">{plain(said)}</p>}
      </div>

      {doc.error && (
        <p role="alert" className="type-small bg-bad-bg text-bad-ink mb-3 rounded-lg px-3 py-2">
          The sourcing API did not answer. {plain(doc.error)}
        </p>
      )}

      {d && (
        <>
          <SectionHeading
            className="mb-1.5"
            info={<p>
              A topic is put to a model against everything made in the last {d.settings.noveltyDays} days and refused only
              if it judges it the same piece of work. A source video is refused forever, for the venture that used it.
            </p>}
          >
            Every verdict the gate has given
          </SectionHeading>
          {d.verdicts.length === 0 ? (
            <p className="type-body text-muted-foreground">
              The gate has never been asked. It runs when the autopilot derives a topic, before anything is generated.
            </p>
          ) : (
            <ul className="grid gap-3 py-1">
              {d.verdicts.map((v) => (
                <VerdictLine key={v.id} verdict={v} />
              ))}
            </ul>
          )}

          <SectionHeading
            className="mt-9 mb-1.5"
            info={<p>
              Archiving an entry is how the gate is overruled: the topic it was blocking is allowed again. The row is
              not deleted. It stays here, greyed, and Restore puts it back.
            </p>}
          >
            What has already been made
          </SectionHeading>
          {d.history.length === 0 ? (
            <p className="type-body text-muted-foreground">
              Nothing yet. A row is written the moment work is queued, not when it finishes, because a run that failed
              still used up its topic.
            </p>
          ) : (
            <ul className="-mx-2.5">
              {d.history.map((h) => (
                <HistoryLine
                  key={h.id}
                  entry={h}
                  armed={arming === h.id}
                  onArm={() => setArming(h.id)}
                  onArchive={() => void archive(h.id)}
                  onRestore={() => void restore(h.id)}
                />
              ))}
            </ul>
          )}

          <SectionHeading className="mt-9 mb-1.5">Finished work handed over</SectionHeading>
          <p className="type-small text-muted-foreground mb-2">
            Finished work is announced on {d.settings.deliverTo === "off" ? "nothing; the delivery message is switched off" : d.settings.deliverTo}.
          </p>
          <ul className="grid gap-2.5">
            {d.deliveries.map((x) => (
              <li key={x.ref} className="type-small flex flex-wrap items-center gap-x-3 gap-y-1">
                <Badge variant={x.sent ? "ok" : "warn"}>{x.sent ? `Sent on ${x.channel}` : "Not sent"}</Badge>
                <span>{x.ref}</span>
                {!x.sent && <span className="text-muted-foreground">{plain(x.reason ?? "no reason recorded")}</span>}
                {x.publishItem && <span className="text-ok-ink">draft {x.publishItem}</span>}
                <span className="type-meta text-muted-foreground tabular-nums">{when(x.at, DASH)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function VerdictLine({ verdict: v }: { verdict: Verdict }) {
  const refused = v.verdict === "refuse";
  return (
    <li>
      <p className="type-body break-words">{v.value}</p>
      <p className="type-meta text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Badge variant={refused ? "muted" : "ok"}>{refused ? "Refused" : "Allowed"}</Badge>
        <span>{v.kind}</span>
        <span className="tabular-nums">{when(v.ts, DASH)}</span>
        {v.reason && <span className="basis-full">{plain(v.reason)}</span>}
      </p>
    </li>
  );
}

function HistoryLine({
  entry: h,
  armed,
  onArm,
  onArchive,
  onRestore,
}: {
  entry: HistoryEntry;
  armed: boolean;
  onArm: () => void;
  onArchive: () => void;
  onRestore: () => void;
}) {
  const archived = h.archivedAt !== null;
  return (
    <li className="group hover:bg-control/60 flex items-center gap-3 rounded-xl px-2.5 py-2">
      <div className="min-w-0 flex-1">
        {/* An archived row stays in the list and reads as set aside rather than
            as gone, which is the whole point of archiving instead of deleting. */}
        <p className={cn("type-body break-words", archived && "text-muted-foreground line-through")}>{h.topic}</p>
        <p className="type-meta text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span>{h.format}</span>
          {h.ventureName && <VentureTag ventureId={h.ventureId} name={h.ventureName} />}
          {h.sourceUrl && (
            <a href={h.sourceUrl} target="_blank" rel="noreferrer" className="hover:text-foreground underline underline-offset-2">source</a>
          )}
          <span className="tabular-nums">{when(h.createdAt, DASH)}</span>
        </p>
      </div>
      {archived ? (
        <Button variant="ghost" size="sm" onClick={onRestore} title="Count this again, so its topic is refused as a repeat">
          <RotateCcw /> Restore
        </Button>
      ) : armed ? (
        <Button variant="destructive" size="sm" onClick={onArchive} title="Archive it. The row stays and the gate stops counting it">
          <Archive /> Archive it?
        </Button>
      ) : (
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onArm}
          aria-label={`Archive ${h.topic}`}
          title="Archive this, so the topic it blocks is allowed again"
          className="text-muted-foreground transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:hover)]:opacity-0"
        >
          <Archive />
        </Button>
      )}
    </li>
  );
}
