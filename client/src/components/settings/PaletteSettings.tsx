import { Choice } from "@/components/settings/Choice";
import { Section } from "@/components/settings/Section";
import { cn } from "@/lib/utils";
import { useStore } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import { DEFAULT_PALETTE, PALETTES, swatch, type PaletteId } from "@/lib/palettes";

/**
 * PALETTE — the second appearance axis, chosen from a preview of itself.
 *
 * EVERY TILE DRAWS THE PALETTE IT IS OFFERING, IN BOTH MODES, AND THAT IS THE
 * WHOLE DESIGN. A list of names with the current theme's chrome behind them
 * asks somebody to pick a colour scheme from the word "Coral", which means
 * choosing, looking, changing back — three round trips for a decision that
 * should take one glance. So each tile paints four of that palette's own
 * colours: its page, its card, its ink and its primary — twice, once for light
 * and once for dark — read straight out of lib/palettes.ts rather than out of
 * the applied stylesheet, so a tile shows what it WOULD look like and not what
 * the page looks like now.
 *
 * THE MODE THE READER IS IN IS MARKED rather than the other one hidden. A
 * palette is two blocks and the point of the axis is that both exist; showing
 * only the current one would hide half of what is being chosen from somebody
 * whose laptop will switch at sunset anyway.
 *
 * THE CHOICE IS IN THE WORKSPACE, NOT IN THIS BROWSER — see StoreState.palette
 * — so it follows the owner to every browser, and the sentence under the
 * heading says so, because a preference that syncs and does not say it will
 * surprise somebody exactly once, on a machine they did not expect it on.
 */
export function PaletteSettings() {
  const { state, setPalette } = useStore();
  const { resolved } = useTheme();
  const chosen: PaletteId = state.palette ?? DEFAULT_PALETTE;

  return (
    <Section
      title="Palette"
      hint="Colour only. Each one has a light and a dark version."
      info={
        <>
          <p>
            The type scale, the spacing and the radius are the same in every palette. Switching
            between light and dark keeps the palette.
          </p>
          <p>
            It is saved with your workspace and follows you to other browsers, unlike light and dark,
            which stays on this one.
          </p>
          <p>
            The seven palettes beside Paper are checked against WCAG AA (4.5:1) by a unit test: every
            ink against every surface, in both modes, so none of them can ship type you cannot read.
            Paper is this app's existing design and is measured rather than gated: its body and
            button text clear AA, and four of its quietest greys sit between 3.8:1 and 4.4:1.
          </p>
        </>
      }
    >
      <div className="-mx-3 grid gap-x-1 gap-y-2 sm:grid-cols-2 xl:grid-cols-4">
        {PALETTES.map((p) => (
          <Choice
            key={p.id}
            selected={chosen === p.id}
            onClick={() => setPalette(p.id)}
            title={p.label}
            note={p.hint}
          >
            <span className="mt-2.5 grid gap-1">
              {(["light", "dark"] as const).map((mode) => (
                <span key={mode} className="flex items-center gap-2">
                  <span
                    className={cn(
                      "type-meta w-7 shrink-0",
                      mode === resolved ? "text-foreground font-medium" : "text-muted-foreground",
                    )}
                  >
                    {mode === "light" ? "Light" : "Dark"}
                  </span>
                  {/* Four bands: page, card, ink, primary. Decorative: the
                      name above already says which palette this is, and a
                      screen reader reading out four hexes would be noise.
                      The shade behind them is what a white page shows up on. */}
                  <span className="bg-control-hover flex h-6 min-w-0 flex-1 rounded-md p-0.5" aria-hidden>
                    <span className="flex flex-1 overflow-hidden rounded-[6px]">
                      {swatch(p.id, mode).map((c, i) => (
                        <span key={i} className="flex-1" style={{ background: c }} />
                      ))}
                    </span>
                  </span>
                </span>
              ))}
            </span>
          </Choice>
        ))}
      </div>
    </Section>
  );
}
