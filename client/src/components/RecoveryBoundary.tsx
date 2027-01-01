import { Component, type ReactNode } from "react";

/* Plain buttons, drawn with classes alone. This is the page that shows when
   something else in the app threw, so it leans on as little of it as it can. */
const button = "bg-control hover:bg-control-hover focus-visible:ring-ring type-small h-9 rounded-lg px-3.5 font-medium transition-colors outline-none focus-visible:ring-2";

export class RecoveryBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="mx-auto max-w-xl px-5 py-16" role="alert">
      <h1 className="type-page">This page could not load</h1>
      <p className="type-body text-muted-foreground mt-1.5 mb-5">Your server data is still saved. Reload, or download your browser preferences before clearing the cached copy.</p>
      <div className="flex flex-wrap gap-2">
      <button className={button} onClick={() => location.reload()}>Reload</button>
      <button className={button} onClick={() => {
        const data = localStorage.getItem("opc-state-v5") ?? localStorage.getItem("opc-invalid-workspace") ?? "{}";
        const url = URL.createObjectURL(new Blob([data], { type: "application/json" }));
        const a = document.createElement("a"); a.href = url; a.download = "workspace-recovery.json"; a.click(); URL.revokeObjectURL(url);
      }}>Download recovery copy</button>
      <button className={button} onClick={() => {
        if (!confirm("Clear this browser's cached preferences and reload from the server?")) return;
        const raw = localStorage.getItem("opc-state-v5"); if (raw) localStorage.setItem("opc-invalid-workspace", raw);
        localStorage.removeItem("opc-state-v5"); location.assign("/");
      }}>Reload preferences from server</button>
      </div>
    </main>;
  }
}
