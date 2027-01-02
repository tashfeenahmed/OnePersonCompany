/**
 * GROWTH BOARDS: checkout, who buys, renewals, next winner, did it work.
 *
 * NO CREDENTIAL AND NO PLUGIN OF ITS OWN. It reads the buyers' visits with the
 * OpenPanel or Umami login and every other figure from tables the other areas
 * filled. So it has no collector entry either: one under either plugin would
 * replace the collector that reads the sites. It runs its own quarter-hour timer, which
 * does nothing once every finished day is read.
 */
import type { IntegrationManifest } from "../manifest.ts";
import { startGrowthTimer } from "./collect.ts";
import { growthBoardRoutes } from "./routes.ts";
import { PACKS, SKILLS } from "./skills.ts";

export const manifest: IntegrationManifest = {
  id: "growthboards",
  routes: [{ path: "/api/growthboards", app: growthBoardRoutes }],
  skills: SKILLS,
  packs: PACKS,
  onStart: startGrowthTimer,
};
