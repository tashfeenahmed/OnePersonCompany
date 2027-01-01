import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ARTIFACTS_HINT, artifactsUrl } from "@/components/runs/artifacts";

export function ArtifactDownload({ runId }: { runId: string }) {
  return (
    <Button asChild size="sm" variant="ghost" className="text-muted-foreground font-normal">
      <a href={artifactsUrl(runId)} download title={ARTIFACTS_HINT}>
        <Download className="size-3.5" strokeWidth={1.6} />
        All artifacts
      </a>
    </Button>
  );
}
