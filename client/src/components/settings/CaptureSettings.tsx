import { useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { StateWord } from "@/components/integrations/Instance";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { Section } from "@/components/settings/Section";
import { PluginSettingsForm } from "@/components/settings/PluginSettingsForm";
import { ventureApi } from "@/lib/api/ventures";
import { when } from "@/lib/format";

/**
 * SITE CAPTURE — whether this machine has a browser, and what each venture's
 * newest picture is.
 *
 * THE BROWSER IS FOUND RATHER THAN CONFIGURED, and this panel's first job is
 * to say WHICH claim is being made: "found in /Applications" and "you typed
 * this path" are different facts, and the server sends `source` so the
 * difference can be drawn. When nothing is found, the sentence explaining that
 * is the server's, because it is the same sentence a failed capture is stored
 * with.
 *
 * "CAPTURE ALL" IS ONE VENTURE AT A TIME, on purpose. There is no bulk route:
 * each capture launches Chrome, holds it for up to twenty-five seconds and
 * kills it, and firing six of those at once on a laptop is how a machine
 * becomes unusable for a minute. The row being worked on says so as it goes,
 * so the sequence is visible rather than a single spinner over a still list.
 *
 * A FAILED CAPTURE IS A ROW AND IS DRAWN AS ONE. "Never captured", "the last
 * one failed" and "captured, and it is nine days old" are three different
 * answers; `picture` is the newest one that produced a file and `last` is the
 * newest attempt of any kind, so a venture whose picture is good and whose
 * last attempt failed shows both.
 */

/** On this panel a missing timestamp really does mean never-captured — the
 *  em dash `when` defaults to would be the weaker claim. */
const NEVER = { nullText: "never" } as const;

export function CaptureSettings() {
  const doc = useApi(() => ventureApi.capture(), []);
  /** The venture currently in front of the browser, by slug. */
  const [shooting, setShooting] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const d = doc.data;

  async function shoot(slug: string) {
    setShooting(slug);
    setProblem(null);
    try {
      const res = await ventureApi.captureNow(slug);
      if (!res.ok && res.error) setProblem(res.error);
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setShooting(null);
      doc.reload();
    }
  }

  async function captureAll() {
    if (!d) return;
    setAll(true);
    setProblem(null);
    /* Only the ventures that have a site. A venture with no website is a
       guaranteed failed row, and writing six of those is noise. */
    for (const v of d.ventures.filter((v) => v.website)) {
      setShooting(v.slug);
      try {
        await ventureApi.captureNow(v.slug);
      } catch (e) {
        setProblem(e instanceof Error ? e.message : String(e));
      }
    }
    setShooting(null);
    setAll(false);
    doc.reload();
  }

  return (
    <Section
      title="Site capture"
      hint="A screenshot of each venture's own site."
      info={
        <>
          <p>
            Chrome takes it from the command line, when this machine has Chrome. A palette can be
            read out of CSS; what the page looks like cannot.
          </p>
          <p>
            The pictures are on each venture's own page, beside the brand reading they belong with.
          </p>
        </>
      }
    >
      {doc.error && (
        <p className="text-muted-foreground type-small">
          The API did not answer, so nothing can be said about the browser.{" "}
          <span className="text-bad-ink">{plain(doc.error)}</span>
        </p>
      )}

      {d && (
        <div className="grid gap-1">
          <StateWord tone={d.browser.found ? "ok" : "warn"}>
            {d.browser.found
              ? d.browser.source === "configured"
                ? "Using the browser you pointed it at"
                : "Found a browser without being told where to look"
              : "No browser on this machine"}
          </StateWord>
          {d.browser.path && (
            <p className="text-muted-foreground type-meta font-mono break-all">
              {d.browser.path}
            </p>
          )}
          <p className="text-muted-foreground type-meta">
            {plain((d.browser.found ? d.browser.note : d.browser.error) ?? "")}
          </p>
          <p className="text-muted-foreground type-meta">
            A picture older than {d.refreshEveryDays} days counts as due.
          </p>
        </div>
      )}

      <PluginSettingsForm
        plugin="capture"
        onSaved={() => doc.reload()}
        saveLabel="Save browser path"
      />

      {d && d.ventures.length > 0 && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <Button
              variant="outline"
              onClick={() => void captureAll()}
              disabled={all || shooting !== null || !d.browser.found}
            >
              {all ? (
                <Loader2 className="size-[15px] animate-spin" strokeWidth={1.8} />
              ) : (
                <Camera className="size-[15px]" strokeWidth={1.8} />
              )}
              {all ? "Capturing…" : "Capture all now"}
            </Button>
            <span className="text-muted-foreground type-small">
              One at a time, each up to 25 seconds. Every one starts a
              browser.
            </span>
          </div>

          {problem && (
            <p className="text-bad-ink type-small">
              {plain(problem)}
            </p>
          )}

          <div className="flex flex-col gap-3">
            {d.ventures.map((v) => (
              <div key={v.id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="type-small wrap-anywhere">
                    <span className="font-medium">{v.name}</span>{" "}
                    <span className="text-muted-foreground">{v.website ?? "no website, so there is nothing to photograph"}</span>
                  </p>
                  <span
                    className={cn(
                      "type-meta block first-letter:uppercase",
                      v.last && !v.last.ok ? "text-warn-ink" : "text-muted-foreground",
                    )}
                  >
                    {shooting === v.slug
                      ? "capturing…"
                      : !v.last
                        ? "never captured"
                        : v.last.ok
                          ? `${when(v.last.ts, NEVER)}${v.last.width ? ` · ${v.last.width}×${v.last.height}` : ""}${v.due ? " · due" : ""}`
                          : `last attempt failed: ${plain(v.last.error ?? "no reason given")}`}
                  </span>
                  {/* A picture that is good while the last attempt failed is two
                      facts, and both are worth having. */}
                  {v.picture && v.last && !v.last.ok && (
                    <span className="text-muted-foreground type-meta block">
                      The picture from {when(v.picture.ts, NEVER)} is still there
                    </span>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={!v.website || shooting !== null || !d.browser.found}
                  onClick={() => void shoot(v.slug)}
                >
                  Capture
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
    </Section>
  );
}
