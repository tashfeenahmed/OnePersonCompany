import { useParams } from "react-router-dom";
import { PageBody, PageTabs } from "@/components/DataPage";
import { PageHeader } from "@/components/PageHeader";
import { Journal } from "./Journal";
import { Feed } from "./Feed";
import { Users } from "./Users";
import { UserProduct } from "./UserProduct";
import { Today } from "./Today";

/**
 * ACTIVITY — one rail row, five tabs, and they are tabs rather than rail rows
 * on purpose.
 *
 * They are the same question at several distances. Activity is what happened.
 * Users is who arrived. Today is what it cost. A reader who opens one of them
 * usually wants the next, and a row in the rail for each would have made
 * separate errands out of one.
 *
 * THE URL IS THE SELECTION, the way Apps and Dashboards do it — /activity,
 * /activity/users, /activity/users/<product>, /activity/today — so every tab is
 * a real address somebody can keep. It is not a `TabStrip`
 * because TabStrip's tabs are DRAGGABLE into an order the store remembers, and
 * these have a fixed one.
 *
 * THE WINDOW IS FIXED PER TAB rather than being a control. The feed's fourteen
 * days is "the last fortnight", the leakage window's thirty is the one every
 * payment processor reports in, and a picker here would be a decision on a page
 * whose job is to remove one. The routes take a `days` parameter for anybody
 * who wants another.
 */

const FEED_DAYS = 14;
const LEAKAGE_DAYS = 30;

const TABS = [
  { key: "infrastructure", to: "/activity/infrastructure", label: "Infrastructure" },
  { key: "journal", to: "/activity/journal", label: "Work journal" },
  { key: "feed", to: "/activity", label: "Activity" },
  { key: "users", to: "/activity/users", label: "Users" },
  { key: "today", to: "/activity/today", label: "Today" },
];

const SUB: Record<string, string> = {
  infrastructure: "Changes to servers, containers, disks and GPUs, with the time each was seen.",
  journal: "A record of your work, one day at a time.",
  feed: "Updates from your connected services in one timeline. An event with no exact time says “all day”.",
  users: "Signups and user totals, as your products report them.",
  today: "Failed payments, refunds and disputes that may need your attention.",
};

export function ActivityPage() {
  const { tab, product } = useParams();
  const key = tab && tab in SUB ? tab : "feed";

  return (
    <>
      <PageHeader title="Activity" info={<p>{SUB[key]}</p>}>
        <PageTabs tabs={TABS} activeKey={key} />
      </PageHeader>
      <PageBody key={`${key}/${product ?? ""}`}>
        {key === "journal" && <Journal />}
        {key === "infrastructure" && <Feed days={90} onlyKind="infrastructure" />}
        {key === "feed" && <Feed days={FEED_DAYS} />}
        {key === "users" && (product ? <UserProduct product={product} /> : <Users />)}
        {key === "today" && <Today days={LEAKAGE_DAYS} />}
      </PageBody>
    </>
  );
}
