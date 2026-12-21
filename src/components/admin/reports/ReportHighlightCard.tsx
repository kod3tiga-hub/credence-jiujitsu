import type { ReactNode } from "react";
import { Flame } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type ReportHighlightCardProps = {
  eyebrow: string;
  title: string;
  metric: string;
  metricLabel: string;
  description?: ReactNode;
  badge?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  onClick?: () => void;
  className?: string;
};

export default function ReportHighlightCard({
  eyebrow,
  title,
  metric,
  metricLabel,
  description,
  badge,
  emptyTitle = "No data yet",
  emptyDescription = "There is no activity in the selected period.",
  onClick,
  className,
}: ReportHighlightCardProps) {
  const hasValue = title.trim().length > 0;
  const Root = onClick && hasValue ? "button" : "div";

  return (
    <Card className={cn("overflow-hidden rounded-xl border-border/70 bg-card", className)}>
      <CardContent className="p-5">
        <p className="mb-3 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[2.2px] text-muted-foreground/60">
          <Flame className="h-3 w-3 shrink-0 text-red-500" />
          {eyebrow}
          {badge && <span className="text-muted-foreground/40">· {badge}</span>}
        </p>

        <Root
          type={Root === "button" ? "button" : undefined}
          onClick={hasValue ? onClick : undefined}
          className={cn(
            "group flex w-full items-center gap-4 rounded-lg text-left",
            onClick && hasValue && "-mx-1 px-1 py-1 transition-colors hover:bg-accent/5",
          )}
        >
          {hasValue ? (
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-black leading-tight transition-colors group-hover:text-accent">
                {title}
              </p>
              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                <span className="font-display text-3xl font-black leading-none tracking-[-0.02em] tabular-nums">
                  {metric}
                </span>
                <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted-foreground/50">
                  {metricLabel}
                </span>
              </div>
              {description && (
                <div className="mt-2 text-xs font-medium text-muted-foreground/70">
                  {description}
                </div>
              )}
            </div>
          ) : (
            <div className="min-w-0 flex-1">
              <p className="text-base font-black text-muted-foreground/70">{emptyTitle}</p>
              <p className="mt-0.5 text-xs text-muted-foreground/50">{emptyDescription}</p>
            </div>
          )}
        </Root>
      </CardContent>
    </Card>
  );
}
