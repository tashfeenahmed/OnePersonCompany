import { useContext, useLayoutEffect, type ReactNode } from "react";
import { Menu } from "lucide-react";
import { InfoHint } from "@/components/InfoHint";
import { NavContext } from "@/lib/nav";
import { cn } from "@/lib/utils";

/** Opens the navigation on a phone. Nothing on a wide screen. */
export function NavTrigger({ className }: { className?: string }) {
  const nav = useContext(NavContext);
  if (!nav) return null;
  const { open, attach, show } = nav;
  return (
    <button
      ref={attach}
      type="button"
      aria-label="Open navigation"
      aria-expanded={open}
      onClick={show}
      className={cn("text-muted-foreground hover:bg-control hover:text-foreground -ml-1.5 grid size-9 shrink-0 place-items-center rounded-full md:hidden", className)}
    >
      <Menu className="size-[18px]" strokeWidth={1.8} aria-hidden />
    </button>
  );
}

/**
 * THE ONE HEADER. Same height, same title size, same place for everything on
 * every page: what this is on the left, what you can do on the right, and the
 * tabs under it when the page has any.
 *
 * `info` is where the explaining sentence goes. It used to sit under the title
 * of every page, where it was read once and then stepped over for ever.
 */
export function PageHeader({
  mark,
  title,
  info,
  meta,
  actions,
  children,
  className,
  oneLine = false,
}: {
  mark?: ReactNode;
  /** Left out on a page whose own first line is its heading. */
  title?: ReactNode;
  info?: ReactNode;
  /** Short facts beside the title: a count, a stage, an address. */
  meta?: ReactNode;
  actions?: ReactNode;
  /** The row under the title: tabs or filters. */
  children?: ReactNode;
  className?: string;
  /** Cut a long title short rather than letting the actions drop under it. */
  oneLine?: boolean;
}) {
  const nav = useContext(NavContext);
  const claim = nav?.claim;
  useLayoutEffect(() => claim?.(), [claim]);
  return (
    <header className={cn("shrink-0 px-4 pt-2.5 pb-2 md:px-7 md:pt-4", className)}>
      <div className={cn("flex min-h-9 items-center gap-x-2.5 gap-y-2", !oneLine && "flex-wrap")}>
        <NavTrigger />
        {mark}
        {title && <h1 className="type-page min-w-0 truncate">{title}</h1>}
        {info && <InfoHint label={typeof title === "string" ? `About ${title}` : "About this page"} className="-ml-1.5">{info}</InfoHint>}
        {meta && <div className="type-small text-muted-foreground flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 max-sm:order-last max-sm:-mt-1 max-sm:basis-full">{meta}</div>}
        {actions && <div className={cn("ml-auto flex flex-wrap items-center justify-end gap-1.5", oneLine ? "shrink-0" : "sm:shrink-0")}>{actions}</div>}
      </div>
      {children}
    </header>
  );
}
