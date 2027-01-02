import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { BrandTile } from "@/components/BrandTile";
import { PageHeader } from "@/components/PageHeader";
import { SectionHeading } from "@/components/Panel";
import { SubTabs } from "@/components/TabStrip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CATEGORIES, PLUGINS } from "@/data/plugins";
import { useStore } from "@/lib/store";
import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";

export function Plugins() {
  const { state } = useStore();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");

  // The catalog carries the starting answer; the store carries what has been
  // changed since, so this page and a plugin's own page always agree.
  // Server-backed plugins report their own truth; the rest fall back to the
  // local store. One map either way, so the grid does not have to care.
  const server = useApi(() => api.plugins(), []);

  /* Until the list is here nobody knows, and "0 connected" would be a claim. */
  const checking = !server.data && !server.error;

  /* One row per server-backed plugin, so the grid can say both "connected"
     and "connected, but one of its two accounts is refusing" — which are
     different facts. */
  const rows = useMemo(
    () => new Map((server.data?.plugins ?? []).map((p) => [p.id, p])),
    [server.data],
  );

  /*
    A ROW IS WHAT MAKES A PLUGIN LIVE, not membership of `configurable`.

    `configurable` is the CREDENTIAL registry — the plugins with a vault entry
    to write — and keying off it meant every integration whose configuration is
    a LIST rather than a key read its state out of this browser's own store.
    npm, Hacker News and now PyPI, Bluesky, uptime, backlinks and presence: all
    of them genuinely connected on the server, all of them drawn from a local
    flag that nothing on the server has ever seen. That flag is mock data, and
    the AdSense correction this file already carries is the same mistake — a
    dot saying "Connected" about something nobody measured.

    So: a plugin the server has a row for is answered by the server, whether
    what it holds is a credential or a list. Everything else — the catalog
    entries with no route behind them yet — keeps the local fallback, which is
    all a mock has.
  */
  const connected = useMemo(
    () =>
      Object.fromEntries(
        PLUGINS.map((p) => [
          p.id,
          rows.has(p.id)
            ? rows.get(p.id)!.connected
            : (state.plugins[p.id] ?? p.connected),
        ]),
      ),
    [state.plugins, rows],
  );

  const total = PLUGINS.length;
  const on = PLUGINS.filter((p) => connected[p.id]).length;

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return PLUGINS.filter((p) => {
      if (cat === "connected" && !connected[p.id]) return false;
      if (cat !== "all" && cat !== "connected" && p.cat !== cat) return false;
      if (!needle) return true;
      const hay =
        `${p.name} ${p.desc} ${p.secret ?? ""} ${p.cat}`.toLowerCase();
      return hay.includes(needle);
    });
  }, [q, cat, connected]);

  const grouped =
    cat === "all" || cat === "connected"
      ? CATEGORIES.filter((c) => c.id !== "all" && c.id !== "connected")
          .map((c) => [c.label, visible.filter((p) => p.cat === c.id)] as const)
          .filter(([, items]) => items.length)
      : ([[null, visible]] as const);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Integrations"
        info={
          <>
            <p>Keys are stored in the encrypted vault and never shown again once saved.</p>
            <p>
              A card is live when the server holds something for it: real credentials and real
              data, read from the API. A card that names a vault entry has nothing on the server
              yet, and shows what this browser remembers.
            </p>
          </>
        }
        meta={<span>{checking ? "Checking" : `${on} of ${total} connected`}</span>}
        actions={
          <>
            <div className="relative">
              <Search
                className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-[15px] -translate-y-1/2"
                strokeWidth={1.6}
                aria-hidden
              />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search integrations…"
                aria-label="Search integrations"
                className="h-8 w-[calc(100vw-9.5rem)] pl-8 sm:w-60"
              />
            </div>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="sm">
                  <Plus className="size-3.5" strokeWidth={1.8} />
                  Add custom
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" aria-label="Add a custom integration">
                Every integration here is custom built. If one is missing, it has not been wired up
                yet, and there is no form that adds one.
              </PopoverContent>
            </Popover>
          </>
        }
      >
        <SubTabs
          tabs={CATEGORIES.map((c) => ({
            key: c.id,
            label: c.label,
            count:
              c.id === "all"
                ? total
                : c.id === "connected"
                  ? (checking ? undefined : on)
                  : PLUGINS.filter((p) => p.cat === c.id).length,
          }))}
          activeKey={cat}
          onSelect={setCat}
          className="mt-1.5 mb-0 -ml-2.5"
        />
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-16 md:px-7">
        <div className="flex w-full max-w-[1440px] flex-col gap-8">
          {!visible.length && (
            <p className="type-body text-muted-foreground py-8">
              Nothing matches that. Every integration here is custom built. If it is missing, it
              has not been wired up yet.
            </p>
          )}

          {grouped.map(([label, items]) => (
            <section key={label ?? "flat"}>
              {label && (
                <SectionHeading className="mb-3">
                  {label}
                  <span className="type-small text-muted-foreground ml-2">{items.length}</span>
                </SectionHeading>
              )}
              <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(268px,1fr))]">
                {items.map((p) => {
                  const row = rows.get(p.id);
                  const failing = row?.accounts.filter((a) => a.connected && a.lastError).length ?? 0;
                  return (
                    <Link
                      key={p.id}
                      to={`/integrations/${p.id}`}
                      className="surface hover:bg-card-hover focus-visible:ring-ring flex items-start gap-3 p-4 text-left outline-none transition-colors focus-visible:ring-2"
                    >
                      <BrandTile icon={p.icon} name={p.name} mono={p.mono} tint={p.tint} className="rounded-[10px]" />
                      <div className="flex min-w-0 flex-1 flex-col self-stretch">
                        <span className="type-card">{p.name}</span>
                        <p className="type-small text-muted-foreground mt-0.5 mb-3 line-clamp-2">
                          {p.desc}
                        </p>
                        {/* WHAT IS BEHIND THE STATE. "Connected" over two
                            accounts where one has been revoked is true and
                            useless, so the failing one is counted beside it. A
                            catalog-only plugin has no accounts to count, so it
                            names the vault entry it would write, and green is
                            kept for what the server answered itself. */}
                        <div className="type-meta text-muted-foreground mt-auto flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          <Badge variant={connected[p.id] && (row || !server.data) && !checking ? "ok" : "muted"}>
                            {checking ? "Checking" : connected[p.id] ? "Connected" : p.fields.length ? "Set up" : "No key needed"}
                          </Badge>
                          {!!failing && <Badge variant="destructive">{failing} failing</Badge>}
                          {!!row?.accounts.length && (
                            <span>{row.accounts.length} account{row.accounts.length === 1 ? "" : "s"}</span>
                          )}
                          {!row && !!server.data && connected[p.id] && <span>in this browser only</span>}
                          {!row && p.secret && (
                            <span className="min-w-0 truncate font-mono">{p.secret}</span>
                          )}
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
