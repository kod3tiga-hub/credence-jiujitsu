import { Lightbulb } from "lucide-react";
import { insightParts, insightTone, type InsightTone } from "@/components/admin/reports/reportInsights";
import { cn } from "@/lib/utils";

interface ReportInsightsCardProps {
  insights: string[];
  title?: string;
}

/**
 * The dot in front of a finding, and the colour of its figures. Every dot is white and only good
 * news keeps a colour (its green figures): amber on every report would read as a warning sign.
 */
const TONE: Record<InsightTone, { dot: string; figure: string }> = {
  attention: { dot: "bg-foreground", figure: "text-foreground" },
  good: { dot: "bg-foreground", figure: "text-accent" },
  neutral: { dot: "bg-foreground", figure: "text-foreground" },
};

/**
 * The plain-language summary above a report's numbers ("Bookings are up 18% …"), as short
 * points. The sentence itself stays quiet; its figures are bold and white, and good news says so
 * with green figures.
 */
export default function ReportInsightsCard({ insights, title = "What stands out" }: ReportInsightsCardProps) {
  if (insights.length === 0) return null;

  return (
    <div className="bg-card rounded-xl px-5 py-4">
      <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[2.2px] uppercase text-muted-foreground/60 mb-3">
        <Lightbulb className="w-3 h-3 text-accent" />
        {title}
      </p>
      <ul className="space-y-2">
        {insights.map((line) => {
          const tone = TONE[insightTone(line)];
          return (
            <li key={line} className="flex gap-3 text-[15px] leading-relaxed text-foreground/70">
              <span aria-hidden className={cn("mt-[10px] h-1.5 w-1.5 shrink-0 rounded-full", tone.dot)} />
              <span>
                {insightParts(line).map((part, i) =>
                  part.strong
                    ? <strong key={i} className={cn("font-semibold", tone.figure)}>{part.text}</strong>
                    : <span key={i}>{part.text}</span>,
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
