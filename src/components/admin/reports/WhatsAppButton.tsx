import { MessageCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { whatsappLink } from "@/lib/whatsapp";

interface WhatsAppButtonProps {
  phone: string | null | undefined;
  /** The opening message - staff can still edit it in WhatsApp before sending. */
  message?: string;
  /** Who the chat opens with, for the tooltip ("Message the guardian, Rina"). */
  contactLabel?: string;
  className?: string;
}

/**
 * Opens a WhatsApp chat with a member (or a child's guardian) from a report row. Renders a muted
 * "No phone" marker instead when the stored number cannot be dialled. Clicks never bubble to the row.
 */
export default function WhatsAppButton({ phone, message, contactLabel, className }: WhatsAppButtonProps) {
  const href = whatsappLink(phone, message);
  if (!href) {
    return <span className={cn("relative z-[1] text-[11px] text-muted-foreground/50 whitespace-nowrap", className)}>No phone</span>;
  }
  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          data-help="report-whatsapp"
          onClick={(e) => e.stopPropagation()}
          className={cn(
            // Above a row link's stretched area (`RecordRowLink`), so the button keeps its own click.
            "relative z-[1] inline-flex items-center gap-1.5 rounded-xl border border-green-600/40 bg-green-600/10 px-2.5 py-1",
            "text-xs font-semibold text-green-500 hover:bg-green-600 hover:text-white transition-colors whitespace-nowrap",
            className,
          )}
        >
          <MessageCircle className="w-3.5 h-3.5" />
          WhatsApp
        </a>
      </TooltipTrigger>
      <TooltipContent side="top">{contactLabel ?? "Open a WhatsApp chat"}</TooltipContent>
    </Tooltip>
  );
}
