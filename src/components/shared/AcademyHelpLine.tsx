import { cn } from "@/lib/utils";
import { academyHelpLink, type AcademyHelpContext } from "@/lib/recoveryHelp";
import { useAdminWhatsApp } from "@/hooks/useMembership";

/**
 * The quiet "a way to help" line of a recovery message where a whole `RecoveryBox` would be too
 * much - Sign In after repeated failures, a sign-up step that won't save:
 * "Still can't sign in? **WhatsApp the academy**". The chat is pre-filled from `help`, which has
 * no field for the error. Without an academy number it still points to help in words.
 * `tone`: `auth` = Sign In's tokens, `portal` = the sign-up's (`TrialWhatsAppLine` does the same).
 */
export function AcademyHelpLine({
  lead,
  help,
  tone,
  className,
}: {
  /** The question before the link: "Still can't sign in?" */
  lead: string;
  help: AcademyHelpContext;
  tone: "auth" | "portal";
  className?: string;
}) {
  const { data: number } = useAdminWhatsApp();
  const href = academyHelpLink(number, help);
  return (
    <p className={cn("m-0", tone === "auth" ? "text-center text-xs text-muted-foreground" : "text-[13px] leading-[1.5] text-portal-sub", className)}>
      {lead}{" "}
      {href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={tone === "auth" ? "text-accent hover:underline" : "font-bold text-portal-sage underline underline-offset-4"}
        >
          WhatsApp the academy
        </a>
      ) : (
        "Let the academy know."
      )}
    </p>
  );
}
