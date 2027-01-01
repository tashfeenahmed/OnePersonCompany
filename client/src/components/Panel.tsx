import type { ReactNode } from "react";
import { InfoHint } from "@/components/InfoHint";
import { cn } from "@/lib/utils";

/**
 * THE ONE CONTAINER, AND THE ONE WAY TO HEAD IT. A tint and a corner; no
 * line round it, and never a second one inside it. What would have been a box
 * in the box is space.
 */
export function Panel({ children, className, as: As = "section", ...rest }: {
  children: ReactNode;
  className?: string;
  as?: "section" | "div" | "article" | "li";
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">) {
  return <As className={cn("surface min-w-0 p-4 sm:p-5", className)} {...rest}>{children}</As>;
}

export function PanelHeader({ title, info, infoLabel, meta, actions, className, level: Heading = "h3" }: {
  title: ReactNode;
  info?: ReactNode;
  infoLabel?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
  level?: "h2" | "h3";
}) {
  return (
    <div className={cn("flex min-h-7 items-center gap-1.5", className)}>
      <Heading className="type-card min-w-0 truncate">{title}</Heading>
      {info && <InfoHint label={infoLabel ?? (typeof title === "string" ? `About ${title}` : "About these figures")}>{info}</InfoHint>}
      {meta && <span className="type-meta text-muted-foreground ml-auto shrink-0">{meta}</span>}
      {actions && <div className={cn("flex shrink-0 items-center gap-1", !meta && "ml-auto")}>{actions}</div>}
    </div>
  );
}

/** A named part of a page. The name and the gap above it do the separating. */
export function SectionHeading({ children, info, meta, actions, className, level: Heading = "h2" }: {
  children: ReactNode;
  info?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
  level?: "h2" | "h3";
}) {
  return (
    <div className={cn("flex min-h-8 flex-wrap items-center gap-x-2 gap-y-1", className)}>
      <Heading className="type-section">{children}</Heading>
      {info && <InfoHint label={typeof children === "string" ? `About ${children}` : "About this section"} className="-ml-1">{info}</InfoHint>}
      {/* A bare count stays beside the title on a phone; a sentence gets its own line. */}
      {meta && <span className={cn("type-small text-muted-foreground", !(typeof meta === "number" || (typeof meta === "string" && meta.length <= 12)) && "max-sm:order-last max-sm:basis-full")}>{meta}</span>}
      {actions && <div className="ml-auto flex items-center gap-1.5">{actions}</div>}
    </div>
  );
}
