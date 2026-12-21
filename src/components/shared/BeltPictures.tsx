import { cn } from "@/lib/utils";
import { beltLook } from "@/components/portal/portalTheme";

/**
 * The app's small belt pictures, drawn from `beltLook()` (the one belt colour definition). Shared
 * by the sign-up, the other belt pickers (Add Child, Finish Your Profile, the admin's child form)
 * and the belt guide.
 */

/** A belt bar without stripes (stripes are confirmed by the coaches). `muted` = not earned yet. */
export function MiniBelt({ belt, muted, className, label }: { belt: string; muted?: boolean; className?: string; label: string }) {
  const l = beltLook(belt);
  return (
    <span
      role="img"
      aria-label={label}
      className={cn("relative block h-4 w-24 flex-none overflow-hidden rounded-[3px] transition-[background-color] duration-220", muted && "opacity-45", className)}
      style={{ background: l.background, border: `1px solid ${l.edge}` }}
    >
      <span className="absolute bottom-0 top-0 right-3 w-6" style={{ background: l.tab }} />
    </span>
  );
}

export function BeltSwatch({ belt }: { belt: string }) {
  const l = beltLook(belt);
  return <span aria-hidden className="h-5 w-10 flex-none rounded-[3px]" style={{ background: l.background, border: `1px solid ${l.edge}` }} />;
}
