import { useState } from "react";
import { Loader2, LogOut } from "lucide-react";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { StateWord } from "@/components/integrations/Instance";
import { when } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Section } from "@/components/settings/Section";
import { useApi } from "@/hooks/useApi";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { securityApi } from "@/lib/api/security";

/**
 * SETTINGS → SECURITY — the lock, and everything it is not.
 *
 * THE FIRST PARAGRAPH ON THIS TAB IS A DISCLAIMER AND THAT IS DELIBERATE. A
 * page with a password field on it reads as a security system; this is one
 * password with no accounts, no roles and no audit, and somebody who believed
 * otherwise would put this box somewhere it does not belong. So the panel says
 * what it is before it offers the field.
 *
 * THE AGENT IS THE FIRST THING ANYBODY WILL WORRY ABOUT, so it is answered
 * before it is asked: `opc`, the MCP servers and every loopback call carry a
 * service key from a file on this machine, and turning the lock on changes
 * nothing about them. The path is printed because the recovery story for a
 * forgotten password is that file.
 *
 * REMOVING THE PASSWORD ASKS FOR IT. Changing it asks for the old one. Neither
 * is friction for its own sake: a browser left open on a desk is one of the two
 * facts a change needs, and the password is the other.
 */
/* AN ABSENT DATE ON THIS PANEL MEANS IT NEVER HAPPENED. The password has
   never been changed; the session was never signed out. That is a fact about
   the box, not a figure nobody measured, so it is said in a word rather than
   drawn as the em dash `when` gives an unknown date everywhere else. */
const NEVER = { nullText: "never" } as const;

/** A user agent, shortened to the two words a person recognises. The full
 *  string is behind the "i" beside it — it is what the server recorded and
 *  this panel does not get to decide it says something else. */
function browser(ua: string | null): string {
  if (!ua) return "A browser that sent no user agent";
  const name =
    /Firefox\/[\d.]+/.exec(ua)?.[0] ??
    /Edg\/[\d.]+/.exec(ua)?.[0] ??
    /Chrome\/[\d.]+/.exec(ua)?.[0] ??
    /Safari\/[\d.]+/.exec(ua)?.[0] ??
    ua.slice(0, 40);
  const os = /Mac OS X|Windows|Linux|iPhone|Android/.exec(ua)?.[0] ?? null;
  return os ? `${name} on ${os}` : name;
}

export function SecuritySettings() {
  const status = useApi(() => securityApi.status(), []);
  const [next, setNext] = useState("");
  const [current, setCurrent] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const d = status.data;
  const enabled = d?.enabled ?? false;

  async function act(fn: () => Promise<{ note?: string }>) {
    setBusy(true);
    setProblem(null);
    setNote(null);
    try {
      const res = await fn();
      setNote(res.note ?? "Done.");
      setNext("");
      setCurrent("");
      status.reload();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Section
        title="Password"
        hint="Needed to open the workspace. Owner sign-in is required to approve email and change usage limits."
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <StateWord tone={enabled ? "ok" : "idle"}>
            {enabled
              ? `A password is set. Signed in with ${d?.how === "service-key" ? "the service key" : "a browser session"}.`
              : "No password is set. Set one to enable owner controls and protect the workspace."}
          </StateWord>
          {enabled && d?.passwordChangedAt && (
            <span className="type-meta text-muted-foreground">Changed {when(d.passwordChangedAt, NEVER)}</span>
          )}
        </div>

        <div className="grid max-w-[420px] gap-4">
          {enabled && (
            <div className="grid gap-2">
              <Label htmlFor="sec-current">Current password</Label>
              <Input
                id="sec-current"
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="sec-next">{enabled ? "New password" : "Password"}</Label>
            <Input
              id="sec-next"
              type="password"
              autoComplete="new-password"
              placeholder="Ten characters at least"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={busy || next.length < 10 || (enabled && !current)}
              onClick={() => void act(() => securityApi.setPassword(next, current))}
            >
              {busy && <Loader2 className="size-3.5 animate-spin" strokeWidth={1.8} />}
              {enabled ? "Change password" : "Set password"}
            </Button>
            {enabled && (
              <Button
                variant="outline"
                disabled={busy || !current}
                onClick={() => void act(() => securityApi.removePassword(current))}
              >
                Remove the password
              </Button>
            )}
          </div>
          {problem && <p role="alert" className="type-small text-bad-ink">{plain(problem)}</p>}
          {note && <p role="status" className="type-small">{plain(note)}</p>}
        </div>

        <Disclosure summary="How access works">
          <p className="type-small text-muted-foreground max-w-[620px]">
            This is a single-owner workspace. Browser sessions expire after 30 days, or 7 days without
            activity. The service key lets local integrations use the API; it cannot approve or send
            email. Software running as the same operating-system user still has access to local files.
          </p>
        </Disclosure>
      </Section>

      <div className="grid min-w-0 gap-4">
        <Section
          title="Sessions"
          hint="One row per browser that signed in."
          info="Revoking one signs that browser out at its next request. Changing the password revokes all of them."
        >
          {!enabled ? (
            <p className="type-small text-muted-foreground">There is no password, so there are no sessions.</p>
          ) : !d?.sessions?.length ? (
            <p className="type-small text-muted-foreground">No browser has signed in yet.</p>
          ) : (
            <ul className="grid gap-2.5">
              {d.sessions.map((s) => (
                <li key={s.id} className="flex min-h-8 items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <StateWord tone={s.revokedAt ? "idle" : "ok"} className={cn("shrink", !s.revokedAt && "text-foreground")}>
                        {browser(s.userAgent)}
                      </StateWord>
                      {s.userAgent && (
                        <InfoHint label="What this browser sent" className="-mx-1">
                          <p className="wrap-anywhere">{s.userAgent}</p>
                        </InfoHint>
                      )}
                    </div>
                    <p className="type-meta text-muted-foreground pl-3">
                      {s.current && !s.revokedAt && "This browser. "}
                      {s.revokedAt ? `Signed out ${when(s.revokedAt, NEVER)}` : `Last used ${when(s.lastSeenAt, NEVER)}`}
                    </p>
                  </div>
                  {!s.revokedAt && (
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        void act(async () => {
                          const r = await securityApi.revoke(s.id);
                          if (r.wasCurrent) window.location.replace("/login");
                          return { note: "Session revoked." };
                        })
                      }
                    >
                      <LogOut className="size-3.5" strokeWidth={1.8} />
                      Revoke
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section
          title="The agent keeps working"
          hint="Turning the lock on does not stop your assistant. It uses a service key instead of signing in."
          info={
            <p>
              Every in-process caller on this box sends that key instead of a cookie: the{" "}
              <span className="font-mono">opc</span> command, the
              MCP servers, the skills proxy, and a run assembling its brief.
            </p>
          }
        >
          <div className="type-small text-muted-foreground grid gap-2">
            <p>
              The key is{" "}
              <span className="text-foreground font-mono wrap-anywhere">
                {d?.serviceKeyFile ?? "server/data/service-key"}
              </span>
              , mode 0600. It is also the way back in if this password is forgotten.
            </p>
            <Disclosure summary="What the key can do, and how to replace it">
              <p className="max-w-[620px]">
                Anything that can read it has the whole API. The same is already true of{" "}
                <span className="font-mono">vault.key</span> beside it, which decrypts every credential
                here. Replacing the file rotates the key: the{" "}
                <span className="font-mono">opc</span> wrapper reads it on every invocation.
              </p>
            </Disclosure>
          </div>
        </Section>
      </div>
    </div>
  );
}
