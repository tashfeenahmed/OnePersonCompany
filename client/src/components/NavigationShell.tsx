import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useLocation } from "react-router-dom";
import { X } from "lucide-react";
import { AppSidebar } from "./AppSidebar";
import { NavTrigger } from "./PageHeader";
import { Spotlight } from "./Spotlight";
import { NavContext } from "@/lib/nav";
const COLLAPSED_KEY = "opc-sidebar-collapsed";
export function NavigationShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSED_KEY) === "true"; }
    catch { return false; }
  });
  useEffect(() => {
    try { localStorage.setItem(COLLAPSED_KEY, String(collapsed)); }
    catch { /* Navigation still works when browser storage is unavailable. */ }
  }, [collapsed]);
  const location = useLocation();
  const panel = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null);
  /* A page with a PageHeader carries the menu button in its own title row, so
     the phone does not spend a whole line on it. Pages that have not adopted
     the header yet still get the bar below. */
  const [headers, setHeaders] = useState(0);
  const claim = useCallback(() => { setHeaders(n => n + 1); return () => setHeaders(n => n - 1); }, []);
  /* The bar's own button leaves after a page header's has arrived, so each one
     clears only itself. */
  const attach = useCallback((button: HTMLButtonElement | null) => {
    trigger.current = button;
    return () => { if (trigger.current === button) trigger.current = null; };
  }, []);
  const nav = useMemo(() => ({ open, attach, show: () => setOpen(true), claim }), [open, attach, claim]);
  /* The page is inert while the menu is open, and an inert button cannot take
     the focus, so the close has to land before the focus moves. */
  const close = useCallback(() => { flushSync(() => setOpen(false)); trigger.current?.focus(); }, []);
  useEffect(() => { setOpen(false); }, [location.pathname, location.search]);
  useEffect(() => { const query = matchMedia("(min-width: 768px)"); const resize = () => { if (query.matches) setOpen(false); }; query.addEventListener("change", resize); return () => query.removeEventListener("change", resize); }, []);
  useEffect(() => {
    if (!open) return;
    const first = Array.from(panel.current?.querySelectorAll<HTMLElement>("button, a, input") ?? []).find(n => n.getClientRects().length > 0); first?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      if (event.key !== "Tab") return;
      const nodes = Array.from(panel.current?.querySelectorAll<HTMLElement>("a,button,input,[tabindex='0']") ?? []).filter(n => n.getClientRects().length > 0);
      const index = nodes.indexOf(document.activeElement as HTMLElement);
      if (event.shiftKey && index <= 0) { event.preventDefault(); nodes.at(-1)?.focus(); }
      else if (!event.shiftKey && index === nodes.length - 1) { event.preventDefault(); nodes[0]?.focus(); }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, close]);
  return <NavContext.Provider value={nav}><div className="relative flex h-dvh overflow-hidden">
    <div ref={panel} className={`${open ? "flex fixed inset-y-0 left-0 z-50 shadow-xl" : "hidden"} md:static md:flex`}>
      <AppSidebar collapsed={collapsed && !open} onCollapsedChange={setCollapsed} />
      {open && <button className="text-muted-foreground hover:bg-control absolute top-3 right-3 grid size-8 place-items-center rounded-full md:hidden" aria-label="Close navigation" onClick={close}><X className="size-4" strokeWidth={1.8} aria-hidden /></button>}
    </div>
    {open && <button aria-label="Close navigation overlay" tabIndex={-1} className="fixed inset-0 z-40 bg-black/40 md:hidden" onClick={() => setOpen(false)} />}
    <main className="flex min-w-0 flex-1 flex-col" inert={open || undefined}>
      {headers === 0 && <div className="flex h-12 shrink-0 items-center gap-2 px-3 md:hidden"><NavTrigger /><span className="type-card text-muted-foreground">One Person Company</span></div>}
      {children}
    </main>
    <Spotlight />
  </div></NavContext.Provider>;
}
