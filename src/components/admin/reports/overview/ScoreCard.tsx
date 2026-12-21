import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { STAT_LABEL_CLS, statValueToneClass } from "@/components/admin/StatBar";
import type { StatusTone } from "@/lib/statusTone";
import { cn } from "@/lib/utils";

export type ScoreFigure = {
  label: string;
  value: ReactNode;
  /** A short note beside the value ("2 payments", "of 5 ended"). */
  note?: string;
  /** The ▲▼ line (ReportDelta). */
  trend?: ReactNode;
  /** The status the figure counts - coloured as `StatBar` colours one (`statValueToneClass`). */
  tone?: StatusTone;
  /** A rate judged against thresholds, not a count - its tone shows at 0 too. */
  grade?: boolean;
  /** Size only, or `text-muted-foreground` for a missing value ("-") - never a status colour. */
  valueClass?: string;
  onClick?: () => void;
  "data-help"?: string;
};

interface ScoreCardProps {
  title: string;
  /** What the figures count ("completed payments only"). */
  hint?: string;
  /** The one figure the card is about - shown large. */
  lead: ScoreFigure;
  /** The supporting figures - shown as rows under it. */
  rows: ScoreFigure[];
  link?: { label: string; onClick: () => void };
}

/**
 * One area of Reports → Overview (money, members, training): a single large figure and its
 * supporting rows, so the eye knows where to start.
 */
export default function ScoreCard({ title, hint, lead, rows, link }: ScoreCardProps) {
  return (
    <section className="bg-card rounded-xl flex flex-col min-w-0">
      <header className="px-5 pt-4">
        <h3 className="text-sm font-black tracking-wide text-accent">{title}</h3>
        {hint && <p className="text-[11px] text-muted-foreground/70 mt-0.5">{hint}</p>}
      </header>

      <Figure figure={lead} lead />

      <ul className="mx-5 border-t border-white/[0.06] divide-y divide-white/[0.05]">
        {rows.map((row) => (
          <li key={row.label}>
            <Figure figure={row} />
          </li>
        ))}
      </ul>

      {link && (
        <button
          type="button"
          onClick={link.onClick}
          className="mt-auto flex items-center justify-between gap-2 border-t border-white/[0.06] px-5 py-2.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
        >
          {link.label}
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
    </section>
  );
}

function Figure({ figure, lead = false }: { figure: ScoreFigure; lead?: boolean }) {
  const Tag = figure.onClick ? "button" : "div";
  return (
    <Tag
      {...(figure.onClick ? { type: "button" as const, onClick: figure.onClick } : {})}
      data-help={figure["data-help"]}
      className={cn(
        "w-full text-left min-w-0",
        lead ? "block px-5 pt-3 pb-4" : "flex items-center justify-between gap-3 py-2.5",
        figure.onClick && "rounded-lg transition-colors hover:bg-white/[0.04]",
      )}
    >
      {lead ? (
        <>
          <p className={STAT_LABEL_CLS}>{figure.label}</p>
          <p className={cn("text-[32px] sm:text-[38px] font-display font-black tabular-nums leading-none tracking-[-0.015em] break-words", statValueToneClass(figure.tone, figure.value, figure.grade), figure.valueClass)}>
            {figure.value}
          </p>
          {figure.note && <p className="mt-1 text-[11px] text-muted-foreground">{figure.note}</p>}
          {figure.trend && <div className="mt-2">{figure.trend}</div>}
        </>
      ) : (
        <>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{figure.label}</p>
            {figure.trend && <div className="mt-1">{figure.trend}</div>}
          </div>
          <div className="shrink-0 text-right">
            <p className={cn("text-lg font-display font-black tabular-nums leading-none", statValueToneClass(figure.tone, figure.value, figure.grade), figure.valueClass)}>{figure.value}</p>
            {figure.note && <p className="mt-1 text-[10px] text-muted-foreground/70">{figure.note}</p>}
          </div>
        </>
      )}
    </Tag>
  );
}
