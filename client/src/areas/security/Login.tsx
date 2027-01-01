import { useEffect, useState } from "react";
import { Lock, Loader2 } from "lucide-react";
import { InfoHint } from "@/components/InfoHint";
import { Problem } from "@/components/ventures/PageBody";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useApi } from "@/hooks/useApi";
import { securityApi } from "@/lib/api/security";

/**
 * THE LOGIN PAGE — the only screen in this app that exists because something
 * was refused.
 *
 * IT ASKS THE SERVER WHETHER THERE IS A LOCK AT ALL before it draws a form,
 * and that is the whole reason `/api/security/status` is open to an
 * unauthenticated caller. Three states, and each of them is a different
 * sentence: there is no password on this box (so this page has nothing to do
 * and says how to set one), there is one and you are not signed in (the form),
 * or there is one and you already are (which happens when somebody bookmarks
 * this address).
 *
 * WHERE IT GOES AFTERWARDS is `?next=`, which lib/api.ts puts there when it
 * redirects — so being signed out in the middle of the board sends you back to
 * the board rather than to the top of the app. It is a PATH and is checked to
 * start with a single slash: a `next` somebody could set to another origin is
 * an open redirect, which is a real vulnerability on a real login page and
 * costs one line to refuse.
 *
 * A FULL PAGE LOAD RATHER THAN A ROUTER NAVIGATION on success, deliberately.
 * Every page in this app fetched its data before the cookie existed and is
 * holding an error; navigating in place would leave a screen of "the API is not
 * running" behind a session that is now perfectly good.
 */
function safeNext(): string {
  const current = window.location.pathname === "/login" ? "/" : window.location.pathname + window.location.search;
  const raw = new URLSearchParams(window.location.search).get("next") ?? current;
  return /^\/(?!\/)/.test(raw) ? raw : "/";
}

export function Login() {
  const status = useApi(() => securityApi.status(), []);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  /* Already signed in and standing on the login page: go where you were
     going. In an effect rather than during render, because a redirect is a
     side effect and React is entitled to render this twice. */
  useEffect(() => {
    if (status.data?.enabled && status.data.authenticated) window.location.replace(safeNext());
  }, [status.data]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await securityApi.login(password);
      window.location.replace(safeNext());
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  const d = status.data;

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center px-4 pb-[6vh]">
      <div className="w-full max-w-[380px]">
        <span aria-hidden className="bg-primary text-primary-foreground mb-5 grid size-9 place-items-center rounded-[10px]">
          <Lock className="size-4" strokeWidth={1.9} />
        </span>
        <h1 className="text-[26px] leading-8 font-semibold tracking-[-0.025em]">
          {d && !d.enabled ? "This dashboard has no password" : "Sign in"}
        </h1>

        {status.error && (
          <p className="type-body text-muted-foreground mt-2">
            The API is not answering ({status.error}), so there is nothing to sign in to yet.
          </p>
        )}

        {d && !d.enabled && (
          <>
            <p className="type-body text-muted-foreground mt-2">
              Anything that can reach this port can open it. That is fine while it is only reachable from this machine.
            </p>
            <p className="type-body text-muted-foreground mt-2">
              Set a password in Settings, under Security, if it will ever be reachable from anywhere else.
            </p>
          </>
        )}

        {d?.enabled && !d.authenticated && (
          <form onSubmit={(e) => void submit(e)} className="mt-6 grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="pw">Password</Label>
              <Input
                id="pw"
                type="password"
                autoFocus
                autoComplete="current-password"
                aria-invalid={problem ? true : undefined}
                className="h-11"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {problem && <Problem>{problem}</Problem>}
            <Button type="submit" size="lg" className="h-11" disabled={busy || !password}>
              {busy && <Loader2 className="size-4 animate-spin" strokeWidth={1.8} />}
              {busy ? "Checking…" : "Sign in"}
            </Button>
            <div>
              <InfoHint label="Forgotten the password" text="Forgotten the password?">
                <p>
                  The service key in <span className="font-mono">server/data/service-key</span> on this machine still
                  opens the API, and the password can be removed from a shell.
                </p>
                <p className="text-muted-foreground">One password, one owner. It is a lock on a door, not a user system.</p>
              </InfoHint>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
