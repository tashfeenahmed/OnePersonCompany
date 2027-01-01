import { businessTypesOf, toggleBusinessType } from "../../../shared/businessTypes";
import { BUSINESS_TYPES, type BusinessType } from "../../../shared/ventureJourney";
import { useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, ExternalLink, RefreshCw, Trash2 } from "lucide-react";
import { BUSINESS_TYPE_ICONS } from "@/data/businessTypeIcons";
import { when } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { InfoHint } from "@/components/InfoHint";
import { PageHeader } from "@/components/PageHeader";
import { Panel, PanelHeader } from "@/components/Panel";
import { Choice, Field, PageBody, Problem, Quiet } from "@/components/ventures/PageBody";
import { VentureMark } from "@/components/VentureChrome";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { VENTURE_STAGES, type Venture, type VentureStage } from "@/lib/api";
import { VENTURE_COLORS, useStore } from "@/lib/store";

/**
 * NEW VENTURE, AND EDIT VENTURE — A PAGE, NOT A DIALOG.
 *
 * It was a dialog with a name, a description and seven colours, which is about
 * the right size for a dialog. It is not the right size for what a venture has
 * to say now: what it is, where it lives, and WHICH STAGE IT IS AT — the last
 * being the field the agent's advice turns on, and one that needs three
 * sentences beside it to be answered honestly rather than clicked past.
 *
 * A dialog is for a decision you have already made. This is a form you think
 * in, and it has its own address so it can be linked to, backed out of, and
 * arrived at from the chat picker.
 *
 * THE SITE IS READ ON SAVE, BY THE SERVER. Creating with a website takes as
 * long as fetching that site — a few seconds — so the button says what it is
 * doing. It cannot fail the create: a site that will not answer leaves a
 * reason on the venture's brand and the venture exists regardless, which is
 * why there is no "could not read the site" error path here.
 */
export function VentureForm() {
  const { slug } = useParams();
  const { state } = useStore();

  /* Editing an address this browser has not heard of. The cache may simply not
     have arrived yet, but saying "not found" for a venture that exists is the
     smaller wrong than showing an empty form that would CREATE a second one. */
  const venture = slug ? state.ventures.find((v) => v.slug === slug) : undefined;
  if (slug && !venture)
    return (
      <>
        <PageHeader title="No venture at this address" />
        <PageBody className="items-start gap-4">
          <Quiet>
            Nothing here is called “{slug}”. It may have been deleted, or the list may not have loaded yet.
          </Quiet>
          <Button asChild variant="outline">
            <Link to="/ventures">Back to ventures</Link>
          </Button>
        </PageBody>
      </>
    );

  /* Keyed, so the fields initialise from the venture once rather than through
     an effect that resets them on every render. */
  return <Form key={venture?.id ?? "new"} venture={venture} />;
}

function Form({ venture }: { venture?: Venture }) {
  const { addVenture, updateVenture, deleteVenture, enrichVenture, dashboardsIn } =
    useStore();
  const navigate = useNavigate();

  const [name, setName] = useState(venture?.name ?? "");
  const [description, setDescription] = useState(venture?.description ?? "");
  const [website, setWebsite] = useState(venture?.website ?? "");
  /* `?stage=` — the New menu opens this form already at Idea, Pre-launch or
     Launched. The starting value; an edit ignores it. */
  const [params] = useSearchParams();
  const asked = VENTURE_STAGES.find(s => s.id === params.get("stage"))?.id;
  const [stage, setStage] = useState<VentureStage>(venture?.stage ?? asked ?? "idea");
  /* Asked again while the form is already open — the menu, a second time, for
     a different stage — moves the stage and leaves what was typed alone. */
  const [answered, setAnswered] = useState(asked);
  if (asked !== answered) { setAnswered(asked); if (!venture && asked) setStage(asked); }
  const [businessTypes, setBusinessTypes] = useState<BusinessType[]>(venture ? businessTypesOf(venture) : []);
  const [expectedUpdatedAt] = useState(venture?.updatedAt);
  /* Null means "whatever the site says" — the option that sends `color: null`
     and lets the server put back the measured primary, or a default when
     nothing was measured. A hex here is the owner overruling that. */
  const [color, setColor] = useState<string | null>(
    venture ? (venture.colorSource === "owner" ? venture.color : null) : null,
  );

  const [busy, setBusy] = useState<null | "saving" | "reading">(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const boards = venture ? dashboardsIn(venture.id) : [];
  const trimmedSite = website.trim();

  async function save() {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setFailure(null);
    setBusy("saving");
    try {
      if (venture) {
        const saved = await updateVenture(venture.id, {
          name: trimmed,
          description: description.trim(),
          website: trimmedSite || null,
          stage,
          businessTypes,
          expectedUpdatedAt,
          color,
        });
        navigate(`/ventures/${saved.slug}`);
      } else {
        const made = await addVenture({
          name: trimmed,
          description: description.trim(),
          website: trimmedSite || null,
          stage,
          businessTypes,
          color,
        });
        navigate(`/ventures/${made.slug}`);
      }
    } catch (e: unknown) {
      setFailure(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  }

  async function reread() {
    if (!venture || busy) return;
    setFailure(null);
    setBusy("reading");
    try {
      await enrichVenture(venture.id);
    } catch (e: unknown) {
      setFailure(e instanceof Error ? e.message : String(e));
    }
    setBusy(null);
  }

  async function remove() {
    if (!venture) return;
    setFailure(null);
    try {
      await deleteVenture(venture.id);
      navigate("/ventures");
    } catch (e: unknown) {
      setFailure(e instanceof Error ? e.message : String(e));
    }
  }

  const brand = venture?.brand;

  return (
    <>
      <PageHeader
        mark={venture && <VentureMark venture={venture} size={22} />}
        title={venture ? `Edit ${venture.name}` : "New venture"}
        info={
          <p>
            {venture
              ? "The description and the stage are what the agent reads before it answers about this one."
              : "One thing you are building or running. The stage tells the agent what kind of help this needs."}
          </p>
        }
      />
      <PageBody>
        <div className={cn("grid items-start gap-x-12 gap-y-8", venture && "xl:grid-cols-[minmax(0,640px)_minmax(0,420px)]")}>
          <div className="flex max-w-[640px] min-w-0 flex-col gap-6">
            <Field label="Name" htmlFor="venture-name">
              <Input
                id="venture-name"
                value={name}
                autoFocus={!venture}
                autoComplete="off"
                placeholder="Acme Analytics"
                onChange={(e) => setName(e.target.value)}
              />
            </Field>

            <Field label="What it is" htmlFor="venture-desc" hint="Your words. The agent quotes this rather than rewriting it.">
              <Textarea
                id="venture-desc"
                value={description}
                placeholder="What it does and who pays for it, in one line."
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>

            <Field
              label="Website"
              optional
              htmlFor="venture-site"
              hint={stage === "idea" && !website.trim()
                ? "An idea rarely has one yet. Leave it empty and add it when there is a site; only the name is needed to start."
                : "The favicon and colours are read from here. It also narrows this venture\u2019s dashboards to that host."}
            >
              <Input
                id="venture-site"
                value={website}
                autoComplete="off"
                placeholder="acme.example"
                onChange={(e) => setWebsite(e.target.value)}
              />
            </Field>

            {/*
              THE STAGE, WITH ITS SENTENCES ON THE CHOICES.

              A select would fit in a line and would be worse: "idea" and
              "launched" are not two values of a field, they are two different
              jobs to be helped with, and the sentence is the whole of the
              difference. Nobody reads a sentence in a tooltip on a select they
              have already clicked past.
            */}
            <Field label="Stage">
              <div className="grid gap-2 sm:grid-cols-3">
                {VENTURE_STAGES.map((s) => (
                  <Choice key={s.id} on={stage === s.id} onClick={() => setStage(s.id)} className="flex-col items-stretch gap-1 rounded-xl p-3.5">
                    <span className="type-card flex min-h-5 items-center justify-between gap-2">
                      {s.label}
                      {stage === s.id && <Check className="size-4" strokeWidth={2} aria-hidden />}
                    </span>
                    <span className="type-meta text-muted-foreground">{s.note}</span>
                  </Choice>
                ))}
              </div>
            </Field>

            <Field label="Business types" optional id="venture-business-types" hint="Select all that apply. Each adds its own steps to the plan.">
              <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="venture-business-types">
                {BUSINESS_TYPES.map((t) => {
                  const on = businessTypes.includes(t.id);
                  const Icon = on ? Check : BUSINESS_TYPE_ICONS[t.id];
                  return (
                    <Choice key={t.id} on={on} onClick={() => setBusinessTypes((types) => toggleBusinessType(types, t.id))} className="type-small h-9 items-center gap-2 rounded-[10px] px-3">
                      <Icon className="size-4 shrink-0" strokeWidth={on ? 2 : 1.7} aria-hidden />
                      {t.label}
                    </Choice>
                  );
                })}
              </div>
            </Field>

            <Field
              label="Colour"
              optional
              hint={venture && (
                <>
                  Now {venture.color},{" "}
                  {venture.colorSource === "owner" ? "yours" : venture.colorSource === "site" ? "measured from the site" : "a default"}.
                </>
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                {/* The default, and the honest one: a colour measured from the
                    site beats a colour chosen from seven. Picking this sends
                    `color: null`, which is the server's instruction to use
                    what it read, or a default when it could read nothing. */}
                <Choice on={color === null} onClick={() => setColor(null)} className="type-small h-8 items-center gap-1.5 rounded-lg px-2.5">
                  {color === null && <Check className="size-3.5" strokeWidth={2} aria-hidden />}
                  From the site
                </Choice>
                {VENTURE_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    aria-pressed={c === color}
                    onClick={() => setColor(c)}
                    style={{ background: c }}
                    className={cn(
                      "ring-offset-background focus-visible:ring-ring size-7 rounded-lg ring-offset-2 outline-none focus-visible:ring-2",
                      c === color && "ring-foreground ring-2",
                    )}
                  />
                ))}
              </div>
            </Field>

            {failure && <Problem>{failure}</Problem>}

            <div className="flex items-center gap-1.5">
              <Button onClick={save} disabled={!name.trim() || busy !== null}>
                {busy === "saving"
                  ? trimmedSite
                    ? "Reading the site…"
                    : "Saving…"
                  : venture
                    ? "Save"
                    : "Create venture"}
              </Button>
              <Button variant="ghost" onClick={() => navigate(venture ? `/ventures/${venture.slug}` : "/ventures")}>
                Cancel
              </Button>
            </div>

            {/*
              DELETING, LAST, AND IT COUNTS WHAT GOES WITH IT.

              The venture's dashboards go with it: they have no address without
              it and nothing else would ever find them, so the confirm names how
              many. The board cards do NOT: they keep the id they were filed
              under and are simply drawn unfiled, which is what already happens
              to a card whose venture this browser has never heard of. Chats
              stop naming it and stay in the rail, because the rail is flat on
              purpose.
            */}
            {venture && (
              <div className="pt-4">
                {confirming ? (
                  <div className="bg-bad-bg rounded-2xl p-4">
                    <p className="type-body">
                      Delete <span className="font-medium">{venture.name}</span>
                      {boards.length > 0 && (
                        <> and its {boards.length} {boards.length === 1 ? "dashboard" : "dashboards"}</>
                      )}
                      ? Board cards filed under it stay on the board, unfiled, and chats about it stay in the sidebar.
                    </p>
                    <div className="mt-3 flex gap-1.5">
                      <Button size="sm" className="bg-destructive hover:bg-destructive/90 dark:text-background text-white" onClick={remove}>
                        Delete
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
                        Keep it
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button variant="ghost" size="sm" className="text-muted-foreground hover:bg-bad-bg hover:text-bad-ink -ml-3" onClick={() => setConfirming(true)}>
                    <Trash2 className="size-3.5" strokeWidth={1.7} />
                    Delete this venture
                  </Button>
                )}
              </div>
            )}
          </div>

          {/*
            WHAT WAS READ FROM THE SITE: evidence, not decoration.

            It is on the edit page rather than on the venture page because this
            is where somebody comes when it looks wrong: the icon is stale, the
            colour is off, the title is last year's. Everything here was
            MEASURED, so everything here can be re-measured with one press, and
            what could not be measured says why instead of being left blank.
          */}
          {venture && brand && (
            <Panel className="max-w-[640px]">
              <PanelHeader
                title="Read from the site"
                info={
                  <>
                    <p>{brand.enrichedAt ? `Read ${when(brand.enrichedAt, { year: true })}.` : "Never read."}</p>
                    {brand.faviconSource && <p className="text-muted-foreground break-all">Icon from {brand.faviconSource}</p>}
                    {/* What could NOT be measured, in the server's words. */}
                    {brand.notes.map((note) => <p key={note} className="text-muted-foreground">{plain(note)}</p>)}
                  </>
                }
                actions={
                  <Button variant="ghost" size="xs" onClick={reread} disabled={busy !== null || !venture.website}>
                    <RefreshCw className={cn("size-3.5", busy === "reading" && "animate-spin")} strokeWidth={1.7} />
                    {busy === "reading" ? "Reading…" : "Read again"}
                  </Button>
                }
              />
              <p className="type-meta text-muted-foreground mt-0.5">
                {brand.enrichedAt ? when(brand.enrichedAt, { year: true }) : "Never read"}
              </p>

              {!venture.website && (
                <Quiet className="mt-3">No website on this venture, so there is nothing to read.</Quiet>
              )}
              {brand.error && <Problem className="mt-3">{brand.error}</Problem>}

              {brand.title && <p className="type-body mt-3">{brand.title}</p>}
              {brand.description && <p className="type-small text-muted-foreground mt-1">{brand.description}</p>}

              {/* The palette as the roles it was assigned, each swatch offering
                  itself as the venture's colour: the shortest path from "that
                  one" to it being the colour. */}
              {(brand.palette.primary || brand.palette.secondary || brand.palette.accent) && (
                <div className="mt-4">
                  <div className="type-meta text-muted-foreground flex items-center gap-1">
                    Palette
                    <InfoHint label="About the palette"><p>Press one to use it as this venture’s colour, then save.</p></InfoHint>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {(
                      [
                        ["primary", brand.palette.primary],
                        ["secondary", brand.palette.secondary],
                        ["accent", brand.palette.accent],
                        ["background", brand.palette.background],
                        ["ink", brand.palette.ink],
                      ] as const
                    )
                      .filter(([, hex]) => !!hex)
                      .map(([role, hex]) => (
                        <Choice
                          key={role}
                          on={color === hex}
                          title={`${role}, ${hex}. Use it as this venture's colour`}
                          onClick={() => setColor(hex!)}
                          className="type-meta h-7 items-center gap-1.5 rounded-md px-2 capitalize"
                        >
                          <span aria-hidden className="size-3.5 rounded-[4px]" style={{ background: hex! }} />
                          {role}
                          {color === hex && <Check className="size-3" strokeWidth={2.2} aria-hidden />}
                        </Choice>
                      ))}
                  </div>
                </div>
              )}

              {brand.fonts.length > 0 && (
                <div className="mt-4">
                  <p className="type-meta text-muted-foreground">Fonts</p>
                  <p className="type-small">{brand.fonts.join(", ")}</p>
                </div>
              )}

              {venture.website && (
                <a
                  href={venture.website}
                  target="_blank"
                  rel="noreferrer"
                  className="type-small text-muted-foreground hover:text-foreground mt-4 inline-flex max-w-full items-center gap-1.5"
                >
                  <span className="truncate">{venture.website}</span>
                  <ExternalLink className="size-3.5 shrink-0" strokeWidth={1.7} aria-hidden />
                </a>
              )}
            </Panel>
          )}
        </div>
      </PageBody>
    </>
  );
}
