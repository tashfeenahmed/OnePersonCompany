import { useId, useState } from "react";
import { Check, ImageOff, Shuffle } from "lucide-react";
import type { GameplayBackground } from "../../../../shared/gameplay";
import { cn } from "@/lib/utils";

export function GameplayPicker({ backgrounds, value, onChange, loading = false }: {
  backgrounds: GameplayBackground[];
  value: string;
  onChange: (value: string) => void;
  loading?: boolean;
}) {
  const group = useId();
  const options: GameplayBackground[] = [{ id: "", label: "Auto", thumbnailUrl: null }, ...backgrounds];
  const missing = value !== "" && !backgrounds.some(item => item.id === value);
  return <fieldset className="min-w-0">
    <legend className="type-small text-muted-foreground mb-2">Gameplay footage</legend>
    <div className="-m-1 grid max-h-[32rem] grid-cols-3 gap-3 overflow-y-auto p-1 sm:grid-cols-4 lg:grid-cols-5">
      {options.map(option => <label key={option.id} className="relative min-w-0 cursor-pointer">
        <input type="radio" className="peer sr-only" name={group} aria-label={option.label} value={option.id} checked={value === option.id}
          onChange={() => onChange(option.id)} />
        <div className="peer-focus-visible:[&>div]:ring-ring peer-focus-visible:[&>div]:ring-2 peer-focus-visible:[&>div]:ring-offset-2 peer-focus-visible:[&>div]:ring-offset-card">
          <div className={cn("bg-control relative aspect-[9/16] overflow-hidden rounded-xl transition-opacity", value === option.id ? "ring-foreground ring-2 ring-offset-2 ring-offset-card" : "opacity-85 hover:opacity-100")}>
            {option.id === "" ? <div className="flex h-full flex-col items-center justify-center gap-3 px-2 text-center">
              <Shuffle className="size-7 text-muted-foreground" aria-hidden="true" />
              <span className="type-meta text-muted-foreground">Choose for me</span>
            </div> : <GameplayThumbnail key={option.thumbnailUrl ?? option.id} url={option.thumbnailUrl} />}
            {value === option.id && <span aria-hidden="true" className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground shadow-sm"><Check className="size-3.5" /></span>}
          </div>
          <span className={cn("type-meta mt-2 block text-center", value === option.id && "font-medium")}>{option.label}</span>
        </div>
      </label>)}
    </div>
    {loading && <p role="status" className="type-meta text-muted-foreground mt-2">Loading footage…</p>}
    {!loading && backgrounds.length === 0 && <p className="type-meta text-muted-foreground mt-2">Auto lets the worker choose from its available footage.</p>}
    {missing && <p role="alert" className="type-meta text-bad-ink mt-2">That footage is no longer available. Choose Auto or another clip.</p>}
  </fieldset>;
}

function GameplayThumbnail({ url }: { url: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!url || failed) return <div className="flex h-full flex-col items-center justify-center gap-2 px-2 text-center text-muted-foreground">
    <ImageOff aria-hidden="true" className="size-5" /><span className="type-meta">Preview unavailable</span>
  </div>;
  return <img src={url} alt="" width={272} height={484} loading="lazy" decoding="async"
    className="h-full w-full object-contain" onError={() => setFailed(true)} />;
}
