import { useState } from "react";
import { Loader2, TriangleAlert, Undo2 } from "lucide-react";
import { Disclosure } from "@/components/Disclosure";
import { InfoHint } from "@/components/InfoHint";
import { StateWord } from "@/components/integrations/Instance";
import { calm } from "@/components/settings/hint";
import { count, when } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { Section } from "@/components/settings/Section";
import { plain } from "@/lib/plain";
import { migrateApi, type Batch, type Endpoint } from "@/lib/api/migrate";

/**
 * MIGRATION — what came across from a predecessor, and what the adapters
 * publish.
 *
 * THERE IS NO IMPORT BUTTON ON THIS PAGE AND THE ABSENCE IS THE DESIGN. An
 * import reads a directory off the server's filesystem, takes a backup and
 * writes to eleven tables in one transaction; the server publishes no route
 * that starts one, for the same reason `cli/restore.ts` is a command. So the
 * command is PRINTED, verbatim, with the flag that makes it safe first — and
 * the page is the ledger of what happened, not the thing that makes it happen.
 *
 * ROLLBACK IS A BUTTON, and the asymmetry is deliberate: undoing takes only a
 * batch id this database already holds. It is destructive, it says so in those
 * words, and the confirm names the row counts rather than asking "are you
 * sure" — a count is a fact somebody can weigh and a rhetorical question is not.
 *
 * THE ADAPTER HALF ANSWERS ONE QUESTION: is each product endpoint actually
 * publishing what this box asks for. Three states, and they are not the same:
 * a COLLECTION that worked, a VALIDATION somebody ran on a sample (which can
 * exist before the endpoint is connected), and a MAPPED PATH that resolves. A
 * path that does not resolve is drawn as a mapping error and never as a zero —
 * "the product published 0" and "nobody could find the number" are different
 * facts about the business.
 */

/* AN ABSENT DATE HERE MEANS IT NEVER HAPPENED — the batch was never rolled
   back, the endpoint was never read. `when` draws an unknown date as the em
   dash, so every caller on this panel says the word it means. */
const NEVER = { nullText: "never" } as const;

const POPULATION_ORDER = ["customer", "participant", "admin", "trial", "internal", "unstated"];

function Counts({ counts }: { counts: Record<string, number> }) {
  const entries = Object.entries(counts).filter(([, n]) => n > 0);
  if (!entries.length) return <span className="text-muted-foreground">nothing</span>;
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-0.5">
      {entries.map(([kind, n]) => (
        <span key={kind}>
          <span className="font-medium tabular-nums">{n}</span>{" "}
          <span className="text-muted-foreground">{kind.replace(/_/g, " ")}</span>
        </span>
      ))}
    </span>
  );
}

function BatchRow({ batch, onRolledBack }: { batch: Batch; onRolledBack: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function undo() {
    const total = Object.values(batch.created).reduce((a, b) => a + b, 0);
    /* THE CONFIRM NAMES THE NUMBER. "Are you sure" is a question nobody can
       answer; "this deletes 168 rows and 2 files, including any edits made to
       them since" is a sentence somebody can weigh. */
    if (
      !window.confirm(
        `Roll back ${batch.id}?\n\n` +
          `This deletes ${total} row(s) and ${batch.created.file ?? 0} copied file(s) that this import created, ` +
          `including any edits made to them since. Rows it only MATCHED, such as a venture that already existed, are left alone.\n\n` +
          `This cannot be undone from here.`,
      )
    )
      return;
    setBusy(true);
    setNote(null);
    try {
      const result = await migrateApi.rollback(batch.id);
      const deleted = Object.entries(result.deleted).map(([k, n]) => `${n} ${k}`).join(", ") || "nothing";
      setNote(
        `Deleted ${deleted}. ${result.filesRemoved} file(s) removed` +
          (result.filesKept.length ? `, ${result.filesKept.length} kept because they changed since the import.` : "."),
      );
      onRolledBack();
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="type-small grid gap-1.5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="font-medium wrap-anywhere">{batch.id}</span>
        {batch.dryRun && <Badge variant="warn">Dry run, wrote nothing</Badge>}
        {batch.rolledBackAt && <Badge variant="muted">Rolled back {when(batch.rolledBackAt, NEVER)}</Badge>}
        {batch.ok === false && <Badge variant="destructive">Failed</Badge>}
        <span className="type-meta text-muted-foreground ml-auto">{when(batch.startedAt, NEVER)}</span>
      </div>

      <p className="type-meta text-muted-foreground font-mono break-all">{batch.source}</p>

      <div>
        <span className="text-muted-foreground">
          {batch.dryRun ? "Would have imported" : "In the database now"}:{" "}
        </span>
        <Counts
          counts={
            batch.dryRun
              ? Object.fromEntries(Object.entries(batch.counts).map(([k, v]) => [k, v.imported]))
              : batch.created
          }
        />
      </div>

      {batch.error && <p className="text-bad-ink">{plain(batch.error)}</p>}
      {batch.backup && (
        <p className="type-meta text-muted-foreground wrap-anywhere">
          Backup <span className="font-mono">{batch.backup}</span>
        </p>
      )}

      {batch.problems.length > 0 && (
        <Disclosure summary={`${batch.problems.length} thing${batch.problems.length === 1 ? "" : "s"} worth reading`}>
          <ul className="text-muted-foreground grid list-disc gap-1 pl-4">
            {batch.problems.map((p, i) => <li key={i}>{calm(p)}</li>)}
          </ul>
        </Disclosure>
      )}

      {batch.reversible && (
        <div>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => void undo()}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Undo2 className="size-3.5" strokeWidth={1.8} />}
            Roll back
          </Button>
        </div>
      )}

      {note && <p role="status">{plain(note)}</p>}
    </li>
  );
}

function EndpointRow({ endpoint }: { endpoint: Endpoint }) {
  const v = endpoint.validated;
  return (
    <li className="type-small grid gap-1">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="font-medium">{endpoint.label}</span>
        <span className="type-meta text-muted-foreground">
          {endpoint.plugin === "users"
            ? "users contract"
            : endpoint.plugin === "product-stats"
              ? "product-stats"
              : "validated, not connected yet"}
        </span>
        {!endpoint.connected && endpoint.plugin !== "unconnected" && (
          <Badge variant="warn">Not connected</Badge>
        )}
        {endpoint.plugin !== "unconnected" && (
          <StateWord
            tone={endpoint.lastOk === null ? "idle" : endpoint.lastOk ? "ok" : "bad"}
            className="type-meta ml-auto"
          >
            {endpoint.lastOk === false ? "Last collection failed" : "Collected"} {when(endpoint.lastRead, NEVER)}
          </StateWord>
        )}
      </div>

      {endpoint.lastError && <p className="text-bad-ink">{plain(endpoint.lastError)}</p>}

      {/* THE VALIDATION, which is a different fact from the collection: a
          sample can be checked before the endpoint is connected, and an
          endpoint that has gone quiet still has its last good validation. */}
      {v ? (
        <div>
          <p className="text-muted-foreground">
            <span className={v.ok ? "text-ok-ink" : "text-bad-ink"}>
              {v.ok ? "Sample accepted" : "Sample refused"}
            </span>{" "}
            {[
              when(v.ts, NEVER),
              v.rows !== null && `${v.rows} ${v.rows === 1 ? "row" : "rows"}`,
              ...POPULATION_ORDER.filter((k) => (v.populations[k] ?? 0) > 0).map((k) => `${v.populations[k]} ${k}`),
              v.contactable !== null && `${v.contactable} contactable`,
            ].filter(Boolean).join(", ")}
          </p>
          {v.problems.length > 0 && (
            <ul className="text-muted-foreground mt-1 grid list-disc gap-0.5 pl-4">
              {v.problems.slice(0, 4).map((p, i) => <li key={i}>{calm(p)}</li>)}
            </ul>
          )}
        </div>
      ) : (
        <p className="text-muted-foreground">No sample has ever been validated against the contract here.</p>
      )}

      {/* MAPPED PATHS. A `why` is a mapping error and is drawn as one; it is
          never rendered as a zero, which is the single rule the product-stats
          contract has. */}
      {endpoint.metrics && endpoint.metrics.length > 0 && (
        <ul className="mt-0.5 grid gap-0.5">
          {endpoint.metrics.map((m) => (
            <li key={m.label} className="flex flex-wrap items-baseline gap-x-2">
              <span>{m.label}</span>
              <span className="type-meta text-muted-foreground font-mono wrap-anywhere">{m.path}</span>
              {m.why === null ? (
                <span className="ml-auto font-medium tabular-nums">{plain(count(m.value))}</span>
              ) : (
                <span className="text-bad-ink">Mapping error: {plain(m.why)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export function MigrationSettings() {
  const batches = useApi(() => migrateApi.batches(), []);
  const adapters = useApi(() => migrateApi.adapters(), []);

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <Section
        title="Imports"
        hint="Every run of the importer, newest first. You start one with a command, not from here."
        info={
          <>
            <p>
              There is no button here on purpose. An import reads a directory off this machine's disk and
              writes to every table in one transaction, so it is a command run in a shell with the server's
              own data directory in front of you.
            </p>
            <p>Run the dry run first. It writes nothing and prints exactly what a real run would do.</p>
          </>
        }
      >
        <pre
          tabIndex={0}
          aria-label="Import commands"
          className="bg-control type-meta rounded-xl px-3 py-2.5 font-mono wrap-anywhere whitespace-pre-wrap"
        >
          {`npm run import-workdash -- <workdash-data-dir> --dry-run
npm run import-workdash -- <workdash-data-dir>
npm run import-workdash -- --rollback <batch>`}
        </pre>
        <Disclosure summary="Which directory, and what it does not read">
          <div className="type-small text-muted-foreground grid max-w-[620px] gap-2">
            <p>
              The data directory is the one holding <code className="font-mono">kanban.json</code>,{" "}
              <code className="font-mono">chats.json</code> and the rest beside each other. It is flat, so
              point at that directory and not at a parent. <code className="font-mono">--help</code> says where
              it usually lives.
            </p>
            <p>
              No credential is ever read: files holding secrets are refused by name, and the plugins they
              belong to are printed as a list to reconnect by hand, in Integrations.
            </p>
            <p>
              A real run takes a full backup first and refuses to proceed if that fails. It is the same backup
              the button takes, so a configured remote gets a copy and the usual retention prune runs.
            </p>
          </div>
        </Disclosure>

        {batches.error && <p role="alert" className="type-small text-bad-ink">{plain(batches.error)}</p>}
        {batches.loading && !batches.data && <p className="type-small text-muted-foreground">Loading…</p>}
        {batches.data && batches.data.batches.length === 0 && (
          <p className="type-small text-muted-foreground">
            Nothing has been imported. This dashboard's own data is untouched by anything on this tab.
          </p>
        )}
        {batches.data && batches.data.batches.some((b) => b.reversible) && (
          <p className="type-small text-warn-ink bg-warn-bg flex items-start gap-2 rounded-xl px-3 py-2.5">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.8} aria-hidden />
            <span>
              Rolling back deletes exactly the rows an import created, including any edits made to them since.
              Rows it only matched, such as a venture that was already here, are left alone.
            </span>
          </p>
        )}
        {batches.data && batches.data.batches.length > 0 && (
          <ul className="grid gap-5">
            {batches.data.batches.map((b) => (
              <BatchRow key={b.id} batch={b} onRolledBack={batches.reload} />
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Product endpoints"
        hint="What your products publish to this dashboard, and whether it was accepted."
        info={
          <>
            <p>
              The adapters that publish the users and product-stats contracts, with the last collection and
              the last sample validated against the contract.
            </p>
            <p>
              Those are different facts: a sample can be checked before an endpoint is connected, and an
              endpoint that has gone quiet still shows what it last published.
            </p>
            <p>
              The templates live in <code className="font-mono">deploy/adapters/</code>.
            </p>
          </>
        }
      >
        {adapters.error && <p role="alert" className="type-small text-bad-ink">{plain(adapters.error)}</p>}
        {adapters.loading && !adapters.data && <p className="type-small text-muted-foreground">Loading…</p>}
        {adapters.data && adapters.data.endpoints.length === 0 && (
          <p className="type-small text-muted-foreground">
            No product endpoint is connected. Add one under Integrations: App users for the signup contract,
            Product endpoints for anything the product counts about itself.
          </p>
        )}
        {adapters.data && adapters.data.endpoints.length > 0 && (
          <ul className="grid gap-5">
            {adapters.data.endpoints.map((e) => (
              <EndpointRow key={`${e.plugin}-${e.accountId}-${e.label}`} endpoint={e} />
            ))}
          </ul>
        )}

        {/* WHAT THE USERS TABLE ACTUALLY HOLDS, which is the proof the
            population field is live rather than merely accepted. A product
            that never sends it counts entirely as `customer` — the documented
            default — and that is said here rather than looking like a finding. */}
        {adapters.data && adapters.data.populations.length > 0 && (
          <div className="type-small grid gap-1.5">
            <div className="flex items-center gap-1">
              <h3 className="type-card">Kinds of user held</h3>
              <InfoHint label="About the kinds of user">
                <p>
                  A product whose endpoint never sends a population counts entirely as “customer”, which is the
                  documented default for the older contract. So all-customers may mean classified, or may mean
                  not classified at all.
                </p>
                <p>
                  Contactable is false unless an adapter was configured with an explicit consent mapping. Nothing
                  here can turn a contactable row back into an address.
                </p>
              </InfoHint>
            </div>
            {adapters.data.populations.map((p) => (
              <div key={p.accountId} className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-medium">{p.product}</span>
                {POPULATION_ORDER.filter((k) => (p.populations[k] ?? 0) > 0).map((k) => (
                  <span key={k}>
                    <span className="tabular-nums">{p.populations[k]}</span>{" "}
                    <span className="text-muted-foreground">{k}</span>
                  </span>
                ))}
                <span>
                  <span className="tabular-nums">{p.contactable}</span>{" "}
                  <span className="text-muted-foreground">contactable</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
