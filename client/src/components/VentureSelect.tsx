/**
 * ONE VENTURE OUT OF MANY, AS A MENU.
 *
 * The run apps chose a venture from a row of chips — one per venture, with
 * its mark and its stage — which was the right control at four ventures and
 * a wall at nineteen. A menu shows the chosen one and opens into the same
 * list, marks and stages included, so the row reads as a field rather than a
 * roster. The Chat page's own picker is this shape already; this is the
 * reusable one, for every "for which venture" the app has.
 */
import { ChevronDown, FolderClosed } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StagePill, VentureMark } from "@/components/VentureChrome";
import { cn } from "@/lib/utils";
import type { VentureStage } from "@/lib/api";

/** As much of a venture as the menu draws. The board knows some ventures only
 *  by name and colour. */
type Choice = { id: string; name: string; color: string; stage?: VentureStage; /** Shown after the name in the menu. */ hint?: string; brand?: { favicon: string | null } };

export function VentureSelect({
  ventures,
  value,
  onChange,
  none = null,
  label,
  className,
  align = "start",
}: {
  ventures: Choice[];
  /** The chosen venture's id, or null for none. */
  value: string | null;
  onChange: (id: string | null) => void;
  /** The label of a "no venture" row, or null when one is required. */
  none?: string | null;
  /** Given when the menu is a FILTER: read out as its name, and the stage is
   *  left off the button, where it would be a second label beside the first. */
  label?: string;
  className?: string;
  align?: "start" | "end";
}) {
  const chosen = ventures.find((v) => v.id === value) ?? null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label && `${label}: ${chosen?.name ?? none ?? ""}`}
        className={cn(
          "bg-control hover:bg-control-hover focus-visible:ring-ring type-small flex h-8 max-w-full items-center gap-2 rounded-lg px-2.5 text-left outline-none focus-visible:ring-2",
          className,
        )}
      >
        {chosen ? (
          <VentureMark venture={chosen} size={15} />
        ) : (
          <FolderClosed className="text-muted-foreground size-3.5" strokeWidth={1.6} />
        )}
        <span className="min-w-0 truncate">{chosen?.name ?? none ?? "Choose a venture"}</span>
        {chosen?.stage && !label && <StagePill stage={chosen.stage} />}
        <ChevronDown className="text-muted-foreground ml-auto size-[13px] shrink-0" strokeWidth={1.6} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="max-h-[60vh] w-64 overflow-y-auto">
        {none !== null && (
          <DropdownMenuItem onSelect={() => onChange(null)}>
            <FolderClosed className="size-3.5" strokeWidth={1.7} />
            {none}
          </DropdownMenuItem>
        )}
        {ventures.map((v) => (
          <DropdownMenuItem key={v.id} onSelect={() => onChange(v.id)}>
            <VentureMark venture={v} size={14} />
            <span className="min-w-0 truncate">{v.name}</span>
            <span className="type-meta text-muted-foreground ml-auto min-w-0 truncate">
              {v.hint ?? (v.stage && <StagePill stage={v.stage} />)}
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
