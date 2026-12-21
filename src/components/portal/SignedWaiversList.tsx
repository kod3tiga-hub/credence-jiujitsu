import { useSignedWaivers, useWaiverPdfDownload, type WaiverPerson } from "@/hooks/useSignedWaivers";
import { ymdInJakarta } from "@/lib/format";
import { dayMonthYear } from "@/lib/portalFormat";
import { PButton } from "@/components/portal/PortalUI";
import { cn } from "@/lib/utils";

/**
 * The signed copies of the waiver: a member's own on Profile → Legal and
 * about → Terms, a child's on Family. Each has a Download PDF button (built in the browser on click). Nothing
 * here says how it was signed - a signature made at the front desk reads the same as any other.
 */
export function SignedWaiversList({ members, className }: { members: (WaiverPerson & { id: string })[]; className?: string }) {
  const ids = members.map((m) => m.id);
  const q = useSignedWaivers(ids);
  const pdf = useWaiverPdfDownload();
  const personOf = (id: string) => members.find((m) => m.id === id);

  if (ids.length === 0) return null;
  return (
    <section aria-label="Signed waivers" className={cn("flex flex-col gap-1", className)}>
      <h3 className="m-0 pb-1 text-[16px] font-bold text-white">Signed waiver</h3>
      {q.isPending && <div aria-busy="true" aria-label="Loading" className="h-11 w-full animate-portal-pulse rounded-xl bg-portal-raised" />}
      {q.isError && (
        <div className="flex items-center gap-3">
          <span className="flex-1 text-[14px] text-portal-sub">We couldn't load the signed copies.</span>
          <PButton tier="secondary" onClick={() => void q.refetch()} className="min-h-11 px-4 text-[14px]">Try again</PButton>
        </div>
      )}
      {q.isSuccess && q.data.length === 0 && <p className="m-0 text-[14px] leading-[1.5] text-portal-sub">No signed waiver yet.</p>}
      {q.isSuccess && q.data.map((s) => {
        const person = personOf(s.member_id);
        if (!person) return null;
        return (
          <div key={s.id} className="flex items-center gap-3 border-t border-portal-line py-2.5">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[15px] font-semibold text-white">{members.length > 1 || person.isChild ? `${person.name} · ` : ""}Signed {dayMonthYear(ymdInJakarta(s.signed_at))}</span>
              <span className="text-[13px] text-portal-sub">Version {s.waiver_version}</span>
            </span>
            <PButton tier="secondary" disabled={!pdf.ready || pdf.busyId === s.id} aria-busy={pdf.busyId === s.id} onClick={() => void pdf.download(s, person)} className="min-h-11 whitespace-nowrap px-4 text-[14px]">
              {pdf.busyId === s.id ? "Preparing…" : "Download PDF"}
            </PButton>
          </div>
        );
      })}
    </section>
  );
}
