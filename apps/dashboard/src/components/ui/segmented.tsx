import { cn } from "cn";
import { useRef } from "react";
import type { KeyboardEvent, ReactNode } from "react";

export type SegmentedOption<T extends string | number> = { value: T; label: ReactNode };

export function Segmented<T extends string | number>({
  options,
  value,
  onValueChange,
  label,
  size = "default",
  className,
}: {
  options: ReadonlyArray<SegmentedOption<T>>;
  value: T;
  onValueChange: (value: T) => void;
  label: string;
  size?: "sm" | "default";
  className?: string;
}) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const selected = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = target(event.key, index, options.length - 1);
    const option = next === undefined ? undefined : options[next];
    if (next === undefined || option === undefined) {
      return;
    }
    event.preventDefault();
    onValueChange(option.value);
    buttons.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        "relative isolate inline-grid auto-cols-fr grid-flow-col rounded-lg bg-muted p-0.5 ring-1 ring-border ring-inset",
        className,
      )}
    >
      <span
        aria-hidden
        className="absolute inset-y-0.5 left-0.5 -z-10 rounded-[calc(var(--radius-lg)-2px)] bg-ink shadow-[0_1px_2px_rgb(10_42_102/0.25)] transition-transform duration-200 ease-out"
        style={{
          width: `calc((100% - 4px) / ${options.length})`,
          transform: `translateX(${selected * 100}%)`,
        }}
      />
      {options.map((option, index) => {
        const checked = index === selected;
        return (
          <button
            key={String(option.value)}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            onClick={() => onValueChange(option.value)}
            onKeyDown={(event) => move(event, index)}
            className={cn(
              "inline-flex items-center justify-center rounded-[calc(var(--radius-lg)-2px)] font-medium whitespace-nowrap tabular-nums transition-colors duration-200 ease-out outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-muted",
              size === "sm" ? "h-7 min-w-10 px-2.5 text-xs" : "h-8 min-w-12 px-3 text-sm",
              checked ? "text-background" : "text-muted-foreground hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

function target(key: string, index: number, last: number): number | undefined {
  switch (key) {
    case "ArrowRight":
    case "ArrowDown":
      return index === last ? 0 : index + 1;
    case "ArrowLeft":
    case "ArrowUp":
      return index === 0 ? last : index - 1;
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return undefined;
  }
}
