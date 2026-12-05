import { cn } from "cn";
import { useId } from "react";

const tileWidth = 840;

const tileHeight = 270;

function wave(offset: number, amplitude: number, period: number, phase: number): string {
  const points: Array<string> = [];
  for (let x = 0; x <= tileWidth; x += 6) {
    const y = offset + amplitude * Math.sin((x / period) * Math.PI * 2 + phase);
    points.push(`${x === 0 ? "M" : "L"}${x} ${y.toFixed(1)}`);
  }
  return points.join("");
}

const bands = [
  { offset: 45, amplitude: 13, period: 210 },
  { offset: 135, amplitude: 16, period: 168 },
  { offset: 225, amplitude: 13, period: 140 },
].flatMap(({ offset, amplitude, period }) =>
  Array.from({ length: 7 }, (_, index) => wave(offset, amplitude, period, index * 0.45)),
);

const sweeps = Array.from({ length: 4 }, (_, index) => wave(135, 70, 840, index * 0.35));

const sealRadius = 128;

const petals = [
  ...Array.from({ length: 36 }, (_, index) => ({ radius: sealRadius, angle: index * 5 })),
  ...Array.from({ length: 24 }, (_, index) => ({ radius: 74, angle: index * 7.5 })),
];

export function Guilloche({
  className,
  seal = true,
  sealRight = 176,
  sealTop,
}: {
  className?: string;
  seal?: boolean;
  sealRight?: number;
  sealTop?: number;
}) {
  const id = useId();
  const tile = `guilloche-${id.replaceAll(/[^\w-]/g, "")}`;
  return (
    <svg
      aria-hidden
      className={cn("pointer-events-none text-guilloche", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={0.6}
    >
      <defs>
        <pattern id={tile} width={tileWidth} height={tileHeight} patternUnits="userSpaceOnUse">
          {bands.map((d) => (
            <path key={d} d={d} opacity={0.75} />
          ))}
          {sweeps.map((d) => (
            <path key={d} d={d} opacity={0.5} />
          ))}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${tile})`} stroke="none" />
      {seal ? (
        <svg
          x="100%"
          y={sealTop === undefined ? "50%" : sealTop}
          width={1}
          height={1}
          overflow="visible"
          className="max-sm:hidden"
        >
          <g transform={`translate(${-sealRight} 0)`}>
            <circle r={sealRadius + 18} fill="var(--card)" stroke="none" opacity={0.88} />
            <g opacity={0.9}>
              {petals.map(({ radius, angle }) => (
                <ellipse
                  key={`${radius}-${angle}`}
                  rx={radius}
                  ry={radius * 0.38}
                  transform={`rotate(${angle})`}
                />
              ))}
              <circle r={sealRadius + 4} />
              <circle r={26} />
            </g>
          </g>
        </svg>
      ) : null}
    </svg>
  );
}
