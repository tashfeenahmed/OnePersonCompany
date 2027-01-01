import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { InfoHint } from "@/components/InfoHint";
import { Panel, PanelHeader, SectionHeading } from "@/components/Panel";
import { PageBody, Problem, Quiet, Stat, StateDot } from "@/components/ventures/PageBody";
import { useApi } from "@/hooks/useApi";
import type { Venture } from "@/lib/api";
import { ventureApi, type Audit as AuditDoc, type AuditFinding } from "@/lib/api/ventures";
import { count, when } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";

/**
 * WHAT IS WRONG WITH THIS SITE, WITH THE EVIDENCE ATTACHED.
 *
 * THERE IS NO SCORE AND THERE WILL NOT BE ONE. A number out of a hundred hides
 * which of its inputs moved: a site that went from 74 to 68 tells you nothing
 * you can act on, and every finding here already names the pages it is about
 * and the test that produced it. The server says so in its own sentence and it
 * is printed rather than paraphrased.
 *
 * THE CRAWL IS A SURVEY, NOT AN INDEX. Sixty pages from the home page
 * outwards, obeying robots, with a two-minute ceiling — so "nothing wrong
 * here" means nothing wrong in what was reached. Every count on this page is
 * read beside `pages`, and the Search Console join says out loud how many
 * ranked pages the crawl never got to. A page that says "0 errors" over a
 * crawl that reached four pages is the lie this layout is arranged to avoid.
 *
 * RUNNING ONE TAKES A MINUTE OR TWO and the request is held open for all of
 * it. So the press starts the POST and ALSO polls the stored document: if the
 * long request is dropped by something in between, the crawl still finished on
 * the server and the poll finds it. Whichever arrives first with a timestamp
 * that is not the old one wins.
 */
const POLL_MS = 6_000;

export function Audit({ venture }: { venture: Venture }) {
  const { data, error, loading, setData, reload } = useApi(
    () => ventureApi.audit(venture.slug),
    [venture.slug],
  );
  const history = useApi(() => ventureApi.auditHistory(venture.slug), [venture.slug]);
  const [running, setRunning] = useState(false);
  const [since, setSince] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  const stop = useRef(false);

  /* A seconds counter rather than a bar: nothing on the wire reports progress
     through a crawl, and a bar that moves on a timer is a bar that is making
     it up. */
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => setSince((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [running]);

  useEffect(() => () => void (stop.current = true), []);

  async function run() {
    const was = data?.ts ?? null;
    setRunning(true);
    setSince(0);
    setFailed(null);
    stop.current = false;

    const poll = async () => {
      while (!stop.current) {
        await new Promise((r) => setTimeout(r, POLL_MS));
        if (stop.current) return null;
        try {
          const doc = await ventureApi.audit(venture.slug);
          if (doc.ts !== was) return doc;
        } catch {
          /* A 404 while nothing has ever been stored is the ordinary state
             here, not a failure worth reporting on top of the run. */
        }
      }
      return null;
    };

    try {
      const doc = await Promise.race([
        ventureApi.runAudit(venture.slug),
        poll(),
      ]);
      if (doc) setData(doc);
      else reload();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
      reload();
    } finally {
      stop.current = true;
      setRunning(false);
      history.reload();
    }
  }

  const runs = history.data?.runs ?? [];

  return (
    <PageBody>
      <section>
        <SectionHeading
          meta={data && when(data.ts, { year: true })}
          info={data && (
            <>
              <p>{plain(data.summary.scoreNote)}</p>
              <p className="text-muted-foreground">{crawlNote(data)}</p>
            </>
          )}
          actions={
            <Button size="sm" variant="outline" disabled={running || !venture.website} onClick={() => void run()}>
              <Play className="size-3.5" strokeWidth={1.7} />
              {running ? "Crawling…" : data ? "Run again" : "Run audit"}
            </Button>
          }
        >
          SEO audit
        </SectionHeading>

        {!venture.website && <Quiet className="mt-2">{venture.name} has no website, so there is nothing to crawl.</Quiet>}

        {running && (
          <p role="status" className="surface type-small text-muted-foreground mt-3 rounded-xl px-4 py-3">
            Crawling {venture.host ?? venture.website}, {since}s so far. It fetches up to {data?.limits.pages ?? 60} pages
            from the home page outwards with a pause between each, so a minute or two is normal. Leaving this tab does not
            stop it; the finished audit is stored and will be here when you come back.
          </p>
        )}

        {failed && !running && <Problem className="mt-3">{failed}</Problem>}

        {/* The 404 for "never audited" carries the server's own sentence,
            which already says what to press. It is shown as the state it is
            rather than as an error. */}
        {!data && !running && error && <Quiet className="mt-2">{plain(error)}</Quiet>}
        {!data && !running && !error && loading && <Quiet className="mt-2">Reading the last audit…</Quiet>}

        {data && <Summary doc={data} />}
      </section>

      {data && (
        <div className="grid items-start gap-x-4 gap-y-8 xl:grid-cols-[minmax(0,1.9fr)_minmax(320px,1fr)]">
          <div className="flex min-w-0 flex-col gap-8">
            <Findings doc={data} />
            <SearchJoin doc={data} />
          </div>
          <div className="flex min-w-0 flex-col gap-8">
            <SiteChecks doc={data} />
            <History runs={runs} note={history.data?.note ?? null} error={history.error} current={data.ts} />
          </div>
        </div>
      )}
      {!data && <History runs={runs} note={history.data?.note ?? null} error={history.error} current={null} />}
    </PageBody>
  );
}

/* ------------------------------------------------------------------ parts */

function History({ runs, note, error, current }: {
  runs: { id: number | string; ts: string; pages: number; issues: number }[];
  note: string | null;
  error: string | null;
  current: string | null;
}) {
  return (
    <section>
      <SectionHeading className="mb-3" info={note && <p>{plain(note)}</p>}>Every run</SectionHeading>
      {runs.length ? (
        <Panel as="div" className="py-3 sm:py-3.5">
          {runs.map((r) => (
            <div key={r.id} className={cn("type-small flex min-h-8 items-center gap-3", r.ts === current && "font-medium")}>
              <span className="min-w-0 flex-1 truncate">{when(r.ts, { year: true })}</span>
              <span className="text-muted-foreground shrink-0 tabular-nums">{r.pages} pages</span>
              <span className="text-muted-foreground w-18 shrink-0 text-right tabular-nums">
                {r.issues} {r.issues === 1 ? "issue" : "issues"}
              </span>
            </div>
          ))}
        </Panel>
      ) : (
        <Quiet>{error ? plain(error) : "Nothing has been run yet."}</Quiet>
      )}
    </section>
  );
}

function crawlNote(doc: AuditDoc): string {
  const reach =
    doc.crawl.stoppedBecause === "the site was crawled to its end"
      ? `The crawl reached the end of the site: ${doc.crawl.reached} pages in ${Math.round(doc.crawl.ms / 1000)}s.`
      : `The crawl stopped because ${doc.crawl.stoppedBecause}: ${doc.crawl.reached} pages reached, ${doc.crawl.queuedButNotReached} found and not fetched. Every count here is about the pages that were reached.`;
  const blocked = doc.crawl.blockedByRobots.length;
  return plain(blocked ? `${reach} ${blocked} ${blocked === 1 ? "URL was" : "URLs were"} left alone because robots.txt says so.` : reach);
}

function Summary({ doc }: { doc: AuditDoc }) {
  const ended = doc.crawl.stoppedBecause === "the site was crawled to its end";
  return (
    <div className="mt-3 grid grid-cols-2 gap-4 max-sm:gap-2.5 lg:grid-cols-4">
      <Stat label="Pages reached" value={count(doc.summary.pages)} note={ended ? "the whole site" : `${doc.crawl.queuedButNotReached} more not fetched`} />
      <Stat label="Errors" value={count(doc.summary.errors)} tone={doc.summary.errors > 0 ? "bad" : undefined} />
      <Stat label="Warnings" value={count(doc.summary.warnings)} tone={doc.summary.warnings > 0 ? "warn" : undefined} />
      <Stat label="Notices" value={count(doc.summary.notices)} />
    </div>
  );
}

function SiteChecks({ doc }: { doc: AuditDoc }) {
  return (
    <section>
      <SectionHeading className="mb-3" info={<p>Four checks that are about the whole site rather than about a page.</p>}>
        The site itself
      </SectionHeading>
      <Panel as="div" className="flex flex-col gap-4">
        <Check
          title="robots.txt"
          state={doc.robots.present ? "ok" : "warn"}
          head={
            doc.robots.present
              ? `Served, HTTP ${doc.robots.status ?? "-"} · ${doc.robots.rules.length} ${doc.robots.rules.length === 1 ? "rule" : "rules"} for “${doc.robots.agent ?? "*"}”`
              : "No robots.txt. Not a fault: everything is allowed by default."
          }
          note={[
            doc.robots.sitemaps.length > 0
              ? `Names ${doc.robots.sitemaps.length} ${doc.robots.sitemaps.length === 1 ? "sitemap" : "sitemaps"}.`
              : null,
            doc.robots.note,
          ]}
        />
        <Check
          title="Sitemap"
          state={doc.sitemap.found ? "ok" : "warn"}
          head={
            doc.sitemap.found
              ? `${doc.sitemap.found} · ${doc.sitemap.urls ?? "an unknown number of"} URLs`
              : `Not found. ${doc.sitemap.checked.length} ${doc.sitemap.checked.length === 1 ? "address was" : "addresses were"} tried.`
          }
          note={[doc.sitemap.note]}
        />
        <Check
          title="HTTPS"
          state={
            doc.https.httpRedirectsToHttps === true
              ? "ok"
              : doc.https.httpRedirectsToHttps === false
                ? "bad"
                : "off"
          }
          head={
            doc.https.httpRedirectsToHttps === null
              ? "Could not be tested."
              : doc.https.httpRedirectsToHttps
                ? "http redirects to https."
                : "http does not redirect to https."
          }
          note={[doc.https.note]}
        />
        <Check
          title="Canonical host"
          state={
            doc.canonicalHost.answered === null
              ? "off"
              : doc.canonicalHost.answered.replace(/\/$/, "") === doc.canonicalHost.requested.replace(/\/$/, "")
                ? "ok"
                : "warn"
          }
          head={
            doc.canonicalHost.answered
              ? `${doc.canonicalHost.requested} → ${doc.canonicalHost.answered}`
              : `${doc.canonicalHost.requested} did not answer.`
          }
          note={[doc.canonicalHost.note]}
        />
      </Panel>

      {doc.links.broken.length > 0 && (
        <Panel as="div" className="mt-4">
          <PanelHeader title="Broken links" meta={doc.links.broken.length} info={doc.links.note && <p>{plain(doc.links.note)}</p>} />
          <div className="mt-1.5">
            {doc.links.broken.map((b) => (
              <div key={b.url} className="type-small flex min-h-7 items-center gap-2.5">
                <span className="text-bad-ink w-8 shrink-0 tabular-nums">{b.status || "-"}</span>
                <PageLink url={b.url} className="flex-1" />
                <span className="type-meta text-muted-foreground shrink-0">
                  from {b.linkedFrom.length} {b.linkedFrom.length === 1 ? "page" : "pages"}
                </span>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </section>
  );
}

function Findings({ doc }: { doc: AuditDoc }) {
  const groups = [
    { key: "error" as const, label: "Errors", tone: "destructive" as const, rows: doc.bySeverity.error },
    { key: "warning" as const, label: "Warnings", tone: "warn" as const, rows: doc.bySeverity.warning },
    { key: "notice" as const, label: "Notices", tone: "muted" as const, rows: doc.bySeverity.notice },
  ].filter((g) => g.rows.length);

  if (!groups.length)
    return (
      <section>
        <SectionHeading className="mb-1">Findings</SectionHeading>
        <Quiet>
          Nothing was found wrong with the {doc.summary.pages} pages this crawl reached. That is not the same as a clean
          site: pages further in than the crawl went were never looked at.
        </Quiet>
      </section>
    );

  return (
    <section>
      <SectionHeading className="mb-3">Findings</SectionHeading>
      <div className="flex flex-col gap-4">
        {groups.map((g) => (
          <Panel as="div" key={g.key}>
            <div className="flex min-h-7 items-center gap-2">
              <Badge variant={g.tone}>{g.label}</Badge>
              <span className="type-meta text-muted-foreground">
                {g.rows.reduce((n, f) => n + f.count, 0)} across {g.rows.length} {g.rows.length === 1 ? "check" : "checks"}
              </span>
            </div>
            <div className="mt-2 flex flex-col gap-4">
              {g.rows.map((f) => <FindingRow key={f.code} finding={f} />)}
            </div>
          </Panel>
        ))}
      </div>
    </section>
  );
}

function FindingRow({ finding }: { finding: AuditFinding }) {
  const [open, setOpen] = useState(false);
  const shown = open ? finding.pages : finding.pages.slice(0, 4);
  return (
    <div>
      <div className="flex items-start gap-1.5">
        <h3 className="type-card">{plain(finding.what)}</h3>
        {/* What the verdict was computed from, so it can be argued with. */}
        <InfoHint label={`How “${finding.what}” was checked`} className="-my-0.5">
          <p>{plain(finding.evidence)}</p>
        </InfoHint>
        <span className="type-meta text-muted-foreground ml-auto shrink-0 pt-0.5 tabular-nums">
          {finding.count} {finding.count === 1 ? "page" : "pages"}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
        {shown.map((p) => <PageLink key={p} url={p} />)}
        {finding.pages.length > 4 && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="type-small text-muted-foreground hover:text-foreground decoration-foreground/25 underline underline-offset-[3px]"
          >
            {open ? "Fewer" : `${finding.pages.length - 4} more`}
          </button>
        )}
      </div>
      {finding.count > finding.pages.length && (
        <p className="type-meta text-muted-foreground mt-1">
          {finding.count - finding.pages.length} more pages are counted here and not listed. The list is capped so one bad
          template does not print sixty URLs.
        </p>
      )}
    </div>
  );
}

/**
 * THE ONE JOIN ON THIS PAGE. A crawl finds faults; Search Console knows which
 * pages anybody actually sees. Together they say which fault is worth the
 * afternoon, and the server's note is kept WORD FOR WORD because most of
 * what it says is about what is NOT here.
 */
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_84px_60px_64px_minmax(90px,150px)] items-baseline gap-x-4";

function SearchJoin({ doc }: { doc: AuditDoc }) {
  const { note, ranked } = doc.search;
  return (
    <section>
      <SectionHeading className="mb-3" info={ranked.length > 0 && <p>{plain(note)}</p>}>Against what Google shows</SectionHeading>
      {ranked.length > 0 ? (
        <Panel as="div">
          <div className={cn(COLUMNS, "type-meta text-muted-foreground pb-1")}>
            <span>Page</span>
            <span className="text-right">Impressions</span>
            <span className="hidden text-right sm:block">Clicks</span>
            <span className="hidden text-right sm:block">Position</span>
            <span className="hidden sm:block">Issues</span>
          </div>
          {ranked.map((r) => (
            <div key={r.page} className={cn(COLUMNS, "type-small py-1.5")}>
              <PageLink url={r.page} />
              <span className="text-right tabular-nums">{count(r.impressions)}</span>
              <span className="hidden text-right tabular-nums sm:block">{count(r.clicks)}</span>
              <span className="text-muted-foreground hidden text-right tabular-nums sm:block">{r.position === null ? "unranked" : r.position}</span>
              <span className="text-muted-foreground hidden truncate sm:block" title={r.issues.join(", ")}>{r.issues.join(", ")}</span>
              <span className="type-meta text-muted-foreground col-span-2 sm:hidden">
                {count(r.clicks)} clicks, {r.position === null ? "unranked" : `position ${r.position}`}{r.issues.length ? `, ${r.issues.join(", ")}` : ""}
              </span>
            </div>
          ))}
        </Panel>
      ) : (
        <Quiet>{plain(note)}</Quiet>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ chrome */

const STATE_WORD = { ok: "fine", warn: "worth a look", bad: "a problem", off: "not known" };

function Check({ title, state, head, note }: {
  title: string;
  state: "ok" | "warn" | "bad" | "off";
  head: string;
  note: (string | null)[];
}) {
  return (
    <div>
      <div className="flex items-center gap-2">
        <StateDot state={state} />
        <h3 className="type-card">{title}</h3>
        <span className="sr-only">{STATE_WORD[state]}</span>
      </div>
      <p className="type-small mt-0.5 pl-3.5 break-words">{head}</p>
      {note.some(Boolean) && <p className="type-meta text-muted-foreground mt-0.5 pl-3.5">{plain(note.filter(Boolean).join(" "))}</p>}
    </div>
  );
}

/** A page the crawl reached, as a link to the real thing. The origin is
 *  dropped: sixty rows that all start with the same https://host are sixty
 *  rows whose first thirty characters carry no information. */
function PageLink({ url, className }: { url: string; className?: string }) {
  let shown = url;
  try {
    const u = new URL(url);
    shown = `${u.pathname}${u.search}` || "/";
  } catch {
    /* Not a URL this browser can parse: show it whole rather than guess. */
  }
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      title={url}
      className={cn("type-small text-muted-foreground hover:text-foreground min-w-0 truncate", className)}
    >
      {shown}
    </a>
  );
}
