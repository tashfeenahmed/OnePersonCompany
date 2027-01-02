import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ChevronRight, ImageOff, Loader2, Plus, RefreshCw, X } from "lucide-react";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader } from "@/components/Panel";
import { TabBody, ViewSwitch } from "@/components/studio/TabBody";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { StagePill, VentureMark } from "@/components/VentureChrome";
import { VentureSelect } from "@/components/VentureSelect";
import { useApi } from "@/hooks/useApi";
import { api, type VentureBrand } from "@/lib/api";
import { publishingApi, type Asset } from "@/areas/publishing/api";
import { referencesApi, type GuidePatch, type ReferencesRow, type StyleGuide } from "@/lib/api/references";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { ago } from "@/lib/format";
import { plain } from "@/lib/plain";

/**
 * REFERENCES — the two views Workdash's Studio kept for what a generator is
 * handed before it draws: the pictures, and the brand.
 *
 * "Reference photos" is ONE LIBRARY across every venture, the way Workdash
 * had it: tick the venture, drop pictures in — the picker, a URL, or Ctrl+V
 * anywhere on the page — and write each picture's instruction on its own card
 * afterwards, because uploading ten pictures and captioning ten pictures are
 * different jobs. A card's prompt is forwarded verbatim to the image model
 * whenever the picture is used; a picture can change hands by choosing
 * another venture on its card.
 *
 * "Logos & branding" is one card per venture, and every card is the same
 * card: the logo strip with the active mark, four colours, the look and feel
 * the model gets verbatim, the audience and the language, with what was read
 * off the site under a fold. A colour shows the MEASUREMENT until the owner
 * types over it; the tag beside it says which is in force, and clearing the
 * field hands it back to the measurement. That is the whole model: nothing
 * here is merged into the venture record, which the next site read would
 * overwrite — see the references area's migrations for why.
 *
 * ONE ASSET BELONGS TO ONE VENTURE here, where Workdash let a photo belong
 * to several pages. The library underneath is the publishing area's, and it
 * files a picture under one business; a photo that fits two is uploaded
 * twice. The picker on a card is therefore a move, not a set of ticks.
 */

const TABS = [
  { key: "photos", label: "Reference photos" },
  { key: "brands", label: "Logos and branding" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const IMAGE = /^image\/(png|jpe?g|webp)$/i;

function readFile(file: File): Promise<File | null> {
  return Promise.resolve(IMAGE.test(file.type) ? file : null);
}

export function References() {
  const { tab: raw } = useParams();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const tab: Tab = raw === "brands" ? "brands" : "photos";
  /* THE VIEWS MOVE WITHIN WHATEVER ADDRESS THIS PAGE WAS REACHED AT. It is
     drawn inside the Studio (/social/studio/references), and a hard-coded
     /references here would bounce out through that address's redirect and back
     on every click — losing the header for a frame. The base is this path with the `:tab` segment taken off, which is exact
     because the tab is the only segment the route adds. */
  const base = raw ? pathname.slice(0, -(raw.length + 1)) : pathname;
  const { state } = useStore();
  const ventures = state.ventures;

  return (
    <TabBody>
      <ViewSwitch label="References view" options={TABS} value={tab} onChange={(v) => navigate(v === "brands" ? `${base}/brands` : base)} className="mb-4" />

      {ventures.length === 0 ? (
        <p className="type-body text-muted-foreground">
          There are no ventures yet. A reference belongs to one, and a brand is one. Add a venture first.
        </p>
      ) : tab === "photos" ? (
        <RefLibrary ventures={ventures} />
      ) : (
        <Brands ventures={ventures} />
      )}
    </TabBody>
  );
}

/* ------------------------------------------------------------ photos */

type Venture = ReturnType<typeof useStore>["state"]["ventures"][number];

function RefLibrary({ ventures }: { ventures: Venture[] }) {
  const lib = useApi(() => publishingApi.assets({}), []);
  const [ventureId, setVentureId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [urlText, setUrlText] = useState("");

  /* The photos: everything but the logos, which live on the other tab. */
  const refs = useMemo(() => (lib.data?.assets ?? []).filter((a) => a.kind !== "logo"), [lib.data]);
  const reload = lib.reload;

  /*
    Many at once, one request each, in order. Sequential because each is
    megabytes into the same process and ten at once would fight for the same
    socket for no gain. A failure part-way keeps what already landed and names
    what did not: the alternative is discarding six good uploads because the
    seventh was a HEIC.
  */
  async function onFiles(list: FileList | File[] | null) {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    if (!ventureId) { setError("Pick the venture these are for first."); return; }
    setError(null);
    const failed: string[] = [];
    for (const [i, file] of files.entries()) {
      setBusy(`${i + 1} of ${files.length}`);
      const ok = await readFile(file);
      if (!ok) { failed.push(`${file.name} (png, jpeg or webp only)`); continue; }
      try {
        await publishingApi.uploadAsset({ ventureId, kind: "reference", file, name: file.name });
      } catch (err) {
        failed.push(`${file.name} (${err instanceof Error ? err.message : String(err)})`);
      }
      reload();
    }
    setBusy(null);
    if (failed.length) setError(`Could not add: ${failed.join(", ")}`);
  }

  /** A pasted URL: the server fetches it once and keeps the bytes, so the
   *  reference outlives whatever site it came from. */
  async function importUrl(url: string) {
    if (!ventureId) { setError("Pick the venture this is for first."); return; }
    setError(null);
    setBusy("fetching the URL");
    try {
      await publishingApi.importAsset({ ventureId, kind: "reference", url });
      setUrlText("");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  /*
    Ctrl+V anywhere on the tab. An image on the clipboard uploads it; a URL on
    the clipboard fetches it — unless you are typing in a field, because
    pasting a sentence into a prompt box must stay pasting a sentence.
  */
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (busy !== null) return;
      const files = Array.from(e.clipboardData?.items ?? [])
        .filter((it) => it.kind === "file" && IMAGE.test(it.type))
        .map((it) => it.getAsFile())
        .filter((f): f is File => f !== null);
      if (files.length) { e.preventDefault(); void onFiles(files); return; }
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      const text = e.clipboardData?.getData("text")?.trim() ?? "";
      if (/^https?:\/\/\S+$/i.test(text)) { e.preventDefault(); void importUrl(text); }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ventureId, busy]);

  return (
    <div>
      <Panel className="grid gap-3"
        onDragOver={e => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
        onDrop={e => { if (!e.dataTransfer.files.length) return; e.preventDefault(); if (busy === null) void onFiles(e.dataTransfer.files); }}
      >
        <PanelHeader
          title="Add reference pictures"
          info={<>
            <p>The look you want, plus a prompt that travels with it. The image model sees the picture where it can take one, and is told about it in words where it cannot.</p>
            <p>You can also paste an image or an image link anywhere on this page with Ctrl+V.</p>
          </>}
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
          <VentureSelect ventures={ventures} value={ventureId} onChange={setVentureId} none="Choose a venture" />
          <input
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp"
            aria-label="Upload reference pictures"
            disabled={busy !== null}
            onChange={(e) => { void onFiles(e.target.files); e.target.value = ""; }}
            className="type-meta text-muted-foreground file:bg-control file:text-foreground hover:file:bg-control-hover focus-visible:ring-ring min-w-0 max-w-full rounded-lg outline-none file:mr-3 file:h-8 file:cursor-pointer file:rounded-lg file:border-0 file:px-3 file:text-[13px] file:font-medium focus-visible:ring-2 disabled:opacity-50"
          />
          <div className="flex min-w-0 flex-1 basis-64 gap-2">
            <Input
              value={urlText}
              aria-label="Image address"
              onChange={(e) => setUrlText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && urlText.trim()) void importUrl(urlText.trim()); }}
              placeholder="Or paste an image URL"
              spellCheck={false}
              disabled={busy !== null}
              className="min-w-0 flex-1"
            />
            <Button variant="outline" disabled={busy !== null || !urlText.trim()} onClick={() => void importUrl(urlText.trim())}>
              Fetch
            </Button>
          </div>
        </div>
        <p role="status" className="type-small text-muted-foreground">
          {busy
            ? busy.startsWith("fetching") ? "Fetching the URL…" : `Uploading ${busy}…`
            : "Choose the venture first, then drop pictures here, pick them, or paste a link. Png, jpeg or webp."}
        </p>
        {error && <p role="alert" className="type-small text-bad-ink">{plain(error)}</p>}
      </Panel>

      {lib.error && <p role="alert" className="type-small text-bad-ink mt-4">{plain(lib.error)}</p>}
      {!lib.loading && refs.length === 0 && (
        <p className="type-body text-muted-foreground mt-5">No reference pictures yet.</p>
      )}
      {refs.length > 0 && (
        <div className="mt-6 grid gap-x-4 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {refs.map((r) => (
            <RefCard key={r.id} refItem={r} ventures={ventures} onChanged={reload} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * One reference, editable in place. The instruction is written HERE rather
 * than at upload, and saves on blur so there is no button to forget — with a
 * "saved" that shows briefly, so a silent write is still visible.
 */
function RefCard({ refItem, ventures, onChanged }: { refItem: Asset; ventures: Venture[]; onChanged: () => void }) {
  const [prompt, setPrompt] = useState(refItem.prompt ?? "");
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function patch(p: { prompt?: string; ventureId?: string }) {
    setProblem(null);
    try {
      await publishingApi.patchAsset(refItem.id, p);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      onChanged();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="grid content-start gap-2">
      {/* The whole picture, at its own shape. A reference is chosen for its
          look, and a crop shows you a different look than the model will get. */}
      {refItem.onDisk ? (
        <img src={refItem.url} alt={refItem.name ?? ""} loading="lazy" className="bg-control w-full rounded-2xl" />
      ) : (
        <div className="bg-control type-meta text-muted-foreground flex h-32 items-center justify-center gap-1.5 rounded-2xl">
          <ImageOff className="size-4" strokeWidth={1.6} aria-hidden /> file gone
        </div>
      )}
      <Textarea
        value={prompt}
        rows={3}
        aria-label={`Prompt that travels with ${refItem.name ?? "this picture"}`}
        placeholder="Prompt, passed to the image model whenever this is used. “Focus on the hands, keep the palette cold, wide crop with lots of air.”"
        onChange={(e) => setPrompt(e.target.value)}
        onBlur={() => prompt !== (refItem.prompt ?? "") && void patch({ prompt })}
        className="md:text-[13px]"
      />
      {/* Which venture this belongs to, and a way to move it. A select
          rather than nineteen chips on every card. */}
      <div className="flex items-center gap-2">
        <SelectField aria-label="Reference venture"
          value={refItem.ventureId}
          onValueChange={(value) => { if (value !== refItem.ventureId) void patch({ ventureId: value }); }}
          size="sm"
          className="min-w-0"
        >
          {ventures.map((v) => <SelectOption key={v.id} value={v.id}>{v.name}</SelectOption>)}
        </SelectField>
        <span role="status" className="type-meta text-muted-foreground min-w-0 flex-1 truncate">{saved ? "saved" : `used ${refItem.usedCount} time${refItem.usedCount === 1 ? "" : "s"}`}</span>
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => {
          if (confirm(`Remove ${refItem.name ? `“${refItem.name}”` : "this picture"}? The file goes with it.`)) void publishingApi.removeAsset(refItem.id).then(onChanged).catch(err => setProblem(err instanceof Error ? err.message : String(err)));
        }}>
          Remove
        </Button>
      </div>
      {problem && <p role="alert" className="type-small text-bad-ink">{plain(problem)}</p>}
    </div>
  );
}

/* ------------------------------------------------------------ brands */

function Brands({ ventures }: { ventures: Venture[] }) {
  const overview = useApi(() => referencesApi.overview(), []);
  const logos = useApi(() => publishingApi.assets({ kind: "logo" }), []);
  const reload = () => { overview.reload(); logos.reload(); };
  const rows = overview.data?.ventures ?? [];
  const byId = new Map(rows.map((r) => [r.id, r]));

  return (
    <div>
      {overview.error && <p role="alert" className="type-small text-bad-ink mb-3">{plain(overview.error)}</p>}
      <p className="type-small text-muted-foreground mb-4 flex items-center gap-1">
        One card per venture.
        <InfoHint label="How the brand cards work" text="How this works">
          <p>A colour shows what was read off the site until you type over it. The tag beside it says which is in force, and an emptied field goes back to the measurement.</p>
          <p>The look and feel goes to the image model word for word.</p>
        </InfoHint>
      </p>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {ventures.map((v) => {
          const row = byId.get(v.id);
          return row ? (
            <BrandCard key={v.id} venture={v} row={row} logos={(logos.data?.assets ?? []).filter((a) => a.ventureId === v.id)} onSaved={reload} />
          ) : (
            <Panel key={v.id} className="type-small text-muted-foreground">
              {overview.loading ? <Loader2 className="size-4 animate-spin" /> : `${v.name} is not in the references document.`}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}

const COLOURS = [
  ["primary", "Primary"],
  ["secondary", "Secondary"],
  ["background", "Background"],
  ["ink", "Text"],
] as const;
type ColourKey = (typeof COLOURS)[number][0];

function measuredOf(brand: VentureBrand, key: ColourKey): string | null {
  return brand.palette[key] ?? null;
}

function Swatch({ hex }: { hex: string | null }) {
  const ok = !!hex && /^#[0-9A-Fa-f]{6}$/.test(hex);
  return <span aria-hidden className={cn("inline-block size-5 shrink-0 rounded-md ring-1 ring-black/10 ring-inset dark:ring-white/15", !ok && "bg-control-hover")} style={ok ? { background: hex! } : undefined} title={hex ?? "none"} />;
}

/** Which value is in force: the owner's, the site's, or nothing. */
function Tag({ children, title }: { children: string; title: string }) {
  return <Badge variant="muted" title={title} className="h-[18px] rounded-[5px]">{children}</Badge>;
}

type Draft = Record<ColourKey, string> & { style: string; audience: string; language: string; summary: string; tone: string; dos: string; donts: string; colours: string; fonts: string; notes: string };

function draftOf(guide: StyleGuide, brand: VentureBrand): Draft {
  return {
    primary: guide.primary ?? measuredOf(brand, "primary") ?? "",
    secondary: guide.secondary ?? measuredOf(brand, "secondary") ?? "",
    background: guide.background ?? measuredOf(brand, "background") ?? "",
    ink: guide.ink ?? measuredOf(brand, "ink") ?? "",
    style: guide.style ?? "",
    audience: guide.audience ?? "",
    language: guide.language ?? brand.lang ?? "",
    summary: guide.summary ?? "",
    tone: guide.tone ?? "",
    dos: guide.dos ?? "",
    donts: guide.donts ?? "",
    colours: guide.colours ?? "",
    fonts: guide.fonts ?? "",
    notes: guide.notes ?? "",
  };
}

/** One brand, editable in place. Saves per venture, because the server
 *  validates and stores per venture. */
function BrandCard({ venture, row, logos, onSaved }: { venture: Venture; row: ReferencesRow; logos: Asset[]; onSaved: () => void }) {
  const guide = row.style;
  const brand = row.brand;
  const [draft, setDraft] = useState<Draft>(() => draftOf(guide, brand));
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [reading, setReading] = useState(false);

  const base = draftOf(guide, brand);
  const keys = Object.keys(base) as (keyof Draft)[];
  const dirty = keys.some((k) => draft[k] !== base[k]);

  const previousBase = useRef(base);
  // Refresh untouched fields while preserving edits made during a re-read.
  useEffect(() => {
    const before = previousBase.current;
    const next = draftOf(guide, brand);
    setDraft(current => Object.fromEntries(Object.keys(next).map(k => {
      const key = k as keyof Draft;
      return [key, current[key] === before[key] ? next[key] : current[key]];
    })) as Draft);
    previousBase.current = next;
  }, [guide, brand]);

  const field = (k: keyof Draft, value: string) => setDraft((d) => ({ ...d, [k]: value }));
  const active = guide.logo && logos.some((l) => l.id === guide.logo) ? guide.logo : null;

  async function save(patch: GuidePatch) {
    setState("saving");
    setMessage(null);
    try {
      const submitted = draft;
      const result = await referencesApi.saveGuide(venture.slug, patch);
      const saved = draftOf(result.guide, brand);
      setDraft(current => Object.fromEntries(Object.keys(current).map(k => {
        const key = k as keyof Draft;
        return [key, Object.hasOwn(patch, key) && current[key] === submitted[key] ? saved[key] : current[key]];
      })) as Draft);
      setState("saved");
      onSaved();
    } catch (err) {
      setState("error");
      setMessage(err instanceof Error ? err.message : String(err));
    }
  }

  function saveAll() {
    /* Only what changed. A colour typed back to the measurement is sent as
       "" — the owner's word withdrawn, not a second copy of the reading. */
    const patch: GuidePatch = {};
    for (const [key] of COLOURS) {
      if (draft[key] === base[key]) continue;
      const measured = measuredOf(brand, key) ?? "";
      patch[key] = draft[key].trim().toUpperCase() === measured.toUpperCase() ? "" : draft[key].trim();
    }
    for (const k of ["style", "audience", "language", "summary", "tone", "dos", "donts", "colours", "fonts", "notes"] as const) {
      if (draft[k] !== base[k]) patch[k] = draft[k];
    }
    void save(patch);
  }

  async function onLogoFile(list: FileList | null) {
    const file = list?.[0];
    if (!file) return;
    setUploading(true);
    setMessage(null);
    try {
      const out = await publishingApi.uploadAsset({ ventureId: venture.id, kind: "logo", file, name: file.name });
      /* Uploading IS choosing: the reason to upload a logo is to use it, so
         it becomes the active mark in the same motion. */
      await referencesApi.saveGuide(venture.slug, { logo: out.asset.id });
      setState("idle");
      onSaved();
    } catch (err) {
      setState("error");
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setUploading(false);
    }
  }

  async function reextract() {
    setReading(true);
    setMessage(null);
    try {
      await api.ventures.enrich(venture.slug);
      onSaved();
    } catch (err) {
      setState("error");
      setMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setReading(false);
    }
  }

  const source = (key: ColourKey) =>
    guide[key] ? <Tag title="Typed here. Clear the field to go back to the measurement">Yours</Tag>
      : measuredOf(brand, key) ? <Tag title={`Measured off ${venture.website ?? "the site"}${brand.enrichedAt ? ` on ${brand.enrichedAt.slice(0, 10)}` : ""}`}>Site</Tag>
        : null;

  const bg = draft.background || "#F1F1F1";
  const ink = draft.ink || "#111111";

  return (
    <Panel as="article" className="grid gap-5">
      <header className="flex items-center gap-3">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl text-[13px] font-semibold ring-1 ring-black/5 ring-inset dark:ring-white/10" style={{ background: bg, color: ink }}>
          {venture.name.slice(0, 2)}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="type-card flex min-w-0 items-center gap-2">
            <VentureMark venture={venture} size={14} />
            <Link to={`/ventures/${venture.slug}`} title="Open the venture" className="truncate hover:underline">{venture.name}</Link>
            <StagePill stage={venture.stage} />
          </h3>
          <p className="type-meta text-muted-foreground truncate">{venture.website ?? venture.slug}</p>
        </div>
        <Button size="sm" variant="ghost" disabled={reading || !venture.website} onClick={() => void reextract()} title={venture.website ? `Read the colours, fonts and tone off ${venture.website} again` : "No website to read"}>
          <RefreshCw className={cn(reading && "animate-spin")} />
          {reading ? "Reading…" : "Re-extract"}
        </Button>
      </header>

      {!brand.enrichedAt && (
        <p className="type-small bg-warn-bg rounded-lg px-3 py-2">
          Never read from the site. Press Re-extract to measure the colours and fonts off {venture.website ?? "its website"}, or type the four colours in below.
        </p>
      )}

      {/* The logo first — it is the brand, and the active one goes into
          every post. Click a thumbnail to switch; + uploads and selects. */}
      <div>
        <h4 className="type-small text-muted-foreground mb-2">Logo</h4>
        <div className="flex flex-wrap items-start gap-2.5">
          {logos.map((l) => (
            <div key={l.id} className="grid justify-items-center gap-1">
              <div className="group/logo relative">
                <button type="button" aria-pressed={active === l.id} aria-label={active === l.id ? `${l.name ?? "This logo"}, in use` : `Use ${l.name ?? "this logo"}`} title={active === l.id ? "The active logo" : `Use ${l.name ?? "this logo"}`} onClick={() => active !== l.id && void save({ logo: l.id })}
                  className={cn("bg-control focus-visible:ring-ring block overflow-hidden rounded-xl p-1 outline-none focus-visible:ring-2", active === l.id && "ring-foreground ring-2 ring-offset-2 ring-offset-card")}>
                  {l.onDisk ? <img src={l.url} alt="" loading="lazy" className="size-12 rounded-lg object-contain" /> : <span className="type-meta text-muted-foreground grid size-12 place-items-center">gone</span>}
                </button>
                {active !== l.id && (
                  <button
                    type="button"
                    title="Remove this logo"
                    aria-label={`Remove ${l.name ?? "this logo"}`}
                    onClick={() => {
                      if (confirm(`Remove ${l.name ? `“${l.name}”` : "this logo"}? The file goes with it.`)) void publishingApi.removeAsset(l.id).then(onSaved).catch(err => { setState("error"); setMessage(err instanceof Error ? err.message : String(err)); });
                    }}
                    className="bg-control-hover text-foreground hover:bg-bad-bg hover:text-bad-ink focus-visible:ring-ring absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full outline-none before:absolute before:-inset-1.5 before:content-[''] focus-visible:ring-2"
                  >
                    <X className="size-3" strokeWidth={2} aria-hidden />
                  </button>
                )}
              </div>
              {active === l.id && <span className="type-meta text-muted-foreground">in use</span>}
            </div>
          ))}
          {!logos.length && brand.favicon && (
            <div className="bg-control rounded-xl p-1" title="The site's own icon, as measured. Upload a logo to use one">
              <img src={brand.favicon} alt="The site's own icon" className="size-12 rounded-lg object-contain opacity-75" />
            </div>
          )}
          <label title="Upload a logo. It becomes the active one" className="bg-control text-muted-foreground hover:bg-control-hover hover:text-foreground focus-within:ring-ring relative grid size-14 cursor-pointer place-items-center rounded-xl focus-within:ring-2">
            {uploading ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" strokeWidth={1.8} aria-hidden />}
            <input type="file" aria-label={`Upload a logo for ${venture.name}`} accept="image/png,image/jpeg,image/webp" disabled={uploading} onChange={(e) => { void onLogoFile(e.target.files); e.target.value = ""; }} className="sr-only" />
          </label>
        </div>
      </div>

      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {COLOURS.map(([key, label]) => (
          <label key={key} className="grid gap-1.5">
            <span className="type-small text-muted-foreground flex min-h-5 items-center gap-1.5">
              {label}
              {source(key)}
            </span>
            <span className="flex items-center gap-2">
              <Swatch hex={draft[key] || null} />
              <Input value={draft[key]} onChange={(e) => field(key, e.target.value.toUpperCase())} spellCheck={false} placeholder="#RRGGBB" className="h-8 font-mono md:text-[12.5px]" />
            </span>
          </label>
        ))}
      </div>

      <label className="type-small text-muted-foreground grid gap-1.5">
        Look and feel. The model gets this word for word
        <Textarea value={draft.style} onChange={(e) => field("style", e.target.value)} rows={3} placeholder="Flat vector, cold palette, lots of air. Photographic, warm, hands at work." className="text-foreground" />
      </label>
      <div className="grid gap-4 sm:grid-cols-[1fr_7rem]">
        <label className="type-small text-muted-foreground grid content-start gap-1.5">
          <span className="flex min-h-5 items-center">Audience</span>
          <Input value={draft.audience} onChange={(e) => field("audience", e.target.value)} className="text-foreground" />
        </label>
        <label className="type-small text-muted-foreground grid content-start gap-1.5">
          <span className="flex min-h-5 items-center gap-1.5">Language {!guide.language && brand.lang && <Tag title="The site's own <html lang>">Site</Tag>}</span>
          <Input value={draft.language} onChange={(e) => field("language", e.target.value)} spellCheck={false} placeholder="en" className="text-foreground" />
        </label>
      </div>

      <div className="-my-1 grid justify-items-start gap-1">
        <Disclosure summary="More for the writers: tone, dos and don'ts" className="w-full">
          <div className="grid gap-4 pt-1 pb-3">
            {([
              ["summary", "What this business is, in your words", 2],
              ["tone", "Tone of voice", 2],
              ["dos", "Do", 3],
              ["donts", "Never", 3],
              ["colours", "About colour, in a sentence", 1],
              ["fonts", "About type, in a sentence", 1],
              ["notes", "Notes to yourself. No model sees these", 2],
            ] as const).map(([k, label, rows]) => (
              <label key={k} className="type-small text-muted-foreground grid gap-1.5">
                {label}
                <Textarea value={draft[k]} onChange={(e) => field(k, e.target.value)} rows={rows} className="text-foreground min-h-0" />
              </label>
            ))}
          </div>
        </Disclosure>

        {brand.enrichedAt && (
          <Disclosure summary="What was read off the site" className="w-full">
            <div className="type-small text-muted-foreground grid gap-1.5 pt-1 pb-2 break-words">
              <p>Read from <span className="text-foreground">{venture.website}</span> {ago(brand.enrichedAt)}.</p>
              {brand.palette.ranked.length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <span>Colours it uses most:</span>
                  {brand.palette.ranked.slice(0, 6).map((c) => (
                    <span key={c.hex} className="flex items-center gap-1.5"><Swatch hex={c.hex} /><span className="font-mono text-[12px]">{c.hex}</span></span>
                  ))}
                </div>
              )}
              {brand.fonts.length > 0 && <p>Type: {brand.fonts.join(", ")}</p>}
              {brand.title && <p>Title: {brand.title}</p>}
              {brand.description && <p>Description: {brand.description}</p>}
              {brand.lang && <p>Language: {brand.lang}</p>}
              {brand.themeColor && <p className="flex items-center gap-1.5">Theme colour: <Swatch hex={brand.themeColor} /> <span className="font-mono text-[12px]">{brand.themeColor}</span></p>}
              {brand.notes?.map((n) => <p key={n}>{plain(n)}</p>)}
            </div>
          </Disclosure>
        )}
      </div>

      <footer className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button size="sm" variant={dirty ? "default" : "outline"} onClick={saveAll} disabled={!dirty || state === "saving"}>
          {state === "saving" ? "Saving…" : dirty ? "Save brand" : "Saved"}
        </Button>
        {state === "saved" && !dirty && <span role="status" className="type-small text-muted-foreground">stored{guide.updatedAt ? `, ${ago(guide.updatedAt)}` : ""}</span>}
        {state === "error" && <span role="alert" className="type-small text-bad-ink">{plain(message ?? "")}</span>}
        <Button asChild variant="ghost" size="sm" className="ml-auto -mr-2 max-sm:mr-0">
          <Link to={`/ventures/${venture.slug}`}>The venture <ChevronRight /></Link>
        </Button>
      </footer>
    </Panel>
  );
}
