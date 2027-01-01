import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ModuleIcon } from "@/components/ModuleIcon";
import { cn } from "@/lib/utils";
import { NEW_ITEMS, NEW_MENU_KEYS, OPEN_NEW_MENU, newItemForKey } from "@/lib/spotlight";

/**
 * NEW — ONE BUTTON, SPLIT. The wide half is still New chat, one press, because
 * that is what is made a dozen times a day. The narrow half opens everything
 * else that can be made: a dashboard, and a venture at each of its three
 * stages, so the form opens already knowing which kind of help is being asked
 * for.
 *
 * THE KEYBOARD GOES THROUGH THE MENU. ⌃N opens it with New chat lit, so ⌃N
 * then Enter — or ⌃N twice, without letting go of Control — is a new chat, and
 * ⌃N then one letter is any of the others. The letters are printed on the rows
 * and they ACT rather than jump: a menu of five does not need typeahead, and a
 * key that moved the highlight and waited for Enter would be two presses
 * pretending to be one. The key itself is heard in components/Spotlight.tsx,
 * the one place this app listens to the keyboard, and arrives here as an event.
 *
 * QUIET ON PURPOSE. This was the one black button on every screen, which
 * left each page's own first action competing with it. It is a filled control
 * now, and black means "the thing this page is for".
 *
 * COLLAPSED, THERE IS NO ROOM FOR TWO HALVES, so the one square button opens
 * the menu and New chat is its first row.
 */
export function NewMenu({ collapsed }: { collapsed: boolean }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  /**
   * NEW CHAT IS AN ADDRESS NOW, WHICH IS WHAT FINALLY MADE IT HONEST.
   *
   * It was a `<Link to="/">` once, and that was a real bug: `/` and the chat
   * being read were the same address, so the router matched the same route,
   * rendered the same component, and the store still named the same active
   * session — the "new" chat opened with the last conversation in it. The fix
   * at the time was to clear `activeSessionId` first. With the session in the
   * URL there is nothing to clear: `/` names no conversation, so arriving
   * there IS the empty composer, and the row in the rail is still created by
   * the first message and named after it.
   *
   * IT DOES NOT TOUCH ANYTHING IN FLIGHT. An answer being written belongs to
   * its own session and goes on arriving — the mark stays on its row here, and
   * pressing New chat while one is streaming is how you ask a second question,
   * not how you cancel the first.
   */
  const go = useCallback((to: string) => { setOpen(false); navigate(to); }, [navigate]);

  useEffect(() => {
    const onAsk = () => {
      /* A second ⌃N with the menu up is the first row. And a rail that is not
         on screen — the phone layout, drawer shut — has nothing to anchor a
         menu to, so the key keeps its old meaning there. */
      if (open || !trigger.current?.getClientRects().length) go("/");
      else setOpen(true);
    };
    window.addEventListener(OPEN_NEW_MENU, onAsk);
    return () => window.removeEventListener(OPEN_NEW_MENU, onAsk);
  }, [open, go]);

  function onMenuKey(e: React.KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const item = newItemForKey(e.key);
    if (!item) return;
    e.preventDefault();
    go(item.to);
  }

  const chat = NEW_ITEMS[0];
  const ventures = NEW_ITEMS.filter(item => item.group === "venture");
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <div className={cn("sidebar-new-chat flex overflow-hidden", collapsed ? "h-10 w-10 rounded-lg" : "h-9 min-w-0 flex-1 rounded-[10px]")}>
        {!collapsed && <Button
          variant="outline" onClick={() => go(chat.to)} aria-label="New chat"
          className="h-9 min-w-0 flex-1 justify-start gap-2.5 rounded-none border-0 pl-2.5"
        >
          <Plus className="size-4" strokeWidth={1.8} />
          <span className="sidebar-detail min-w-0 flex-1 text-left">New chat</span>
        </Button>}
        <Tooltip><TooltipTrigger asChild><DropdownMenuTrigger asChild>
          <Button ref={trigger} variant="outline" aria-label={collapsed ? "New" : "More to create"} aria-keyshortcuts="Control+N Meta+N"
            className={cn(collapsed ? "size-10 justify-center p-0" : "text-muted-foreground h-9 w-8 rounded-none border-0 p-0")}>
            {collapsed ? <Plus className="size-4" strokeWidth={1.8} /> : <ChevronDown aria-hidden="true" className="size-3.5" strokeWidth={1.8} />}
          </Button>
        </DropdownMenuTrigger></TooltipTrigger><TooltipContent side={collapsed ? "right" : "bottom"} sideOffset={8}>New… · {NEW_MENU_KEYS}</TooltipContent></Tooltip>
      </div>

      <DropdownMenuContent side={collapsed ? "right" : "bottom"} align={collapsed ? "start" : "end"} sideOffset={collapsed ? 12 : 6}
        className="w-[232px]" onKeyDown={onMenuKey}
        /* Escape hands focus back to whatever had it, not to the caret: the
           key is pressed from the composer as often as not. */
        onCloseAutoFocus={e => { if (!trigger.current?.matches(":focus-visible")) e.preventDefault(); }}>
        <DropdownMenuItem onSelect={() => go(chat.to)}>
          <ModuleIcon path={chat.icon} className="size-4" />{chat.title}<DropdownMenuShortcut>{chat.key.toUpperCase()}</DropdownMenuShortcut>
        </DropdownMenuItem>
        {NEW_ITEMS.filter(item => item.group === "other").map(item => <DropdownMenuItem key={item.id} onSelect={() => go(item.to)}>
          <ModuleIcon path={item.icon} className="size-4" />{item.title}<DropdownMenuShortcut>{item.key.toUpperCase()}</DropdownMenuShortcut>
        </DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-muted-foreground">New venture</DropdownMenuLabel>
          {ventures.map(item => <DropdownMenuItem key={item.id} onSelect={() => go(item.to)}>
            <ModuleIcon path={item.icon} className="size-4" />{item.short}<DropdownMenuShortcut>{item.key.toUpperCase()}</DropdownMenuShortcut>
          </DropdownMenuItem>)}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
