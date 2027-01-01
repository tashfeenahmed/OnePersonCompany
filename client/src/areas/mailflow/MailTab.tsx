import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Disclosure } from "@/components/Disclosure";

/**
 * THE SMALL PIECES THE EMAIL TABS BESIDE THE INBOX HAVE IN COMMON: the line
 * that says something is being read, and the fold that holds how a tab works.
 * The shape of a row is in mailRow.ts.
 */

export function MailLoading({ children = "Loading…" }: { children?: ReactNode }) {
  return (
    <p role="status" className="type-body text-muted-foreground flex items-center gap-2">
      <Loader2 className="size-4 animate-spin" strokeWidth={1.6} aria-hidden />
      {children}
    </p>
  );
}

/** How a tab works, folded away. Mounted only once opened, so it may fetch. */
export function FinePrint({ summary, children, className }: { summary: ReactNode; children: ReactNode; className?: string }) {
  return (
    <Disclosure lazy summary={summary} className={className} bodyClassName="type-small text-muted-foreground flex max-w-[84ch] flex-col gap-1.5">
      {children}
    </Disclosure>
  );
}
