import type { Skill } from "../../skills/registry.ts";

export const SKILLS: Skill[] = [
  {
    id: "growth_boards",
    title: "Growth: checkout, buyers, renewals, products, changes",
    plugins: ["openpanel", "umami", "stripe"],
    about:
      "Five answers in one document. `checkouts`: people at each step to a sale, by device, plan and country, how " +
      "buyers arrived and how long they took. `renewals`: yearly customers by the month they are due, those already " +
      "leaving, and three forecasts. `products`: one row per business with visits, sign-ups, returns, sales and " +
      "money. `changes`: prices and releases with the seven days before and after, and `tracks` with each business's " +
      "daily line and what was live on it. Money is in `currency`.",
    rules: [
      "A step counts PEOPLE in the window, so a person who came on two days is one. Plans and reasons count TIMES, not people.",
      "`renewals.forecast` is arithmetic on three stay rates nobody has measured yet. Never quote one as expected income.",
      "`sure: false` on a change means the difference is within what luck would give. Say so; do not call it better or worse.",
      "`mixed: true` means a price and a release changed inside the same two weeks, so neither can take the credit.",
      "`likelyBots` is a floor. Bots that come evenly every day are still inside `people`.",
      "`sales.count` is Stripe's own count and the paid step is the site's. They differ by a few percent; quote Stripe for money.",
    ],
    views: [
      {
        key: "default",
        path: "/api/growthboards",
        about: "All five parts over one window.",
        params: [{ name: "days", type: "number", required: false, fallback: 30, about: "Window in finished days, 7 to 180." }],
      },
      { key: "status", path: "/api/growthboards/status", about: "Which checkouts are followed and how many days are read.", params: [] },
    ],
    asks: ["Where do people stop before they pay?", "Did the last price change work?", "Which product should get attention next?"],
  },
];
export const PACKS: Record<string, { name: string; category: string }> = {
  growth_boards: { name: "growth-boards", category: "growth" },
};
