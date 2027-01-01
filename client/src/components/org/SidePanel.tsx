import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A PANEL OVER THE RIGHT EDGE OF A WORKER'S PAGE: its settings, or the
 * watchlist.
 *
 * It is not a dialog, on purpose. The report underneath stays readable and the
 * composer stays usable while it is open. It is kept mounted so that opening
 * it is a movement and not a repaint; `inert` and `aria-hidden` are what stop
 * a keyboard or a screen reader walking into a form that is not there.
 */
export function SidePanel({ open, label, title, onClose, head, foot, children }: {
  open: boolean;
  /** Read out as the panel's name. */
  label: string;
  title: ReactNode;
  onClose: () => void;
  /** Held above the scroll: a search box, a line about the list. */
  head?: ReactNode;
  foot?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, onClose]);

  return (
    <aside
      aria-hidden={!open}
      inert={!open || undefined}
      aria-label={label}
      className={cn(
        "bg-overlay absolute inset-y-0 right-0 z-20 flex w-full flex-col shadow-[-16px_0_48px_-20px_rgb(0_0_0/0.3)] transition-[transform,opacity] duration-200 ease-out motion-reduce:transition-none sm:w-[380px] sm:rounded-l-3xl",
        open ? "translate-x-0 opacity-100" : "pointer-events-none translate-x-3 opacity-0",
      )}
    >
      <div className="shrink-0 px-5 pt-4 pb-2">
        <div className="flex items-center gap-2">
          <h2 className="type-section min-w-0 flex-1 truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${label.toLowerCase()}`}
            className="text-muted-foreground hover:bg-control hover:text-foreground focus-visible:ring-ring -mr-1.5 grid size-8 shrink-0 place-items-center rounded-full outline-none focus-visible:ring-2"
          >
            <X className="size-4" strokeWidth={1.7} />
          </button>
        </div>
        {head}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-2 pb-5">{children}</div>
      {foot && <div className="shrink-0 px-3 pb-3">{foot}</div>}
    </aside>
  );
}
