import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";

interface Props {
  onClick: () => void;
  label?: string;
  /** Anchor for the admin help walkthroughs. */
  "data-help"?: string;
}

/**
 * Card-header "view all" link, matching the AdminDashboard style: a ghost button
 * with a trailing arrow. A report preview card opens its own full list from its
 * title (`ReportCardTitle`), not from this button; this is for a link to another
 * page, such as "Attendance report" above ALL MEMBERS.
 */
export default function ReportViewAllButton({ onClick, label = "Show more", "data-help": dataHelp }: Props) {
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      onClick={onClick}
      data-help={dataHelp}
      className="h-7 px-2 text-xs text-muted-foreground hover:text-accent hover:bg-transparent transition-colors shrink-0"
    >
      {label} <ArrowRight className="w-3.5 h-3.5 ml-1" />
    </Button>
  );
}
