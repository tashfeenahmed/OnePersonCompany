import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";

/** An address with nothing behind it: what happened, and the one way on. */
export function NotFound({ children, to, action }: { children?: ReactNode; to: string; action: string }) {
  return (
    <>
      <PageHeader title="Page not found" />
      <div className="px-4 pt-2 md:px-7">
        {children && <p className="type-body text-muted-foreground mb-4">{children}</p>}
        <Button asChild variant="secondary"><Link to={to}>{action}</Link></Button>
      </div>
    </>
  );
}
