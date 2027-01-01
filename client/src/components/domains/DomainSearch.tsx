import { SelectField, SelectOption } from "@/components/ui/select-field";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Check, Copy, Globe2, List, LoaderCircle, Search, Square } from "lucide-react";
import { Segmented } from "@/components/Segmented";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loading } from "@/components/ui/state";
import { Textarea } from "@/components/ui/textarea";
import { call } from "@/lib/api";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";
import { DOMAIN_BULK_LIMIT, type DomainAvailability, type DomainSearchAccount, type DomainSearchPlan, type DomainSearchResult } from "../../../../shared/domainSearch";

const LABELS: Record<DomainAvailability, string> = { available: "Available", unavailable: "Unavailable", unsupported: "Not supported", unknown: "Could not check" };
function pause(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException("Aborted", "AbortError")); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, ms);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

export function DomainSearch() {
  const id = useId();
  const [accounts, setAccounts] = useState<DomainSearchAccount[] | null>(null);
  const [accountId, setAccountId] = useState(0);
  const [mode, setMode] = useState<"all" | "bulk">("all");
  const [name, setName] = useState("");
  const [bulk, setBulk] = useState("");
  const [error, setError] = useState("");
  const [loadingError, setLoadingError] = useState("");
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<DomainSearchPlan | null>(null);
  const [results, setResults] = useState<DomainSearchResult[]>([]);
  const [filter, setFilter] = useState<"all" | DomainAvailability>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(50);
  const [copied, setCopied] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const pending = useRef<{ plan: DomainSearchPlan; account: DomainSearchAccount; offset: number } | null>(null);
  const [loadVersion, setLoadVersion] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    call<{ accounts: DomainSearchAccount[] }>("/domains/search/accounts", { signal: abort.signal })
      .then(data => { setAccounts(data.accounts); setAccountId(data.accounts[0]?.id ?? 0); setLoadingError(""); })
      .catch(err => { if (!abort.signal.aborted) setLoadingError(err.message); });
    return () => { abort.abort(); controller.current?.abort(); };
  }, [loadVersion]);

  function reset() { pending.current = null; setPlan(null); setResults([]); setError(""); setCopied(false); }
  async function run(resume = false) {
    const account = accounts?.find(a => a.id === accountId);
    if (!account || controller.current) return;
    const abort = new AbortController(); controller.current = abort;
    setBusy(true); setError(""); setCopied(false);
    try {
      if (!resume || !pending.current) {
        setResults([]); setPlan(null); setLimit(50); setFilter("all"); setQuery("");
        const next = await call<DomainSearchPlan>("/domains/search/plan", {
          method: "POST", body: JSON.stringify({ mode, input: mode === "all" ? name : bulk }), signal: abort.signal,
        }, { notifyChange: false });
        abort.signal.throwIfAborted();
        setPlan(next); pending.current = { plan: next, account, offset: 0 };
      }
      const job = pending.current!;
      while (job.offset < job.plan.domains.length) {
        if (resume || job.offset) await pause(1250, abort.signal);
        const names = job.plan.domains.slice(job.offset, job.offset + job.account.batchSize);
        const params = new URLSearchParams({ accountId: String(job.account.id), domains: names.join(",") });
        const batch = await call<{ results: DomainSearchResult[] }>(`/domains/search/check?${params}`, { signal: abort.signal });
        abort.signal.throwIfAborted();
        setResults(previous => [...previous, ...batch.results]);
        job.offset += names.length;
      }
      pending.current = null;
    } catch (err) {
      if (!abort.signal.aborted) setError(err instanceof Error ? err.message : "Search failed. Try again.");
    } finally {
      if (controller.current === abort) { controller.current = null; setBusy(false); }
    }
  }
  const available = results.filter(r => r.status === "available");
  const visible = results.filter(r => (filter === "all" || r.status === filter) && r.domain.includes(query.trim().toLowerCase()));
  const remaining = !!plan && results.length < plan.domains.length;
  const account = accounts?.find(a => a.id === accountId);
  async function copyAvailable() {
    try { await navigator.clipboard.writeText(available.map(r => r.domain).join("\n")); setCopied(true); }
    catch { setError("Could not copy. Select the domain names to copy them manually."); }
  }

  const input = mode === "all" ? name : bulk;
  const described = `${id}-hint${error ? ` ${id}-error` : ""}`;
  return <div className="space-y-4" data-domain-search>
    <p className="type-small text-muted-foreground">Find a name for your next venture.</p>
    {loadingError ? <p role="alert" className="type-small text-bad-ink flex flex-wrap items-center gap-2">{loadingError} <Button size="sm" variant="outline" onClick={() => setLoadVersion(n => n + 1)}>Retry</Button></p>
      : accounts === null ? <Loading what="registrars" />
      : !accounts.length ? <p className="type-small text-muted-foreground">Connect Dynadot or Spaceship to check availability. <Button asChild size="sm" variant="outline" className="mt-2 flex w-fit"><Link to="/integrations">Connect a registrar</Link></Button></p> : <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {/* The mode and the registrar hold still while a search runs: both
            would throw away the answers that are still arriving. */}
        <fieldset disabled={busy} className="min-w-0 disabled:opacity-50">
          <Segmented label="Domain search mode" value={mode} onChange={value => { setMode(value); reset(); }} options={[
            { key: "all", label: <span className="inline-flex items-center gap-1.5"><Globe2 className="size-4" aria-hidden />All TLDs</span> },
            { key: "bulk", label: <span className="inline-flex items-center gap-1.5"><List className="size-4" aria-hidden />Bulk</span> },
          ]} />
        </fieldset>
        <label className="type-small text-muted-foreground flex min-w-0 items-center gap-2" htmlFor={`${id}-registrar`}><span className="shrink-0">Check with</span>
          <SelectField id={`${id}-registrar`} disabled={busy} value={accountId} onValueChange={(value) => { setAccountId(Number(value)); reset(); }} className="text-foreground h-8 max-w-[240px]">
            {accounts.map(a => <SelectOption value={a.id} key={a.id}>{a.name}{accounts.filter(x => x.provider === a.provider).length > 1 ? ` · ${a.label}` : ""}</SelectOption>)}
          </SelectField>
        </label>
      </div>
      <form onSubmit={e => { e.preventDefault(); void run(); }}>
        <label htmlFor={`${id}-input`} className="type-small text-muted-foreground mb-1 block">{mode === "all" ? "Name to search" : "Domain names"}</label>
        <div className="flex flex-wrap items-start gap-2">
          {mode === "all" ? <Input id={`${id}-input`} value={name} onChange={e => { setName(e.target.value); reset(); }} disabled={busy} maxLength={100} autoComplete="off" spellCheck={false}
            placeholder="Your name, without an extension" aria-describedby={described} className="min-w-48 flex-1" />
            : <Textarea id={`${id}-input`} value={bulk} onChange={e => { setBulk(e.target.value); reset(); }} disabled={busy} rows={5} maxLength={54_000} autoComplete="off" spellCheck={false}
              placeholder="One domain per line, including its extension" aria-describedby={described} className="w-full resize-y" />}
          <Button type="submit" disabled={busy || !input.trim()}><Search />{mode === "all" ? "Search all TLDs" : "Check domains"}</Button>
          {busy && <Button type="button" variant="outline" onClick={() => controller.current?.abort()}><Square className="size-3" />Stop</Button>}
        </div>
        <p id={`${id}-hint`} className="type-meta text-muted-foreground mt-1.5">{mode === "all" ? "All extensions in IANA’s directory. Some are restricted or aren’t sold by your registrar." : `Up to ${DOMAIN_BULK_LIMIT} domains. Separate with lines, spaces or commas; duplicates are removed.`}</p>
        {error && <p id={`${id}-error`} role="alert" className="type-small text-bad-ink mt-1.5">{error}</p>}
      </form>
      {(plan || busy) && <div className="space-y-3 pt-1">
        <div className="type-small flex flex-wrap items-center gap-x-3 gap-y-1.5" role="status">
          {busy && <LoaderCircle className="size-3.5 motion-safe:animate-spin" aria-hidden />}
          <span>{plan ? `${results.length.toLocaleString()} of ${plan.domains.length.toLocaleString()} checked${busy ? "" : remaining ? " · Paused" : " · Complete"}` : "Preparing search…"}</span>
          <span className="text-ok-ink">{available.length} available</span>
          {!busy && remaining && <Button variant="outline" size="sm" onClick={() => void run(true)}>Continue search</Button>}
          {!!available.length && <Button variant="ghost" size="sm" className="ml-auto" onClick={() => void copyAvailable()}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy available"}</Button>}
        </div>
        {plan && <div role="progressbar" aria-label="Domains checked" aria-valuemin={0} aria-valuenow={results.length} aria-valuemax={plan.domains.length} className="bg-control h-1.5 overflow-hidden rounded-full"><div className="bg-primary h-full rounded-full transition-[width] duration-300" style={{ width: `${plan.domains.length ? results.length / plan.domains.length * 100 : 0}%` }} /></div>}
        {!!results.length && <>
          <div className="flex flex-wrap gap-2">
            <SelectField aria-label="Filter availability" value={filter} onValueChange={(value) => { setFilter(value as typeof filter); setLimit(50); }} className="h-8"><SelectOption value="all">All results</SelectOption>{Object.entries(LABELS).map(([key, label]) => <SelectOption key={key} value={key}>{label}</SelectOption>)}</SelectField>
            <Input aria-label="Filter domain results" value={query} onChange={e => { setQuery(e.target.value); setLimit(50); }} placeholder="Filter names or extensions" className="h-8 min-w-40 flex-1" />
          </div>
          <div className="-mx-2 max-h-[420px] overflow-auto">
            <table className="type-small w-full text-left"><thead className="bg-card type-meta text-muted-foreground sticky top-0"><tr><th className="px-2 py-1.5 font-normal">Domain</th><th className="px-2 py-1.5 font-normal">Availability</th><th className="px-2 py-1.5"><span className="sr-only">Registrar</span></th></tr></thead>
              <tbody>{visible.slice(0, limit).map(result => <tr key={result.domain} className="hover:bg-control transition-colors duration-150">
                <td className="rounded-l-lg px-2 py-1.5 font-medium break-all">{result.domain}{result.premium && <Badge variant="warn" className="ml-2">Premium</Badge>}</td>
                <td className={cn("px-2 py-1.5", result.status === "available" ? "text-ok-ink" : "text-muted-foreground")}><span>{LABELS[result.status]}</span>{result.note && <p className="type-meta text-muted-foreground max-w-64">{plain(result.note)}</p>}</td>
                <td className="rounded-r-lg px-2 py-1.5 text-right">{result.status === "available" && <Button asChild size="sm" variant="outline"><a target="_blank" rel="noopener noreferrer" aria-label={`Open ${result.domain} at ${account?.name}`}
                  href={account?.provider === "spaceship" ? `https://www.spaceship.com/domains/?query=${encodeURIComponent(result.domain)}` : `https://www.dynadot.com/domain/search?domain=${encodeURIComponent(result.domain)}`}>View<ArrowUpRight /></a></Button>}</td>
              </tr>)}</tbody>
            </table>
            {!visible.length && <p className="type-small text-muted-foreground px-2 py-4">No matching results{busy ? " yet" : ""}.</p>}
            {visible.length > limit && <Button variant="ghost" size="sm" className="mx-2 my-2" onClick={() => setLimit(n => n + 50)}>Show 50 more · {visible.length - limit} remaining</Button>}
          </div>
          <p className="type-meta text-muted-foreground">Results from {account?.name}, cached for up to 5 minutes. Availability can change; confirm eligibility and price with the registrar.{plan?.catalogStale ? " Using the last saved TLD directory; its refresh failed." : ""}</p>
        </>}
      </div>}
    </>}
  </div>;
}
