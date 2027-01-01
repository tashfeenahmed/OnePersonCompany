import { Link } from "react-router-dom";
import { Sparkline } from "@/components/charts";
import { ago, count, duration, pct } from "@/components/integrations/format";
import { Note } from "@/components/integrations/Panel";
import { Panel, PanelHeader } from "@/components/Panel";
import { useApi } from "@/hooks/useApi";
import { reports, type UmamiWebsite } from "@/lib/api/reports";

/**
 * ONE VENTURE'S TRAFFIC AND ERRORS, at a glance.
 *
 * Its websites, then its app and server projects on lines of their own, then
 * its errors added over every linked project with the split under them. The
 * visitors are never added: not across sites, and not a site's to an app's.
 *
 * NOT MEASURED IS A SENTENCE, with where to fix it. A nought here would read
 * as a product nobody visits, or one that never fails.
 */
const NAMES = { umami: "Umami", openpanel: "OpenPanel" } as const;
const nameOf = (s: UmamiWebsite) => NAMES[s.source ?? "umami"];

/** "+12%", or nothing where there is no earlier window to compare. */
const change = (n: number | null | undefined) =>
  n === null || n === undefined ? "" : `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n)}%`;

function Missing({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <p className="text-muted-foreground type-small">
      {children}{" "}
      <Link to={`/ventures/${slug}/connections`} className="text-foreground underline underline-offset-2">
        Open connections
      </Link>
    </p>
  );
}

/** A source's figures on one surface: its name, who counted them, and the
 *  figures in a row with nothing drawn between them. */
function Figures({ title, by, items, children }: { title: string; by: string; items: { v: string; k: string; delta?: string }[]; children?: React.ReactNode }) {
  return <Panel as="div">
    <PanelHeader title={title} meta={by} />
    <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">{items.map(t => <div key={t.k} className="flex min-w-0 flex-col-reverse"><dt className="type-small text-muted-foreground">{t.k}{t.delta && <span className="type-meta"> {t.delta}</span>}</dt><dd className="type-figure-sm">{t.v}</dd></div>)}</dl>
    {children}
  </Panel>;
}
const Muted = ({ children }: { children: React.ReactNode }) => (
  <span className="text-muted-foreground">{children}</span>
);

export function Signals({ slug }: { slug: string }) {
  const traffic = useApi(() => reports.ventureTraffic(slug), [slug]);
  const errors = useApi(() => reports.ventureErrors(slug), [slug]);

  return (
    <div className="flex flex-col gap-4">
      <div>
        {traffic.error && <p className="text-destructive type-small">{traffic.error}</p>}
        {traffic.data?.why && <Missing slug={slug}>{traffic.data.why}</Missing>}
        {traffic.data?.websites.map((s) => <Website key={`${s.accountId}:${s.entity}`} site={s} />)}
        {traffic.data?.unmeasured.map((p) => (
          <p key={p.entity} className="text-muted-foreground mb-2 type-small">
            {p.domain ?? p.name} is not measured by OpenPanel. {p.why}
          </p>
        ))}
        {!!traffic.data?.apps.length && (
          <div className="flex flex-col gap-1.5">
            {traffic.data.apps.map((a) => (
              <div
                key={`${a.accountId}:${a.entity}`}
                className="surface type-small flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-5 py-3"
              >
                <span>{a.name}</span>
                <Muted>{a.kind ?? "kind not said"}, {nameOf(a)}</Muted>
                <span className="ml-auto tabular-nums">
                  {a.window
                    ? `${count(a.window.visitors)} visitors${a.window.pageviews === null ? " " : `, ${count(a.window.pageviews)} ${a.kind === "app" ? "screens" : "views"} `}in ${a.window.days} days`
                    : a.missing ? "Not measured" : "Not measured yet"}
                </span>
                {a.missing && <span className="text-muted-foreground w-full type-meta">{a.missing}</span>}
              </div>
            ))}
            <Note>Apps and servers are not website traffic, and are not added to it.</Note>
          </div>
        )}
        {!!traffic.data?.replaced.length && (
          <Note>
            {traffic.data.replaced.map((r) => r.domain ?? r.name ?? r.entity).join(", ")} is also in Umami. OpenPanel’s
            figure is used, and the two are not added.
          </Note>
        )}
      </div>

      <div>
        {errors.error && <p className="text-destructive type-small">{errors.error}</p>}
        {errors.data && !errors.data.errors && <Missing slug={slug}>{errors.data.why}</Missing>}
        {errors.data?.errors && <Errors group={errors.data.errors} />}
      </div>
    </div>
  );
}

function Website({ site }: { site: UmamiWebsite }) {
  const w = site.window;
  return (
    <div>
      {w ? (
        <Figures
          title={site.domain ?? site.name ?? "Website"}
          by={`${nameOf(site)}, last ${w.days} complete days`}
          items={[
            { v: count(w.visitors), k: "visitors", delta: change(site.deltas?.visitors) },
            { v: count(w.pageviews), k: "page views", delta: change(site.deltas?.pageviews) },
            { v: pct(w.bounceRate === null ? null : w.bounceRate / 100), k: "bounce rate" },
            { v: duration(w.avgVisitSeconds), k: "average visit" },
          ]}
        />
      ) : (
        <p className="text-muted-foreground type-small">{site.domain ?? site.name}, counted by {nameOf(site)}: not measured yet.</p>
      )}
      {w && site.missing && <Note>{site.missing}</Note>}
      {w && site.measuredFrom && w.start && site.measuredFrom > w.start && (
        <Note>Measured since {site.measuredFrom}, so this covers fewer than {w.days} days.</Note>
      )}
    </div>
  );
}

function Errors({ group }: { group: NonNullable<Awaited<ReturnType<typeof reports.ventureErrors>>["errors"]> }) {
  const reporting = group.projects.filter((p) => p.reporting);
  if (!reporting.length)
    return (
      <p className="text-muted-foreground type-small">
        {group.projects.map((p) => p.name).join(", ")} has never sent an error to GlitchTip, so nothing is known yet.
      </p>
    );
  return (
    <>
      <Figures
        title="Errors"
        by="GlitchTip"
        items={[
          { v: `${count(group.open)}${group.openCapped ? "+" : ""}`, k: "open errors" },
          { v: count(group.newLastWeek), k: "new in 7 days" },
          { v: count(group.eventsWeek), k: "times seen in 7 days", delta: change(group.changePct) },
        ]}
      >
      {group.days.length > 1 && (
        <div className="mt-4" title="Error events per day">
          <span className="text-muted-foreground type-meta">Errors per day, {group.days.length} days</span>
          <Sparkline series={group.days.map((d) => d.errors)} at={group.days.map((d) => `${d.day}T00:00:00Z`)} unit="count" />
        </div>
      )}
      <div className="mt-3 flex flex-col">
        {group.issues.slice(0, 6).map((i) => (
          <a
            key={i.id}
            href={i.link}
            target="_blank"
            rel="noreferrer noopener"
            className="hover:bg-control -mx-2 block rounded-lg px-2 py-1.5"
          >
            {/* The title is text from outside, and is only ever text here. */}
            <div className="truncate type-small">{i.title}</div>
            <div className="text-muted-foreground mt-0.5 type-meta">
              {i.level}, {i.projectName}, seen {count(i.events)} times, first {ago(i.firstSeen)}, last {ago(i.lastSeen)}
            </div>
          </a>
        ))}
      </div>
      <Note>
        {group.projects
          .map((p) => (p.reporting ? `${p.name}: ${count(p.open)} open` : `${p.name}: never reported`))
          .join(". ")}
        .
      </Note>
      </Figures>
    </>
  );
}
