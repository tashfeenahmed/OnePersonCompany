/**
 * OpenPanel: every project, computed on read from what was collected.
 *
 * THE PROJECT'S KIND DECIDES WHAT MAY BE ADDED. Only the web projects are in
 * `portfolio`; an app's screens and a server's events are listed with the same
 * figures and are never put into a number called website traffic.
 *
 * NOTHING HERE CALLS OPENPANEL. A page load reads this box's own tables.
 */
import { Hono } from "hono";
import { accountRows, ventureRows } from "../../db.ts";
import { groupBy } from "../../shared/group.ts";
import { dimensionsOf, eventsOf } from "../webanalytics/store.ts";
import { linkIndex, normaliseEntity } from "../ventures/links.ts";
import {
  journeysOf,
  openPanelDaysSince,
  openPanelProjects,
  openPanelTop,
  openPanelWindows,
  type OpenPanelProjectRow,
} from "./openpanel-store.ts";
import { bouncesOf, type Flow, type Funnel, type ProjectKind } from "./openpanel.ts";
import { WINDOW_DAYS } from "./umami.ts";
import { daysAsked, delta, portfolioOf, type TrafficSite } from "./umami-route.ts";

export const openPanelRoutes = new Hono();

export type OpenPanelSite = TrafficSite & {
  kind: ProjectKind | null;
  /** The first day it measured. Nothing before it is known. */
  measuredFrom: string | null;
  /** Why this project's last read failed, wholly or in part. */
  error: string | null;
  /** Why it has no window, or a null in it, although it is installed. */
  missing: string | null;
};

const keyOf = (r: { account_id: number; entity: string }) => `${r.account_id}:${r.entity}`;

/** Every project in the shape `/api/umami` gives a website, so that whatever
 *  can draw one can draw the other. */
export function openPanelSites(days: number): OpenPanelSite[] {
  const labels = new Map(accountRows("openpanel").map((a) => [a.id, a.label]));
  const windows = new Map(openPanelWindows().map((w) => [keyOf(w), w]));
  const daysBy = groupBy(openPanelDaysSince(days), keyOf);
  const topBy = groupBy(openPanelTop(), (t) => `${keyOf(t)}:${t.kind}`);
  const ranking = (k: string, kind: string) =>
    (topBy.get(`${k}:${kind}`) ?? []).map((t) => ({ name: t.name, count: t.count }));

  return openPanelProjects().map((p) => {
    const k = keyOf(p);
    const w = windows.get(k);
    const window = w
      ? {
          days: w.window_days,
          start: w.start_day,
          end: w.end_day,
          pageviews: w.pageviews,
          visitors: w.visitors,
          visits: w.sessions,
          bounces: bouncesOf(w.bounce_rate, w.sessions),
          totaltime: null,
          bounceRate: w.bounce_rate,
          avgVisitSeconds: w.avg_seconds,
          seenAt: w.seen_at,
        }
      : null;
    const previous =
      w && (w.prev_pageviews !== null || w.prev_sessions !== null)
        ? {
            pageviews: w.prev_pageviews,
            visitors: w.prev_visitors,
            visits: w.prev_sessions,
            bounces: bouncesOf(w.prev_bounce_rate, w.prev_sessions),
            totaltime: null,
            bounceRate: w.prev_bounce_rate,
            avgVisitSeconds: w.prev_avg_seconds,
          }
        : null;
    const referrers = dimensionsOf(p.entity, WINDOW_DAYS, 0).filter(
      (r) => r.account_id === p.account_id && r.dimension === "referrer",
    );
    return {
      accountId: p.account_id,
      account: labels.get(p.account_id) ?? `#${p.account_id}`,
      entity: p.entity,
      websiteId: p.entity,
      name: p.name,
      domain: p.domain ? p.domain.replace(/^https?:\/\//i, "").replace(/\/.*$/, "") : null,
      seenAt: p.seen_at,
      kind: p.kind,
      measuredFrom: p.first_day,
      error: p.error,
      missing: p.missing,
      window,
      previous,
      deltas: window &&
        previous && {
          pageviews: delta(window.pageviews, previous.pageviews),
          visitors: delta(window.visitors, previous.visitors),
          visits: delta(window.visits, previous.visits),
          bounceRate: delta(window.bounceRate, previous.bounceRate),
          avgVisitSeconds: delta(window.avgVisitSeconds, previous.avgVisitSeconds),
        },
      days: (daysBy.get(k) ?? []).map((d) => ({ day: d.day, pageviews: d.pageviews, sessions: d.sessions ?? 0 })),
      top: {
        pages: ranking(k, "url"),
        referrers: referrers.map((r) => ({ name: r.value, count: r.count })),
        referrersFrom: "web_dimensions",
        referrersDepth: referrers.length,
        events: ranking(k, "event"),
      },
    };
  });
}

/** Which ventures each project is linked to, for the lists that name them. */
function ventureNames() {
  const index = linkIndex("openpanel");
  const names = new Map(ventureRows().map((v) => [v.id, { id: v.id, slug: v.slug, name: v.name }]));
  return (entity: string) => (index.get(normaliseEntity(entity)) ?? []).flatMap((id) => names.get(id) ?? []);
}

const NOTES = {
  window:
    `The last ${WINDOW_DAYS} complete days against the ${WINDOW_DAYS} before them, in the timezone set on ` +
    "the OpenPanel organisation. `previous` is null when the project began measuring inside that earlier window.",
  kinds:
    "`portfolio` adds the web projects only. App and server projects are listed with their own figures: an app's " +
    "screens are not a website's page views, and one person may be in both.",
  visitors: "Visitors are de-duplicated per project over the window and never added across projects or days.",
  bounce: "The bounce rate and the average visit are OpenPanel's own. Its average leaves out sessions with no length.",
  referrers: "Referrers, countries and devices count sessions. Pages count page views.",
  missing: "`window: null` means not measured: no visit has reached that project yet, or it has not been read yet. " +
    "`missing` says why an installed project has no window (its events carry no session) or no views (it never sends screen_view, or sends it outside its sessions).",
};

openPanelRoutes.get("/", (c) => {
  const projects = openPanelSites(daysAsked(c.req.query("days")));
  const venturesOf = ventureNames();
  const web = projects.filter((p) => p.kind === "web");
  return c.json({
    projects: projects.map((p) => ({ ...p, ventures: venturesOf(p.entity) })),
    portfolio: portfolioOf(web, web.flatMap((p) => p.days)),
    summary: {
      projects: projects.length,
      web: web.length,
      app: projects.filter((p) => p.kind === "app").length,
      server: projects.filter((p) => p.kind === "server").length,
      unknown: projects.filter((p) => p.kind === null).length,
      failing: projects.filter((p) => p.error).length,
    },
    notes: NOTES,
  });
});

openPanelRoutes.get("/entities", (c) => {
  const labels = new Map(accountRows("openpanel").map((a) => [a.id, a.label]));
  return c.json({
    entities: openPanelProjects().map((p: OpenPanelProjectRow) => ({
      plugin: "openpanel",
      entity: p.entity,
      label: p.name,
      host: p.domain,
      kind: p.kind,
      account: labels.get(p.account_id) ?? `#${p.account_id}`,
    })),
  });
});

/** One project's audience, events and journeys. */
openPanelRoutes.get("/projects/:entity", (c) => {
  const entity = c.req.param("entity");
  const site = openPanelSites(daysAsked(c.req.query("days"))).find((p) => normaliseEntity(p.entity) === normaliseEntity(entity));
  if (!site) return c.json({ error: "No OpenPanel project with that id has been collected." }, 404);
  const audience = groupBy(
    dimensionsOf(site.entity, WINDOW_DAYS, 0).filter((r) => r.dimension !== "referrer"),
    (r) => r.dimension,
  );
  const journeys = new Map(journeysOf(site.entity).map((j) => [j.kind, j]));
  const journey = <T>(kind: "flow" | "funnel") => {
    const j = journeys.get(kind);
    return j ? { startDay: j.start_day, endDay: j.end_day, ...(JSON.parse(j.body) as T) } : null;
  };
  return c.json({
    project: { ...site, ventures: ventureNames()(site.entity) },
    audience: [...audience].map(([dimension, rows]) => ({
      dimension,
      counts: rows[0]!.counts,
      values: rows.slice(0, 20).map((r) => ({ name: r.value, count: r.count })),
    })),
    events: eventsOf(site.entity, WINDOW_DAYS).map((e) => ({
      event: e.event_name,
      occurrences: e.occurrences,
      sessions: e.participants,
      sessionsMissing: e.participants_error,
    })),
    flow: journey<Flow>("flow"),
    funnel: journey<Funnel>("funnel"),
    notes: {
      ...NOTES,
      flow: "What sessions did next, step by step, from the start of the session. A step's sessions are OpenPanel's own count.",
      funnel:
        "The same session, in this order, within a day. It is measured when a linked venture has two or more conversion " +
        "events named under Integrations, Web analytics. Null means not measured.",
    },
  });
});
