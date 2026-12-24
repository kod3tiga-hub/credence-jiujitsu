import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { STATUS_TONE_CLASS } from "@/lib/statusTone";

/**
 * The app's toasts: a `rounded-xl bg-card` panel with a tinted icon tile, the same surface as the
 * admin and portal cards. Wraps the shadcn primitives instead of editing `src/components/ui/`;
 * each merges `className` through `cn()`, so these classes replace the stock look.
 *
 * The icon follows meaning, not just the variant:
 *   - `variant: "destructive"` → red alert (errors)
 *   - `tone: "info"`           → neutral info (guidance, a no-op, a hint)
 *   - otherwise                → sage check (the action succeeded)
 */
/** The member + coach portal (/dashboard, /user/*) - its toasts follow the portal design. */
const isPortalRoute = () =>
  typeof window !== "undefined" && /^\/(dashboard|user)(\/|$)/.test(window.location.pathname);

/**
 * The portal's toast: one line of text on a `#1f1f1f` bar, an optional Undo, bottom-right on
 * desktop and above the tab bar on a phone. Swipe to dismiss comes from Radix.
 */
function PortalToaster() {
  const { toasts } = useToast();
  return (
    <ToastProvider duration={5000}>
      {toasts.map(({ id, title, description, action, variant, tone: _tone, className, ...props }) => (
        <Toast
          key={id}
          variant={variant}
          className={cn(
            "portal items-center justify-start gap-3 space-x-0 rounded-xl border bg-[#1f1f1f] px-4 py-3 pr-4 font-sans text-[14px] leading-[1.5] text-white shadow-[0_16px_40px_rgba(0,0,0,.5)] lg:text-[15px]",
            variant === "destructive" ? "border-[rgba(248,113,113,.5)]" : "border-[#333333]",
            className,
          )}
          {...props}
        >
          <span className="min-w-0 flex-1">{description ?? title}</span>
          {action}
        </Toast>
      ))}
      <ToastViewport className="portal-toast-viewport bottom-[110px] left-4 right-4 top-auto w-auto gap-2 p-0 sm:bottom-[110px] sm:right-4 sm:flex-col md:max-w-none lg:bottom-8 lg:left-auto lg:right-8 lg:w-[min(420px,calc(100%-64px))]" />
    </ToastProvider>
  );
}

export function AppToaster() {
  const { toasts } = useToast();

  if (isPortalRoute()) return <PortalToaster />;

  return (
    <ToastProvider>
      {toasts.map(({ id, title, description, action, variant, tone, className, ...props }) => {
        const destructive = variant === "destructive";
        const info = !destructive && tone === "info";
        const Icon = destructive ? AlertCircle : info ? Info : CheckCircle2;

        return (
          <Toast
            key={id}
            variant={variant}
            className={cn(
              "items-start justify-start gap-3 space-x-0 rounded-xl border bg-card p-3 pr-10 text-foreground shadow-2xl shadow-black/40",
              destructive ? "border-destructive/50" : "border-border",
              className,
            )}
            {...props}
          >
            <span
              aria-hidden
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                destructive
                  ? STATUS_TONE_CLASS.error
                  : info
                    ? "bg-muted text-foreground/70"
                    : "bg-accent/15 text-accent",
              )}
            >
              <Icon className="h-4 w-4" />
            </span>

            <div className="grid min-w-0 flex-1 gap-0.5 self-center">
              {title && (
                <ToastTitle className="text-sm font-semibold leading-snug text-foreground">{title}</ToastTitle>
              )}
              {description && (
                <ToastDescription className="text-xs leading-relaxed text-foreground/70 opacity-100">
                  {description}
                </ToastDescription>
              )}
            </div>

            {action}

            {/* Always visible: the stock close only appeared on hover, so a phone never saw it. */}
            <ToastClose
              className={cn(
                "right-2 top-2 rounded-lg p-1.5 text-muted-foreground opacity-100 transition-colors",
                "hover:bg-muted/50 hover:text-foreground focus:ring-0 focus-visible:bg-muted/50",
                "group-[.destructive]:text-muted-foreground group-[.destructive]:hover:text-foreground",
                "group-[.destructive]:focus:ring-0 group-[.destructive]:focus:ring-offset-0",
              )}
            />
          </Toast>
        );
      })}
      <ToastViewport />
    </ToastProvider>
  );
}
