/**
 * THE PLUGIN CATALOG.
 *
 * One entry per integration this box can hold a credential for: what the
 * service is, which vault entry each field is written to, and which code here
 * actually reads it.
 *
 * THE VAULT ENTRY NAMES AND THE "read by" LISTS ARE THE REAL ONES. A key
 * pasted into a field lands under exactly the name written down beside it, and
 * the reader list names code that exists. Both are the strings the interface
 * tells the owner their credential is stored under and used by, and a wrong
 * one sends somebody looking for something that is not there.
 */

export type FieldKind = "secret" | "text";

export type PluginField = {
  key: string;
  label: string;
  kind: FieldKind;
  /** Where in the provider's own UI this value is found. */
  ph?: string;
  /**
   * The vault entry this field writes to, when the plugin has more than one
   * and the names are not a suffix of a common stem.
   *
   * A plugin with one field writes to the plugin's own `secret`. A plugin with
   * several USUALLY writes `<stem>-<field key>`, and that derivation is what
   * the server's registry does — but some entry names were chosen by the
   * provider or by an earlier tool and do not fit the pattern:
   * `gmail-client.json` is not `gmail-token.json-client`. Where the name is
   * not derivable it is written down here rather than guessed, because this is
   * the string the interface tells the owner their credential is stored under,
   * and a wrong one sends them looking for an entry that does not exist.
   */
  entry?: string;
  /**
   * A field that may be left empty, which is otherwise not a thing here.
   *
   * TWO KINDS OF OPTIONAL, both real. A local model server — Ollama, LM Studio
   * — ships with no auth at all and binds to loopback, which IS its access
   * control; demanding a key would mean inventing one. And the inference key
   * on OpenAI and OpenRouter is a SECOND credential on a plugin that already
   * works: both of those connect to read a bill, and an owner who does not
   * want to complete through them must not be nagged for a key to keep their
   * costs page.
   */
  optional?: boolean;
};

export type PluginCategory =
  "revenue" | "seo" | "social" | "infra" | "ai" | "comms" | "media" | "signals";

export type Plugin = {
  id: string;
  name: string;
  /** Simple Icons slug, or null for a service with no brand mark anywhere. */
  icon: string | null;
  /** Monogram and tint, used only when icon is null. */
  mono?: string;
  tint?: string;
  cat: PluginCategory;
  connected: boolean;
  /** The vault entry this writes to, or null when no credential is involved. */
  secret: string | null;
  desc: string;
  help: string;
  docs: string | null;
  fields: PluginField[];
  /** Which collectors read it, and the document they write. */
  usedBy: string[];
};

export const CATEGORIES: { id: string; label: string }[] = [
  {
    id: "all",
    label: "All",
  },
  {
    id: "connected",
    label: "Connected",
  },
  {
    id: "revenue",
    label: "Revenue",
  },
  {
    id: "seo",
    label: "Search & SEO",
  },
  {
    id: "social",
    label: "Social",
  },
  {
    id: "infra",
    label: "Infrastructure",
  },
  {
    id: "ai",
    label: "AI",
  },
  {
    id: "comms",
    label: "Email & messaging",
  },
  {
    id: "media",
    label: "Media",
  },
  {
    id: "signals",
    label: "Signals",
  },
];

export const PLUGINS: Plugin[] = [
  {
    id: "stripe",
    name: "Stripe",
    icon: "stripe",
    cat: "revenue",
    connected: false,
    secret: "stripe-key",
    desc: "MRR, churn, net revenue and the payout balance.",
    help: [
      "Stripe Dashboard → Developers → API keys → Create restricted key, with read access to Balance, Balance transactions, Charges, Subscriptions, Prices, Invoices and Payouts.",
      "Nothing here sends anything but a GET, so a key that could write would only be extra power nobody uses.",
      "A key that misses one of those permissions is refused when you paste it, rather than showing an empty dashboard an hour later. A test-mode key is refused outright: its figures would appear on a revenue board as real money.",
    ].join("\n\n"),
    docs: "https://dashboard.stripe.com/apikeys",
    fields: [
      { key: "key", label: "Restricted key", kind: "secret", ph: "rk_live_…" },
    ],
    usedBy: [
      "GET /api/stripe: MRR, churn, the balance ledger and the payout balance",
    ],
  },
  {
    id: "adsense",
    name: "Google AdSense",
    icon: "googleadsense",
    cat: "revenue",
    /*
      NOT CONNECTED BY DEFAULT. This said `true` because the catalog was
      seeded from the integrations somebody INTENDED to have rather than from
      the ones a box actually holds a credential for. Saying "Connected" out of
      a seed is a mock value presented as a measurement, which is the one thing
      this project refuses: `connected` here is always the default for a fresh
      install, and the server's answer replaces it.
    */
    connected: false,
    secret: "adsense",
    desc: "Ad earnings and RPM per site. Needs a Google sign-in.",
    help: [
      "Connect with Google, signed in as the AdSense account owner. Or paste a client ID, a client secret and a refresh token by hand.",
      "This needs an OAuth refresh token, and only a person at a Google consent screen can make one. By hand:",
      "1. In Google Cloud, on the project you will use: APIs & Services → Library → enable the AdSense Management API.\n2. APIs & Services → Credentials → Create credentials → OAuth client ID → Desktop app. Keep the client ID and secret.\n3. Run the consent for scope adsense.readonly with access_type=offline and prompt=consent, signed in as the AdSense account owner, and keep the refresh_token. Any small one-off script that opens the consent URL in a terminal and prints the code back does this.\n4. Publish the Cloud app. While it is in Testing, Google expires every refresh token after seven days, so an integration that works all week stops on the eighth day.\n5. Paste all three here.",
      "The first collection after a fresh consent usually fails with SERVICE_DISABLED if step 1 was skipped. The card then carries Google's own link to switch the API on.",
    ].join("\n\n"),
    docs: "https://developers.google.com/adsense/management/reference/rest/v2/accounts.reports/generate",
    fields: [
      { key: "client-id", label: "OAuth client ID", kind: "text", ph: "…apps.googleusercontent.com" },
      { key: "client-secret", label: "OAuth client secret", kind: "secret", ph: "GOCSPX-…" },
      { key: "refresh-token", label: "Refresh token", kind: "secret", ph: "1//0e…" },
    ],
    usedBy: [
      "GET /api/adsense: earnings per site per day, or the reason there are none",
    ],
  },
  {
    id: "appstore",
    name: "App Store Connect",
    icon: "appstore",
    cat: "revenue",
    connected: false,
    /* The stem, not the entry: with four fields the entry name is
       `<stem>-<field>`, so the private key lands under `asc-key.p8`. */
    secret: "asc",
    desc: "Downloads, store status, estimated proceeds and the monthly payout.",
    help: [
      "App Store Connect → Users and Access → Integrations → App Store Connect API for the key, its ID and the issuer ID. The .p8 file downloads once, and Apple will not show it again.",
      "The vendor number is somewhere else: Payments and Financial Reports. Without it no sales or finance report can be read at all.",
    ].join("\n\n"),
    docs: "https://appstoreconnect.apple.com/access/integrations/api",
    fields: [
      /* Three identifiers and one secret. The identifiers are printed in
         Apple's own console, so they are plain text fields shown in full and
         echoed back on /api/mobile — a wrong vendor number is the one failure
         here that leaves a board empty with nothing anywhere to explain it. */
      { key: "key-id", label: "Key ID", kind: "text", ph: "ABCD1234EF" },
      { key: "issuer-id", label: "Issuer ID", kind: "text", ph: "69a6de7f-…" },
      { key: "vendor", label: "Vendor number", kind: "text", ph: "80000000" },
      {
        key: "key.p8",
        label: "Private key (.p8)",
        kind: "secret",
        ph: "-----BEGIN PRIVATE KEY-----",
      },
    ],
    usedBy: [
      "App Store Connect collector: sales and financial reports",
      "/api/mobile (downloads, store state, proceeds and payouts)",
      "Agent revenue tool: opc mobile revenue --store appstore --month YYYY-MM",
      "/api/mobilehealth (analytics reports, reviews and version history: a separate permission path that cannot blank out the money above)",
    ],
  },
  {
    id: "playstore",
    name: "Google Play",
    icon: "googleplay",
    cat: "revenue",
    connected: false,
    /* Stem again: `play-key.json` and `play-developer-id`. */
    secret: "play",
    desc: "Installs, ratings, what buyers were charged and what Google paid.",
    help: [
      "A Google Cloud service account, invited to the Play Console with permission to download reports.",
      "Everything read here is in the console's own report bucket, so the key needs only read access to Cloud Storage. No other Google API has to be switched on.",
    ].join("\n\n"),
    docs: "https://play.google.com/console/developers/api-access",
    fields: [
      {
        key: "key.json",
        label: "Service account JSON",
        kind: "secret",
        ph: '{"type":"service_account",…}',
      },
      /* The reports live in a bucket named after the DEVELOPER ACCOUNT, and
         the service account key says nothing about which one it was invited
         to. It is on Play Console → Download reports, in the bucket name. */
      {
        key: "developer-id",
        label: "Developer id",
        kind: "text",
        ph: "1234567890123456789",
      },
    ],
    usedBy: [
      "Google Play collector: sales and earnings reports",
      "/api/mobile (installs, ratings, earnings and sales)",
      "Agent revenue tool: opc mobile revenue --store playstore --month YYYY-MM",
      "/api/mobilehealth (install segments, listing conversion, crash and ANR figures, reviews: each on its own grant, and a refusal there costs nothing above)",
    ],
  },
  {
    id: "gsc",
    name: "Google Search Console",
    icon: "googlesearchconsole",
    cat: "seo",
    connected: false,
    secret: "gsc-key.json",
    desc: "Impressions, clicks and query positions for all verified sites.",
    help: [
      "A service account JSON with the Search Console API enabled, added as a user on each property.",
      "It is property by property: a domain missed here is silently absent from the charts, so the key is refused if it can see none.",
      "Read-only. The token is made for webmasters.readonly, which cannot submit a sitemap or request indexing.",
    ].join("\n\n"),
    docs: "https://search.google.com/search-console",
    fields: [
      {
        key: "json",
        label: "Service account JSON",
        kind: "secret",
        ph: '{"type":"service_account",…}',
      },
    ],
    usedBy: [
      "collect_gsc.py (gsc.json)",
      "collect_seo.py (seo.json)",
      "/api/gsc (impressions, clicks, positions, queries and sitemaps)",
    ],
  },
  {
    id: "bing-webmaster",
    name: "Bing Webmaster Tools",
    icon: "microsoftbing",
    cat: "seo",
    connected: false,
    secret: "bing-key",
    desc: "Bing's own traffic and index, plus the only free source of keyword volume.",
    /* The backlink half of the old description came off: probed on 2026-09-04,
       the endpoint that names a linking page answers with an empty list for
       every verified site, so there is a link COUNT out of the
       crawl statistics and no referring-domain figure at all. */
    help: [
      "Bing Webmaster Tools → Settings → API access → API key. It is free, and one key covers every site the account has verified.",
      "It is the only source in this dashboard for keyword volume: how many people search a phrase, whether or not you have a page for it. Search Console cannot answer that. Which phrases to ask about is a setting, below.",
    ].join("\n\n"),
    docs: "https://www.bing.com/webmasters/",
    fields: [
      {
        key: "key",
        label: "API key",
        kind: "secret",
        ph: "the 32-character key from the API access page",
      },
    ],
    usedBy: [
      "collect_bingkw.py (keywords.json)",
      "collect_backlinks.py (backlinks.json)",
      "/api/bing (traffic, index and crawl, inbound links, keyword volume)",
    ],
  },
  {
    id: "cloudflare",
    name: "Cloudflare",
    icon: "cloudflare",
    cat: "seo",
    connected: false,
    secret: "cf-token",
    desc: "Zones, DNS records, delegation drift and per-zone request volume.",
    help: [
      "An API token scoped to Zone → Zone → Read and Zone → DNS → Read, and nothing else.",
      "It is read-only on purpose: it cannot edit zone settings or deploy Pages, and it should stay that way. Every permission it lacks is reported as a gap rather than worked around.",
      "It is verified twice before it is stored, because a token that is valid and scoped to nothing answers 200 and then shows an empty board.",
    ].join("\n\n"),
    docs: "https://dash.cloudflare.com/profile/api-tokens",
    fields: [
      {
        key: "token",
        label: "API token",
        kind: "secret",
        ph: "zone-read scope only",
      },
    ],
    usedBy: [
      "collect_domains.py (domains.json)",
      "collect_uptime.py (uptime.json)",
    ],
  },
  {
    id: "umami",
    name: "Umami",
    icon: "umami",
    cat: "seo",
    connected: false,
    secret: "umami",
    desc: "Self-hosted web analytics: pageviews, visits, bounce and average visit, per website.",
    help: [
      "One account is one Umami instance, not one website. Give its address, then sign in one of two ways: the username and password of a self-hosted instance, or an API key from Umami Cloud.",
      "An install carries every site pointed at it, and one login sees all of them, so the credential belongs to the instance and the websites inside it are rows. Two installs are two accounts.",
      "A self-hosted instance signs in at /api/auth/login. Umami Cloud, or any instance that has issued a key, answers x-umami-api-key instead and has no login endpoint at all. A set that is half of each is refused when you paste it, rather than stored to fail every hour.",
      "The address is required and is stored beside the rest. Umami runs wherever you put it, and an address kept apart from its key is an account that reads nothing while it looks configured.",
      "Read-only: five GETs and one login POST. Days are counted in the instance's own time zone, which this box does not know, so a day here is never joined to a day from another integration.",
    ].join("\n\n"),
    docs: "https://umami.is/docs/api",
    fields: [
      {
        key: "url",
        label: "Dashboard address",
        kind: "text",
        ph: "https://analytics.example.com",
      },
      {
        key: "username",
        label: "Username",
        kind: "text",
        ph: "the login you open the dashboard with, leave empty if using a key",
        optional: true,
      },
      {
        key: "password",
        label: "Password",
        kind: "secret",
        ph: "its password",
        optional: true,
      },
      {
        key: "token",
        label: "API key",
        kind: "secret",
        ph: "Umami Cloud → Settings → API, instead of the login above",
        optional: true,
      },
    ],
    usedBy: [
      "collect_umami (websites, windows, daily lines and the top-20 rankings)",
      "GET /api/umami: per website and the portfolio, with no combined visitor count",
    ],
  },
  {
    id: "openpanel",
    name: "OpenPanel",
    icon: null,
    mono: "Op",
    tint: "#2564eb",
    cat: "seo",
    connected: false,
    secret: "openpanel",
    desc: "Web and product analytics: visitors, sessions, pages, referrers, countries, events and journeys, per project.",
    help: [
      "Create a client in OpenPanel under Settings → API Clients. A root client reads every project in the organization. A read client reads only its own project, so add one connection per project.",
      "Fill in the project id if you want to be sure which project a read client belongs to. A write client is the one in your tracking code and cannot read anything.",
      "This box only ever sends GET requests. A root client could also change projects, so choose read clients if you would rather not store one.",
      "The address is the API's, not the dashboard's: https://api.openpanel.dev when OpenPanel hosts it, and usually your own address followed by /api when you do.",
      "Website, app and server projects are kept apart, and only websites count as website traffic. If a venture has both Umami and OpenPanel, OpenPanel's figure is used and the two are never added.",
    ].join("\n\n"),
    docs: "https://openpanel.dev/docs/api/authentication",
    fields: [
      {
        key: "url",
        label: "API address",
        kind: "text",
        ph: "https://api.openpanel.dev or https://analytics.example.com/api",
      },
      {
        key: "client-id",
        label: "Client ID",
        kind: "text",
        ph: "of a root or read client",
      },
      {
        key: "client-secret",
        label: "Client secret",
        kind: "secret",
        ph: "shown once, when the client is created",
      },
      {
        key: "project-id",
        label: "Project ID",
        kind: "text",
        ph: "only for a read client; leave empty for a root client",
        optional: true,
      },
    ],
    usedBy: [
      "collect_openpanel (projects, 30-day windows, daily lines, rankings, audience, events and journeys)",
      "GET /api/openpanel, every project with its kind",
      "GET /api/traffic, one source per website over Umami and OpenPanel",
    ],
  },
  {
    id: "glitchtip",
    name: "GlitchTip",
    icon: null,
    mono: "Gt",
    tint: "#a8465a",
    cat: "infra",
    connected: false,
    secret: "glitchtip",
    desc: "Errors in your products: open issues, what is new, and errors per day.",
    help: [
      "Create a token in GlitchTip under Profile → Auth Tokens with exactly three scopes: org:read, project:read and event:read. The address is the one you open GlitchTip at.",
      "None of the three can change an issue, and this box only ever reads. Without org:read the issues still arrive, but you have to fill in the organization slug, and errors per day are not measured. Leave the slug empty to read every organization the token belongs to.",
      "Link each project to its venture on the venture's Connections page. GlitchTip has no domain for a project, so they are suggested by name.",
    ].join("\n\n"),
    docs: "https://glitchtip.com/documentation",
    fields: [
      {
        key: "url",
        label: "GlitchTip address",
        kind: "text",
        ph: "https://errors.example.com",
      },
      {
        key: "token",
        label: "Auth token",
        kind: "secret",
        ph: "org:read, project:read and event:read",
      },
      {
        key: "organization",
        label: "Organization slug",
        kind: "text",
        ph: "empty reads every organization the token can see",
        optional: true,
      },
    ],
    usedBy: [
      "collect_glitchtip (projects, open issues, errors per day)",
      "GET /api/glitchtip, per project and per venture",
    ],
  },
  {
    id: "backlinks",
    name: "Backlinks",
    icon: null,
    mono: "B",
    tint: "#3F7D58",
    cat: "seo",
    connected: false,
    secret: null,
    desc: "Who links to these sites: three free sources, each figure naming the one it came from.",
    help: [
      "No key needed. Give it a list of sites to ask about. “Connected” means there are sites on the list.",
      "There are three sources, each with its own confidence. The verification crawler (0.95) fetches a page that is said to link here and looks. It is the only source that can be checked, and the only one that can say whether a link is still there and whether it is nofollow. Bing Webmaster (0.70) uses the key that integration already holds, and is a sample rather than a census. Common Crawl (0.50) gives crawl presence: pages of the domain its index captured.",
      "Nothing is ever added across them. They overlap and disagree by design, so `referringDomains.combined` is null with the reason attached.",
      "Host in-degree, how many sites link to this one across the whole web, is not measured here, and nothing above stands in for it. Common Crawl's hyperlink graph is the only free source, and it comes as bulk files with no query endpoint.",
      "Collected once a day per host.",
    ].join("\n\n"),
    docs: "https://index.commoncrawl.org/",
    fields: [],
    usedBy: [
      "collect_backlinks (per host, per source, plus the pages the crawler verified)",
      "GET /api/backlinks: per source rows, never a merged total",
    ],
  },
  {
    id: "webanalytics",
    name: "Web analytics",
    icon: null,
    mono: "W",
    tint: "#2F9E7E",
    cat: "seo",
    connected: false,
    secret: null,
    desc: "The depth under the Umami or OpenPanel headline and the Meta ad account: audience segments, event participants, campaign joins and creative fatigue.",
    help: [
      "No key of its own. It reads through the Umami, OpenPanel and Meta integrations, and “connected” means one of those has an account.",
      "It is its own integration because collectors and settings merge by id across the app. An entry under “umami” would silently replace the collector that keeps the headline figures current, and one under “meta” would replace the one that reads the money.",
      "A full read of one website is about fifty requests to your own analytics server: seven dimensions over three windows, the query strings, the event list and two more per event name. So websites are read in rotation. You set how many per pass below, and each one is due again after twelve hours. The ad side is five requests per active ad account every six hours.",
      "Nothing here reduces any figure. The bot checks make an adjusted number that is published beside the raw one, with the check named and the excluded visitors stated. /api/umami still reports exactly what Umami said.",
    ].join("\n\n"),
    docs: "https://umami.is/docs/api",
    fields: [],
    usedBy: [
      "collect_webanalytics (dimensions, events, event properties, UTM tags, then the Meta ad-level rows)",
      "GET /api/webanalytics/segments/:websiteId: raw and adjusted together, with every heuristic's evidence",
      "GET /api/webanalytics/events: occurrences beside participants, and numeric property aggregates with units",
      "GET /api/webanalytics/campaigns: the campaign-to-venture map and a blended efficiency view",
      "GET /api/webanalytics/creatives: ad-level fatigue over two matched weeks, and disapprovals",
    ],
  },
  {
    id: "indexing",
    name: "IndexNow",
    icon: null,
    mono: "N",
    tint: "#4B6BFB",
    cat: "seo",
    connected: false,
    secret: null,
    desc: "Tell the search engines that joined IndexNow which pages changed, and keep the receipts.",
    help: [
      "No credential, because IndexNow has none. It trusts a key file on the site itself: the site must serve https://<host>/<key>.txt with the key as the whole body.",
      "This app makes the key and writes it back into the field below, so it stays the same tomorrow. Until the file is there, this box refuses every submission and logs it as a dry run with the instruction. A submission that looked accepted while the file was missing would be worse than none.",
      "A 200 or 202 from the endpoint means the notification was received: not crawled, not indexed.",
      "Google is not part of IndexNow. Bing, Yandex, Seznam and Naver are. Google's sitemap ping endpoint was retired in 2023 and this app does not call it. Search Console's API could submit a sitemap, but this box's credential is read-only on purpose, so for Google use robots.txt and one submission by hand.",
      "Read it, and submit, on the Growth app's Indexing tab.",
    ].join("\n\n"),
    docs: "https://www.indexnow.org/",
    fields: [],
    usedBy: [
      "POST /api/growth/indexing/submit: the URLs the last two audits show as new or changed, the sitemap's, or the ones you name",
      "GET /api/growth/indexing/:host: the key, the key file, the audit delta and every submission with its status",
    ],
  },
  {
    id: "meta",
    name: "Meta",
    icon: "meta",
    cat: "social",
    connected: false,
    secret: "meta-token",
    desc: "Facebook Page followers, and the ad account’s spend, reach and leads.",
    help: [
      "A system user token from Business settings → System users → Generate token, with pages_show_list, pages_read_engagement, read_insights and ads_read. One token serves the Pages and the Ads.",
      "Paste only the token. If you copy it out of a notes file, take out the “#” comment lines. Meta answers a whole file with OAuthException 190 “Bad signature”, which reads exactly like a revoked credential and sends you to replace a token that was never wrong.",
      "The app pair is optional and strengthens every call with appsecret_proof.",
      "Some things this token cannot reach, and that is not a fault. Page reach is gone: Meta retired page_impressions_unique in November 2025. Page views, follows and posts need a Page Access Token, which a system user's page role is not allowed to make.",
    ].join("\n\n"),
    docs: "https://business.facebook.com/",
    fields: [
      {
        key: "token",
        entry: "meta-token",
        label: "System user token",
        kind: "secret",
        ph: "EAA…",
      },
      /* NOT AN APP ID, despite what this field used to be labelled. `meta-app`
         holds `app_id:app_secret` on one line — the shape collect_social.py
         partitions on — so the second half is a real secret and the field is
         one. Labelled as a pair, because an app id pasted on its own signs
         nothing and would leave the owner believing the calls are proofed. */
      {
        key: "app",
        entry: "meta-app",
        label: "App id and secret (optional)",
        kind: "secret",
        ph: "app_id:app_secret",
      },
    ],
    usedBy: [
      "GET /api/meta: the Pages, the ad account’s window and daily line, and the Instagram answer",
    ],
  },
  {
    id: "instagram",
    name: "Instagram",
    icon: "instagram",
    cat: "social",
    connected: false,
    secret: "meta-token",
    /* CONNECTED, AND THERE IS NOTHING TO READ — which is a third state and not
       either of the two this flag can hold. The credential is real: it is the
       same live system user token that lists the Pages by name. What is
       missing is on Meta's side, and the description says so rather than
       leaving a reader to read "connected" as "reporting". */
    desc: "Read through the Meta connection. Needs an Instagram Business account linked to a Page.",
    help: [
      "Nothing to paste. Instagram is read through the Meta connection, so link an Instagram Business or Creator account to one of your Facebook Pages: Meta Business Suite → Settings → Accounts → Instagram accounts → Connect.",
      "Instagram is not a separate API here. An Instagram Business account is a field on a Facebook Page (instagram_business_account), read with the same Meta token that already serves the Pages and the Ads.",
      "If no Page has a linked account, there is a working credential and no account behind it. That is neither an error nor zero followers. Nothing needs pasting again after you link one: the next collection reads it with the token already here.",
    ].join("\n\n"),
    docs: "https://business.facebook.com/",
    fields: [],
    usedBy: [
      "GET /api/meta: the `instagram` block, which reports which of four states this is in",
    ],
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    icon: "linkedin",
    cat: "social",
    connected: false,
    secret: "linkedin",
    /*
      "CREDENTIALS STORED, FLOW NOT SHIPPED" WAS HALF FALSE, AND IT WAS THE
      HALF THAT MATTERED. `linkedin-client-id` and `linkedin-client-secret` are
      DECLARED NAMES with no value ever set for either. A catalog that says
      credentials are stored is a catalog telling the owner they have something
      they do not, which is the same claim the AdSense entry made before it was
      corrected, and it is corrected here the same way: the entry now says what
      is true, which is that the name exists and the vault is empty.
    */
    desc: "In the catalog only. No credential is stored and nothing is collected.",
    help: [
      "Nothing to do here. No provider, collector or route exists for LinkedIn, so nothing is stored and nothing is read.",
      "The vault entry names linkedin-client-id and linkedin-client-secret are declared here and hold no value. This entry exists so the names are documented.",
      "That is a decision, not a gap. LinkedIn's API is for posting. The useful part of it needs an OAuth flow that a person completes in a browser as the page's admin, and there is nothing worth collecting on the other side. A credential pasted here cannot be verified, because there is nothing to verify it against.",
    ].join("\n\n"),
    docs: "https://www.linkedin.com/developers/apps",
    fields: [
      {
        key: "client-id",
        label: "Client ID",
        kind: "text",
        ph: "77xxxxxxxxxxxx",
      },
      {
        key: "client-secret",
        label: "Client secret",
        kind: "secret",
        ph: "the secret beside it in the Auth tab",
      },
    ],
    usedBy: [
      "nothing reads these: no collector, provider or route exists for LinkedIn",
    ],
  },
  {
    id: "tiktok",
    name: "TikTok",
    icon: "tiktok",
    cat: "social",
    connected: false,
    secret: "tiktok",
    /* The same correction as LinkedIn's, for the same reason and on the same
       evidence: `tiktok-client-key` and `tiktok-client-secret` are declared
       names with no value ever stored. */
    desc: "In the catalog only. No credential is stored and nothing is collected.",
    help: [
      "Nothing to do here. No provider, collector or route exists for the TikTok API, so nothing is stored and nothing is read.",
      "The vault entry names tiktok-client-key and tiktok-client-secret are declared here and hold no value.",
      "As with LinkedIn, that is a decision. The API is for posting, its useful scopes need an OAuth flow a person completes in a browser, and there is nothing to read until one is. A credential pasted here cannot be verified, because there is nothing to verify it against.",
    ].join("\n\n"),
    docs: "https://developers.tiktok.com/apps",
    fields: [
      {
        key: "client-key",
        label: "Client key",
        kind: "text",
        ph: "awxxxxxxxxxxxxxxxx",
      },
      {
        key: "client-secret",
        label: "Client secret",
        kind: "secret",
        ph: "the secret beside it in Manage",
      },
    ],
    usedBy: [
      "nothing reads these: no collector, provider or route exists for TikTok",
    ],
  },
  {
    id: "bluesky",
    name: "Bluesky",
    icon: "bluesky",
    cat: "social",
    connected: false,
    secret: null,
    desc: "Followers and engagement for the handles you watch. Public data, no key.",
    help: [
      "No key and no account needed. List the handles to watch in the settings below: public.api.bsky.app answers for any handle on the network.",
      "It watches any handle, not only yours, so every figure carries the handle it belongs to.",
      "The feed is read one page deep: fifty posts. For a quiet account that covers a year, and for one that posts five times a day it covers ten days. A window that did not fit is marked truncated, and every figure in it is a minimum rather than a total.",
      "Followers are never added across handles. One person who follows two of these is one person, and Bluesky publishes nothing that would show the overlap.",
    ].join("\n\n"),
    docs: "https://docs.bsky.app/",
    fields: [],
    usedBy: [
      "collect_bluesky (profiles, follower history and per-window engagement)",
      "GET /api/bluesky: per handle, with no combined follower count",
    ],
  },
  {
    id: "tiktok-public",
    name: "TikTok (public)",
    icon: "tiktok",
    cat: "social",
    connected: false,
    secret: null,
    desc: "Followers, likes and every video's views for the accounts you watch, plus what TikTok search and Discover are showing. No key.",
    help: [
      "No key needed. Set the handles to watch and, if you want, search phrases below.",
      "tiktok.com's public profile page and its video grid answer anybody. Profiles and videos are read every six hours, and search suggestions and the Discover page twice a day.",
      "A video's counts are TikTok's running totals, so views gained per day come from this box's own daily snapshots and start after the second day. Search suggestions are ranked, never counted: TikTok publishes no search volumes. Discover is served for this box's region.",
      "These endpoints are unofficial. When TikTok changes one, the card says so rather than showing zeroes.",
    ].join("\n\n"),
    docs: "https://www.tiktok.com/",
    fields: [],
    usedBy: [
      "collect tiktok-public (profiles, videos, daily snapshots, search suggestions, Discover)",
      "GET /api/tiktok-public: per handle, never a combined follower count across networks",
    ],
  },
  {
    id: "hetzner",
    name: "Hetzner Cloud",
    icon: "hetzner",
    cat: "infra",
    connected: false,
    secret: "hetzner-token",
    desc: "Server inventory and the monthly bill, per project.",
    help: [
      "Hetzner Cloud Console → Security → API tokens, with read permission.",
      "It feeds the cost rollup, which converts to EUR at the ECB daily rate.",
    ].join("\n\n"),
    docs: "https://console.hetzner.cloud/",
    fields: [
      {
        key: "token",
        label: "API token",
        kind: "secret",
        ph: "64-character read token",
      },
    ],
    usedBy: [
      "collect_costs.py (costs.json)",
      "collect_uptime.py (uptime.json)",
    ],
  },
  {
    id: "dynadot",
    name: "Dynadot",
    icon: null,
    mono: "D",
    tint: "#3B7BD8",
    cat: "infra",
    connected: false,
    secret: "dynadot-key",
    desc: "Domain portfolio, renewal dates and yearly registrar spend.",
    help: [
      "Dynadot → Tools → API. Paste both the key and the secret.",
      "The RESTful v2 API signs every request with an HMAC, so the key alone reads nothing.",
    ].join("\n\n"),
    docs: "https://www.dynadot.com/account/domain/setting/api.html",
    fields: [
      {
        key: "key",
        entry: "dynadot-key",
        label: "API key",
        kind: "secret",
        ph: "the key from Tools → API",
      },
      {
        key: "secret",
        entry: "dynadot-secret",
        label: "API secret",
        kind: "secret",
        ph: "the signing half of the pair",
      },
    ],
    usedBy: [
      "collect_domains.py (domains.json)",
      "collect_costs.py (costs.json)",
    ],
  },
  {
    id: "spaceship",
    name: "Spaceship",
    icon: "spaceship",
    cat: "infra",
    connected: false,
    secret: "spaceship-key",
    desc: "The second registrar: domains that never moved to Dynadot.",
    help: "Spaceship → Account → API manager. The key and the secret are issued as a pair, and both go in.",
    docs: "https://www.spaceship.com/application/api-manager/",
    fields: [
      {
        key: "key",
        entry: "spaceship-key",
        label: "API key",
        kind: "secret",
        ph: "from the API manager",
      },
      {
        key: "secret",
        entry: "spaceship-secret",
        label: "API secret",
        kind: "secret",
        ph: "issued alongside the key",
      },
    ],
    usedBy: ["collect_domains.py (domains.json)"],
  },
  {
    id: "github",
    name: "GitHub",
    icon: "github",
    cat: "infra",
    connected: false,
    secret: "github-token",
    desc: "Stars and forks, and with a token, who is looking at the repos.",
    help: [
      "A GitHub token, one per GitHub account. Its account becomes its name here.",
      "Stars, forks and last-push dates are public and readable without one. Traffic per repository (views, unique visitors, clones, referrers) needs push access to each repository, so it cannot be had anonymously at any rate limit.",
    ].join("\n\n"),
    docs: "https://github.com/settings/tokens",
    fields: [
      {
        key: "token",
        label: "Personal access token",
        kind: "secret",
        ph: "github_pat_…",
      },
    ],
    usedBy: [
      "collect_github.py (github.json)",
      "collect_demand.py (demand.json)",
    ],
  },
  {
    id: "npm",
    name: "npm",
    icon: "npm",
    cat: "infra",
    connected: false,
    secret: null,
    desc: "Weekly download counts for the packages you publish. No key needed.",
    help: [
      "No key needed: the downloads API is public. List the packages that are yours in the settings below.",
      "Downloads are HTTP tarball fetches. CI, mirrors and people are one each, so they are never called installs here.",
    ].join("\n\n"),
    docs: "https://api.npmjs.org/",
    fields: [],
    usedBy: ["collect_npm.py (npm.json)"],
  },
  {
    id: "pypi",
    name: "PyPI",
    icon: "pypi",
    cat: "infra",
    connected: false,
    secret: null,
    desc: "Download counts for the Python packages you publish. No key needed.",
    help: [
      "No key needed: both services behind this are public. List the packages that are yours in the settings below.",
      "The list is readable back, so a typo can be corrected rather than becoming a 404 on every run.",
      "These are downloads, never installs. PyPI's counter comes from CDN logs. A CI job, a Docker layer rebuild and a person typing pip install are one download each, and nothing can tell them apart.",
      "Mirrors are excluded on every request, so these figures are smaller than pypistats' own default view. A mirror warming its cache is not demand.",
      "pypistats rebuilds its dataset daily, so the last day or two are usually absent rather than zero, and the current week is marked partial.",
    ].join("\n\n"),
    docs: "https://pypistats.org/",
    fields: [],
    usedBy: [
      "collect_pypi (daily downloads, plus what each package IS from pypi.org)",
      "GET /api/pypi: per package and the portfolio, ISO weeks marked partial",
    ],
  },
  {
    /* THE BRIEFING IS SETTINGS AND NOT A CONNECTION, and it is in this catalog
       for one reason: this is the page that draws a plugin's settings, and the
       hour, the zone, the Telegram switch and the five section toggles have to
       be somewhere the owner can reach. There is no credential, no account and
       no collector — `secret: null` and `fields: []` say so — and it is
       `connected: false` here because the server owns that flag and always
       reports it connected. */
    id: "briefing",
    name: "Briefing",
    icon: null,
    mono: "B",
    tint: "#7A6BB8",
    cat: "comms",
    connected: false,
    secret: null,
    desc: "The daily briefing: when it is built, in which time zone, and what goes in it.",
    help: [
      "Once a day, everything on this box in one page. Nothing to connect: set the hour and the time zone below, and read it at Alerts → Briefing.",
      "It holds the alerts raised since the last one, figures that moved over 24 hours, agent runs that finished, board cards overdue and due soon, and a line per venture. All of it is read from this dashboard's own documents, so an integration that is not connected adds nothing rather than a zero.",
      "The facts are stored beside the prose. A model writes the paragraphs from the facts and both are kept, so every sentence has something you can check under it. With no model connected you still get the facts, and one line saying nobody was available to write them up.",
      "The hour is in your time zone and the local day is the key, so building twice is one briefing, and a laptop that was shut builds the morning's when it wakes.",
      "The Telegram push is off until you turn it on, and goes only to the chat your bot is already paired with.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "GET /api/briefing/latest: the newest briefing, its facts and where it went",
      "POST /api/briefing/now: build today now and deliver it",
    ],
  },
  {
    /* SEO OPS IS SETTINGS AND NOT A CONNECTION, on `briefing`'s and
       `agentcore`'s argument: no credential, no account and no collector —
       `secret: null` and `fields: []` say so — and it is in this catalog
       because this is the page that draws a plugin's settings, and the two
       OPT-INS have to be somewhere the owner can reach. They are the reason
       this entry is not optional: both paid passes are off until a venture is
       named here, and a setting that can only be written with curl is a
       feature nobody switches on. `connected: false` because the server owns
       that flag and always reports it connected. */
    id: "seoops",
    name: "SEO Ops",
    icon: null,
    mono: "S",
    tint: "#4E8C6A",
    cat: "seo",
    connected: false,
    secret: null,
    desc: "SEO follow-ups on finished cards, the directory ledger, visual QA and the rendered brand pass.",
    help: [
      "Four things that are never added together. Set the SEO tag and the ventures to check below.",
      "SEO follow-ups: when a board card with the SEO tag (#seo by default) is marked done and names a URL, that page's Search Console row is read over the trailing 28 days, and again at 14, 28 and 56 days. The reading is filtered to that exact URL, so it is exact rather than capped. A page with no row is recorded as unmeasured with the reason, never as a zero. The verdict is arithmetic and no model touches it. A model may only choose which of nine fixed diagnoses fits, and its answer is thrown away unless it is one of the nine and quotes a figure.",
      "The directory ledger is yours. A probe may only move an untouched row forward to `detected`, which is evidence and not a tick. Only you can mark one confirmed, submitted or skipped.",
      "Visual QA and the rendered brand pass are off until you name a venture below. A vision call posts the site's screenshot to your model provider and is billed. The rendered pass drives a headless browser and reads computed styles, and it never overwrites the brand read from the HTML.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "GET /api/seoops/followups: every tracked URL, its readings and its diagnoses",
      "POST /api/seoops/sweep: capture baselines for finished SEO cards that have none",
      "GET /api/seoops/listings: the venture x directory ledger",
      "GET /api/seoops/vision: the visual verdicts, and whether the model accepts images",
      "GET /api/seoops/brand/<venture>: the three brand readings side by side",
    ],
  },
  {
    /* THE AGENT'S RUNTIME IS SETTINGS AND NOT A CONNECTION, on `briefing`'s
       argument: there is no credential, no account and no collector — `secret:
       null` and `fields: []` say so — and it is in this catalog because this is
       the page that draws a plugin's settings, and the response budget has to
       be somewhere the owner can reach. `connected: false` here because the
       server owns that flag and always reports it connected. */
    id: "agentcore",
    name: "Agent runtime",
    icon: null,
    mono: "A",
    tint: "#5B7FB8",
    cat: "ai",
    connected: false,
    secret: null,
    desc: "How chat turns are owned and how much of a tool answer the agent may read.",
    help: [
      "Nothing to connect. The settings below decide how much of a tool answer the agent may read.",
      "A chat turn is the server's work, not the browser's. A question starts a run with an id, and the answer keeps being written whether or not the tab is open. Reload in the middle and the page carries on drawing. Close the tab and the answer is still finished and stored. Stopping is an explicit cancel: what was said by then is kept, marked as cut off. A restart is the one thing a run cannot survive, and the runs it interrupts are marked as such.",
      "A tool answer has a ceiling, and it is shaped rather than cut. A document over the budget keeps every single value and summary, the longest lists lose rows, and each shortened list ends with {\"truncated\":true,\"shown\":N,\"total\":T}, so the agent reports the real total and knows how to ask for the rest. Nothing is ever cut in the middle of a value.",
      "The budget applies to every skill read through the MCP server and the `opc` command.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "GET /api/agentcore/limits: the response budget and the paging parameters",
      "GET /api/agentcore/runs: which chat turns this server is answering now",
      "GET /api/chat/runs/<id>/events?since=N: reattach to an answer in progress",
      "POST /api/chat/runs/<id>/cancel: stop one turn",
    ],
  },
  {
    /* AGENT TOOLS & JOBS IS SETTINGS AND NOT A CONNECTION, on `agentcore`'s
       argument above: no credential, no account and no collector — `secret:
       null` and `fields: []` say so. It is a SEPARATE entry from Agent runtime
       because the two answer different questions: that one is how a turn is
       owned and how big a tool answer may be, this one is whether a direct
       model gets tools at all, how far it may go, and what happens to the
       results of the runtime's own scheduler. `connected: false` here because
       the server owns that flag and always reports it connected. */
    id: "runtime",
    name: "Agent tools & jobs",
    icon: null,
    mono: "T",
    tint: "#7A6BB8",
    cat: "ai",
    connected: false,
    secret: null,
    desc: "Whether a direct model can use your integrations as tools, and what happens to your agent's scheduled results.",
    help: [
      "Nothing to connect. The settings below decide whether a direct model can use your integrations as tools, and what happens to scheduled results.",
      "When no agent is live, a message goes straight to the provider chosen under Models. With tool use on, that model is handed your connected integrations as tools and can answer from the collected data instead of from its own head. It only works for a model measured to support function calling. The check is one small call, cached for a week, and the answer is printed under Settings → Models.",
      "One turn is limited four ways: how many tools it may call, how long it may take, how many dollars it may spend, and how big one tool answer may be.",
      "Writing is off until you turn it on. An irreversible action is refused either way: this chat has no way to ask you first, so the model is told to hand the job back to you.",
      "Scheduled jobs belong to the runtime that fires them. Hermes and OpenClaw each have a scheduler and each is already running it. This reads their jobs and their results and can relay new ones to your paired Telegram chat, because the bot token deliberately does not live inside an agent. It creates, edits and fires nothing.",
      "The first pass after you switch the relay on sends nothing: everything already on disk is marked seen. A run the runtime marked silent is not pushed. A run that failed is.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "GET /api/runtime/tools: what the chosen model connection gives: text, or tools",
      "POST /api/runtime/tools/probe: measure it now",
      "GET /api/runtime/jobs: every scheduled job in each managed runtime",
      "GET /api/runtime/results: the scheduled results seen here, and whether you were told",
    ],
  },
  {
    id: "uptime",
    name: "Uptime",
    icon: null,
    mono: "U",
    tint: "#2E7D6B",
    cat: "infra",
    connected: false,
    secret: null,
    desc: "Is it up, from this machine, with latency, certificate days and incidents.",
    help: [
      "No key needed. List the sites to check in the settings below. “Connected” means there is a list.",
      "An uptime check is an ordinary request any stranger could make, and that is what makes it worth making. It meets the site through the same DNS, CDN and certificate a visitor does.",
      "`ok` is a final status under 400 after redirects. A 301 that lands on a 200 is up, and a 403 is down, because the site is not serving your page.",
      "Latency is the whole exchange including DNS, TLS and every redirect, measured from this machine on its own connection. It is a trend and not a service level.",
      "The certificate figure is days remaining. It goes negative when one has expired, and is null, never zero, when none was read.",
      "Checks run about every thirty minutes, so a shorter outage is invisible to every number here. A percentage over fewer than six checks is marked rather than quoted.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "collect_uptime (one check and one TLS probe per host per collection)",
      "GET /api/uptime: availability, latency percentiles, certificate runway, incidents",
    ],
  },
  {
    id: "workdash",
    name: "Render worker",
    icon: null,
    mono: "R",
    tint: "#5B8DEF",
    cat: "infra",
    connected: false,
    secret: "workdash",
    desc: "OPC's render relay for Peter & Stewie videos: it wakes the render machine, prepares the footage and brings the finished video back.",
    help: [
      "Connect the OPC render relay by its address and service key. A relay on the same machine usually answers at http://127.0.0.1:3014.",
      "The key is stored in OPC's encrypted vault. Scripts use your selected workspace model. Connecting checks readiness without waking the render machine.",
    ].join("\n\n"),
    docs: null,
    fields: [
      {
        key: "url",
        label: "Relay address",
        kind: "text",
        ph: "http://127.0.0.1:3014",
      },
      {
        key: "key",
        label: "Service key",
        kind: "secret",
        ph: "the relay service key",
      },
    ],
    usedBy: [
      "video runs with format stewie (start, watch, fetch)",
      "GET /api/stewie (what the worker can do right now)",
    ],
  },
  {
    id: "fleet",
    name: "Fleet",
    icon: null,
    mono: "F",
    tint: "#8A6BBE",
    cat: "infra",
    connected: false,
    secret: "fleet",
    desc: "Your boxes from the inside, over ssh: memory, disk, load, containers and your own counters.",
    help: [
      "One account is one box, and the account's name is the box's name. Give its address. The key is optional: with none, ssh uses this machine's own agent and ~/.ssh defaults.",
      "A box you can already reach from this machine's terminal is reachable from here with nothing pasted. A key you do paste is written to the data directory at 0600, because ssh will not read a private key from a pipe.",
      "Hetzner measures from the hypervisor and cannot see memory or disk capacity. This can, and it also answers for a box Hetzner never sold: a small computer on the desk, a server elsewhere, this laptop.",
      "Nothing is installed on the box. One POSIX sh script goes down ssh's stdin per collection and prints one JSON document, so a box that stops being watched needs nothing removed from it.",
      "It reads /proc, df, ps and docker ps, and it runs your own counter commands and nothing else. There is deliberately no route and no agent action that takes a command, because an agent that could name one would have a shell on every box in this list.",
    ].join("\n\n"),
    docs: null,
    fields: [
      {
        key: "host",
        label: "Address",
        kind: "text",
        ph: "user@host, or user@host:2222",
      },
      {
        key: "key",
        label: "Private key",
        kind: "secret",
        ph: "-----BEGIN OPENSSH PRIVATE KEY-----, or leave empty to use this machine's own ssh agent",
        optional: true,
      },
    ],
    usedBy: [
      "collect_fleet (one ssh round trip per box: memory, disks, load, containers, counters)",
      "GET /api/fleet and /api/fleet/counters",
    ],
  },
  {
    id: "openai",
    name: "OpenAI",
    icon: "openai",
    cat: "ai",
    connected: false,
    secret: "openai-admin-key",
    desc: "Organization spend by project, day by day.",
    help: [
      "OpenAI needs two keys for two different jobs, and neither can do the other's. The admin key (sk-admin-…) reads the bill. A project key (sk-proj-…) with model access lets you chat through OpenAI, and is optional.",
      "The admin key reads /v1/organization/costs and fills the costs board. A project key is refused there whatever scopes it carries. The admin key is refused at /v1/chat/completions with 401 “Missing scopes: model.request”, so completing through OpenAI needs the second field. Leave that one empty and everything about the bill still works.",
      "The Costs API groups by project or by line item and never both, so it has no split per model.",
    ].join("\n\n"),
    docs: "https://platform.openai.com/settings/organization/admin-keys",
    fields: [
      { key: "key", label: "Admin key (optional)", kind: "secret", ph: "sk-admin-…", optional: true },
      {
        key: "chat-key",
        label: "Inference key (optional)",
        kind: "secret",
        ph: "sk-proj-…, only if you want to chat through OpenAI",
        /* Named rather than derived: the derivation for a multi-field plugin
           is `<secret>-<field>`, which would read `openai-admin-key-chat-key`.
           The admin key keeps the plain name it has always had. */
        entry: "openai-chat-key",
        optional: true,
      },
    ],
    usedBy: [
      "collect_openai.py (costs.json)",
      "GET /api/models: completions, when the inference key is set and OpenAI is the default provider",
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    icon: "openrouter",
    cat: "ai",
    connected: false,
    secret: "openrouter-key",
    desc: "Credit balance and per-model usage for routed inference.",
    help: [
      "OpenRouter needs two keys for two different jobs. The management key reads the bill. An ordinary inference key lets you chat through OpenRouter, and is optional.",
      "An inference key answers /credits and its own /key, and is refused by /activity and /keys with a 403. It would connect, show a balance and never show what the balance went on. The reverse is just as true: the management key is refused at /chat/completions with 401 “User not found.” Leave the second field empty and everything about the bill still works.",
      "The /models catalog answers 200 to no key at all, so a key that lists models has proved nothing.",
    ].join("\n\n"),
    docs: "https://openrouter.ai/keys",
    fields: [
      { key: "key", label: "Management key (optional)", kind: "secret", ph: "sk-or-v1-… (management)", optional: true },
      {
        key: "chat-key",
        label: "Inference key (optional)",
        kind: "secret",
        ph: "sk-or-v1-…, only if you want to chat through OpenRouter",
        entry: "openrouter-chat-key",
        optional: true,
      },
    ],
    usedBy: [
      "collect_openrouter.py (models.json)",
      "GET /api/models: completions, when the inference key is set and OpenRouter is the default provider",
    ],
  },
  {
    id: "replicate",
    name: "Replicate",
    icon: "replicate",
    cat: "ai",
    connected: false,
    secret: "replicate-token",
    desc: "Image and video model runs for the media workers.",
    help: [
      "Replicate → Account → API tokens.",
      "It reads the prediction history: models, outcomes and compute time. It cannot read spend. Replicate publishes no billing endpoint, a prediction carries no hardware or price, and its per-output models are not billed by compute time at all.",
    ].join("\n\n"),
    docs: "https://replicate.com/account/api-tokens",
    fields: [{ key: "token", label: "API token", kind: "secret", ph: "r8_…" }],
    usedBy: ["faceless-worker", "reel-worker", "shorts-worker"],
  },
  {
    id: "hermes",
    name: "Hermes",
    icon: null,
    mono: "H",
    tint: "#2a8c82",
    cat: "ai",
    connected: false,
    secret: "hermes-key",
    desc: "Nous Research’s agent. One of the two that can answer the Chat page.",
    /*
      REWRITTEN AGAINST THE REAL THING. The old text said "a CLI agent in a
      container, reached over an OpenAI-compatible endpoint" and gave a port on
      the local machine as the address. The first half is right and the second
      was wrong in a way that cost an hour: Hermes is a CLI agent and its
      container listens on NOTHING. The port in question was an unrelated
      read-only proxy that answers /v1/models with 200 and an index.html — a
      200 from the wrong server is worse than a refused connection. The
      OpenAI-compatible door Hermes actually ships is `hermes proxy start`.
    */
    help: [
      "Two ways in. Paste the address of a Hermes that is already running, or press “Install here” below and this app installs and connects one for you.",
      "Any OpenAI-compatible endpoint works. The model is picked in Settings, or left empty to use whichever the endpoint lists first.",
      "“Install here” puts Hermes into this app's own data directory, points it at your default model provider and runs it as a child process.",
      "A managed instance serves the API server on 127.0.0.1:8642, which runs the agent with its tools and needs no Nous login. That is not `hermes proxy` on 8645, which only forwards to Nous or xAI OAuth and refuses to start without one. It is not `hermes serve` on 9119 either, which is WebSocket JSON-RPC and does not speak this API.",
    ].join("\n\n"),
    docs: "https://hermes-agent.nousresearch.com/docs/",
    fields: [
      {
        key: "base-url",
        label: "Base URL",
        kind: "text",
        ph: "http://127.0.0.1:8645/v1",
        /* Named rather than derived: the derivation for a multi-field plugin
           is `<secret>-<field>`, which would read `hermes-key-base-url`. The
           server's stem is `hermes`, so these are the real entry names. */
        entry: "hermes-base-url",
      },
      {
        key: "key",
        label: "API key",
        kind: "secret",
        ph: "the Nous Portal key, or any value for a local proxy",
        entry: "hermes-key",
      },
    ],
    usedBy: [
      "POST /api/chat: when Hermes is the live chat backend",
      "GET /api/agents: the managed instance: installed, running, and what it is pointed at",
    ],
  },
  {
    id: "openclaw",
    name: "OpenClaw",
    icon: null,
    mono: "C",
    tint: "#e2543b",
    cat: "ai",
    connected: false,
    secret: "openclaw-token",
    desc: "The same job as Hermes, on the open-source gateway instead.",
    /*
      ALSO REWRITTEN AGAINST A REAL GATEWAY (openclaw 2026.9.1, run locally on
      2026-09-04). The old text sent you to POST /tools/invoke, which is a real
      endpoint and the wrong one for a conversation: its DEFAULT HARD DENY LIST
      includes `sessions_send`, the tool that would deliver a message to an
      agent. The chat surface is the OpenAI-compatible one — and it is OFF
      until you switch it on, which is the single most useful sentence on this
      page.
    */
    help: [
      "Two ways in. Paste the address of a gateway you already run, 127.0.0.1:18789 by default, with its shared secret. Or press “Install here” below and this app installs and connects one for you.",
      "“Install here” installs a pinned OpenClaw with npm into this app's own data directory, writes a config that points it at your default model provider, and runs it as a child process.",
      "Either way a chat turn goes to POST /v1/chat/completions addressed to openclaw/default. It does not go to /tools/invoke, whose hard deny list blocks sessions_send. That endpoint is off by default: gateway.http.endpoints.chatCompletions.enabled = true turns it on, and without it /v1/models answers 404 while /health answers 200.",
      "The bearer here is operator access to the whole gateway rather than a scoped API key. So it stays on the server, and this refuses to send it in the clear to anything outside your own network.",
    ].join("\n\n"),
    docs: "https://docs.openclaw.ai/gateway/openai-http-api",
    fields: [
      {
        key: "gateway-url",
        label: "Gateway URL",
        kind: "text",
        ph: "http://127.0.0.1:18789",
        /* The server's stem is `openclaw`; see the note on Hermes' fields. */
        entry: "openclaw-gateway-url",
      },
      {
        key: "token",
        label: "Bearer token",
        kind: "secret",
        ph: "openclaw gateway auth-token --show",
        entry: "openclaw-token",
      },
    ],
    usedBy: [
      "POST /api/chat: when OpenClaw is the live chat backend",
      "GET /api/agents: the managed instance: installed, running, and what it is pointed at",
    ],
  },
  /*
    LOCAL MODELS — ONE ENTRY FOR EVERY OpenAI-COMPATIBLE SERVER, and that is a
    decision rather than laziness.

    Ollama, LM Studio, vLLM, llama.cpp's server and a hand-rolled FastAPI all
    answer `GET /v1/models` and `POST /v1/chat/completions`, and the
    differences between them are in what they RUN rather than in how they are
    asked. A tile per product would be five tiles holding one adapter, and a
    sixth the day somebody ships a new runner — so there is one, its credential
    is a URL, and the product's name is what you type in the account's label.

    IT IS ALSO THE ONE PLUGIN HERE WHERE MORE ACCOUNTS MEANS MORE THROUGHPUT.
    Everywhere else a second account is a second thing to read — another
    Hetzner project, another mailbox. Two local endpoints are two machines that
    can each take a completion, spread across by the policy on this page.
  */
  {
    id: "local",
    name: "Local models",
    icon: null,
    mono: "L",
    tint: "#4c8c5a",
    cat: "ai",
    connected: false,
    /* The stem, not an entry: with two fields the names are `<stem>-<field>`,
       so the first endpoint holds `local-base-url` and, if it needs one,
       `local-key`. */
    secret: "local",
    desc: "Ollama, LM Studio, vLLM: anything on this machine that speaks the OpenAI API.",
    help: [
      "Paste the base URL the runner printed when it started: Ollama is http://127.0.0.1:11434, LM Studio 1234, vLLM 8000, llama.cpp 8080. The key is optional and normally empty.",
      "The address on its own is fine: /v1 is added when it is missing. Ollama's own /api is a different surface from the /v1 this uses.",
      "These runners ship with no key and bind to loopback, which is the access control. An endpoint that is not on your own network is refused without a key, and a key is never sent in the clear over plain http to such a host.",
      "Each endpoint is its own account, and they all answer. How many calls run at once, and which box takes the next one, are the policy settings on this page.",
    ].join("\n\n"),
    docs: "https://ollama.com/",
    fields: [
      {
        key: "base-url",
        label: "Base URL",
        kind: "text",
        ph: "http://127.0.0.1:11434/v1",
        entry: "local-base-url",
      },
      {
        key: "key",
        label: "Bearer token (optional)",
        kind: "secret",
        ph: "usually empty; vLLM's --api-key, or a proxy in front",
        entry: "local-key",
        optional: true,
      },
    ],
    usedBy: [
      "GET /api/models: completions, when this is the default provider",
      "POST /api/chat: when no agent is live and this is the default provider",
    ],
  },
  {
    id: "freellmapi",
    name: "FreeLLMAPI",
    icon: null,
    mono: "F",
    tint: "#7C5CE6",
    cat: "ai",
    connected: false,
    /* The STEM, not an entry: two fields, so the vault holds
       `freellmapi-base-url` and `freellmapi-key`. */
    secret: "freellmapi",
    desc: "One key in front of every provider with a free tier: one you run, or one installed here.",
    /*
      REWRITTEN AGAINST THE REAL THING (repo at 1edb8d5, probed 2026-09-05).
      The old entry described this as "the in-house catalog API — licence
      checks and free-tier routing", which is a different service: the catalog
      API at api.freellmapi.co sells the live model list and completes nothing.
      FreeLLMAPI itself is an OpenAI-compatible GATEWAY, and the thing worth
      saying on this page is that THERE IS NO HOSTED ONE — freellmapi.co is a
      static marketing site whose /v1 paths 404 — so the base URL is always
      somebody's own instance, and this box can be one of them.
    */
    help: [
      "An OpenAI-compatible gateway that holds keys for the ~34 providers with a free tier, and sends each completion to one that can serve it. Point it at one you already run, or install one here.",
      "If you run one: its base URL ends in /v1, and the unified key is on that instance's own Keys page and begins `freellmapi-`.",
      "If you install one here: the server clones the repository at a commit it writes down, builds it, and runs it as a child process on 127.0.0.1:3001. It is loopback only and stops when this API stops. Nothing needs pasting, because the gateway makes its own key in its database on first migration and the server reads it straight into the vault.",
      "Both end up as accounts of this integration, so switching which one answers is a click.",
      "There is no hosted FreeLLMAPI that answers chat. freellmapi.co is a website and api.freellmapi.co is its catalog and licence API, so the base URL is always an instance somebody runs.",
      "A fresh gateway routes to nothing until it has provider keys, so the first start switches on the two providers that work anonymously. Add your own on its dashboard at http://127.0.0.1:3001, which needs no setup code from a browser on this machine. When one provider is throttled, the gateway moves to the next.",
    ].join("\n\n"),
    docs: "https://github.com/tashfeenahmed/freellmapi",
    fields: [
      {
        key: "base-url",
        label: "Base URL",
        kind: "text",
        ph: "https://your-gateway.example.com/v1",
        entry: "freellmapi-base-url",
      },
      {
        key: "key",
        label: "Unified key",
        kind: "secret",
        ph: "freellmapi-…, from that instance's Keys page",
        entry: "freellmapi-key",
      },
    ],
    usedBy: [
      "models/provider.ts: every completion, when it is the default provider",
      "freellmapi/instance.ts: the copy installed under data/freellmapi/",
    ],
  },
  {
    id: "voice",
    name: "Voice",
    icon: null,
    mono: "V",
    tint: "#C2703D",
    cat: "ai",
    connected: false,
    secret: "voice",
    desc: "Transcription in and speech out, so a voice note to the bot is answered like anything else.",
    help: [
      "Name two OpenAI-compatible endpoints, one for transcription and one for speech. Both keys are optional, because a local server wants no Authorization header at all.",
      "No model runs here. The transcription endpoint may be a whisper server on this laptop, a box on your network, or api.openai.com. Sending a local server an empty key is how a working endpoint starts refusing.",
      "What is verified is the endpoint rather than the credential: half a second of silence posted to /audio/transcriptions, which has to come back as JSON with a text field.",
      "Speech is off until you choose it, and `off` is a real value. It costs money on a hosted endpoint and disk on a local one.",
      "“Connected” here means an endpoint is set. Whether it answers is what the probe says, and the two are kept apart everywhere.",
      "Nothing said is stored: no word and no byte of audio is kept, and a transcript goes where the typed message would have gone.",
    ].join("\n\n"),
    docs: "https://platform.openai.com/docs/api-reference/audio",
    fields: [
      {
        key: "sttKey",
        entry: "voice-stt-key",
        label: "Transcription key",
        kind: "secret",
        ph: "sk-\u2026, leave empty for a local server, which wants no header at all",
        optional: true,
      },
      {
        key: "ttsKey",
        entry: "voice-tts-key",
        label: "Speech key",
        kind: "secret",
        ph: "the key for the speech endpoint, when it is a hosted one",
        optional: true,
      },
    ],
    usedBy: [
      "telegram bridge (a voice note is transcribed and answered like a typed message)",
      "GET /api/voice, POST /api/voice/transcribe and /api/voice/speak",
    ],
  },
  {
    id: "google",
    name: "Google sign-in",
    icon: "google",
    cat: "comms",
    connected: false,
    secret: "google-oauth",
    desc: "Optional: the Google OAuth client behind Connect with Google.",
    help: [
      "In Google Cloud → APIs & Services → Credentials, create an OAuth client of type “Desktop app” and paste its client ID and secret here.",
      "Only needed on a box that has never had a Google account connected. Otherwise Connect with Google reuses the OAuth client already stored on Gmail, Calendar or AdSense.",
      "Connect with Google is paste-back: after Allow, the Google tab lands on a page at 127.0.0.1 that cannot load, and you paste its address into the integration page. Nothing passes through any public server, and the code in that address is useless without the secret held on this box.",
    ].join("\n\n"),
    docs: "https://console.cloud.google.com/apis/credentials",
    fields: [
      {
        key: "client-id",
        entry: "google-oauth-client-id",
        label: "Desktop client ID",
        kind: "secret",
        ph: "\u2026.apps.googleusercontent.com, type Desktop app",
      },
      {
        key: "client-secret",
        entry: "google-oauth-client-secret",
        label: "Client secret",
        kind: "secret",
        ph: "shown beside the client ID",
      },
    ],
    usedBy: [
      "Connect with Google on Gmail, Google Calendar and AdSense",
    ],
  },
  {
    id: "gmail",
    name: "Gmail",
    icon: "gmail",
    cat: "comms",
    connected: false,
    /* The stem, not an entry: with three fields the entry names are
       `<stem>-<field>`, so the vault holds `gmail-client-id`,
       `gmail-client-secret` and `gmail-refresh-token`. */
    secret: "gmail",
    desc: "Inbox triage, the daily mail line, and who you actually write to.",
    /*
      THREE FIELDS RATHER THAN THE TWO JSON DOCUMENTS GOOGLE'S OWN FLOW LEAVES
      BEHIND, and the reason is that the second already contains the first:
      gmail-token.json
      carries client_id, client_secret and refresh_token together, so the client
      file is the same pair written down twice. Split into fields for the reason
      AdSense is — a JSON blob in a secret is a document that has to be parsed
      before anything can be checked, and a typo inside it fails as "the grant
      was refused" rather than as "the client secret is missing".

      THE SCOPE IS SAID OUT LOUD BECAUSE IT MATTERS. The token gmail_auth.py
      mints carries gmail.modify — a WRITE scope — because that is the scope
      the console flow hands out. This dashboard only reads, and enforces that
      in code rather than in a promise: the provider has one HTTP entry point,
      it hard-codes GET, and it takes no body.
    */
    help: [
      "Connect with Google below. Or run gmail_auth.py once and paste the three values from the gmail-token.json it writes: client_id, client_secret and refresh_token.",
      "The token carries gmail.modify, because Google offers no way to narrow a token later and a gmail.readonly one needs a second trip through a consent screen. This dashboard never uses the write half: its provider has a single HTTP entry point that only sends GET and takes no body, so there is no send, archive or trash path in it.",
      "Nothing it reads carries a subject, a body or a correspondent's address. Every request goes out with a fields mask. The one call that reads headers reads To and Cc off your own sent mail, and turns each address into an HMAC before it leaves the process.",
    ].join("\n\n"),
    docs: "https://console.cloud.google.com/apis/credentials",
    fields: [
      { key: "client-id", label: "OAuth client ID", kind: "text", ph: "…apps.googleusercontent.com" },
      { key: "client-secret", label: "OAuth client secret", kind: "secret", ph: "GOCSPX-…" },
      { key: "refresh-token", label: "Refresh token", kind: "secret", ph: "1//0e…" },
    ],
    usedBy: [
      "GET /api/mail: the mailbox, its queue, its daily line and who you wrote to",
    ],
  },
  {
    id: "resend",
    name: "Resend",
    icon: "resend",
    cat: "comms",
    connected: false,
    secret: "resend-key",
    desc: "Every sending domain: verification, DNS, and what became of the mail.",
    /*
      ONE KEY PER ACCOUNT, RATHER THAN EVERY DOMAIN'S KEY IN ONE DOCUMENT.

      The obvious shape is a JSON object of domain → key. It has no per-key
      label, no per-key state and no per-key error, so one revoked key shows up
      as a warning on the plugin rather than as "that domain stopped
      answering" — which is exactly what the accounts model exists to undo, and
      what 005_accounts_split did to the Hetzner token blob. Each key is an
      account here, named for its domain.

      A key really is scoped to its domain: probed live, one key's /domains and
      /emails both return that domain and nothing else. So eleven accounts is
      not tidiness, it is the only arrangement that can see everything.

      THE FIELD ASKS FOR FULL ACCESS ON PURPOSE. A Sending-access key answers
      401 "restricted to only send emails" to every endpoint this reads, so it
      would connect and then report a permanently empty domain. It is refused at
      the door with Resend's own sentence instead.
    */
    help: [
      "Resend → API keys → Create, with full access, one per sending domain. Then add one account here per domain and name each for it.",
      "A Sending-access key is refused. It can POST an email and read nothing at all, and everything this reads is a GET.",
      "Nothing here can send either. The provider has a single HTTP entry point that only sends GET and takes no body, so POST /emails is unreachable from it.",
      "Recipients and subjects come back on Resend's /emails rows, and neither is stored or served. What is kept is the day, your own from-address and the delivery outcome.",
    ].join("\n\n"),
    docs: "https://resend.com/api-keys",
    fields: [
      { key: "key", label: "API key (full access)", kind: "secret", ph: "re_…" },
    ],
    usedBy: [
      "GET /api/mail: verification, DNS health, sends and bounces per domain",
    ],
  },
  {
    id: "telegram",
    name: "Telegram",
    icon: "telegram",
    cat: "comms",
    connected: false,
    secret: "telegram-token",
    desc: "Talk to the agent from your phone, and get alerts there.",
    help: [
      "Get a bot token from @BotFather and paste it here. Then send the bot one message: that first message pairs it with your chat.",
      "Every message from any other chat is ignored from then on and never reaches the agent. Clear the paired chat in Settings below to hand the bot to a different chat.",
    ].join("\n\n"),
    docs: "https://core.telegram.org/bots#botfather",
    fields: [
      { key: "token", label: "Bot token", kind: "secret", ph: "123456:AA…" },
    ],
    usedBy: ["chat bridge (this app)", "notifier (alerts)"],
  },
  {
    id: "calendar",
    name: "Google Calendar",
    icon: "googlecalendar",
    cat: "comms",
    connected: false,
    secret: "calendar",
    desc: "Today and the week ahead: what is booked, and how many hours of it there are.",
    help: [
      "Click Connect with Google and sign in as the calendar's account.",
      "The grant carries the full calendar scope, so the calendar page and the agent can add, move and delete events as well as read them. Only calendars you own or can edit are written to, guests are never added or emailed, and event descriptions are never stored.",
      "Busy hours merge overlapping events rather than adding them, and an all-day event adds no hours.",
      "Pasting a client ID, secret and refresh token by hand still works. A calendar.readonly token keeps the page read-only.",
    ].join("\n\n"),
    docs: "https://console.cloud.google.com/apis/credentials",
    fields: [
      {
        key: "client-id",
        entry: "calendar-client-id",
        label: "OAuth client ID",
        kind: "secret",
        ph: "the OAuth client that minted the refresh token",
      },
      {
        key: "client-secret",
        entry: "calendar-client-secret",
        label: "Client secret",
        kind: "secret",
        ph: "issued with the client ID",
      },
      {
        key: "refresh-token",
        entry: "calendar-refresh-token",
        label: "Refresh token",
        kind: "secret",
        ph: "or use Connect with Google above, a token with the calendar scope can add events",
      },
    ],
    usedBy: [
      "collect_calendar (7 days back, 21 ahead, across the calendars ticked in Google)",
      "GET /api/calendar: today, the week, busy hours and the calendars list",
    ],
  },
  {
    id: "pexels",
    name: "Pexels",
    icon: "pexels",
    cat: "media",
    connected: false,
    secret: "pexels-key",
    desc: "Stock footage and stills for the short-form pipeline.",
    help: [
      "Pexels → Image & Video API → your API key.",
      "Free tier, 200 requests an hour, which the workers stay well under.",
    ].join("\n\n"),
    docs: "https://www.pexels.com/api/",
    fields: [{ key: "key", label: "API key", kind: "secret", ph: "563492ad…" }],
    usedBy: ["faceless-worker", "reel-worker"],
  },
  {
    id: "pixabay",
    name: "Pixabay",
    icon: "pixabay",
    cat: "media",
    connected: false,
    secret: "pixabay-key",
    desc: "Second stock source, used when Pexels has no match.",
    help: [
      "Pixabay → API docs. The key is shown when you are signed in.",
      "It is set up as a fallback, so an empty result here is not an error.",
    ].join("\n\n"),
    docs: "https://pixabay.com/api/docs/",
    fields: [
      { key: "key", label: "API key", kind: "secret", ph: "12345678-…" },
    ],
    usedBy: ["faceless-worker (fallback)"],
  },
  /*
    THE THREE DEMAND SOURCES. All three are backed by this dashboard's own
    API rather than described from somewhere else, so `connected` here is the
    catalog's fallback claim and the plugin page reads the real state off
    /api/plugins: the AdSense correction, applied before the mistake could be
    made: a flag that says "Connected" about a credential nobody has pasted is
    a mock value presented as a measurement.
  */
  {
    id: "searxng",
    name: "SearXNG",
    icon: "searxng",
    cat: "signals",
    connected: false,
    secret: "searxng-key",
    desc: "The search node behind every agent lookup. Install one here, or point at one you run.",
    help: [
      "Two ways in. Install it here, with no Docker and no key, or point at a node you already run.",
      "Install here: the server clones SearXNG, builds it into its own virtualenv with uv and runs it as a child process on 127.0.0.1:8888. It connects itself the moment it answers, because a loopback bind is the whole of the access control.",
      "A node you run: its address goes in the search endpoint setting and its API key in the credentials. The key travels as an x-api-key header. The same key as a ?key= parameter is refused with 401, and a key in a URL is a key in an access log. It belongs to the proxy in front of a public instance, not to SearXNG, which has no key auth of its own.",
      "Either way, agents search through GET /api/search?q=… and never learn which of the two answered.",
      "The node publishes no count of the searches made against it: /stats is HTML and counts engines. So what is measured here is whether a search made right now answers, and which engines served it.",
    ].join("\n\n"),
    docs: "https://docs.searxng.org/",
    fields: [
      {
        key: "key",
        label: "API key",
        kind: "secret",
        ph: "the value SEARXNG_API_KEY was set to on the node",
      },
    ],
    usedBy: [
      "agent/websearch.js (search_web, research, competitors)",
      "collect_demand.py (reddit fallback tier)",
    ],
  },
  {
    id: "reddit",
    name: "Reddit",
    icon: "reddit",
    cat: "signals",
    connected: false,
    secret: "reddit-feed",
    desc: "Demand signals from Reddit search, read from its public feed.",
    help: [
      "It works with no credential, at one query a minute. To lift that, paste the RSS token from reddit.com/prefs/feeds: one settings page, no developer app.",
      "What to watch for is a setting, under Settings below.",
      "Self-serve API app registration closed in November 2025 and the anonymous .json endpoints answer 403. So this runs on search.rss, with upvote counts from the Arctic Shift archive.",
      "One query a minute is Reddit's own published limit for a caller with no token. So a collection asks one phrase and the rest go next time. With the token, every collection reads the whole watch list.",
    ].join("\n\n"),
    docs: "https://www.reddit.com/prefs/feeds/",
    fields: [
      {
        key: "feed",
        label: "Personal feed token",
        /* A SECRET RATHER THAN A TEXT FIELD, despite looking like a URL: it is
           a bearer credential for one account's own feeds, and anybody holding
           it can read that account's front page. */
        kind: "secret",
        ph: 'https://reddit.com/.rss?feed=…&user=…, or the {"user": …, "feed": …} pair',
      },
    ],
    usedBy: ["collect_demand.py (demand.json)"],
  },
  {
    id: "hackernews",
    name: "Hacker News",
    icon: "ycombinator",
    cat: "signals",
    connected: false,
    secret: null,
    desc: "Mentions and launch chatter, from the Algolia search API. No key, a watch list instead.",
    help: [
      "No key needed: the HN Algolia API is public and free. Set the watch list in the settings below.",
      "It is the same watch list Reddit uses, and it is one list. Editing it on either page changes both.",
      "Comments are searched as well as stories, which is where the “I wish something did X” sentences are. The index publishes no score for a comment, so those rows carry none rather than a zero.",
    ].join("\n\n"),
    docs: "https://hn.algolia.com/api",
    fields: [],
    usedBy: [
      "collect_demand.py (demand.json)",
      "collect_presence.py (presence.json)",
    ],
  },
  {
    id: "product-stats",
    name: "Product endpoints",
    icon: null,
    mono: "E",
    tint: "#4C7DBF",
    cat: "signals",
    connected: false,
    secret: "product",
    desc: "The numbers a business knows about itself, read from its own JSON endpoint.",
    help: [
      "Give it the address of the JSON your product already publishes. One account is one endpoint, and the account's name is the product's name.",
      "Stripe knows what was paid and Umami knows who visited. Neither knows how many reels were rendered yesterday, but the product does.",
      "The token is optional, because most of these are public or carry their secret in the URL you pasted. When there is one it goes out as a bearer.",
      "Which numbers matter is a setting, one line per metric as “label = path.to.the.number”. A collector that recorded every number it found would fill the database with version strings and port numbers.",
      "The last document is kept, so editing a line is answered at once: “that path matches nothing in what this endpoint returns”, rather than half an hour later as a chart of zeroes.",
      "A path that matches nothing is a mapping error and never a zero. An endpoint that answers 0 and an endpoint with no such field are different facts about the business.",
    ].join("\n\n"),
    docs: null,
    fields: [
      {
        key: "url",
        label: "Endpoint",
        kind: "text",
        ph: "https://app.example.com/api/stats.json",
      },
      {
        key: "token",
        label: "Bearer token",
        kind: "secret",
        ph: "only if the endpoint needs one",
        optional: true,
      },
    ],
    usedBy: [
      "collect_products (one fetch per endpoint, the document kept and the mapped numbers recorded)",
      "GET /api/products: per endpoint, per metric, with every mapping error named",
    ],
  },
  {
    id: "users",
    name: "App users",
    icon: null,
    mono: "U",
    tint: "#5A8F6E",
    cat: "signals",
    connected: false,
    secret: "users",
    desc: "Who signed up: from a JSON address a product publishes, from its database on one of your own boxes, or from Stripe.",
    help: [
      "One account is one product, and the account's name is the product's name. Fill in one of three ways in: a JSON address the product publishes, a fleet box and the application on it, or a Stripe product prefix.",
      "A signup happens inside an application and no third party is told about it. So the application publishes it, and this reads it.",
      "The JSON has two forms. Either { \"users\": [ { \"id\", \"createdAt\", and optionally \"email\", \"plan\", \"paid\", \"lastSeenAt\", \"country\" } ], \"total\"?, \"generatedAt\"? }. Or, for a product that cannot list its users at all, { \"counts\": { \"total\": n, \"new\": { \"days\": 7, \"n\": n } } }. The second form exists because an empty list and a product that cannot name its users are opposite facts.",
      "Addresses are hashed with a salt made once on this install, and only the mail domain stays readable. No route here takes or returns an address.",
      "A document that fails validation changes nothing. The rows the last good one produced stay as they were, beside a sentence that names the field that is wrong. Connecting runs the same check, so a mis-spelled createdAt costs a minute at the form instead of half a day as an empty chart.",
      "A fleet box: the collector runs a read-only users probe on that box, for a product whose users are in Postgres, SQLite, MySQL or MongoDB. It uses the ssh credential the Fleet integration already holds. No second key is stored, and no command can be typed here.",
      "A Stripe product prefix: for a product whose own users table holds nothing but an admin login and whose customers are subscribers. It publishes a total and no user list, because a subscription is not a person, and a customer with two of them is two rows in Stripe.",
      "Fill in one and clear the rest. An account that names two is refused, because the wrong pick is a product quietly reporting somebody else's figures.",
    ].join("\n\n"),
    docs: null,
    fields: [
      {
        key: "url",
        label: "Endpoint",
        kind: "text",
        ph: "https://app.example.com/api/users.json",
      },
      {
        key: "token",
        label: "Bearer token",
        kind: "secret",
        ph: "only if the endpoint needs one",
        optional: true,
      },
      {
        key: "box",
        label: "Or: the Fleet box it runs on",
        kind: "text",
        ph: "Server 1, the name of the account on the Fleet plugin",
        optional: true,
      },
      {
        key: "product",
        label: "\u2026 and the application on it",
        kind: "text",
        ph: "example-app-8, example-app-2, example-app-3, example-app-4, example-app-1, example-app-5\u2026",
        optional: true,
      },
      {
        key: "stripe",
        label: "Or: the Stripe product whose subscribers are the users",
        kind: "text",
        ph: "Example app, matched as a prefix, so every plan of it counts",
        optional: true,
      },
    ],
    usedBy: [
      "collect_users (one read per product: a fetch, a probe over the box's own ssh credential, or the Stripe tables here: validated against the contract, the rows upserted)",
      "GET /api/users: per product: its own total, new in 7d and 30d, paid, the daily series",
      "GET /api/activity: signups become events on the feed, at their own timestamps",
    ],
  },
  {
    id: "presence",
    name: "Presence",
    icon: null,
    mono: "P",
    tint: "#B4694E",
    cat: "signals",
    connected: false,
    secret: null,
    desc: "Where each product is listed on somebody else's site: nine directories, no key.",
    help: [
      "No key needed. List your products in the settings below, one per line as `Name = host`. Both halves are needed: the name is what a directory would call it, and the host proves a record found that way is yours.",
      "Every other measurement here is of something you own. This one asks whether anybody else has a page about a product, because that is what an answer engine reads when it decides whether a brand is real.",
      "Blocked is not absent. A 403 from a firewall, a rate limit, a timeout, or a directory like Capterra whose addresses carry an id no name can give, all mean the source could not be asked.",
      "For a source that works like a search, “present” needs the record to name the brand and point back at the host. Many product names are two ordinary English words, and strangers own projects with the same ones. So a record that only names it is stored as a candidate for you to judge.",
      "Nothing here submits anything, and nothing counts as done.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "collect_presence (nine sources per product, once a day)",
      "GET /api/presence: the product \u00d7 source matrix, with blocked kept apart from absent",
    ],
  },
  {
    id: "workstation",
    name: "Workstation",
    icon: null,
    mono: "W",
    tint: "#5B8C7E",
    cat: "infra",
    connected: false,
    secret: "workstation",
    desc: "The machine on your desk: is it awake, what is the GPU doing, and the switch that wakes it.",
    help: [
      "One account is one machine, and the account's name is the machine's name. Give its address. The key, the MAC address and the broadcast address are optional, and each one you leave out removes exactly one thing.",
      "This is not a second fleet box. A server that is off is an incident, and a desktop that is off is a desktop. So a machine that does not answer keeps its account connected, the collection still succeeds, and the panel says “asleep” rather than going red.",
      "No key: ssh uses this machine's own agent and ~/.ssh defaults.",
      "No MAC address: it cannot be woken, because a wake packet is addressed by MAC. Use the wired adapter's address, since wake-on-LAN over wifi does not work on most machines. With one on file, a machine that is asleep when you connect it is accepted with a note instead of refused.",
      "No broadcast address: 255.255.255.255 is used, which cannot be routed off the local segment. Set your own subnet's broadcast address (192.0.2.255 for a 192.0.2.0/24) where that is filtered.",
      "A wake cannot be confirmed. Nothing acknowledges the packet, so the answer is only that it was sent.",
      "Sleep and shutdown run a command you typed into the settings below, and there is no default for each system. Whether suspending needs sudo is your machine's own policy.",
    ].join("\n\n"),
    docs: null,
    fields: [
      {
        key: "host",
        label: "Address",
        kind: "text",
        ph: "user@desktop.local, or user@10.0.0.20:2222",
      },
      {
        key: "key",
        label: "Private key",
        kind: "secret",
        ph: "-----BEGIN OPENSSH PRIVATE KEY-----, or leave empty to use this machine's own ssh agent",
        optional: true,
      },
      {
        key: "mac",
        label: "MAC address (for wake-on-LAN)",
        kind: "text",
        ph: "aa:bb:cc:dd:ee:ff, the wired adapter",
        optional: true,
      },
      {
        key: "broadcast",
        label: "Broadcast address",
        kind: "text",
        ph: "255.255.255.255 by default; your subnet's broadcast address where that is filtered",
        optional: true,
      },
    ],
    usedBy: [
      "collect_workstation (one ssh per cycle: reachable, uptime, nvidia-smi: asleep is a success)",
      "GET /api/workstation: live state, GPUs and the reachability history",
      "POST /api/workstation/:id/wake | sleep | shutdown",
    ],
  },
  {
    /*
      TWO CONFIG-ONLY ENTRIES AND NEITHER HAS A CREDENTIAL, which is why both
      say `secret: null`. Everything the video area needs a key for is keyed
      somewhere else: footage is Pexels', the script is the chosen model
      provider's, narration and transcription are the voice plugin's. What
      these two hold is DECISIONS — where the binaries are, and when the
      autopilot is allowed to spend money — and the settings form below the
      fold is the whole of each page.
    */
    id: "video",
    name: "Video",
    icon: null,
    mono: "V",
    tint: "#7A5CC4",
    cat: "media",
    connected: false,
    secret: null,
    desc: "Where ffmpeg, yt-dlp and typst are, and what a shorts job may download.",
    help: [
      "Nothing to connect. This is where the video area finds its tools and is told its limits.",
      "Every path is blank by default, and blank means look for it: /opt/homebrew/bin, /usr/local/bin, /usr/bin, /bin, /snap/bin and then PATH. Those differ between a Mac with Homebrew and a Linux box with apt. A path you do type is a hard requirement: if the tool is not there it is reported missing, rather than silently falling back.",
      "Captions: many ffmpeg builds, including Homebrew's on macOS, are compiled without libfreetype and have no drawtext filter at all. So captions are set by typst as transparent pages and laid over the video. Blank picks the best of what is here. “typst”, “drawtext” or “off” forces one, and forcing one that is not installed gives a video with no captions and a sentence saying which you asked for.",
      "`maxSource` refuses a long download before it starts. `ytdlpArgs` exists because what a video site asks of a downloader changes every few months, and the fix is always a flag.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "the `video` run kind: faceless videos and shorts",
      "GET /api/video: every video made here, its script and its footage credits",
    ],
  },
  {
    id: "knowledge",
    name: "Product knowledge",
    icon: null,
    mono: "K",
    tint: "#5C7FC4",
    cat: "signals",
    connected: false,
    secret: null,
    desc: "Reads a venture's repository into facts with evidence, using the box's one model.",
    help: [
      "Nothing to connect and nothing to set. The repository is read with the GitHub integration's own token.",
      "Extraction is sent to the one model this box is set to use on the Models page, like everything else. The measured tier comes from tables five other integrations already fill.",
      "It is a strict JSON task with a limit on the output, so a reasoning model can spend its whole allowance thinking and return nothing. When that happens the report quotes the first line of whatever came back. A cut-off answer is saved object by object, each still going through the citation check.",
      "Which repository belongs to a venture is not set here. That is one value per venture, on the venture's own Knowledge tab, and it defaults to whatever the GitHub link already says. A single “the repository” box would be wrong for every venture but one.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "GET /api/knowledge: every venture's product facts, with the tier, the file and the line under each",
      "POST /api/knowledge/refresh: read a venture's repository now",
    ],
  },
  {
    /* CONFIG ONLY AND NO CREDENTIAL, on `autopilot`'s argument: every key this
       area needs is already in the vault under somebody else's plugin — Meta's
       token for the timelines, SearXNG's for the search, Replicate's for both
       models — and a second copy would be a second thing to revoke. What is
       here is the DECISIONS. */
    id: "socialfeed",
    name: "Social feed",
    icon: null,
    mono: "S",
    tint: "#4E7CA8",
    cat: "social",
    connected: false,
    secret: null,
    desc: "Reading posts back, refusing repeats before they are paid for, and the UGC video model.",
    help: [
      "Nothing to connect. The settings below cover three parts of one loop: reading posts back, refusing repeats, and the UGC video model.",
      "Reading posts back: mapped Facebook Pages and any linked Instagram accounts are read every six hours, so a draft this box made can be judged on what it actually did. Only Pages you have mapped to a venture under Publishing are read, because a Meta token can administer Pages this box has never heard of. The metric names are Meta's own: `post_media_view` counts renders and Instagram's `reach` counts unique accounts, and they are never added or compared. Meta retired the whole `post_impressions` family on 15 November 2025 and it now answers 400, so it is not asked for.",
      "The novelty check: before the autopilot makes anything, the proposed topic and everything already made for that venture in that format inside the window go to a model together. It answers whether this is the same piece of work. `repeat` refuses, `fresh` allows, and every verdict is recorded with its reason. It leans towards allowing when the answer is unclear, and it allows when no model can be reached, because a wrong refusal stops production silently while a wrong allow costs one duplicate. A topic typed word for word twice is refused before any model is asked. There is no percentage to set: “the same video in different words” is not something a word count can decide. A refusal costs nothing and is the feature working.",
      "Source videos are compared by id and for ever, because a second short out of the same footage is the same footage. A window of zero switches the topic half off, and sources are unaffected.",
      "The UGC video model has no default on purpose. Turning a picture into video costs dollars a clip and prices differ by a hundredfold between models. Blank means a UGC job makes a still image, skips the animation with a sentence, and spends nothing on video.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "GET /api/socialfeed/posts: the timeline read back, with each post's draft where it had one",
      "GET /api/socialfeed/sourcing: candidates, the durable history and every gate verdict",
      "GET /api/socialfeed/ugc: which ventures have reference pictures, and what a job would spend",
      "POST /api/socialfeed/collect: read the timelines now (all GETs against Meta)",
    ],
  },
  {
    /*
      THE VIDEO AREA'S THIRD AND FOURTH FORMATS, AND THE MEASUREMENTS THAT MAKE
      THE SECOND ONE HONEST. It is a page of its own rather than more keys on
      the Video page because the server merges settings BY PLUGIN ID: an entry
      under `video` written by a different area would replace the video area's
      own, and the encoder paths would quietly stop being settable.
    */
    id: "videoplus",
    name: "Video extras",
    icon: null,
    mono: "M",
    tint: "#5C7AC4",
    cat: "media",
    connected: false,
    secret: null,
    desc: "Motion-graphics limits, reel voices and page captures, and where whisper is.",
    help: [
      "Nothing to connect. The settings below are the limits for the walkthrough reel, the motion-graphics format and the smarter shorts pipeline.",
      "Motion: how many frames a second the scenes are drawn at, and the limits on scenes, scene length and total length. The file is always 30 frames a second. This is a render cost: every eight frames is one headless browser launch of about two and a half seconds. A spec over a limit is brought down to it with a sentence, never silently.",
      "Reel: one voice name per speaking role. With fewer than two there is only one voice, so the guest's lines are the same voice pitched down a tone by ffmpeg, and the run says so. You also set how many of your own pages a reel may capture, and how tall each capture is, which is all the walkthrough can scroll. The page is drawn once into a window that tall and ffmpeg pans a 1280×800 crop down it. So a page whose layout follows the height of the window is drawn as it would look in a very tall window.",
      "Shorts: a local whisper binary and a ggml model give word-level timings on a video with no subtitles. Nothing here downloads a model, so with the model path blank there are no word timings however many binaries are installed. The scene threshold is what ffmpeg calls a cut.",
      "Tracking lets a clip's crop follow the centre of measured motion instead of sitting in the middle. It is not face detection, there is no vision model on this box, and every clip records which of the two it got.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "the `video` run kind's `reel` and `motion` formats",
      "the `shorts` format's word timings, scene cuts and subject tracking",
      "GET /api/motion: the saved scene specs, their cost and their preview",
    ],
  },
  {
    id: "autopilot",
    name: "Autopilot",
    icon: null,
    mono: "A",
    tint: "#3F7F6E",
    cat: "media",
    connected: false,
    secret: null,
    desc: "The daily pass that queues Studio posts and videos. Off until you turn it on.",
    help: [
      "Off until you turn it on. Both cadences are zero by default, so switching it on without setting one does nothing at all.",
      "It queues work and never publishes any of it. A post lands in the Studio gallery and a video on its run page, for you. There is no credential for any social or video platform in this vault, and no route here that would upload one.",
      "The cadence is per venture per week, counted over a rolling seven days. With a calendar week every venture would fire on Monday morning. Only what the autopilot queued itself is counted, so a post you made by hand does not use up the cadence.",
      "The daily cap is the brake that matters. There is one run slot on this box, shared with everything you start yourself. Without a cap, a large portfolio would queue dozens of pieces of work in one second. Videos are also skipped entirely while the run queue already has work waiting.",
      "Every decision is logged, including the decisions to do nothing, because a schedule that works and a schedule that is broken both look like silence.",
    ].join("\n\n"),
    docs: null,
    fields: [],
    usedBy: [
      "GET /api/autopilot: the schedule, the next run, and the log of every decision",
      "POST /api/autopilot/now: run the pass now, under the same limits",
    ],
  },
];
