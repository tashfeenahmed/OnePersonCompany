import { plain } from "@/lib/plain";
import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CornerDownRight, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SidebarPinButton } from "@/components/SidebarPinButton";
import { ModuleIcon } from "@/components/ModuleIcon";
import { cn } from "@/lib/utils";
import { runLinkFromChat } from "@/lib/runNavigation";
import type { Session } from "@/lib/store";

export function SidebarSessionRow({ session, openSessionId, streaming, pinned, deleting, onTogglePin, onRename, onDelete }: {
  session: Session;
  openSessionId: string | null;
  streaming: Set<string>;
  pinned: boolean;
  deleting: boolean;
  onTogglePin: () => void;
  onRename: (title: string) => void;
  onDelete: () => void;
}) {
  const [title, setTitle] = useState<string | null>(null);
  const cancelRename = useRef(false);
  const active = session.id === openSessionId;
  return <div className="flex min-w-0 flex-col">
    {title !== null ? <input
      autoFocus
      aria-label="Session title"
      value={title}
      onChange={event => setTitle(event.target.value)}
      onBlur={() => { if (!cancelRename.current) onRename(title); setTitle(null); }}
      onKeyDown={event => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") { cancelRename.current = true; setTitle(null); }
      }}
      className="bg-control text-foreground focus-visible:ring-ring h-8 w-full rounded-lg px-2 focus-visible:ring-2 text-[13.5px] outline-none"
    /> : <div className={cn("sidebar-row relative flex min-w-0 items-center gap-0.5 rounded-lg pr-1 transition-colors focus-within:bg-control focus-within:text-foreground", active ? "bg-control text-foreground font-medium" : "text-muted-foreground hover:bg-control hover:text-foreground")}>
      <Link to={`/chat/${encodeURIComponent(session.id)}`} aria-current={active ? "page" : undefined} title={session.title} draggable={false}
        className={cn("flex h-8 min-w-0 flex-1 items-center gap-2.5 pl-2 text-[13.5px] outline-none")}
      >
        {pinned && <ModuleIcon path="/chat" />}
        <span className="truncate">{session.title}</span>
      </Link>
      {streaming.has(session.id) && <span title="Still answering" aria-label="Still answering" className="bg-foreground/60 size-1.5 shrink-0 animate-pulse rounded-full" />}
      <SidebarPinButton label={session.title} pinned={pinned} onClick={onTogglePin} />
      <DropdownMenu>
        <DropdownMenuTrigger title="Rename or delete" aria-label={`More options for ${session.title}`}
          className="sidebar-row-action grid size-6 shrink-0 place-items-center rounded-md transition-opacity hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        ><MoreHorizontal aria-hidden="true" className="size-3.5" strokeWidth={1.6} /></DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuItem onSelect={() => { cancelRename.current = false; setTitle(session.title); }}><Pencil className="size-3.5" />Rename</DropdownMenuItem>
          <DropdownMenuItem disabled={deleting} onSelect={onDelete}><Trash2 className="size-3.5" />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>}
    {!!session.children?.length && <div className="flex flex-col pb-1 pl-3">
      {/* Every child is a run and every run has a page, so there is no chat
          fallback here any more — the server sends `to` on both doors. */}
      {session.children.map(child =>
        <div key={child.id} className="text-muted-foreground focus-within:bg-control hover:bg-control hover:text-foreground flex min-w-0 items-center gap-1 rounded-lg transition-colors">
          <Link to={runLinkFromChat(child.to)} title={plain(child.title, ": ")} className="flex h-7 min-w-0 flex-1 items-center gap-1.5 px-2 text-[13px] outline-none"><CornerDownRight className="size-3 shrink-0 opacity-60" strokeWidth={1.7} aria-hidden /><span className="truncate">{plain(child.title, ": ")}</span></Link>
          {child.status === "running" && <span role="status" title="Working" aria-label="Working" className="bg-foreground/60 mr-2 size-1.5 shrink-0 rounded-full motion-safe:animate-pulse" />}
        </div>
      )}
    </div>}
  </div>;
}
