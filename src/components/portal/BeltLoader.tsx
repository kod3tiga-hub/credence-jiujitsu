import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { beltLook } from "@/components/portal/portalTheme";

/**
 * The belt as a progress indicator (sign-up final save). One stripe slot per REAL task - never
 * more than four, like a real belt - and a stripe lands only when its task has finished. No fake
 * progress: the caller moves `done`.
 *
 * `belt`: the colour of the person's belt (white for a first-timer); `null` = a neutral belt (a
 * parent who does not train). On a failure the next slot turns red and the caller's retry resumes
 * from that task. Screen readers hear each task label (role="status").
 */
export interface BeltLoaderProps {
  belt: string | null;
  /** Number of tasks (1–4). */
  total: number;
  /** Tasks finished so far. */
  done: number;
  /** What is happening now ("Signing your agreements"). */
  label: string;
  /** Above the belt (the resume screen's "Welcome back, Budi"). */
  heading?: ReactNode;
  /** `help`: a way to reach the academy under Try Again (the sign-up's final save). */
  failed?: { message: string; onRetry: () => void; retryLabel?: string; help?: ReactNode } | null;
  size?: "full" | "compact";
  /** Shown one at a time, from 2.5 s on, while the work is still running. */
  tips?: readonly string[];
}

const NEUTRAL = { fill: "#3a3a3a", edge: "#4d4d4d", tab: "#111111", stripe: null as string | null };
const TIPS_AFTER_MS = 2500;
const TIP_EVERY_MS = 3000;

export function BeltLoader({ belt, total, done, label, heading, failed, size = "full", tips }: BeltLoaderProps) {
  const slots = Math.max(1, Math.min(4, total));
  const finished = Math.min(done, slots);
  const look = belt ? beltLook(belt) : { ...NEUTRAL, dashed: false };
  const W = size === "full" ? 288 : 192;
  const H = size === "full" ? 28 : 20;
  const barW = (size === "full" ? 18 : 14) + slots * (size === "full" ? 14 : 11);
  const barX = W - barW - (size === "full" ? 26 : 18);
  const stripeW = size === "full" ? 6 : 4;
  const gap = size === "full" ? 14 : 11;
  const firstX = barX + (size === "full" ? 10 : 8);

  // Tips appear only when the work is slow, then change every few seconds.
  const [showTips, setShowTips] = useState(false);
  const [tip, setTip] = useState(0);
  useEffect(() => {
    if (!tips?.length || failed) return;
    const t = window.setTimeout(() => setShowTips(true), TIPS_AFTER_MS);
    return () => window.clearTimeout(t);
  }, [tips, failed]);
  useEffect(() => {
    if (!showTips || !tips?.length) return;
    const t = window.setInterval(() => setTip((i) => (i + 1) % tips.length), TIP_EVERY_MS);
    return () => window.clearInterval(t);
  }, [showTips, tips]);

  return (
    <div className={cn("flex w-full flex-col items-center text-center", size === "full" ? "gap-7" : "gap-4")}>
      {heading}
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden className="max-w-full overflow-visible">
        <rect x={0.5} y={0.5} width={W - 1} height={H - 1} rx={4} fill={look.fill} stroke={look.edge} strokeDasharray={look.dashed ? "4 3" : undefined} />
        {look.stripe && <rect x={0.5} y={H / 3} width={W - 1} height={H / 3} fill={look.stripe} />}
        <rect x={barX} y={0.5} width={barW} height={H - 1} fill={look.tab} />
        {Array.from({ length: slots }).map((_, i) => {
          const x = firstX + i * gap;
          const isFailed = !!failed && i === finished;
          return (
            <g key={i}>
              <rect x={x} y={3} width={stripeW} height={H - 6} rx={1} fill="rgba(255,255,255,.12)" />
              {i < finished && (
                <rect x={x} y={3} width={stripeW} height={H - 6} rx={1} fill="#f2f2f2" className="belt-stripe-in" />
              )}
              {isFailed && <rect x={x} y={3} width={stripeW} height={H - 6} rx={1} fill="#f87171" />}
            </g>
          );
        })}
      </svg>

      <div role="status" aria-live="polite" className="flex flex-col gap-1.5">
        {size === "full" && slots > 1 && !failed && (
          <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Step {Math.min(finished + 1, slots)} of {slots}
          </span>
        )}
        <span className={cn("font-semibold text-foreground", size === "full" ? "text-lg" : "text-sm")}>{label}</span>
        {failed && <span className="max-w-xs text-sm leading-[1.5] text-[#f87171]">{failed.message}</span>}
      </div>

      {failed && (
        <button
          type="button"
          onClick={failed.onRetry}
          className="w-full max-w-xs rounded-xl bg-accent py-3 text-sm font-semibold text-background transition-colors hover:bg-accent/85"
        >
          {failed.retryLabel ?? "Try Again"}
        </button>
      )}
      {failed?.help}

      {/* The tip box keeps its place from the start (hidden), so its arrival moves nothing. */}
      {tips?.length && !failed ? (
        <div
          aria-hidden={!showTips}
          className={cn("w-full rounded-xl border border-border/60 bg-[#121212] p-4 text-left transition-opacity duration-400", showTips ? "opacity-100" : "opacity-0")}
        >
          <p className="m-0 mb-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Before your first class</p>
          <p key={tip} className="m-0 min-h-[3em] text-sm leading-[1.5] text-foreground/85 animate-in fade-in duration-400">{tips[tip]}</p>
        </div>
      ) : null}
    </div>
  );
}
