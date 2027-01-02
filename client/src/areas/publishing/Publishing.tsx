/**
 * PUBLISHING — the page where something the Studio made becomes a post, or
 * does not.
 *
 * SIX VIEWS AND ONE ADDRESS EACH, via `?tab=`. Five are cuts of one list — the
 * queue on its way out — and the URL is the selection, so a queue somebody is
 * looking at can be sent to somebody else. The venture picker sits beside
 * them, because every one of the six is per venture and moving between views
 * must not lose it.
 *
 * THE SIXTH VIEW IS THE RETURN LEG. `?tab=published` is the timeline read back
 * from Meta, which used to be a page of its own; it is here because the
 * question it answers — what did the thing I approved actually do — is asked
 * about the queue, and asking it should not mean leaving the queue. It is the
 * one view that shows the platform's account of things rather than this box's.
 *
 * THE APPROVE BUTTON IS THE POINT OF THE WHOLE SCREEN. Everything else here is
 * arranged to make the moment before pressing it informative: the caption as
 * it will be sent, the picture as it will be sent, the account it is going to,
 * and — the part that does not exist anywhere else — the list of things that
 * would stop it, computed by the server on every read. An item with problems
 * has no approve button at all; it has the sentences instead.
 *
 * NOTHING ON THIS PAGE PUBLISHES BY ACCIDENT. Approve authorises; Schedule
 * dates; Publish now sends, and is the only red button. Rehearse runs the
 * whole pipeline against a mock and posts nothing, which is what somebody
 * should press first.
 */
import { Panel, PanelHeader } from "@/components/Panel";
import { InfoHint } from "@/components/InfoHint";
import { Segmented } from "@/components/Segmented";
import { TabBody, ViewSwitch } from "@/components/studio/TabBody";
import { FilterChips, VentureTag } from "@/areas/mailflow/parts";
import { bytes, when } from "@/lib/format";
import { plain } from "@/lib/plain";
import { pastTime } from "./scheduleTime";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Image as ImageIcon,
  Loader2,
  Megaphone,
  Pencil,
  RefreshCw,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { sentence } from "@/components/studio/sentence";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SelectField, SelectOption } from "@/components/ui/select-field";
import { VentureSelect } from "@/components/VentureSelect";
import { SocialPlatformIcon, SocialPlatformLabel } from "@/components/SocialPlatform";
import { useApi } from "@/hooks/useApi";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { PublishedTimeline } from "@/areas/socialfeed/PublishedTimeline";
import {
  publishingApi,
  type Asset,
  type Campaign,
  type Destination,
  type PublishItem,
  type PublishResult,
  type Readiness,
} from "./api";

const TABS = [
  { key: "queue", label: "Queue" },
  { key: "calendar", label: "Calendar" },
  { key: "destinations", label: "Destinations" },
  { key: "campaigns", label: "Campaigns" },
  { key: "assets", label: "Assets" },
  { key: "published", label: "Published" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const STATUS_TONE: Record<string, "muted" | "ok" | "warn" | "destructive"> = {
  draft: "muted",
  approved: "ok",
  scheduled: "ok",
  publishing: "warn",
  published: "ok",
  failed: "destructive",
  cancelled: "muted",
};

const STATUSES = ["draft", "approved", "scheduled", "published", "failed", "cancelled"] as const;
type StatusFilter = "all" | (typeof STATUSES)[number];

const NONE = { nullText: "-" } as const;

/** Something that went wrong, in the server's words. */
function Refusal({ children }: { children: string }) {
  return <p role="alert" className="type-small bg-bad-bg text-bad-ink rounded-lg px-3 py-2">{plain(children)}</p>;
}

export function Publishing() {
  const { state } = useStore();
  const ventures = state.ventures;
  const [params, setParams] = useSearchParams();
  const tab = TABS.find(t => t.key === params.get("tab"))?.key ?? "queue";

  /* THE VENTURE IS IN THE URL TOO, and for the tab's reason: a queue somebody
     is looking at is a queue they will want to send to somebody, and half an
     address is not an address. `?venture=` is a SLUG rather than an id,
     because a slug survives being read out loud. Absent, the workspace's own
     default, which is the venture the composer starts a chat against. */
  const chosenSlug = params.get("venture");
  const venture =
    ventures.find((v) => v.slug === chosenSlug) ??
    (chosenSlug === "all"
      ? null
      : (ventures.find((v) => v.id === state.workspace.defaultVentureId) ?? ventures[0] ?? null));

  const ready = useApi(() => publishingApi.readiness(), []);

  /* THE ONLY VIEW WITH A FIGURE ON IT, and it is one the page already paid
     for: the readiness call counts every status, so `published` costs nothing
     extra here. Absent until that call answers — a view that reads "Published 0"
     while the number is still unknown would be stating a fact it does not
     have. */
  const tabs = useMemo(
    () =>
      TABS.map((t) =>
        t.key === "published"
          ? {
              key: t.key,
              label: <>{t.label}{ready.data && <span className="text-muted-foreground type-meta ml-1.5 tabular-nums">{ready.data.counts.published}</span>}</>,
              title: "What actually went out, read back from the platform.",
            }
          : t,
      ),
    [ready.data],
  );

  function go(next: TabKey) {
    const p = new URLSearchParams(params);
    p.set("tab", next);
    setParams(p, { replace: true });
  }

  function pick(id: string | null) {
    const p = new URLSearchParams(params);
    p.set("venture", id ? (ventures.find((v) => v.id === id)?.slug ?? id) : "all");
    setParams(p, { replace: true });
  }

  return (
    <TabBody>
      <div className="flex flex-wrap items-center gap-2">
        <ViewSwitch label="Publishing view" options={tabs} value={tab} onChange={go} />
        <VentureSelect ventures={ventures} value={venture?.id ?? null} onChange={pick} none="Every venture" className="sm:ml-auto" />
      </div>

      {ready.data && <ReadinessLine ready={ready.data} />}

      {ready.error && (
        <div className="mt-4"><Refusal>{`The publishing API did not answer. ${ready.error}`}</Refusal></div>
      )}

      <div className="mt-5">
        {tab === "queue" && <QueueTab ventureId={venture?.id ?? null} onChanged={ready.reload} />}
        {tab === "calendar" && <CalendarTab ventureId={venture?.id ?? null} />}
        {tab === "destinations" && (
          <DestinationsTab ventureId={venture?.id ?? null} onChanged={ready.reload} />
        )}
        {tab === "campaigns" && <CampaignsTab ventureId={venture?.id ?? null} />}
        {tab === "assets" && <AssetsTab ventureId={venture?.id ?? null} />}
        {/* THE VENTURE COMES FROM THE PAGE, not from a picker of its own: the
            timeline is filtered by whatever the row above already says, and
            "every venture" when the URL says `all`. */}
        {tab === "published" && <PublishedTimeline ventureId={venture?.id ?? null} />}
      </div>
    </TabBody>
  );
}

/* ---------------------------------------------------------------- facts */

/** Every venture's numbers in one line; the rules that hold a post back are
 *  behind the "i". */
function ReadinessLine({ ready }: { ready: Readiness }) {
  return (
    <p className="type-small text-muted-foreground mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
      <span><b className="text-foreground font-medium">{ready.destinations.canPublish} of {ready.destinations.total}</b> destinations can publish</span>
      <span>{ready.counts.draft} draft, {ready.counts.approved} approved, {ready.counts.scheduled} scheduled</span>
      <span>{ready.counts.published} published</span>
      <span className="inline-flex items-center gap-2">
      {ready.counts.failed > 0 && <span className="text-bad-ink font-medium">{ready.counts.failed} failed</span>}
      <InfoHint label="Time zone, public pictures and blackout hours">
        <p>These figures cover every venture.</p>
        <p>Timezone: {ready.settings.timezone}</p>
        <p>{plain(ready.publicMedia.note)}</p>
        {ready.settings.blackout.length > 0 && (
          <p>Blackout: {ready.settings.blackout.join(", ")}. A due post inside one is held, not skipped.</p>
        )}
      </InfoHint>
      </span>
    </p>
  );
}

/* ----------------------------------------------------------------- queue */

function QueueTab({ ventureId, onChanged }: { ventureId: string | null; onChanged: () => void }) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const doc = useApi(
    () => publishingApi.items({ venture: ventureId, status: status === "all" ? null : status }),
    [ventureId, status],
  );
  const dests = useApi(() => publishingApi.destinations(ventureId), [ventureId]);

  const items = doc.data?.items ?? [];
  const counts = doc.data?.counts;

  return (
    <div>
      <FilterChips
        label="Show posts that are"
        value={status}
        onChange={setStatus}
        className="mb-3"
        chips={[
          { key: "all" as StatusFilter, label: "All" },
          ...STATUSES.map((s) => ({ key: s as StatusFilter, label: sentence(s), count: counts?.[s], urgent: s === "failed" })),
        ]}
      />

      {doc.loading && !doc.data && <p role="status" className="type-body text-muted-foreground">Loading…</p>}
      {doc.error && <Refusal>{doc.error}</Refusal>}
      {!doc.loading && !doc.error && items.length === 0 && (
        <p className="type-body text-muted-foreground max-w-xl">
          Nothing in the queue. A Studio post gets here with “Send to publishing”, the Autopilot
          files what it makes, and a campaign files every variant it writes.
        </p>
      )}

      <div className="grid gap-3">
        {items.map((item) => (
          <ItemCard
            key={item.id}
            item={item}
            destinations={dests.data?.destinations ?? []}
            onChanged={() => {
              doc.reload();
              onChanged();
            }}
          />
        ))}
      </div>
    </div>
  );
}

function ItemCard({
  item,
  destinations,
  onChanged,
}: {
  item: PublishItem;
  destinations: Destination[];
  onChanged: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [result, setResult] = useState<PublishResult | null>(null);
  const [at, setAt] = useState(() => {
    if (!item.scheduledFor) return "";
    const date = new Date(item.scheduledFor);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  });
  const [editing, setEditing] = useState(false);
  const [caption, setCaption] = useState(item.caption ?? "");
  const [destinationId, setDestinationId] = useState(item.destinationId ?? "");
  /* TWO CLICKS FOR EITHER BUTTON THAT REACHES AN AUDIENCE. Publishing cannot
     be undone from here — deleting the post afterwards is a different act on a
     different site — and one stray click was, in this area's own history, all
     it took. Retry is armed for a sharper reason: an item can now be `failed`
     because the outcome was UNKNOWN, and retrying one of those is how a silent
     success becomes two posts. One flag for both, so arming one disarms the
     other rather than leaving a primed button behind. */
  const [armed, setArmed] = useState<"publish" | "retry" | null>(null);

  async function act(name: string, fn: () => Promise<{ note?: string | null } | unknown>) {
    setBusy(name);
    setRefused(null);
    setSaid(null);
    try {
      const res = (await fn()) as { note?: string | null } | null;
      if (res && typeof res === "object" && typeof res.note === "string") setSaid(res.note);
      onChanged();
      return true;
    } catch (err) {
      setRefused(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(null);
      setArmed(null);
    }
  }

  const canApprove =
    item.problems.length === 0 &&
    (item.status === "draft" || item.status === "failed" || item.status === "cancelled") &&
    !item.externalId;

  const size = [item.media.mime, item.media.bytes ? `${bytes(item.media.bytes)}${item.media.kind === "carousel" ? " in all" : ""}` : ""].filter(Boolean).join(", ");
  const gone = item.media.kind !== "none" && !item.media.onDisk;
  const editable = item.status !== "published" && item.status !== "publishing" && !item.externalId;

  return (
    <Panel as="article" data-publishing-item={item.id} className="grid gap-4">
      <header className="type-small flex min-h-7 items-start gap-x-3">
        <div className="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <Badge variant={STATUS_TONE[item.status] ?? "muted"}>{sentence(item.status)}</Badge>
        <span className="inline-flex min-w-0 items-center gap-2">
          {item.destination && <SocialPlatformIcon platform={item.destination.kind} />}
          {item.destination
            ? <><span className="font-medium">{item.destination.handle ?? item.destination.id}</span><span className="text-muted-foreground max-sm:hidden">{item.destination.label}</span></>
            : <span className="text-muted-foreground">No destination</span>}
        </span>
        <VentureTag ventureId={item.ventureId} name={item.venture?.name ?? item.ventureId} />
        {item.scheduledFor && <span className="tabular-nums">{when(item.scheduledFor, NONE)}</span>}
        </div>
        <span className="flex min-h-7 shrink-0 items-center gap-1">
          {item.attempts > 0 && <span className="type-meta text-muted-foreground">{item.attempts} attempt{item.attempts === 1 ? "" : "s"}</span>}
          <InfoHint label="Details of this post" align="end">
            <p>{item.id}</p>
            {item.destination && <p>{item.destination.label}, {item.destination.handle ?? item.destination.id}</p>}
            <p>
              {item.media.kind === "none"
                ? "No media"
                : item.media.kind === "carousel"
                  ? `Carousel of ${item.media.count} images, posted as one`
                  : sentence(item.media.kind)}
              {size ? `, ${size}` : ""}
            </p>
            {item.caption && <p>{item.caption.length} characters</p>}
          </InfoHint>
        </span>
      </header>

      {/* A CAROUSEL IS DRAWN AS WHAT IT IS: every slide, in order, swiped
          sideways — so what is approved is visibly all of them, not slide one. */}
      {item.media.kind === "carousel" && item.media.images.length > 0 && (
        <div className="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label={`${item.media.images.length} slides, in order`}>
          {item.media.images.map((img) => (
            <figure key={img.n} className="relative shrink-0 snap-start">
              {img.onDisk
                ? <img src={img.url} alt={`Slide ${img.n}`} loading="lazy" className="h-40 w-auto rounded-xl object-contain" />
                : <span className="bg-control type-meta text-muted-foreground grid h-40 w-32 place-items-center rounded-xl">slide {img.n} missing</span>}
              <figcaption className="bg-overlay type-meta absolute top-1.5 left-1.5 rounded-sm px-1.5 tabular-nums">{img.n}/{item.media.images.length}</figcaption>
            </figure>
          ))}
        </div>
      )}

      <div className="flex gap-4 max-sm:flex-col">
        {item.media.kind === "image" && item.media.onDisk && (
          <img src={item.media.url ?? ""} alt="" loading="lazy" className="bg-control size-28 shrink-0 rounded-xl object-cover" />
        )}
        {item.media.kind === "video" && item.media.onDisk && item.media.url && (
          <video src={item.media.url} controls preload="metadata" className="max-h-56 w-36 shrink-0 rounded-xl bg-black" />
        )}
        <div className="grid min-w-0 flex-1 content-start gap-2">
          <p className="type-body max-w-[76ch] break-words whitespace-pre-wrap">
            {item.caption ?? <span className="text-muted-foreground">No caption</span>}
          </p>
          {gone && (
            <p className="type-small text-warn-ink">
              {item.media.kind === "carousel" ? "A slide is no longer on disk." : "The file is no longer on disk."}
            </p>
          )}
          {item.problems.length > 0 && (
            <ul className="grid gap-1">
              {item.problems.map((p, i) => (
                <li key={i} className="type-small text-warn-ink flex items-start gap-1.5">
                  <AlertTriangle className="mt-[3px] size-3.5 shrink-0" strokeWidth={1.8} aria-hidden />
                  <span>{plain(p.message)}</span>
                </li>
              ))}
            </ul>
          )}
          {item.error && <p className="type-small text-bad-ink">{plain(item.error)}</p>}
          {item.note && <p className="type-small text-muted-foreground">{plain(item.note)}</p>}
          {item.permalink && (
            <a href={item.permalink} target="_blank" rel="noreferrer" className="type-small break-all underline underline-offset-2">
              {item.permalink}
            </a>
          )}
        </div>
      </div>

      {editing && <fieldset disabled={busy !== null} className="grid gap-3">
        <Textarea aria-label="Publishing caption" value={caption} onChange={e => setCaption(e.target.value)} rows={5} />
        <SelectField aria-label="Publishing destination" value={destinationId} onValueChange={setDestinationId} className="max-w-full justify-self-start">
          <SelectOption value="">Choose a destination</SelectOption>
          {destinations.filter(d => d.ventureId === item.ventureId && (d.enabled || d.id === item.destinationId)).map(d =>
            <SelectOption key={d.id} value={d.id} disabled={!d.enabled || (item.media.kind === "carousel" && d.limits?.carousel === null)}>{d.label}, {d.handle ?? d.id}{!d.enabled ? " (disabled)" : item.media.kind === "carousel" && d.limits?.carousel === null ? " (no carousels)" : ""}</SelectOption>)}
        </SelectField>
        {(item.status === "approved" || item.status === "scheduled") && <p className="type-small text-muted-foreground">Saving changes returns this to a draft and removes its schedule. Review and approve it again when ready.</p>}
        <div className="flex gap-1.5">
          <Button size="sm" onClick={() => void act("edit", () => publishingApi.patchItem(item.id, { caption, destinationId: destinationId || null })).then(ok => { if (ok) setEditing(false); })}>Save changes</Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel editing</Button>
        </div>
      </fieldset>}

      {!editing && !item.destination && destinations.length > 0 && item.status !== "published" && item.status !== "publishing" && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="type-small text-muted-foreground mr-1">Send to</span>
          {destinations
            .filter((d) => d.enabled && d.ventureId === item.ventureId)
            .map((d) => {
              /* A destination this app cannot post a carousel to is shown and
                 refused here, with the reason on hover — not offered and then
                 refused at the approve button. */
              const noCarousel = item.media.kind === "carousel" && d.limits !== null && d.limits.carousel === null;
              return (
                <Button
                  key={d.id}
                  size="sm"
                  variant="outline"
                  disabled={busy !== null || noCarousel}
                  title={noCarousel ? plain(d.limits?.carouselNote ?? "No carousels here.") : d.label}
                  onClick={() => void act("dest", () => publishingApi.patchItem(item.id, { destinationId: d.id }))}
                >
                  <SocialPlatformIcon platform={d.kind} />
                  {d.handle ?? d.label}{noCarousel ? ", no carousels" : ""}
                </Button>
              );
            })}
        </div>
      )}

      <fieldset disabled={busy !== null || item.status === "publishing"} className={cn("flex flex-wrap items-center gap-1.5 empty:hidden", editing && "hidden")}>
        {canApprove && (
          <Button size="sm" onClick={() => void act("approve", () => publishingApi.approve(item.id))}>
            {busy === "approve" ? <Loader2 className="animate-spin" /> : <Check />}
            Approve
          </Button>
        )}
        {(item.status === "approved" || item.status === "scheduled") && (
          <>
            <Input
              type="datetime-local"
              aria-label="Publish at (your local time)"
              title={`Your local time (${Intl.DateTimeFormat().resolvedOptions().timeZone})`}
              value={at}
              onChange={(e) => setAt(e.target.value)}
              className="h-8 w-[200px] md:text-[13px]"
            />
            {/* A time in the past is not a schedule: the server publishes
                anything whose time has passed on its next tick, so pressing
                "Schedule" with a stale picker value would post to a live
                audience immediately. The server refuses this too; the button
                says why before the click, not after. */}
            <Button
              size="sm"
              variant="outline"
              disabled={!at || pastTime(at)}
              title={pastTime(at) ? "That time has already passed. Pick a future time, or use Publish now." : undefined}
              onClick={() =>
                void act("schedule", () =>
                  publishingApi.schedule(item.id, new Date(at).toISOString()),
                )
              }
            >
              <CalendarDays />
              Schedule
            </Button>
          </>
        )}
        {item.status === "scheduled" && (
          <Button size="sm" variant="ghost" onClick={() => void act("unschedule", () => publishingApi.unschedule(item.id))}>
            Unschedule
          </Button>
        )}
        {(item.status === "approved" || item.status === "scheduled") && (
          <Button
            size="sm"
            variant={armed === "publish" ? "destructive" : "outline"}
            className="h-auto min-h-8 whitespace-normal"
            onBlur={() => setArmed(null)}
            onClick={() => {
              if (armed !== "publish") {
                setArmed("publish");
                return;
              }
              void act("publish", async () => {
                const r = await publishingApi.publish(item.id);
                setResult(r.result);
                return null;
              });
            }}
          >
            {busy === "publish" ? <Loader2 className="animate-spin" /> : <Send />}
            {armed === "publish"
              ? `Send it to ${item.destination?.handle ?? "that account"}. This cannot be undone`
              : "Publish now"}
          </Button>
        )}
        {item.status === "failed" && !item.externalId && (
          <Button
            size="sm"
            variant={armed === "retry" ? "destructive" : "outline"}
            className="h-auto min-h-8 whitespace-normal"
            onBlur={() => setArmed(null)}
            onClick={() => {
              if (armed !== "retry") {
                setArmed("retry");
                return;
              }
              void act("retry", () => publishingApi.retry(item.id));
            }}
          >
            {armed === "retry"
              ? "Send it again. Check the account first if the outcome was unknown"
              : "Retry"}
          </Button>
        )}
        {item.status !== "published" && (
          <Button
            size="sm"
            variant="outline"
            title="Runs every step against a stand-in and posts nothing"
            onClick={() =>
              void act("dry", async () => {
                const r = await publishingApi.rehearse(item.id);
                setResult(r.result);
              })
            }
          >
            {busy === "dry" ? <Loader2 className="animate-spin" /> : <RefreshCw />}
            Rehearse
          </Button>
        )}
        {editable && (
          <Button size="sm" variant="ghost" onClick={() => { setCaption(item.caption ?? ""); setDestinationId(item.destinationId ?? ""); setEditing(true); }}>
            <Pencil /> Edit caption and destination
          </Button>
        )}
        {item.status !== "published" && item.status !== "cancelled" && (
          <Button size="sm" variant="ghost" className="text-muted-foreground sm:ml-auto" onClick={() => void act("cancel", () => publishingApi.cancel(item.id))}>
            Cancel
          </Button>
        )}
      </fieldset>

      {refused && <Refusal>{refused}</Refusal>}
      {said && <p role="status" className="type-small text-warn-ink">{plain(said)}</p>}

      {result && (
        <div role="status" className="grid gap-1">
          <p className="type-small font-medium">
            {result.dry ? "Rehearsal" : result.ok ? "Published" : "Refused"} in {result.ms} ms
            {result.error ? `. ${plain(result.error)}` : ""}
          </p>
          {result.note && <p className="type-small text-muted-foreground">{plain(result.note)}</p>}
          {result.calls.length > 0 && (
            <ul className="grid gap-0.5">
              {result.calls.map((call, i) => (
                <li key={i} className="type-meta text-muted-foreground font-mono break-all">
                  {call.method} {call.url} {call.body ?? ""}{" "}
                  {call.status !== null ? `→ ${call.status}` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Panel>
  );
}

/* -------------------------------------------------------------- calendar */

function CalendarTab({ ventureId }: { ventureId: string | null }) {
  const [days, setDays] = useState(14);
  const doc = useApi(() => publishingApi.calendar({ venture: ventureId, days }), [ventureId, days]);
  const [ticking, setTicking] = useState(false);
  const [tickResult, setTickResult] = useState<string | null>(null);

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Segmented label="How many days" value={days} onChange={setDays} options={[7, 14, 31].map((d) => ({ key: d, label: `${d} days` }))} />
        <Button
          size="sm"
          variant="outline"
          title="Publishes anything whose time has come, now instead of at the next minute"
          onClick={() => {
            setTicking(true);
            publishingApi
              .tick()
              .then((r) => setTickResult(r.why))
              .catch((e: unknown) => setTickResult(e instanceof Error ? e.message : String(e)))
              .finally(() => {
                setTicking(false);
                doc.reload();
              });
          }}
        >
          {ticking ? <Loader2 className="animate-spin" /> : null}
          Run a tick now
        </Button>
        {doc.data && (
          <span className="type-small text-muted-foreground">
            Days are local to {doc.data.timezone}.
          </span>
        )}
      </div>
      {tickResult && <p role="status" className="type-small text-muted-foreground mb-3">{plain(tickResult)}</p>}
      {doc.error && <Refusal>{doc.error}</Refusal>}
      <ul className="-mx-2.5">
        {(doc.data?.calendar ?? []).map((day) => (
          <li key={day.day} className={cn("grid gap-x-4 gap-y-1 rounded-xl px-2.5 py-2 sm:grid-cols-[112px_minmax(0,1fr)]", day.items.length === 0 && "max-sm:grid-cols-[112px_minmax(0,1fr)]")}>
            <span title={day.day} className={cn("type-small tabular-nums", day.items.length ? "font-medium" : "text-muted-foreground")}>{dayLabel(day.day)}</span>
            {day.items.length === 0 ? (
              <span className="type-small text-muted-foreground">-</span>
            ) : (
              <ul className="grid min-w-0 gap-2">
                {day.items.map((i) => (
                  <li key={i.id} className="type-small flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <Badge variant={STATUS_TONE[i.status] ?? "muted"}>{sentence(i.status)}</Badge>
                    <span className="tabular-nums">{when(i.scheduledFor ?? i.publishedAt, NONE)}</span>
                    <span>{i.destination?.handle ?? "no destination"}</span>
                    <span className="text-muted-foreground min-w-0 flex-1 basis-48 truncate">{i.caption ?? ""}</span>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {doc.data && doc.data.outside > 0 && (
        <p className="type-small text-muted-foreground mt-3">
          {doc.data.outside} more scheduled or published outside this window.
        </p>
      )}
    </div>
  );
}

/** "2027-01-03" as the day it is. The server has already put it in the
 *  workspace's own time zone, so it is read as a plain date. */
const dayLabel = (day: string) => {
  const d = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? day : d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};

/* ---------------------------------------------------------- destinations */

function DestinationsTab({
  ventureId,
  onChanged,
}: {
  ventureId: string | null;
  onChanged: () => void;
}) {
  const doc = useApi(() => publishingApi.destinations(ventureId), [ventureId]);
  const [probing, setProbing] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button
          size="sm"
          variant="outline"
          disabled={!ventureId || probing}
          onClick={() => {
            if (!ventureId) return;
            setProbing(true);
            setNote(null);
            publishingApi
              .probe(ventureId)
              .then((r) => setNote(r.note))
              .catch((e: unknown) => setNote(e instanceof Error ? e.message : String(e)))
              .finally(() => {
                setProbing(false);
                doc.reload();
                onChanged();
              });
          }}
        >
          {probing ? <Loader2 className="animate-spin" /> : <RefreshCw />}
          Probe this venture's destinations
        </Button>
        <span className="type-small text-muted-foreground min-w-48 flex-1">
          {ventureId
            ? "Asks every connected social credential what it can reach, and records what each account can actually post."
            : "Choose a venture. A destination belongs to a business."}
        </span>
      </div>
      {note && <p role="status" className="type-small mb-3">{plain(note)}</p>}
      {doc.error && <Refusal>{doc.error}</Refusal>}
      {(doc.data?.destinations ?? []).length === 0 && !doc.loading && (
        <p className="type-body text-muted-foreground max-w-xl">
          No destinations yet. Probing discovers the Facebook Pages, Instagram business accounts,
          LinkedIn pages and TikTok accounts the connected credentials reach.
        </p>
      )}
      <div className="grid gap-3 lg:grid-cols-2">
        {(doc.data?.destinations ?? []).map((d) => (
          <DestinationCard key={d.id} destination={d} onChanged={() => { doc.reload(); onChanged(); }} />
        ))}
      </div>
    </div>
  );
}

function DestinationCard({
  destination: d,
  onChanged,
}: {
  destination: Destination;
  onChanged: () => void;
}) {
  const caps = [
    ["caption", d.capabilities.text],
    ["photo", d.capabilities.photo],
    ["video", d.capabilities.video],
  ] as const;
  return (
    <Panel className="grid content-start gap-3">
      <div className="flex items-start gap-3">
        <SocialPlatformIcon platform={d.kind} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <h3 className="type-card flex items-center gap-1">
            <span className="truncate">{d.handle ?? d.externalId}</span>
            <InfoHint label={`About ${d.handle ?? d.label}`}>
              <p>{plain(d.capabilities.note)}</p>
              <p className="text-muted-foreground">Connected as {d.account}</p>
            </InfoHint>
          </h3>
          <p className="type-meta text-muted-foreground">{d.label}, {d.account}</p>
        </div>
        <label className="type-small text-muted-foreground flex shrink-0 items-center gap-2">
          {d.enabled ? "Enabled" : "Disabled"}
          <Switch
            checked={d.enabled}
            aria-label={`Post to ${d.handle ?? d.label}`}
            onCheckedChange={(enabled) => void publishingApi.setDestination(d.id, { enabled }).then(onChanged)}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {caps.map(([name, can]) => (
          <Badge key={name} variant={can ? "ok" : "muted"} title={can ? `Can post a ${name}` : `Cannot post a ${name}`}>
            {can ? <Check aria-label="can post" /> : <X aria-label="cannot post" />} {sentence(name)}
          </Badge>
        ))}
        <span className="type-meta text-muted-foreground ml-1">
          probed {when(d.probe.at, { nullText: "never" })}
        </span>
      </div>
      {d.capabilities.missing.length > 0 && (
        <ul className="grid gap-1">
          {d.capabilities.missing.map((m, i) => (
            <li key={i} className="type-small text-warn-ink">Missing: {plain(m)}</li>
          ))}
        </ul>
      )}
      {d.probe.error && <p className="type-small text-bad-ink">{plain(d.probe.error)}</p>}
    </Panel>
  );
}

/* ------------------------------------------------------------- campaigns */

function CampaignsTab({ ventureId }: { ventureId: string | null }) {
  const doc = useApi(() => publishingApi.campaigns(ventureId), [ventureId]);
  const suggestions = useApi(
    () => (ventureId ? publishingApi.campaignSuggestions(ventureId) : Promise.resolve(null)),
    [ventureId],
  );
  const [goal, setGoal] = useState("");
  const [channels, setChannels] = useState<string[]>([]);
  const [concepts, setConcepts] = useState(3);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const available = suggestions.data?.channels ?? [];
  const planned = concepts * Math.max(1, channels.length);

  return (
    <div className="grid gap-3">
      <Panel className="grid gap-4">
        <PanelHeader
          title="New campaign"
          className="-mb-2"
          info={<p>It is queued as a run. Every variant arrives as a draft; nothing is approved.</p>}
        />
        <label className="type-small text-muted-foreground grid gap-1.5">
          What the campaign is for
          <Textarea
            value={goal}
            onChange={(e) => setGoal(e.target.value)}
            rows={2}
            placeholder="Get the first ten beta users for the planning tool."
            className="text-foreground"
          />
        </label>
        <div className="grid gap-x-3 gap-y-1.5 sm:grid-cols-[88px_minmax(0,1fr)]">
          <span className="type-small text-muted-foreground flex min-h-8 items-center">Channels</span>
          <div className="grid gap-1.5">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Channels">
              {(available.length ? available.map((c) => c.channel) : ["page", "ig", "linkedin", "tiktok"]).map(
                (c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={channels.includes(c)}
                    onClick={() =>
                      setChannels((prev) => (prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]))
                    }
                    className={cn(
                      "type-small focus-visible:ring-ring flex h-8 items-center gap-1.5 rounded-lg px-2.5 outline-none focus-visible:ring-2",
                      channels.includes(c) ? "bg-foreground text-background font-medium" : "bg-control hover:bg-control-hover",
                    )}
                  >
                    <SocialPlatformLabel platform={c} className="[&_svg]:size-3.5" />
                  </button>
                ),
              )}
            </div>
            {suggestions.data && (
              <p className="type-meta text-muted-foreground">{plain(suggestions.data.note)}</p>
            )}
          </div>
        </div>
        <div className="grid gap-x-3 gap-y-1.5 sm:grid-cols-[88px_minmax(0,1fr)]">
          <span className="type-small text-muted-foreground flex min-h-8 items-center">Concepts</span>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Segmented label="Concepts" value={concepts} onChange={setConcepts} options={[1, 2, 3, 4, 5].map((n) => ({ key: n, label: n }))} />
            <span className="type-small text-muted-foreground min-w-48 flex-1">
              {planned} variant{planned === 1 ? "" : "s"}: that many model calls and that many image renders.
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Button
            disabled={!ventureId || !goal.trim() || channels.length === 0 || busy}
            onClick={() => {
              if (!ventureId) return;
              setBusy(true);
              setNote(null);
              publishingApi
                .startCampaign({ ventureId, goal: goal.trim(), channels, concepts })
                .then((r) => {
                  setNote(r.note);
                  setGoal("");
                })
                .catch((e: unknown) => setNote(e instanceof Error ? e.message : String(e)))
                .finally(() => {
                  setBusy(false);
                  doc.reload();
                });
            }}
          >
            {busy ? <Loader2 className="animate-spin" /> : <Megaphone />}
            Plan a campaign
          </Button>
          {!ventureId && <span className="type-small text-muted-foreground">Choose a venture first.</span>}
        </div>
        {note && <p role="status" className="type-small">{plain(note)}</p>}
      </Panel>

      {(doc.data?.campaigns ?? []).map((c) => (
        <CampaignCard key={c.id} campaign={c} onChanged={doc.reload} />
      ))}
      {!doc.loading && (doc.data?.campaigns ?? []).length === 0 && (
        <p className="type-body text-muted-foreground mt-2">No campaigns yet.</p>
      )}
    </div>
  );
}

const CAMPAIGN_TONE: Record<string, "ok" | "warn" | "destructive" | "muted"> = { done: "ok", failed: "destructive", running: "warn" };

function CampaignCard({ campaign: c, onChanged }: { campaign: Campaign; onChanged: () => void }) {
  return (
    <Panel as="article" className="grid gap-4">
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="type-card">{c.goal}</h3>
          <p className="type-meta text-muted-foreground mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge variant={CAMPAIGN_TONE[c.status] ?? "muted"}>{sentence(c.status)}</Badge>
            <span>
              {c.progress.produced} of {c.progress.planned || "-"} made
              {c.progress.failed ? `, ${c.progress.failed} failed` : ""}
            </span>
            {c.channels.map((ch) => <SocialPlatformLabel key={ch} platform={ch} className="gap-1.5 [&_svg]:size-3.5" />)}
            <span className="tabular-nums">{when(c.createdAt, NONE)}</span>
          </p>
        </div>
        {/* Deleting a PLAN, not the work: the drafts it made are kept and
            simply stop pointing at it. */}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Forget this campaign"
          title="Forget the plan. The drafts it made are kept."
          onClick={() => {
            if (confirm("Forget this campaign plan? The drafts it made are kept.")) void publishingApi.removeCampaign(c.id).then(onChanged);
          }}
          className="text-muted-foreground hover:bg-bad-bg hover:text-bad-ink"
        >
          <Trash2 />
        </Button>
      </header>
      {c.stalled && (
        <p className="type-small text-warn-ink">
          The run stopped ({c.runStatus ?? "gone"}). Plan another to finish it.
        </p>
      )}
      {c.error && <p className="type-small text-bad-ink">{plain(c.error)}</p>}
      {c.concepts.map((con) => (
        <div key={con.id}>
          <h4 className="type-small font-medium">{con.theme}</h4>
          {con.description && (
            <p className="type-small text-muted-foreground max-w-[76ch]">{con.description}</p>
          )}
          <ul className="mt-1.5 grid gap-1">
            {con.variants.map((v) => (
              <li key={v.id} className="type-small flex flex-wrap gap-x-3">
                <SocialPlatformLabel platform={v.channel} className="w-24 shrink-0 gap-1.5 [&_svg]:size-3.5" />
                {v.error ? (
                  <span className="text-bad-ink">{plain(v.error)}</span>
                ) : v.itemId ? (
                  <span className="text-ok-ink">queued as {v.itemId}</span>
                ) : (
                  <span className="text-muted-foreground">a Studio draft, no destination</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Panel>
  );
}

/* ---------------------------------------------------------------- assets */

function AssetsTab({ ventureId }: { ventureId: string | null }) {
  const doc = useApi(() => publishingApi.assets({ venture: ventureId }), [ventureId]);
  const [kind, setKind] = useState("reference");
  const [url, setUrl] = useState("");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const support = doc.data?.imageModel;
  const assets = doc.data?.assets ?? [];
  const cap = useMemo(() => Math.round((doc.data?.uploadCap ?? 0) / 1024 / 1024), [doc.data]);

  async function add(fn: () => Promise<unknown>) {
    if (!ventureId) return;
    setBusy(true);
    setRefused(null);
    try {
      await fn();
      setUrl("");
      setPrompt("");
      doc.reload();
    } catch (err) {
      setRefused(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <Panel className="grid gap-4">
        <PanelHeader
          title="Add a picture"
          className="-mb-2"
          meta={support ? <span className="max-sm:hidden">{support.model}</span> : undefined}
          info={<>
            <p>A logo, a reference picture or a screenshot is stored once and reused.</p>
            {support && <p>Image model: {support.model}. {plain(support.note)}</p>}
          </>}
        />
        <ViewSwitch
          label="What kind of picture"
          value={kind}
          onChange={setKind}
          options={(doc.data?.kinds ?? ["logo", "reference", "screenshot", "other"]).map((k) => ({ key: k, label: sentence(k) }))}
        />
        <Input
          value={prompt}
          aria-label="An instruction that travels with it"
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="An instruction that travels with it: “keep the palette cold”, not a description."
        />
        <div className="grid items-center gap-x-5 gap-y-3 sm:grid-cols-2">
          <label className="type-meta text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              aria-label="Upload a picture"
              disabled={!ventureId || busy}
              className="file:bg-control file:text-foreground hover:file:bg-control-hover focus-visible:ring-ring max-w-full rounded-lg outline-none file:mr-3 file:h-8 file:cursor-pointer file:rounded-lg file:border-0 file:px-3 file:text-[13px] file:font-medium focus-visible:ring-2 disabled:opacity-50"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file || !ventureId) return;
                void add(() => publishingApi.uploadAsset({ ventureId, kind, file, prompt }));
                e.target.value = "";
              }}
            />
            up to {cap} MB
          </label>
          <div className="flex items-center gap-2">
            <Input
              value={url}
              aria-label="Image address"
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Or paste an image URL"
              className="min-w-0 flex-1"
            />
            <Button
              variant="outline"
              disabled={!ventureId || !url.trim() || busy}
              onClick={() => void add(() => publishingApi.importAsset({ ventureId: ventureId!, kind, url: url.trim(), prompt }))}
            >
              {busy ? <Loader2 className="animate-spin" /> : <ImageIcon />}
              Import
            </Button>
          </div>
        </div>
        {refused && <Refusal>{refused}</Refusal>}
        {!ventureId && (
          <p className="type-small text-muted-foreground">Choose a venture. An asset belongs to one.</p>
        )}
      </Panel>

      <div className="mt-3 grid gap-x-4 gap-y-5 sm:grid-cols-2">
        {assets.map((a) => (
          <AssetCard key={a.id} asset={a} onChanged={doc.reload} />
        ))}
      </div>
      {!doc.loading && assets.length === 0 && (
        <p className="type-body text-muted-foreground">
          No assets yet. A logo, a reference picture or a screenshot is stored once and reused.
        </p>
      )}
    </div>
  );
}

function AssetCard({ asset: a, onChanged }: { asset: Asset; onChanged: () => void }) {
  return (
    <div className="flex gap-3">
      {a.onDisk ? (
        <img src={a.url} alt="" loading="lazy" className="bg-control size-20 shrink-0 rounded-xl object-cover" />
      ) : (
        <div className="bg-control type-meta text-muted-foreground flex size-20 shrink-0 items-center justify-center rounded-xl">
          missing
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="type-card truncate">{a.name ?? a.id}</p>
        <p className="type-meta text-muted-foreground">
          {[a.kind, a.source, a.width && a.height ? `${a.width}×${a.height}` : "size not measured", bytes(a.bytes), `used ${a.usedCount}×`].join(", ")}
        </p>
        {a.prompt && <p className="type-small mt-1">{a.prompt}</p>}
      </div>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${a.name ?? "asset"}`}
        title="Delete asset"
        onClick={() => {
          if (confirm(`Delete ${a.name ? `“${a.name}”` : "this asset"}? The file goes with it.`)) void publishingApi.removeAsset(a.id).then(onChanged);
        }}
        className="text-muted-foreground hover:bg-bad-bg hover:text-bad-ink"
      >
        <Trash2 />
      </Button>
    </div>
  );
}
