import { lazy } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { SOCIAL_PAGES } from "@/data/navigation";

const Video = lazy(() => import("@/areas/video/Video").then(m => ({ default: m.Video })));
const Posts = lazy(() => import("@/areas/socialfeed/Posts").then(m => ({ default: m.Posts })));

/**
 * WHAT EACH SECTION DRAWS — its rail rows, and the pages its addresses
 * resolve to. The two used to be the same list, which is why the pages a
 * section renders were the pages the sidebar offered. They have come apart:
 * SOCIAL_PAGES is one row now (the Studio, routed on its own in App.tsx),
 * while /social still has two addresses that render — a video run, opened
 * from the Studio's list, and the Posts timeline on its way into Publishing
 * as a view. Autopilot, Publishing and Motion are drawn inside the Studio and
 * their slugs never reach this map at all.
 *
 * EVERY SECTION PAGE STANDS ALONE and draws its own header. The sidebar is
 * the one way between them, and this file only turns an address into a page.
 */
const SECTIONS = {
  social: {
    pages: SOCIAL_PAGES,
    label: "Social media",
    routes: { video: Video, posts: Posts },
  },
};

function SectionPages({ section, selectedPage }: { section: keyof typeof SECTIONS; selectedPage?: string }) {
  const { page: routePage } = useParams();
  const page = selectedPage ?? routePage;
  const location = useLocation();
  const { pages: items, label, routes } = SECTIONS[section];
  if (!page) return <Navigate to={`${items[0]!.to}${location.search}${location.hash}`} state={location.state} replace />;
  const Page = (routes as Record<string, typeof Video | undefined>)[page] ?? null;
  if (Page) return <Page />;
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <PageHeader title="Page not found" />
      <div className="px-4 pt-2 md:px-7">
        <p className="type-body text-muted-foreground mb-3">There is no page at this address.</p>
        <Button asChild variant="outline" size="sm"><Link to={items[0]!.to}>Go to {label.toLowerCase()}</Link></Button>
      </div>
    </div>
  );
}

export function SocialSection({ page }: { page?: string }) { return <SectionPages section="social" selectedPage={page} />; }
