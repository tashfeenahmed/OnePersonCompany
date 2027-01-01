import { useApi } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { Note, PanelEmpty, PanelSection, Row, Rows, Tiles } from "@/components/integrations/Panel";
import { ago, money } from "@/lib/format";

/** This provider bills in euro whoever is reading the page. */
const eur = (n: number) => money(n, "EUR");

/**
 * What the last collection actually found.
 *
 * Reads the database rather than Hetzner, so opening this page does not depend
 * on Hetzner being up — the freshness line says how old the answer is instead
 * of the page failing to load.
 */
export function HetznerPanel({ onCollected }: { onCollected?: () => void }) {
  const summary = useApi(() => api.hetznerSummary(), []);
  const fleet = useApi(() => api.hetznerServers(), []);

  async function collectNow() {
    await api.collect("hetzner");
    summary.reload();
    fleet.reload();
    onCollected?.();
  }

  if (summary.error) return null;
  const s = summary.data;
  if (!s) return null;

  if (!s.servers && !s.volumes) {
    return (
      <PanelEmpty>
        Connected, but the last collection found no servers on{" "}
        {s.accounts.length > 1 ? "any of these accounts" : "this account"}.
      </PanelEmpty>
    );
  }

  // Once there are two, every figure below is a sum and the page says which
  // accounts it is the sum of — rather than presenting two projects' bill as
  // if it came off one console.
  const multi = s.accounts.length > 1;

  return (
    <PanelSection title="What it reads" meta={`Collected ${ago(s.seenAt)}`} onCollect={() => void collectNow()}>
      <Tiles
        items={[
          { v: eur(s.monthlyEur), k: "Per month, net of VAT" },
          { v: `${s.running}/${s.servers}`, k: "Servers running" },
          { v: s.volumes, k: s.volumes === 1 ? "Volume" : "Volumes" },
          {
            /* A list of place names, not a figure — so it truncates to one
               line and carries the whole list in its title. */
            v: Object.keys(s.byLocation).join(", ") || "-",
            k: Object.keys(s.byLocation).length === 1 ? "Location" : "Locations",
            title: Object.keys(s.byLocation).join(", "),
            text: true,
          },
          ...(multi ? [{ v: s.accounts.length, k: "Accounts, summed" }] : []),
        ]}
      />

      <Rows>
        {(fleet.data?.servers ?? []).map((srv) => (
          <Row key={srv.id} className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="type-card flex items-center gap-2">
                <span
                  className={srv.status === "running" ? "bg-ok size-1.5 shrink-0 rounded-full" : "bg-muted-foreground/50 size-1.5 shrink-0 rounded-full"}
                  role="img"
                  aria-label={srv.status ?? "state not read"}
                />
                <span className="truncate">{srv.name}</span>
              </div>
              <div className="type-meta text-muted-foreground mt-0.5 wrap-anywhere">
                {[srv.ipv4, srv.specs, srv.plan, srv.location, multi && srv.accountLabel].filter(Boolean).join(", ")}
              </div>
            </div>
            <div className="shrink-0 text-right tabular-nums">
              {srv.monthlyEur === null ? (
                <span className="text-muted-foreground">unpriced</span>
              ) : (
                eur(srv.monthlyEur + (srv.ipv4MonthlyEur ?? 0))
              )}
            </div>
          </Row>
        ))}
      </Rows>

      <Note>
        {multi && <>{s.accounts.map((a) => `${a.label} ${eur(a.monthlyEur)}`).join(", ")}. </>}
        Servers {eur(s.serverMonthlyEur)}, volumes {eur(s.volumeMonthlyEur)}. Prices are Hetzner's
        current rate for each plan at its own location, net of VAT: the vendor's price, not an
        invoice.
      </Note>
    </PanelSection>
  );
}
