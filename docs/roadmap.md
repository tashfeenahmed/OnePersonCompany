# Roadmap: capability gaps

One Person Company grew out of WorkDash, a single-owner operations system the
same author ran before it. On 6 September 2026 the two source trees were
compared, and this document listed 45 things WorkDash could do that this could
not do yet.

**Status on 1 January 2027: all 45 now have an implementation in this
repository.** The table says where each one lives.

This is a source check, not an acceptance test. "Built" means the code exists.
It does not mean that the feature is configured on your installation, or that it
was tested against a live provider account. Where this document and the current
code disagree, the code wins. The original comparison is in the Git history of
this file.

## Agent and recurring work

| # | Capability | Where it is |
|---|---|---|
| 1 | OS isolation for agents | [Container](../deploy/agent-compose.yml), [separate OS account](../deploy/agent-user.sh), [measured level](../server/src/integrations/deploy/isolation.ts) |
| 2 | Tool use without a separate agent runtime | [Bounded tool loop](../server/src/integrations/runtime/loop.ts) |
| 3 | Chat continuation after reload or disconnect | [Server-owned runs](../server/src/integrations/agentcore/routes.ts), [reattachment](../client/src/lib/chatRuns.ts) |
| 4 | Consistent size limits on agent tool responses | [Response budget](../server/src/integrations/agentcore/bound.ts) |
| 5 | Coordinated nightly pipeline and schedule controls | [Nightly run](../server/src/integrations/pipeline/nightly.ts), [workflow blocks](workflow-blocks.md) |
| 6 | Portfolio-wide and project-wide action synthesis | [Synthesis pass](../server/src/integrations/pipeline/synthesis.ts) |
| 7 | Evidence-backed product knowledge | [Fact store](../server/src/integrations/knowledge/store.ts), [repository extraction](../server/src/integrations/knowledge/extract.ts) |
| 8 | Application-level delivery of agent cron results | [Result relay](../server/src/integrations/runtime/relay.ts) |

## Revenue, customers, and mobile apps

| # | Capability | Where it is |
|---|---|---|
| 9 | Operating costs and venture profitability | [Profit](../server/src/integrations/finance/profit.ts), [shared cost allocation](../server/src/integrations/finance/allocations.ts) |
| 10 | Local compute and electricity cost | [Power cost](../server/src/integrations/finance/power.ts) |
| 11 | Android acquisition and retention detail | [Play reports](../server/src/integrations/mobilehealth/play.ts) |
| 12 | Mobile stability metrics | [Play health](../server/src/integrations/mobilehealth/play.ts), [collection](../server/src/integrations/mobilehealth/collect.ts) |
| 13 | Review text and review trends | [Play reviews](../server/src/integrations/mobilehealth/play.ts), [App Store reviews](../server/src/integrations/mobilehealth/appstore.ts) |
| 14 | Deeper iOS analytics and release history | [App Store health](../server/src/integrations/mobilehealth/appstore.ts) |
| 15 | Customer-level cancellation and payment recovery | [Recovery cases](../server/src/integrations/customers/cases.ts), [queue](../server/src/integrations/customers/recovery-routes.ts) |
| 16 | Case-based dispute counts and outcomes | [Disputes](../server/src/integrations/customers/disputes-routes.ts) |
| 17 | Transaction-aware business notifications | [Stripe events](../server/src/integrations/customers/events.ts), [messages](../server/src/integrations/customers/notice.ts) |

## Social media and video

| # | Capability | Where it is |
|---|---|---|
| 18 | Publishing generated social content | [Publishing](../server/src/integrations/publishing/publish.ts) to Facebook Pages, Instagram, LinkedIn and TikTok |
| 19 | Scheduled social publishing | [Publishing scheduler](../server/src/integrations/publishing/scheduler.ts) |
| 20 | Campaign planning and batch production | [Campaigns](../server/src/integrations/publishing/campaigns.ts) |
| 21 | Reusable Studio logo and reference assets | [Asset library](../server/src/integrations/publishing/assets.ts) |
| 22 | UGC-style image-to-video workflow | [UGC pipeline](../server/src/integrations/socialfeed/ugc.ts) |
| 23 | Organic social post history and performance | [Post history](../server/src/integrations/socialfeed/posts.ts) |
| 24 | Dialogue and product walkthrough reels | [Reel pipeline](../server/src/integrations/videoplus/reel.ts) |
| 25 | Motion-graphics video format | [Motion pipeline](../server/src/integrations/videoplus/motion.ts) |
| 26 | Scene-aware, subject-tracking short clips | [Word timing and scenes](../server/src/integrations/videoplus/moments.ts), [crop tracking](../server/src/integrations/videoplus/track.ts) |
| 27 | Autopilot source discovery and novelty checks | [Sourcing](../server/src/integrations/socialfeed/sourcing.ts), [novelty gate](../server/src/integrations/socialfeed/novelty.ts) |

## Email and customer relationships

| # | Capability | Where it is |
|---|---|---|
| 28 | Scheduled nurture sequences | [Sequence engine](../server/src/integrations/nurture/sequences.ts) |
| 29 | Evidence-backed outreach drafting | [Recipient planner](../server/src/integrations/nurture/planner.ts), [fact validation](../server/src/integrations/nurture/validate.ts) |
| 30 | Learning the owner's email style from edits | [Style rules](../server/src/integrations/nurture/style.ts) |
| 31 | Sending as each product's domain through Resend | [Resend send](../server/src/integrations/nurture/resend-send.ts), [identities](../server/src/integrations/nurture/identities.ts) |

## Analytics, growth, and product quality

| # | Capability | Where it is |
|---|---|---|
| 32 | Web audience segments and bot diagnostics | [Segments](../server/src/integrations/webanalytics/segments.ts), [bot findings](../server/src/integrations/webanalytics/bots.ts) |
| 33 | Rich event and funnel inputs | [Umami events and properties](../server/src/integrations/webanalytics/umami-collect.ts) |
| 34 | Campaign-to-site-to-venture performance joins | [Attribution](../server/src/integrations/webanalytics/attribution.ts) |
| 35 | Ad-level creatives and fatigue analysis | [Ad collection](../server/src/integrations/webanalytics/ads-collect.ts), [fatigue](../server/src/integrations/webanalytics/fatigue.ts) |
| 36 | Automatic URL-level SEO follow-up | [Follow-up](../server/src/integrations/seoops/followup.ts) |
| 37 | Directory submission and confirmation ledger | [Listings](../server/src/integrations/seoops/listings.ts) |
| 38 | Vision-based screenshot QA | [Vision checks](../server/src/integrations/seoops/vision.ts) |
| 39 | Rendered-page brand extraction | [Brand measurement](../server/src/integrations/seoops/brand.ts) |

## Daily use, deployment, and migration

| # | Capability | Where it is |
|---|---|---|
| 40 | A journal of work the owner did outside the app | [Work journal](../server/src/integrations/activity/journal.ts) |
| 41 | Alternate visual palettes | [Palettes](../client/src/lib/palettes.ts) |
| 42 | Unattended installation and service supervision | [Service installer](../server/src/integrations/deploy/service.ts), [deployment guide](deployment.md) |
| 43 | Ready-to-use product adapters | [Adapters](../deploy/adapters/README.md) |
| 44 | WorkDash data migration | [Importer](../server/src/integrations/migrate/importer.ts) |
| 45 | Shared GPU and power ownership across jobs | [Lease registry](../server/src/integrations/deploy/leases.ts) |

## Known limits

- **Agent isolation is opt-in.** A managed agent runs under your own OS account
  until you set up the container or the separate account. Read the
  [security guide](security.md) first.
- **Carousels** are not published to TikTok.
- **Crop tracking** follows movement in the picture. It does not detect faces.
- **Electricity cost** uses the watts you type in. It does not measure them.
- **Google Play reviews** cover the last seven days at each collection, because
  the API goes no further back.

To suggest something new, [open an issue](https://github.com/tashfeenahmed/OnePersonCompany/issues/new/choose).
