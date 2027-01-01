import { useParams } from "react-router-dom";
import { PageBody, PageTabs } from "@/components/DataPage";
import { PageHeader } from "@/components/PageHeader";
import { Ledger } from "./Ledger";
import { Renewals } from "./Renewals";
import { Allocation } from "./Allocation";
import { Pnl } from "./Pnl";
import { Power } from "./Power";

/**
 * FINANCE — one page, five tabs, and they are five tabs rather than five rail
 * rows for the reason Activity's three are: they are one question at five
 * distances. What does it cost, what renews, who carries the shared part, what
 * does each business keep, and what does the machine on the desk draw.
 *
 * THE URL IS THE SELECTION, the rule every tabbed page here follows, so each
 * tab is an address somebody can send.
 *
 * IT IS REACHED FROM DASHBOARDS rather than from a rail row of its own. The
 * cost cards already live on a dashboard called Costs; this is the same
 * subject one level deeper, and a sixteenth row in the rail for it would be a
 * row nobody could find among the fifteen.
 */

const TABS = [
  { key: "ledger", label: "Ledger", sub: "Every recurring cost, per currency. A yearly bill counts as a twelfth each month. A one-off counts in neither total. A price nobody knows is a dash, not a zero." },
  { key: "renewals", label: "Renewals", sub: "What renews next, and what you decided about it. A decision here cancels nothing at the provider." },
  { key: "allocation", label: "Allocation", sub: "How each shared bill is split between ventures. What you do not split stays unallocated, and no venture's margin carries it." },
  { key: "profit", label: "Profit", sub: "Revenue in and costs out, one row per currency. A closed month is an actual. The running month is a part-month, and the page names how it was projected." },
  { key: "power", label: "Power", sub: "What the machine under the desk draws, so you can compare local inference with the providers it replaces." },
];

export function Finance() {
  const { tab } = useParams();
  const key = TABS.some((t) => t.key === tab) ? tab! : "ledger";
  const current = TABS.find((t) => t.key === key)!;

  return (
    <>
      <PageHeader title="Finance" info={<p>{current.sub}</p>}>
        <PageTabs
          tabs={TABS.map((t) => ({
            key: t.key,
            label: t.label,
            to: t.key === "ledger" ? "/finance" : `/finance/${t.key}`,
          }))}
          activeKey={key}
        />
      </PageHeader>
      <PageBody key={key}>
        {key === "ledger" && <Ledger />}
        {key === "renewals" && <Renewals />}
        {key === "allocation" && <Allocation />}
        {key === "profit" && <Pnl />}
        {key === "power" && <Power />}
      </PageBody>
    </>
  );
}
