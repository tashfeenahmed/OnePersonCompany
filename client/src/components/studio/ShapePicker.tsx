import { ViewSwitch } from "@/components/studio/TabBody";

/** A shape, drawn beside its name at its own proportions. */
export function ShapePicker<T extends string>({ value, onChange, options, label = "Shape" }: {
  value: T;
  onChange: (value: T) => void;
  options: { key: T; label: string; ratio: string }[];
  label?: string;
}) {
  return (
    <ViewSwitch
      label={label}
      value={value}
      onChange={onChange}
      options={options.map((option) => {
        const [width = 1, height = 1] = option.ratio.split(":").map(Number);
        const scale = 14 / Math.max(width, height);
        return {
          key: option.key,
          name: `${option.label}, ${option.ratio}`,
          label: (
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="grid size-3.5 place-items-center">
                <span className="rounded-[2px] bg-current opacity-70" style={{ width: width * scale, height: height * scale }} />
              </span>
              {option.label}
              <span className="type-meta text-muted-foreground font-normal tabular-nums">{option.ratio}</span>
            </span>
          ),
        };
      })}
    />
  );
}
