/**
 * ERRORS: what is failing in the owner's products. One integration, GlitchTip,
 * which answers Sentry's API. It is an area of its own because nothing else
 * here measures failure from the inside: uptime asks whether a site answers,
 * and this asks what it threw when it did.
 */
import type { IntegrationManifest } from "../manifest.ts";
import type { MetricSeries } from "../../../../shared/insights.ts";
import { accountRows } from "../../db.ts";
import { inBackground } from "../../shared/background.ts";
import { linkIndex, normaliseEntity } from "../ventures/links.ts";
import { collectGlitchTip } from "./collect.ts";
import * as glitchtip from "./glitchtip.ts";
import { glitchTipRoutes } from "./routes.ts";
import { PACKS, SKILLS } from "./skills.ts";
import { errorData } from "./summary.ts";

/** A daily line per project that has thrown anything lately. The insights
 *  watch each one and raise an alert when a day is far above its own normal;
 *  a project with no errors all month has nothing to watch. */
export function errorSeries(): MetricSeries[] {
  const accounts = new Map(accountRows("glitchtip").filter((a) => a.connected).map((a) => [a.id, a]));
  const index = linkIndex("glitchtip");
  return errorData().projects
    .filter((p) => accounts.has(p.accountId) && p.days.some((d) => d.errors > 0))
    .map((p) => {
      const owners = index.get(normaliseEntity(p.entity)) ?? [];
      return {
        id: `glitchtip:${p.accountId}:${p.entity}:errors`,
        label: `${p.name} · errors`,
        source: "glitchtip",
        ventureId: owners.length === 1 ? owners[0]! : null,
        metric: "custom",
        unit: "errors",
        risesOnly: true,
        observedAt: p.seenAt,
        completeThrough: p.through ?? "",
        /* The first read brings sixty days at once. They are the baseline, and
           a bad day from before the connection is not news. */
        alertFrom: accounts.get(p.accountId)!.created_at.slice(0, 10),
        unavailable: accounts.get(p.accountId)?.last_error || p.error,
        points: p.days.map((d) => ({ day: d.day, value: d.errors })),
      };
    });
}

export const manifest: IntegrationManifest = {
  id: "errors",
  insightSources: errorSeries,

  plugins: {
    glitchtip: {
      secret: "glitchtip",
      fields: ["url", "token", "organization"],
      optional: ["organization"],
      verify: (values) => glitchtip.verify(values as glitchtip.Credentials),
    },
  },

  collectors: { glitchtip: inBackground(collectGlitchTip) },
  routes: [{ path: "/api/glitchtip", app: glitchTipRoutes }],
  skills: SKILLS,
  packs: PACKS,
};
