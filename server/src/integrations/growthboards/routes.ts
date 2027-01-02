/** /api/growthboards: the five growth boards in one document. */
import { Hono } from "hono";
import { db } from "../../db.ts";
import { passRunning, runPass, shops } from "./collect.ts";
import { growthBoards } from "./docs.ts";

export const growthBoardRoutes = new Hono();

growthBoardRoutes.get("/", (c) => {
  const asked = Number(c.req.query("days") ?? 30);
  return c.json(growthBoards(Number.isInteger(asked) ? Math.min(Math.max(asked, 7), 180) : 30));
});

/** What has been read so far, for whoever wonders why a board is thin. */
growthBoardRoutes.get("/status", (c) =>
  c.json({
    running: passRunning(),
    shops: shops().map((s) => ({
      venture: s.venture, domain: s.domain, steps: s.steps, stepsFrom: s.named ? "settings" : "names",
      ...(db.prepare("SELECT COUNT(DISTINCT day) AS days, MIN(day) AS first, MAX(day) AS last FROM checkout_days WHERE website_id = ?").get(s.websiteId) as object),
      ...(db.prepare("SELECT COUNT(*) AS buyers FROM checkout_buyers WHERE website_id = ?").get(s.websiteId) as object),
    })),
  }));

growthBoardRoutes.post("/collect", async (c) => {
  const result = await runPass();
  return c.json(result, result.ok ? 200 : 503);
});
