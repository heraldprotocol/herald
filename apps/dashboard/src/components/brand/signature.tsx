import { cn } from "cn";

type Point = readonly [number, number];

const strokeShape: ReadonlyArray<Point> = [
  [4, 28],
  [13, 11],
  [24, 2],
  [29, 5],
  [21, 19],
  [13, 28],
  [12, 22],
  [27, 15],
  [41, 12],
  [45, 26],
  [55, 17],
  [67, 12],
  [63, 20],
  [69, 26],
  [83, 16],
  [97, 3],
  [100, 6],
  [91, 22],
  [95, 27],
  [109, 19],
  [123, 15],
  [139, 23],
  [158, 25],
  [175, 17],
  [187, 6],
];

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export function signaturePath(address: string): string {
  const seed = Number.parseInt(address.slice(2, 10), 16) || 0;
  const vary = (index: number, range: number) =>
    (((seed >>> ((index % 8) * 4)) & 15) / 15 - 0.5) * range;
  const points = strokeShape.map(([x, y], index): Point => [
    x + vary(index, 4),
    y + vary(index + 3, 5),
  ]);
  const at = (index: number): Point =>
    points[Math.max(0, Math.min(points.length - 1, index))] ?? [0, 0];
  const [x0, y0] = at(0);
  const segments = points.slice(1).map((end, index) => {
    const [before, from, , after] = [at(index - 1), at(index), end, at(index + 2)];
    const control = [
      from[0] + (end[0] - before[0]) / 6,
      from[1] + (end[1] - before[1]) / 6,
      end[0] - (after[0] - from[0]) / 6,
      end[1] - (after[1] - from[1]) / 6,
      end[0],
      end[1],
    ];
    return `C${control.map(round).join(" ")}`;
  });
  return `M${round(x0)} ${round(y0)}${segments.join("")}`;
}

export function SignatureStroke({
  address,
  drawing = false,
  className,
}: {
  address: string;
  drawing?: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 190 32"
      className={cn("h-auto w-[72%] overflow-visible text-ink", className)}
      fill="none"
      stroke="currentColor"
    >
      <path
        d={signaturePath(address)}
        pathLength={1}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={drawing ? "1" : undefined}
        vectorEffect="non-scaling-stroke"
        className={cn(
          drawing &&
            "[--ink-length:1] motion-safe:animate-[ink-draw_900ms_var(--ease-out-quint)_both]",
        )}
      />
    </svg>
  );
}
