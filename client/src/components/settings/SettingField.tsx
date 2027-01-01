import { Check } from "lucide-react";
import { InfoHint } from "@/components/InfoHint";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { plain } from "@/lib/plain";
import { splitHint } from "./hint";

/**
 * ONE SETTING THE SERVER DESCRIBED: its name, its box, the first sentence of
 * its explanation, and the rest of that explanation behind the "i".
 *
 * A setting written one entry per line gets a box with lines. A single-line
 * input silently throws the line breaks away.
 */
export function SettingField({
  id,
  label,
  hint,
  ph,
  value,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string | null;
  ph?: string | null;
  value: string;
  onChange: (value: string) => void;
}) {
  const { lead, rest } = splitHint(hint ?? "");
  const lines = /\n/.test(ph ?? "") || /\n/.test(value) || /\bone (?:\w+ )?per line\b/i.test(hint ?? "");
  const box = {
    id,
    autoComplete: "off",
    spellCheck: false,
    placeholder: ph ?? undefined,
    value,
    "aria-describedby": lead ? `${id}-hint` : undefined,
  };
  return (
    <div className="min-w-0">
      <div className="mb-1 flex min-h-6 items-center gap-1">
        <Label htmlFor={id}>{plain(label)}</Label>
        {rest && (
          <InfoHint label={`About ${label}`} wide>
            <p className="whitespace-pre-line">{rest}</p>
          </InfoHint>
        )}
      </div>
      {lines ? (
        <Textarea {...box} rows={2} className="max-h-48 min-h-[68px]" onChange={e => onChange(e.target.value)} />
      ) : (
        <Input {...box} type="text" onChange={e => onChange(e.target.value)} />
      )}
      {lead && <p id={`${id}-hint`} className="type-meta text-muted-foreground mt-1.5">{lead}</p>}
    </div>
  );
}

/** What a save did: stored, or the server's own reason why not. */
export function SaveNote({ saved, problem, children = "Saved" }: {
  saved: boolean;
  problem: string | null;
  children?: React.ReactNode;
}) {
  if (problem) return <span role="alert" className="type-small text-bad-ink">{plain(problem)}</span>;
  if (!saved) return null;
  return (
    <span role="status" className="type-small text-ok-ink flex items-center gap-1.5">
      <Check className="size-3.5" strokeWidth={2} aria-hidden />
      {children}
    </span>
  );
}
