/**
 * WEBSITE TRAFFIC, ONE SOURCE PER SITE: Umami's websites and OpenPanel's web
 * projects as one list.
 *
 * WHY THIS EXISTS. Moving from one analytics product to the other means both
 * tags on the site for a while, and both then count the same visits. Adding
 * them doubles the traffic; showing whichever was read last makes it jump.
 *
 * THE RULE. A site is OpenPanel's as soon as OpenPanel has measured a visit on
 * it, and then every Umami website of the same venture is left out, not added.
 * Without a venture the same rule applies per hostname. Until that first visit
 * Umami's figure stands, because a tag that is not live yet has nothing to
 * say. What was left out is listed in `replaced`, with the reason.
 *
 * APPS AND SERVERS ARE NOT WEBSITES. OpenPanel's other projects are in `apps`,
 * outside the portfolio.
 */
import { Hono } from "hono";
import { ventureRow, ventureRows, type VentureRow } from "../../db.ts";
import { hostOf, sameSite, ventureForHost } from "../../shared/host.ts";
import { linkIndex, linkedEntities, normaliseEntity } from "../ventures/links.ts";
import { openPanelProjects, openPanelWindows } from "./openpanel-store.ts";
import { openPanelSites, type OpenPanelSite } from "./openpanel-route.ts";
import { umamiDaysSince, umamiWebsites } from "./store.ts";
import { daysAsked, portfolioOf, umamiSites, type TrafficSite } from "./umami-route.ts";

export type TrafficSource = "umami" | "openpanel";
export const SOURCE_NAMES: Record<TrafficSource, string> = { umami: "Umami", openpanel: "OpenPanel" };

/** One website, by the key its own source and the web_* tables use. */
export type SiteRef = {
  source: TrafficSource;
  account_id: number;
  website_id: string;
  name: string | null;
  domain: string | null;
};
export type Replaced = SiteRef & { why: string };

/**
 * Which websites count, and which Umami ones OpenPanel has taken over.
 *
 * Reads three small tables and no figures, so everything that needs to know
 * "which site is this venture's" can ask it.
 */
export function chosenSites(): { sites: SiteRef[]; replaced: Replaced[] } {
  const measured = new Set(openPanelWindows().map((w) => `${w.account_id}:${w.entity}`));
  const panel: SiteRef[] = openPanelProjects()
    .filter((p) => p.kind === "web" && measured.has(`${p.account_id}:${p.entity}`))
    .map((p) => ({ source: "openpanel", account_id: p.account_id, website_id: p.entity, name: p.name, domain: hostOf(p.domain) }));
  const umami: SiteRef[] = umamiWebsites().map((s) => ({
    source: "umami", account_id: s.account_id, website_id: s.website_id, name: s.name, domain: s.domain,
  }));
  if (!panel.length || !umami.length) return { sites: [...panel, ...umami], replaced: [] };

  const ventures = ventureRows();
  const links = { umami: linkIndex("umami"), openpanel: linkIndex("openpanel") };
  const ownersOf = (s: SiteRef): string[] => {
    const linked = links[s.source].get(normaliseEntity(s.website_id));
    if (linked?.length) return linked;
    const byHost = ventureForHost(s.domain, ventures);
    return byHost ? [byHost.id] : [];
  };
  const taken = new Set(panel.flatMap(ownersOf));
  const hosts = new Set(panel.map((s) => s.domain).filter(Boolean));
  const names = new Map(ventures.map((v) => [v.id, v.name]));

  const replaced: Replaced[] = [];
  const kept = umami.filter((s) => {
    const venture = ownersOf(s).find((id) => taken.has(id));
    const host = hostOf(s.domain);
    const why = venture
      ? `${names.get(venture) ?? "This venture"} is measured by OpenPanel, so Umami is not added to it.`
      : host && hosts.has(host)
        ? `${host} is measured by OpenPanel, so Umami is not added to it.`
        : null;
    if (why) replaced.push({ ...s, why });
    return !why;
  });
  return { sites: [...panel, ...kept], replaced };
}

/** The websites one venture has linked, after that choice. A Umami link whose
 *  website the last collection did not list is kept: its rows are still here. */
export function linkedSites(ventureId: string, chosen = chosenSites()): SiteRef[] {
  const linked = (source: TrafficSource) => {
    const want = linkedEntities(ventureId, source);
    const keys = new Set(want.map(normaliseEntity));
    const found = chosen.sites.filter((s) => s.source === source && keys.has(normaliseEntity(s.website_id)));
    return { want, found };
  };
  const { found: panel } = linked("openpanel");
  const { want, found: umami } = linked("umami");
  if (panel.length) return [...panel, ...umami];
  const known = new Set([...chosen.sites, ...chosen.replaced].map((s) => normaliseEntity(s.website_id)));
  return [
    ...umami,
    ...want
      .filter((e) => !known.has(normaliseEntity(e)))
      .map((e): SiteRef => ({ source: "umami", account_id: 0, website_id: e, name: null, domain: null })),
  ];
}

/** The venture's Umami websites that OpenPanel has taken over. Their figures
 *  are never added to OpenPanel's, but an event only they hold is still held. */
export const replacedSitesOf = (v: VentureRow, chosen = chosenSites()): Replaced[] => {
  const linked = new Set(linkedEntities(v.id, "umami").map(normaliseEntity));
  return chosen.replaced.filter((s) => linked.has(normaliseEntity(s.website_id)) || sameSite(v.host ?? v.website, s.domain));
};

/** The links first, because a link is a decision; failing those, the sites on
 *  the venture's own host. */
export function sitesOfVenture(v: VentureRow, chosen = chosenSites()): SiteRef[] {
  const linked = linkedSites(v.id, chosen);
  return linked.length ? linked : chosen.sites.filter((s) => sameSite(v.host ?? v.website, s.domain));
}

export const sourceOfSite = (websiteId: string): TrafficSource =>
  openPanelProjects().some((p) => p.entity === websiteId) ? "openpanel" : "umami";

/* ------------------------------------------------------------- document */

export type SourcedSite = TrafficSite & { source: TrafficSource; measuredFrom: string | null; missing?: string | null };

export function trafficDocument(days: number) {
  const { sites, replaced } = chosenSites();
  const key = (source: string, account: number, id: string) => `${source}:${account}:${id}`;
  const projects = openPanelSites(days);
  const held = new Map<string, SourcedSite>([
    ...umamiSites(days).map((s) => [key("umami", s.accountId, s.entity), { ...s, source: "umami", measuredFrom: null }] as const),
    ...projects.map((s) => [key("openpanel", s.accountId, s.entity), { ...s, source: "openpanel" }] as const),
  ]);
  const websites = sites.flatMap((s) => held.get(key(s.source, s.account_id, s.website_id)) ?? []);
  /* Umami's line keeps the days of a website that has since been removed
     there, exactly as /api/umami does, unless OpenPanel has taken over. */
  const gone = new Set(replaced.map((r) => `${r.account_id}:${r.website_id}`));
  const dayRows = [
    ...umamiDaysSince(days).filter((d) => !gone.has(`${d.account_id}:${d.website_id}`)),
    ...websites.filter((w) => w.source === "openpanel").flatMap((w) => w.days),
  ];
  const used = (["openpanel", "umami"] as const).filter((s) => websites.some((w) => w.source === s));
  return {
    websites,
    portfolio: { ...portfolioOf(websites, dayRows), sources: used },
    apps: projects
      .filter((p): p is OpenPanelSite => p.kind !== "web")
      .map((p) => ({ ...p, source: "openpanel" as const })),
    /* Installed, and with nothing to count yet: named, so that it is not taken
       for a site with no visitors or for one that is not linked. */
    unmeasured: projects
      .filter((p) => p.kind === "web" && !p.window)
      .map((p) => ({ entity: p.entity, name: p.name, domain: p.domain, why: p.missing ?? "No visit has been read for it yet." })),
    replaced: replaced.map((r) => ({
      source: r.source, accountId: r.account_id, entity: r.website_id, name: r.name, domain: r.domain, why: r.why,
    })),
    notes: {
      source:
        "Each website names the product that counted it in `source`. A venture measured by both is OpenPanel's figure " +
        "alone; the Umami websites that were left out are in `replaced`.",
      apps: "App and server projects are not website traffic and are in no total here. Quote them on their own.",
      measuredFrom:
        "`measuredFrom` is the first day OpenPanel counted. A window that starts before it covers fewer days than it says.",
      days:
        "Umami's days are in its instance's timezone and OpenPanel's in its organisation's. Neither is necessarily UTC.",
    },
  };
}

export const trafficRoutes = new Hono();
trafficRoutes.get("/", (c) => c.json(trafficDocument(daysAsked(c.req.query("days")))));

/** One venture's websites, and its app and server projects beside them. */
trafficRoutes.get("/ventures/:ventureKey", (c) => {
  const v = ventureRow(c.req.param("ventureKey"));
  if (!v) return c.json({ error: "No venture by that id or slug." }, 404);
  const doc = trafficDocument(daysAsked(c.req.query("days")));
  const mine = new Set(sitesOfVenture(v).map((s) => `${s.source}:${s.website_id}`));
  const panels = new Set(linkedEntities(v.id, "openpanel").map(normaliseEntity));
  const websites = doc.websites.filter((w) => mine.has(`${w.source}:${w.entity}`));
  const apps = doc.apps.filter((a) => panels.has(normaliseEntity(a.entity)));
  const unmeasured = doc.unmeasured.filter((p) => panels.has(normaliseEntity(p.entity)));
  return c.json({
    venture: { id: v.id, slug: v.slug, name: v.name },
    websites,
    apps,
    unmeasured,
    replaced: doc.replaced.filter((r) => linkedEntities(v.id, r.source).some((e) => normaliseEntity(e) === normaliseEntity(r.entity))),
    why:
      websites.length || apps.length || unmeasured.length
        ? null
        : `No OpenPanel project or Umami website is linked to ${v.name} or on its host, so its traffic is not measured.`,
    notes: doc.notes,
  });
});
