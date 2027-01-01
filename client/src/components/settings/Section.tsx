import type { ReactNode } from "react";
import { InfoHint } from "@/components/InfoHint";
import { Panel } from "@/components/Panel";
import { cn } from "@/lib/utils";

/**
 * A titled block, repeated down every Settings tab.
 *
 * `hint` is the one line worth reading before the control under it. `info` is
 * everything else, one press away. The block is the surface, so nothing inside
 * it may draw a second one.
 */
export function Section({
  title,
  hint,
  info,
  actions,
  className,
  children,
}: {
  title: string;
  hint?: ReactNode;
  info?: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Panel className={cn("flex flex-col gap-4", className)}>
      <div>
        <div className="flex min-h-7 flex-wrap items-center gap-1.5">
          <h2 className="type-card">{title}</h2>
          {info && <InfoHint label={`About ${title}`}>{info}</InfoHint>}
          {actions && <div className="ml-auto flex items-center gap-1">{actions}</div>}
        </div>
        {hint && <p className="type-small text-muted-foreground mt-0.5 max-w-[640px]">{hint}</p>}
      </div>
      {children}
    </Panel>
  );
}
