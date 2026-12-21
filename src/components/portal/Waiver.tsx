import { cn } from "@/lib/utils";

/**
 * The Membership Terms + Waiver & Release of Liability, signed. The signature itself is
 * `WaiverSignForm` (the sign-up's signature block); this file keeps Home's banner for someone whose
 * waiver is not signed at the current version. It opens `/user/complete/waiver`. Ticking a box
 * alone does not satisfy the check-in gate; a signature is required.
 */

/** An older path kept for existing links; the route sends people to the signature. */
export const WAIVER_PATH = "/user/waiver";

/** Home: "Sign the waiver" - until the person (or the child shown) has signed the current version. */
export function WaiverBanner({ desktop, whose = null, onOpen }: { desktop: boolean; /** A child's first name when a guardian is viewing them. */ whose?: string | null; onOpen: () => void }) {
  return (
    <div className={cn("flex items-center gap-3 rounded-xl border border-[rgba(251,191,36,.3)] bg-[rgba(251,191,36,.08)]", desktop ? "px-4 py-3" : "px-3.5 py-3")}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fbbf24" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-none" aria-hidden><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M9 15l2 2 4-4" /></svg>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[16px] font-bold text-white">{whose ? `${whose}’s waiver isn’t signed` : "Waiver not signed"}</span>
        <span className="text-[14px] text-portal-sub">Sign it to check in to class. Ask the front desk if you need help.</span>
      </span>
      <button type="button" onClick={onOpen} className="min-h-11 flex-none whitespace-nowrap border-0 bg-transparent px-1 text-[16px] font-bold text-[#fbbf24]">Sign</button>
    </div>
  );
}
