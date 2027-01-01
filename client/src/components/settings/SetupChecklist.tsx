import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Check, RefreshCw, TriangleAlert } from "lucide-react";
import { Disclosure } from "@/components/Disclosure";
import { Facts } from "@/components/integrations/Instance";
import { Section } from "@/components/settings/Section";
import { Button } from "@/components/ui/button";
import { useApi } from "@/hooks/useApi";
import { call } from "@/lib/api";
import { when } from "@/lib/format";
import { plain } from "@/lib/plain";
import { cn } from "@/lib/utils";

type Report = { node: string; port: number; dataDirectory: string; writable: boolean; ownerPassword: boolean; model: string | null; agent: string | null; tools: { name: string; available: boolean }[]; productionBuild: boolean; lastBackup: string | null };

/** One thing this install needs, whether it has it, and where to fix it. */
function Row({ ok, children, to, label }: { ok: boolean; children: ReactNode; to?: string; label?: string }) {
  const Icon = ok ? Check : TriangleAlert;
  return (
    <li className="flex min-h-7 items-center gap-2.5">
      <span
        role="img"
        aria-label={ok ? "Done" : "Needs attention"}
        className={cn("grid size-5 shrink-0 place-items-center rounded-full", ok ? "bg-ok-bg text-ok-ink" : "bg-warn-bg text-warn-ink")}
      >
        <Icon className="size-3" strokeWidth={2.2} aria-hidden />
      </span>
      <span className="type-small min-w-0 flex-1">{children}</span>
      {to && (
        <Button asChild variant="ghost" size="xs" className="-mr-1.5 shrink-0">
          <Link to={to}>{label}</Link>
        </Button>
      )}
    </li>
  );
}

export function SetupChecklist() {
  const { data, error, reload, loading } = useApi(() => call<Report>("/setup"));
  return (
    <Section
      title="Setup checks"
      actions={
        <Button variant="outline" size="sm" disabled={loading} onClick={reload}>
          <RefreshCw className={cn("size-3.5", loading && "animate-spin motion-reduce:animate-none")} strokeWidth={1.8} />
          Check again
        </Button>
      }
    >
      {error && <p role="alert" className="type-small text-bad-ink">{plain(error)}</p>}
      {data && (
        <>
          <ul className="grid gap-1.5">
            <Row ok={data.writable}>Server data storage {data.writable ? "is writable" : "needs attention"}</Row>
            <Row ok={Boolean(data.model || data.agent)} to="/settings?tab=models" label="Models">
              {data.model || data.agent ? plain(data.model || data.agent || "") : "Choose a model or connect an agent"}
            </Row>
            <Row ok={data.ownerPassword} to="/settings?tab=security" label="Security">
              {data.ownerPassword ? "Owner sign-in is enabled" : "Set an owner password to approve and send email"}
            </Row>
            <Row ok={Boolean(data.lastBackup)}>
              {data.lastBackup ? `Last backup: ${when(data.lastBackup)}` : "No successful backup yet"}
            </Row>
            <Row ok={data.productionBuild}>
              {data.productionBuild ? "Production website is built" : <>Run <code className="font-mono">npm run build</code> before production startup</>}
            </Row>
          </ul>
          <Disclosure summary="System details and optional tools">
            <Facts items={[["Node", data.node], ["API port", data.port], ["Data folder", data.dataDirectory]]} />
            {data.tools.length > 0 && (
              <>
                <h3 className="type-meta text-muted-foreground mt-4 mb-1">Optional tools</h3>
                <ul className="type-small flex flex-wrap gap-x-5 gap-y-1">
                  {data.tools.map((t) => (
                    <li key={t.name} className={cn(!t.available && "text-muted-foreground")}>
                      {t.name}: {t.available ? "found" : "not found"}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Disclosure>
        </>
      )}
    </Section>
  );
}
