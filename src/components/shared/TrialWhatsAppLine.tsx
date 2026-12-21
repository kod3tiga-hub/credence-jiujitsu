import { cn } from "@/lib/utils";
import { whatsappLink } from "@/lib/whatsapp";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { TRIAL_WHATSAPP_MESSAGE } from "@/components/register/registerCopy";

/**
 * "Want a free trial first? Message us on WhatsApp" - under every public Join button (not started on the website).
 * The number is the academy's WhatsApp from Site Settings; nothing renders without one.
 * `tone`: "guest" on the public pages, "portal" on portal surfaces, "auth" on the sign-up start
 * screen (Sign In's quiet look: small muted text, only the link part styled, not bold).
 */
export function TrialWhatsAppLine({ className, tone = "guest" }: { className?: string; tone?: "guest" | "portal" | "auth" }) {
  const { data: number } = useAdminWhatsApp();
  const href = whatsappLink(number, TRIAL_WHATSAPP_MESSAGE);
  if (!href) return null;
  if (tone === "auth") {
    return (
      <p className={cn("m-0 text-center text-xs text-muted-foreground", className)}>
        Want a free trial first?{" "}
        <a href={href} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">Message us on WhatsApp</a>
      </p>
    );
  }
  return (
    <p className={cn("m-0 text-center text-[13px] leading-[1.5]", tone === "portal" ? "text-portal-sub" : "text-white/60", className)}>
      Want a free trial first?{" "}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className={cn("font-bold underline underline-offset-4", tone === "portal" ? "text-portal-sage" : "text-accent")}
      >
        Message us on WhatsApp
      </a>
    </p>
  );
}
