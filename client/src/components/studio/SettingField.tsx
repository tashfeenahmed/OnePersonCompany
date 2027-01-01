import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One setting: its name, its box, and what the box means when that is not
 *  already plain from the name. */
export function SettingField({ label, hint, className, children }: {
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1.5", className)}>
      <span className="type-small">{label}</span>
      {children}
      {hint && <span className="type-meta text-muted-foreground">{hint}</span>}
    </label>
  );
}
