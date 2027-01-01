import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { useApi } from "@/hooks/useApi";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/ui/state";
import { DataCell, DataRow, DataTable, DayBars, FilterChip } from "@/components/DataPage";
import { InfoHint } from "@/components/InfoHint";
import { Panel, SectionHeading } from "@/components/Panel";
import { plain } from "@/lib/plain";
import { readable } from "@/lib/readable";
import { count, day } from "@/lib/format";
import { activityApi } from "@/lib/api/activity";

/**
 * ONE PRODUCT'S USERS — the daily chart and the table.
 *
 * THE FILTERS ARE SERVER-SIDE rather than a predicate over rows already
 * fetched, and the reason is the size this is expected to reach rather than the
 * size it starts at: the list is paged on the wire, so a product with a hundred thousand users
 * costs the same as one with three. The chips are built from the values the
 * product ACTUALLY uses — `facets` — so they fit each product instead of a
 * fixed list that fits none.
 *
 * THERE IS NO ADDRESS ON THIS PAGE AND NO WAY TO SEARCH FOR ONE. Addresses are
 * stored as a salted hash; the domain is shown because "gmail.com" identifies
 * nobody, and the search box says in as many words that it cannot match an
 * address. That is a design decision and not a missing feature.
 */

const PAGE = 100;

export function UserProduct({ product }: { product: string }) {
  const [q, setQ] = useState("");
  const [plan, setPlan] = useState<string | null>(null);
  const [paid, setPaid] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);

  const list = useApi(
    () =>
      activityApi.userList(product, {
        q: q || undefined,
        plan: plan ?? undefined,
        paid: paid ?? undefined,
        limit: PAGE,
        offset,
      }),
    [product, q, plan, paid, offset],
  );
  const roll = useApi(() => activityApi.users(180), []);

  const card = roll.data?.products.find(
    (p) => p.product.toLowerCase() === product.toLowerCase() || String(p.accountId) === product,
  );

  if (list.error)
    return (
      <>
        <Back />
        <p className="type-body text-muted-foreground">{list.error}</p>
      </>
    );
  if (!list.data) return <Loading what="the users" />;
  const d = list.data;
  const bars = (card?.days ?? []).filter((x) => x.signups !== null);

  return (
    <>
      <div>
        <Back />
        <SectionHeading
          meta={d.total !== null
            ? `${count(d.total)} users${d.total > d.rowsHeld ? `, ${count(d.rowsHeld)} of them listed here` : ""}`
            : `at least ${count(d.rowsHeld)} users`}
          info={<>
            <p>{d.total !== null ? "The total is the product's own count." : "The product gave no total, so this counts the rows held here."}</p>
            <p>{plain(readable(d.filters.note))}</p>
          </>}
        >
          {d.product}
        </SectionHeading>
      </div>

      {bars.length > 1 && (
        <Panel>
          <div className="type-small text-muted-foreground flex items-center gap-1">Signups per day<InfoHint label="About the signups per day"><p>Each user is counted on the day the product says they joined.</p></InfoHint></div>
          <DayBars className="mt-2" label="Signups per day"
            days={bars.map((x) => ({ day: x.day, n: x.signups ?? 0, text: `${day(x.day)}: ${x.signups} signup${x.signups === 1 ? "" : "s"}` }))} />
        </Panel>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          type="search"
          aria-label="Find a user"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
          placeholder="ID, plan, country or mail domain"
          className="h-8 w-64 max-sm:w-full"
        />
        {d.facets.plans.slice(0, 8).map((p) => (
          <FilterChip key={p} on={plan === p} onClick={() => { setPlan(plan === p ? null : p); setOffset(0); }}>{p}</FilterChip>
        ))}
        {(["true", "false", "unknown"] as const).map((v) => (
          <FilterChip key={v} on={paid === v} onClick={() => { setPaid(paid === v ? null : v); setOffset(0); }}>
            {/* "not paying" rather than "free": a product's own plan values
                often include a plan CALLED free, and two chips reading "free"
                that filter on different columns is the kind of ambiguity a
                reader resolves by clicking one and being surprised. */}
            {v === "true" ? "paying" : v === "false" ? "not paying" : "payment not said"}
          </FilterChip>
        ))}
        <span role="status" className="type-small text-muted-foreground ml-auto tabular-nums">{count(d.matching)} match{d.matching === 1 ? "" : "es"}</span>
      </div>

      {d.users.length ? (
        <Panel>
          <DataTable label={`Users of ${d.product}`} className="md:-mx-3 md:w-[calc(100%+1.5rem)]"
            columns={[{ label: "Joined" }, { label: "ID" }, { label: "Mail domain" }, { label: "Plan" }, { label: "Paying" }, { label: "Country" }, { label: "Last seen" }]}>
            {d.users.map((u) => (
              <DataRow key={u.id}>
                <DataCell className="tabular-nums whitespace-nowrap max-md:order-1">{day(u.createdAt, { year: "2-digit" })}</DataCell>
                <DataCell className="text-muted-foreground max-w-[220px] truncate max-md:order-2 max-md:max-w-none max-md:flex-1 max-md:text-right" title={u.id}>{u.id}</DataCell>
                <DataCell className="max-md:order-3 max-md:basis-full">{u.emailDomain ?? "-"}</DataCell>
                <DataCell name="Plan" className="max-md:order-3">{u.plan ?? "-"}</DataCell>
                <DataCell name="Paying" className="max-md:order-3">
                  {u.paid === null
                    ? <span className="text-muted-foreground" title="The product does not say. This does not mean no.">not said</span>
                    : u.paid ? "yes" : "no"}
                </DataCell>
                <DataCell name="Country" className="max-md:order-3">{u.country ?? "-"}</DataCell>
                <DataCell name="Last seen" className="tabular-nums whitespace-nowrap max-md:order-3">{u.lastSeenAt ? day(u.lastSeenAt) : "-"}</DataCell>
              </DataRow>
            ))}
          </DataTable>
        </Panel>
      ) : (
        <p className="type-body text-muted-foreground">No user matches these filters.</p>
      )}

      {(offset > 0 || d.matching > offset + d.users.length) && (
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Previous</Button>
          <span className="type-small text-muted-foreground tabular-nums">{offset + 1} to {offset + d.users.length} of {count(d.matching)}</span>
          <Button variant="outline" size="sm" disabled={offset + d.users.length >= d.matching} onClick={() => setOffset(offset + PAGE)}>Next</Button>
        </div>
      )}
    </>
  );
}

function Back() {
  return (
    <Link
      to="/activity/users"
      className="type-small text-muted-foreground hover:text-foreground focus-visible:ring-ring mb-1 -ml-1 inline-flex items-center gap-1 rounded-md px-1 py-0.5 outline-none focus-visible:ring-2"
    >
      <ChevronLeft className="size-3.5" strokeWidth={1.8} />
      All products
    </Link>
  );
}
