import { BellOff, BellRing } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { pushStatusText, usePushNotifications } from "@/hooks/usePushNotifications";

/**
 * Push notifications for a staff account on this device (OneSignal) - the admin twin of the
 * portal's PushDeviceSetting. Admin alerts (new member, payment proof, order…) then arrive on this
 * browser even when the panel is closed. Hidden while push is not configured.
 */
export function AdminPushButton() {
  const push = usePushNotifications();
  if (!push.status || push.status === "unconfigured") return null;
  const on = push.status === "on";
  const canToggle = push.status === "on" || push.status === "off";
  const Icon = on ? BellRing : BellOff;

  return (
    <Tooltip delayDuration={0}>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-help="admin-notifications-push"
          onClick={() => canToggle && push.setOn(!on)}
          disabled={!canToggle || push.busy}
          aria-pressed={on}
          className={cn(
            "rounded-xl bg-card border px-4 py-2 text-sm font-semibold transition-colors flex items-center gap-2 disabled:opacity-50 disabled:pointer-events-none",
            on
              ? "border-accent/60 text-accent hover:border-accent"
              : "border-border text-foreground hover:bg-white hover:text-black hover:border-white",
          )}
        >
          <Icon className="w-4 h-4" />
          {on ? "Push On" : "Enable Push"}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom" className="max-w-[260px]">{pushStatusText(push.status)}</TooltipContent>
    </Tooltip>
  );
}
