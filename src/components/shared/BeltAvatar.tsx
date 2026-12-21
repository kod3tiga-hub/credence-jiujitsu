import { useState } from "react";
import { cn } from "@/lib/utils";
import { BELT_BAR_HEX, BELT_COLOR_ORDER, beltBar, beltBase, beltName, normalizeBelt } from "@/lib/beltUtils";
import type { BeltBase, BeltColor } from "@/lib/beltUtils";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

interface BeltAvatarProps {
  imageUrl?: string;
  beltRank?: string;
  stripes?: number;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showLabel?: boolean;
  animated?: boolean;
  className?: string;
  name?: string;
  borderFromBelt?: boolean;
  division?: 'kids' | 'adult';
}

const BASE_TOKENS: Record<BeltBase, { ring: string; bar: string; label: string }> = {
  white:  { ring: '#dcdcdc', bar: '#bbbbbb', label: '#888888' },
  grey:   { ring: '#8a8a8a', bar: '#6a6a6a', label: '#aaaaaa' },
  yellow: { ring: '#c9940a', bar: '#a87a08', label: '#f0b429' },
  orange: { ring: '#c85a08', bar: '#a04606', label: '#f07030' },
  green:  { ring: '#246e24', bar: '#1a5a1a', label: '#4aaa4a' },
  blue:   { ring: '#1a4e8a', bar: '#0d2d52', label: '#4a8ecc' },
  purple: { ring: '#5a2d82', bar: '#3a1a55', label: '#9060cc' },
  brown:  { ring: '#6b3a1f', bar: '#1a1a1a', label: '#aa7050' },
  black:  { ring: '#1a1a1a', bar: '#0a0a0a', label: '#c8a84b' },
};

/** A bar belt (Grey/White …) takes its plain colour's tokens; its stripe is drawn on the ring. */
const BELT_TOKENS = Object.fromEntries(
  BELT_COLOR_ORDER.map((c) => [c, BASE_TOKENS[beltBase(c)]]),
) as Record<BeltColor, { ring: string; bar: string; label: string }>;

const ADULT_BAR = '#1a1a1a';

const SIZES = {
  xs: { avatar: 28, ring: 2, gap: 1 },
  sm: { avatar: 40, ring: 3, gap: 2 },
  md: { avatar: 64, ring: 4, gap: 3 },
  lg: { avatar: 96, ring: 5, gap: 3 },
  xl: { avatar: 128, ring: 6, gap: 4 },
};

// SVG angles: 0° = 3 o'clock, clockwise-positive (y-down).
// Rank bar: 7 o'clock (SVG 120°) → 5 o'clock (SVG 60°), CCW through bottom (6 o'clock = 90°).
const BAR_START = 120;
const BAR_END = 60;
const BAR_SPAN = BAR_START - BAR_END; // 60°

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

function arcD(cx: number, cy: number, r: number, startDeg: number, endDeg: number, sweep: 0 | 1): string {
  const [sx, sy] = polar(cx, cy, r, startDeg);
  const [ex, ey] = polar(cx, cy, r, endDeg);
  const spanCW = ((endDeg - startDeg) + 360) % 360;
  const spanUsed = sweep === 1 ? spanCW : 360 - spanCW;
  const large = spanUsed > 180 ? 1 : 0;
  return `M${sx.toFixed(3)},${sy.toFixed(3)} A${r},${r} 0 ${large} ${sweep} ${ex.toFixed(3)},${ey.toFixed(3)}`;
}

function getInitials(name?: string): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function BeltAvatar({
  imageUrl,
  beltRank = 'white',
  stripes = 0,
  size = 'md' as 'xs' | 'sm' | 'md' | 'lg' | 'xl',
  showLabel = false,
  animated = false,
  className,
  name,
  borderFromBelt = false, // accepted but unused: the ring always uses the belt colour
  division,
}: BeltAvatarProps) {
  const [imgError, setImgError] = useState(false);

  const { avatar: aSize, ring: rW, gap } = SIZES[size];
  const color = normalizeBelt(beltRank);
  const tokens = BELT_TOKENS[color];
  const isKids = division === 'kids';
  const barColor = isKids ? tokens.bar : ADULT_BAR;

  const svgSize = aSize + 2 * (gap + rW);
  const cx = svgSize / 2;
  const cy = svgSize / 2;
  const ringR = aSize / 2 + gap + rW / 2;
  const offset = gap + rW;

  const maxStripes = color === 'black' ? 6 : 4;
  const n = Math.min(Math.max(0, stripes), maxStripes);
  const stripeAngles = Array.from({ length: n }, (_, i) =>
    BAR_START - ((i + 1) / (n + 1)) * BAR_SPAN,
  );

  const hasImage = !!imageUrl && imageUrl.length > 0 && !imgError;
  const colorLabel = beltName(color);
  const stripe = beltBar(color);
  const label = n > 0
    ? `${colorLabel} Belt · ${n} ${n === 1 ? 'Stripe' : 'Stripes'}`
    : `${colorLabel} Belt`;

  return (
    <div className={cn('inline-flex flex-col items-center gap-1.5', className)}>
      <div className="relative shrink-0" style={{ width: svgSize, height: svgSize }}>

        {/* Avatar image or initials fallback */}
        <div
          className="absolute rounded-full overflow-hidden"
          style={{ width: aSize, height: aSize, top: offset, left: offset }}
        >
          {hasImage ? (
            <img
              {...responsiveImage(imageUrl, { widths: IMAGE_WIDTHS.logo, sizes: `${aSize}px` })}
              alt={name || 'Avatar'}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
              onError={(e) => {
                // A resized copy that fails gets one try with the original, then initials.
                const img = e.currentTarget;
                if (img.dataset.fallbackApplied === "true" || !img.hasAttribute("srcset")) setImgError(true);
                else showOriginalImage(img, imageUrl);
              }}
            />
          ) : (
            <div
              className="w-full h-full flex items-center justify-center font-semibold select-none"
              style={{
                background: tokens.ring + '22',
                color: tokens.ring,
                fontSize: aSize * 0.3,
              }}
            >
              {getInitials(name)}
            </div>
          )}
        </div>

        {/* SVG belt ring */}
        <svg
          width={svgSize}
          height={svgSize}
          viewBox={`0 0 ${svgSize} ${svgSize}`}
          className="absolute inset-0 pointer-events-none"
          style={{ overflow: 'visible' }}
        >
          {/* Gold glow for black belt */}
          {animated && color === 'black' && (
            <circle
              cx={cx} cy={cy} r={ringR}
              fill="none"
              stroke="#FFD700"
              strokeWidth={rW + 8}
              strokeOpacity="0.12"
            />
          )}

          {/* Full ring - belt color */}
          <circle cx={cx} cy={cy} r={ringR} fill="none" stroke={tokens.ring} strokeWidth={rW} />

          {/* IBJJF bar belt (Grey/White …): the lengthwise stripe, through the middle of the ring */}
          {stripe && (
            <circle cx={cx} cy={cy} r={ringR} fill="none" stroke={BELT_BAR_HEX[stripe]} strokeWidth={Math.max(1, rW / 3)} />
          )}

          {/* Rank bar arc (bottom portion) */}
          <path
            d={arcD(cx, cy, ringR, BAR_START, BAR_END, 0)}
            fill="none"
            stroke={barColor}
            strokeWidth={rW}
            strokeLinecap="butt"
          />

          {/* Stripe tick marks - white radial lines across the rank bar */}
          {stripeAngles.map((deg, i) => {
            const [x1, y1] = polar(cx, cy, ringR - rW / 2 - 0.5, deg);
            const [x2, y2] = polar(cx, cy, ringR + rW / 2 + 0.5, deg);
            return (
              <line
                key={i}
                x1={x1} y1={y1} x2={x2} y2={y2}
                stroke="white"
                strokeWidth={2}
                strokeLinecap="round"
              />
            );
          })}
        </svg>
      </div>

      {showLabel && (
        <p className="text-xs font-medium" style={{ color: tokens.label }}>{label}</p>
      )}
    </div>
  );
}
