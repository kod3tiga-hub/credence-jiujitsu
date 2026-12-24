import { cn } from "@/lib/utils";
import { normalizeBelt, BELT_HEX, beltBackground } from "@/lib/beltUtils";

type BeltSwatchProps = {
  belt: string;          // belt key (a bar belt such as grey_white too) or "no_belt"
  stripes?: number;      // 0–4 white ticks on the rank bar
  width?: number;
  height?: number;
  className?: string;
};

/**
 * Realistic horizontal belt (faixa) swatch: belt color + a rank bar near the
 * right (black on colored belts, red on the black belt) carrying white stripe ticks.
 */
export default function BeltSwatch({ belt, stripes = 0, width = 56, height = 22, className }: BeltSwatchProps) {
  const isNoBelt = belt === "no_belt";
  const key = normalizeBelt(belt);
  const color = isNoBelt ? "#6b7280" : BELT_HEX[key] ?? "#6b7280";
  const fill = isNoBelt ? color : beltBackground(key);
  const barColor = !isNoBelt && key === "black" ? "#c0392b" : "#0d0d0d";
  const barWidth = Math.round(width * 0.3);
  const tipWidth = Math.round(width * 0.1);
  const ticks = Math.min(4, Math.max(0, stripes));

  return (
    <div
      className={cn("relative rounded-[5px] overflow-hidden border border-white/15 shrink-0", className)}
      style={{ width, height, background: fill }}
      aria-hidden
    >
      {/* Rank bar (faixa) */}
      <div className="absolute top-0 bottom-0" style={{ right: tipWidth, width: barWidth, background: barColor }}>
        {Array.from({ length: ticks }).map((_, i) => (
          <span
            key={i}
            className="absolute top-0 bottom-0 w-[2px] bg-white/90"
            style={{ left: `${((i + 1) / (ticks + 1)) * 100}%` }}
          />
        ))}
      </div>
    </div>
  );
}
