import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Problem } from "@/components/ventures/PageBody";
const Onboarding = lazy(() =>
  import("@/pages/Onboarding").then((m) => ({ default: m.Onboarding })),
);
const Login = lazy(() =>
  import("@/areas/security/Login").then((m) => ({ default: m.Login })),
);
type Status = {
  needed: boolean;
  started: boolean;
  completed: boolean;
  authenticated: boolean;
};
async function readStatus(): Promise<Status> {
  const res = await fetch("/api/onboarding/status");
  if (!res.ok) throw Error("The server is not available.");
  return (await res.json()) as Status;
}
/** Resolve first-run state before mounting the workspace store, which otherwise saves starter boards. */
export function OnboardingGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null),
    [error, setError] = useState("");
  async function load() {
    try {
      const data = await readStatus();
      setStatus(data);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  useEffect(() => {
    let active = true;
    void readStatus()
      .then((data) => {
        if (active) setStatus(data);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, []);
  const loading = (
    <div className="type-body bg-background text-muted-foreground flex h-dvh items-center justify-center gap-2.5">
      <Loader2 className="size-4 animate-spin" /> Opening your workspace…
    </div>
  );
  if (error)
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 px-4">
        <Problem>{error}</Problem>
        <Button variant="outline" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    );
  if (!status) return loading;
  if (!status.authenticated)
    return (
      <Suspense fallback={loading}>
        <div className="flex h-dvh flex-col">
          <Login />
        </div>
      </Suspense>
    );
  if (status.needed) {
    return (
      <Suspense fallback={loading}>
        <Onboarding />
      </Suspense>
    );
  }
  // Existing workspaces bypass onboarding entirely, including after a schema upgrade.
  if (window.location.pathname === "/onboarding")
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-5 px-4 text-center">
        <h1 className="text-[26px] leading-8 font-semibold tracking-[-0.025em]">Your workspace is already set up</h1>
        <Button asChild size="lg">
          <a href="/dashboards/overview">Open workspace</a>
        </Button>
      </div>
    );
  return children;
}
