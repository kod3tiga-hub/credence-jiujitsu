import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";
import { mobileSectionId } from "@/lib/scrollToSection";
import { cn } from "@/lib/utils";
import { MobileArrowLink, MobileChip, MobileHeading } from "./mobileUi";
import { KICKER_CLS } from "@/lib/typeStyles";

/** `internal` = `link` is a route of this site (the sign-up with a pass chosen), not a WhatsApp link; `action` names it. */
export type MobilePricingRow = { id: string; label: string; price: string; sub: string; badge?: string; link: string; internal?: boolean; action?: string };
export type MobilePricingGroup = { title: string; rows: MobilePricingRow[] };

/**
 * Homepage Membership section below `lg`: an Adults / Kids switch and the plans the
 * admin ticked, as a compact list in the `/pricing` mobile style, with a link through.
 */
export default function PricingSectionMobile({
  heading,
  headingAccent,
  audience,
  onAudience,
  showSwitch,
  groups,
  ctaText,
  ctaUrl,
}: {
  heading: string;
  headingAccent: string;
  audience: "adult" | "kids";
  onAudience: (value: "adult" | "kids") => void;
  showSwitch: boolean;
  groups: MobilePricingGroup[];
  ctaText: string;
  ctaUrl: string;
}) {
  return (
    <section id={mobileSectionId("pricing")} className="theme-dark scroll-mt-20 bg-background px-5 py-16 text-white lg:hidden">
      <MobileHeading text={heading} accent={headingAccent} className="mb-6" />
      {showSwitch ? (
        <div className="mb-4 flex gap-2">
          <MobileChip on={audience === "adult"} onClick={() => onAudience("adult")}>
            Adults
          </MobileChip>
          <MobileChip on={audience === "kids"} onClick={() => onAudience("kids")}>
            Kids
          </MobileChip>
        </div>
      ) : null}

      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <div key={group.title}>
            <p className={`mb-2 ${KICKER_CLS} text-white/60`}>{group.title}</p>
            <div className="overflow-hidden rounded-[14px] border border-[#262626] bg-[#121212]">
              {group.rows.map((row, i) => {
                const className = "flex items-center gap-3 px-4 py-3.5 active:bg-white/[0.03]";
                const style = { borderTop: i === 0 ? "none" : "1px solid #262626" };
                const body = (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-base font-semibold">
                        {row.label}
                        {row.badge ? (
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em]",
                              row.badge === "Popular" ? "bg-accent text-background" : "border border-accent/40 text-accent",
                            )}
                          >
                            {row.badge}
                          </span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-[13px] text-[#a6a6a6]">{row.sub}</p>
                    </div>
                    <div className="text-right">
                      <p className="whitespace-nowrap text-base font-black tabular-nums">{row.price}</p>
                      {row.action ? <p className="mt-0.5 text-[12px] font-bold uppercase tracking-[0.08em] text-accent">{row.action}</p> : null}
                    </div>
                    <ArrowRight className="h-4 w-4 shrink-0 text-accent" />
                  </>
                );
                return row.internal ? (
                  <Link key={row.id} to={row.link} className={className} style={style}>
                    {body}
                  </Link>
                ) : (
                  <a key={row.id} href={row.link} target="_blank" rel="noopener noreferrer" className={className} style={style}>
                    {body}
                  </a>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <MobileArrowLink to={ctaUrl} className="mt-3 text-accent">
        {ctaText}
      </MobileArrowLink>
    </section>
  );
}
