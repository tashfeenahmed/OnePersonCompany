import { useState } from "react";
import { Archive, Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { Disclosure } from "@/components/Disclosure";
import { Facts } from "@/components/integrations/Instance";
import { calm } from "@/components/settings/hint";
import { bytes, when } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { Section } from "@/components/settings/Section";
import { PluginSettingsForm } from "@/components/settings/PluginSettingsForm";
import {
  backupsApi,
  type BackupRestore,
  type BackupResult,
  type BackupVerified,
} from "@/lib/api/studio";

/**
 * BACKUPS — the state of the archives, the settings, and the three buttons.
 *
 * THE QUESTION THIS SECTION EXISTS TO ANSWER is "if this laptop died tonight,
 * what comes back" — so the server's own one-sentence verdict is the first
 * thing drawn, above the settings, and an archive list with no verdict over it
 * would be a list of files rather than an answer.
 *
 * RESTORE DOES NOT RESTORE AND THIS PAGE SAYS SO IN THOSE WORDS. The route
 * extracts an archive and hands back the steps; the swap is a CLI command run
 * with the server stopped, because this process is holding the database file
 * it would be overwriting. `swapped` comes back `false` on every successful
 * call and the panel is written around that fact rather than around a success
 * state that does not exist. The five steps are printed verbatim — they are
 * the server's, they name real paths on this machine, and paraphrasing them
 * here would be a second source of truth for a destructive operation.
 *
 * THE WARNING IS NOT DECORATION. The archive contains vault.key in plaintext,
 * which means anywhere it is copied to is somewhere every credential on this
 * box effectively lives. It is drawn beside the remote field and again beside
 * a finished run, because those are the two moments a copy actually moves.
 *
 * VERIFY IS PER ARCHIVE AND IS NOT RUN ON LOAD. `tar -tzv` over fourteen
 * archives on a spinning disk is not something a settings page should do for
 * anybody who happened to open it; and "readable" is a claim worth having
 * asked for, one file at a time.
 */

/** A backup that has not happened HAS NOT HAPPENED — the em dash `when`
 *  defaults to would be the weaker claim, and this is one of the few surfaces
 *  where the strong one is true. */
const NEVER = { nullText: "never" } as const;

export function BackupsSettings() {
  const doc = useApi(() => backupsApi.get(), []);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<BackupResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  /** The archive whose verify/restore is open, and what came back for it. */
  const [openFile, setOpenFile] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [verified, setVerified] = useState<BackupVerified | null>(null);
  const [extracted, setExtracted] = useState<BackupRestore | null>(null);

  const d = doc.data;

  async function backUpNow() {
    setRunning(true);
    setProblem(null);
    setResult(null);
    try {
      setResult(await backupsApi.run());
      doc.reload();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(false);
    }
  }

  async function verify(file: string) {
    setOpenFile(file);
    setVerified(null);
    setExtracted(null);
    setProblem(null);
    setChecking(true);
    try {
      setVerified(await backupsApi.verify(file));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  }

  async function extract(file: string) {
    setChecking(true);
    setProblem(null);
    try {
      setExtracted(await backupsApi.restore(file));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  }

  const headline = d && {
    where: `${d.archives.length} in ${d.settings.dir}${d.settings.dirExists ? "" : ", which does not exist yet"}${
      d.archives.length > 0 ? `, ${bytes(d.totalBytes)} in all` : ""
    }`,
    next: d.settings.nightly
      ? `Nightly at ${String(d.settings.hour).padStart(2, "0")}:00, next ${when(d.nextRunAt, NEVER)}`
      : "The nightly run is off",
    remote: d.settings.remote
      ? `${d.settings.remote}${d.settings.remoteKey ? `, with ${d.settings.remoteKey}'s key` : ""}`
      : "No remote copy",
  };

  return (
    <Section
      title="Backups"
      hint="One archive a night, or one when you press the button."
      info={
        <>
          <p>
            A consistent snapshot of the database, the vault key, the stored keys, the screenshots
            and the studio's pictures.
          </p>
          {/* WHAT IS IN THE FILE comes off the wire: this page does not keep
              its own list of what the server packs. */}
          {d && (
            <>
              <p>Always: {plain(d.contents.always.join("; "))}.</p>
              <p>When present: {plain(d.contents.whenPresent.join(", "))}.</p>
              <p>Never: {plain(d.contents.never.join(" "))}</p>
            </>
          )}
        </>
      }
      actions={
        <Button variant="outline" size="sm" onClick={() => void backUpNow()} disabled={running}>
          {running ? (
            <Loader2 className="size-3.5 animate-spin" strokeWidth={1.8} />
          ) : (
            <Archive className="size-3.5" strokeWidth={1.8} />
          )}
          {running ? "Backing up…" : "Back up now"}
        </Button>
      }
    >
      {doc.error && (
        <p className="type-small text-muted-foreground">
          The API did not answer, so nothing can be said about the backups.{" "}
          <span className="text-bad-ink">{plain(doc.error)}</span>
        </p>
      )}

      {d && headline && (
        <>
          {/* The verdict, first. */}
          <p className="type-body font-medium">{plain(d.summary.state)}</p>
          <Facts
            className="[grid-template-columns:repeat(auto-fill,minmax(210px,1fr))]"
            items={[
              ["Archives", headline.where],
              ["Schedule", headline.next],
              ["Keeping", d.settings.keep],
              ["Copied to", headline.remote],
            ]}
          />
          {/* THE SENTENCE THAT DECIDES WHERE THE FILE MAY BE PUT, and it is
              on the page rather than behind the "i". */}
          <p className="type-small text-warn-ink bg-warn-bg flex items-start gap-2 rounded-xl px-3 py-2.5">
            <ShieldAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.8} aria-hidden />
            <span>{calm(d.contents.warning)}</span>
          </p>
        </>
      )}

      <p className="type-meta text-muted-foreground">
        {running
          ? "A snapshot, then the archive, then the copy. The page waits for all three."
          : "Back up now writes one archive, then removes old ones past the number kept."}
      </p>

      {problem && <p role="alert" className="type-small text-bad-ink">{plain(problem)}</p>}

      {result && (
        <div role="status" className={cn("type-small grid gap-1 rounded-xl px-3 py-2.5", result.ok ? "bg-ok-bg text-ok-ink" : "bg-bad-bg text-bad-ink")}>
          <p className="font-medium">
            {result.ok
              ? `Wrote ${result.name}, ${bytes(result.bytes)} in ${(result.ms / 1000).toFixed(1)}s.`
              : `The backup failed. ${plain(result.error ?? "")}`}
          </p>
          {result.ok && (
            <p className="type-meta">
              In it: {result.members.join(", ") || "the database alone"}.
              {result.skipped.length > 0 && ` Not present, so skipped: ${result.skipped.join(", ")}.`}
              {result.pruned.length > 0 &&
                ` Removed ${result.pruned.length} older ${result.pruned.length === 1 ? "archive" : "archives"}.`}
            </p>
          )}
          {/* THE COPY IS REPORTED SEPARATELY FROM THE BACKUP, because a failed
              copy does not fail the backup — the local archive is real either
              way, and saying "backup failed" here would be a lie that sends
              somebody looking for a file that exists. */}
          {result.remote.attempted && (
            <p className={cn("type-meta", !result.remote.ok && "font-medium")}>
              {result.remote.ok
                ? `Copied to ${result.remote.target}.`
                : `The copy to ${result.remote.target} did not leave: ${plain(result.remote.error ?? "no reason given")}. The local archive is still a real backup.`}
            </p>
          )}
          {result.ok && <p className="type-meta">{calm(result.warning)}</p>}
        </div>
      )}

      {/* ------------------------------------------------------- archives */}
      {d && d.archives.length > 0 && (
        <div>
          <h3 className="type-card mb-1.5">Archives</h3>
          <div className="flex flex-col gap-1">
            {d.archives.map((a) => (
              <div key={a.name}>
                <div className="flex min-h-9 items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="type-small wrap-anywhere">{a.name}</p>
                    <p className="type-meta text-muted-foreground tabular-nums">
                      {bytes(a.bytes)}, {when(a.at, NEVER)}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={checking && openFile === a.name}
                    onClick={() => void verify(a.name)}
                  >
                    Verify
                  </Button>
                </div>

                {openFile === a.name && (
                  <div className="type-small grid gap-2 pt-1 pb-3">
                    {checking && !verified && (
                      <p className="text-muted-foreground">Reading the list of files in it…</p>
                    )}
                    {verified && (
                      <>
                        <p
                          className={cn(
                            !(verified.ok && verified.hasDatabase && verified.hasVaultKey) && "text-warn-ink",
                          )}
                        >
                          {calm(verified.state)}
                        </p>
                        <p className="type-meta text-muted-foreground">
                          {verified.members.length}{" "}
                          {verified.members.length === 1 ? "member" : "members"},{" "}
                          {bytes(verified.bytes)} on disk
                          {verified.error ? `. ${plain(verified.error)}` : ""}
                        </p>
                        {verified.ok && !extracted && (
                          <div className="flex flex-wrap items-center gap-2.5">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={checking}
                              onClick={() => void extract(a.name)}
                            >
                              Unpack it and show me the steps
                            </Button>
                            <span className="type-meta text-muted-foreground">Unpacking replaces nothing.</span>
                          </div>
                        )}
                      </>
                    )}

                    {extracted && (
                      <div className="grid gap-1.5">
                        {/* SAID FIRST, because it is what a person who pressed
                            a button called "restore" will assume happened. */}
                        <p className="text-warn-ink">Nothing has been replaced. {calm(extracted.note)}</p>
                        <p className="type-meta text-muted-foreground wrap-anywhere">
                          Unpacked to <span className="font-mono">{extracted.extractedTo}</span>.{" "}
                          {extracted.hasDatabase
                            ? "The database is in it"
                            : "There is no database in it"}
                          {extracted.hasVaultKey
                            ? ", and so is the vault key."
                            : ", and no vault key: every stored credential would restore as unreadable ciphertext."}
                        </p>
                        <ol className="text-muted-foreground grid list-decimal gap-1 pl-4">
                          {extracted.steps.map((s) => (
                            <li key={s} className="wrap-anywhere">{s}</li>
                          ))}
                        </ol>
                        {/* THE BARE NAME, WHICH IS WHAT THE CLI TAKES. Verify
                            and restore echo `file` back as the RESOLVED PATH,
                            not as what was sent — so printing that here would
                            hand somebody a command with an absolute path in it
                            where the server's own step 2 says the file name.
                            The row already knows the name. */}
                        <p className="type-meta text-muted-foreground wrap-anywhere">
                          The one command, from the server directory:{" "}
                          <code className="text-foreground font-mono">npm run restore -- {a.name}</code>
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ----------------------------------------------------------- runs */}
      {d && d.runs.length > 0 && (
        <Disclosure summary={`Runs (${d.runs.length})`}>
          <div className="type-meta text-muted-foreground grid gap-1.5">
            {d.runs.map((r) => (
              <div key={`${r.ts}-${r.file ?? "none"}`} className="flex flex-wrap items-baseline gap-x-3">
                <span className="tabular-nums">{when(r.ts, NEVER)}</span>
                <span>{r.kind}</span>
                <span className={r.ok ? "text-ok-ink" : "text-bad-ink"}>
                  {r.ok ? "wrote an archive" : "failed"}
                </span>
                {r.bytes !== null && <span>{bytes(r.bytes)}</span>}
                {r.ms !== null && <span>{(r.ms / 1000).toFixed(1)}s</span>}
                {/* null is "no remote configured" and is drawn as nothing at
                    all — never as a failed copy. */}
                {r.remoteOk === true && <span>copied</span>}
                {r.remoteOk === false && <span className="text-warn-ink">the copy did not leave</span>}
                {r.error && <span className="text-warn-ink">{plain(r.error)}</span>}
              </div>
            ))}
          </div>
        </Disclosure>
      )}

      <h3 className="type-card mt-1 -mb-2">Backup settings</h3>
      <PluginSettingsForm
        plugin="backups"
        onSaved={() => doc.reload()}
        saveLabel="Save backup settings"
      />
    </Section>
  );
}
