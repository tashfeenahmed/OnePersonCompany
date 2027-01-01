import { useState } from "react";
import { Loader2, Paintbrush } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Panel, PanelHeader } from "@/components/Panel";
import { cn } from "@/lib/utils";
import { ago, pct } from "@/lib/format";
import { plain } from "@/lib/plain";
import { seoopsApi, type BrandField } from "@/lib/api/seoops";

/**
 * THE SAME BRAND, READ THREE WAYS, WITH THE METHOD ON EVERY FIELD.
 *
 * The venture record already carries a brand parsed out of the site's HTML and
 * stylesheets. That reading counts a colour whether or not anything is painted
 * with it, and cannot see a palette a framework applies at runtime — so on a
 * real site it can name a blue that appears nowhere on screen. The RENDERED
 * reading measures computed styles in a headless browser and ranks colours by
 * painted AREA, which is what a person means when they say what colour a site
 * is. Neither overwrites the other.
 *
 * `effective` IS THE ONE A CALLER SHOULD USE AND IT SHOWS ITS WORKING. Every
 * swatch carries a small word — override, rendered, static — because three
 * sources collapsed into one hex with no provenance is how a page ends up
 * showing a colour nobody can explain.
 *
 * THE OVERRIDE IS PER FIELD AND CLEARING IT RESTORES THE MEASUREMENT. A field
 * left empty is not overridden; emptying every field deletes the override
 * entirely and both readings stand again.
 */
const METHOD_LABEL: Record<BrandField["method"], string> = {
  override: "yours",
  rendered: "browser",
  static: "HTML",
  none: "not measured",
};

/** One measured field: what it is, what it came out as, and who says so. */
function Row({ label, field, swatch }: { label: string; field: BrandField; swatch?: boolean }) {
  return (
    <div className="type-small flex min-h-7 items-center gap-2.5">
      {swatch && (
        <span
          aria-hidden
          className={cn("ring-foreground/10 size-5 shrink-0 rounded-md ring-1 ring-inset", !paint(field.value) && "bg-control")}
          style={paint(field.value) ? { background: paint(field.value) } : undefined}
        />
      )}
      <span className={cn("text-muted-foreground shrink-0", swatch ? "w-24" : "w-[126px]")}>{label}</span>
      <span className="min-w-0 truncate tabular-nums">{field.value ?? "-"}</span>
      <span className="type-meta text-muted-foreground ml-auto shrink-0">{METHOD_LABEL[field.method]}</span>
    </div>
  );
}

const OVERRIDABLE = ["primary", "secondary", "accent", "background", "ink"] as const;

/**
 * A COLOUR THIS PAGE IS WILLING TO PUT IN A `style` ATTRIBUTE.
 *
 * The server already refuses anything that is not six hex digits before it
 * stores a rendered reading — see `validateRaw` in the seoops area — and this
 * is the same check at the place where the consequence actually lands. A
 * `background: url(http://…)` here would be a request fired from the owner's
 * dashboard to somebody else's server every time this tab is opened, and a
 * guard on both sides of that costs one regex.
 */
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const paint = (hex: string | null | undefined): string | undefined =>
  hex && HEX6.test(hex) ? hex : undefined;

export function BrandMeasuredSection({ venture }: { venture: string }) {
  const doc = useApi(() => seoopsApi.brand(venture), [venture]);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  async function act(fn: () => Promise<unknown>, key: string) {
    setBusy(key);
    setProblem(null);
    try {
      await fn();
      doc.reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  if (doc.error) return <p className="type-small text-muted-foreground">Brand is not answering: {doc.error}</p>;
  if (!doc.data) return null;
  const d = doc.data;
  const read = d.rendered && !d.rendered.error ? d.rendered : null;

  return (
    <Panel as="div">
      <PanelHeader
        title="Measured brand"
        info={
          <>
            {!d.rendered && (
              <p>
                This site has never been read in a browser. These values come from the HTML, which counts a colour whether
                or not anything is painted with it.
              </p>
            )}
            {d.notes.map((n) => <p key={n} className="text-muted-foreground">{plain(n)}</p>)}
          </>
        }
      />

      <div className="mt-2">
        <Row label="Primary" field={d.effective.primary} swatch />
        <Row label="Secondary" field={d.effective.secondary} swatch />
        <Row label="Accent" field={d.effective.accent} swatch />
        <Row label="Background" field={d.effective.background} swatch />
        <Row label="Ink" field={d.effective.ink} swatch />
        <Row label="Body font" field={d.effective.bodyFont} />
        <Row label="Heading font" field={d.effective.headingFont} />
      </div>

      {editing && (
        <div className="mt-3">
          <p className="type-meta text-muted-foreground mb-2">
            A hex like #2F7D4F, or empty to drop the override and let the measurement stand. Nothing typed here changes
            either reading.
          </p>
          <div className="grid grid-cols-2 gap-2">
            {OVERRIDABLE.map((key) => (
              <Input
                key={key}
                aria-label={`Override ${key}`}
                placeholder={key}
                defaultValue={(d.override?.[key] as string | undefined) ?? ""}
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (next === ((d.override?.[key] as string | undefined) ?? "")) return;
                  void act(
                    () => seoopsApi.setBrandOverride(venture, { ...(d.override ?? {}), [key]: next || null }),
                    `ov-${key}`,
                  );
                }}
              />
            ))}
          </div>
        </div>
      )}

      {read && (
        <div className="mt-4">
          <p className="type-meta text-muted-foreground mb-1.5">
            Browser reading {ago(read.at ?? read.readAt)}: {read.elementsMeasured} visible elements, colours ranked by
            painted area
          </p>
          <div className="flex flex-wrap gap-x-3 gap-y-1.5">
            {read.colours.slice(0, 10).map((c) => (
              <span
                key={`${c.hex}-${c.kind}`}
                title={`${c.hex}, ${c.kind}, ${pct(c.share / 100)} of the painted area`}
                className="type-meta flex items-center gap-1.5 tabular-nums"
              >
                <span aria-hidden className="ring-foreground/10 size-3 rounded-[4px] ring-1 ring-inset" style={{ background: paint(c.hex) }} />
                {c.hex}
                <span className="text-muted-foreground">{pct(c.share / 100)}</span>
              </span>
            ))}
          </div>
          {read.notes.map((n) => <p key={n} className="type-meta text-muted-foreground mt-1.5">{plain(n)}</p>)}
        </div>
      )}

      {d.renderedError && (
        <p className="type-meta text-warn-ink mt-3">
          The last browser reading failed: {d.renderedError} The HTML reading is unchanged and is what the values above
          fall back to.
        </p>
      )}
      {problem && <p role="alert" className="bg-bad-bg text-bad-ink type-small mt-3 rounded-lg px-3 py-2">{problem}</p>}

      <div className="mt-4 flex flex-wrap gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={busy === "measure" || !d.website}
          onClick={() => void act(() => seoopsApi.measureBrand(venture), "measure")}
        >
          {busy === "measure" ? (
            <Loader2 className="size-3.5 animate-spin" strokeWidth={1.8} />
          ) : (
            <Paintbrush className="size-3.5" strokeWidth={1.7} />
          )}
          Measure in a browser
        </Button>
        <Button variant="ghost" size="sm" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          {editing ? "Done" : "Override"}
        </Button>
      </div>
    </Panel>
  );
}
