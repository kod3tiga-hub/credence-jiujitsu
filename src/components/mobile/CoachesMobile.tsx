import { Link } from "react-router-dom";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { ArrowRight } from "lucide-react";
import { beltDisplayLabel } from "@/lib/beltUtils";
import { getCoachPathSegment } from "@/lib/coachPath";
import { mobileSectionId } from "@/lib/scrollToSection";
import { MobileHeading } from "./mobileUi";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

type MobileCoach = Parameters<typeof getCoachPathSegment>[0] & {
  id: string;
  name?: string | null;
  profile_image?: string | null;
  photo_url?: string | null;
  belt_rank?: string | null;
};

/**
 * Mobile Coaches band (below `lg`): a swipe carousel of large portrait cards, the same size and
 * shape as the Classes carousel, with the name and belt on the photo.
 */
export default function CoachesMobile({
  coaches,
  heading,
  headingAccent,
  beltColor,
}: {
  coaches: MobileCoach[];
  heading: string;
  headingAccent: string;
  beltColor: (belt: string | null | undefined) => string;
}) {
  if (coaches.length === 0) return null;

  return (
    <section
      id={mobileSectionId("coaches")}
      className="homepage-light-section scroll-mt-20 bg-white py-16 text-[#0b0b0b] lg:hidden"
    >
      <div className="mb-6 px-5">
        <MobileHeading text={heading} accent={headingAccent} accentClassName="text-accent-ink" />
      </div>
      <div className="scrollbar-hide flex snap-x snap-mandatory scroll-pl-5 gap-3 overflow-x-auto px-5 pb-1">
        {coaches.map((coach) => {
          const name = coach.full_name || coach.name || "Coach";
          const initials = name
            .split(" ")
            .map((w: string) => w[0])
            .join("")
            .slice(0, 2);
          const photo = coach.profile_image || coach.photo_url || "";
          return (
            <Link
              key={coach.id}
              to={`/coaches/${getCoachPathSegment(coach)}`}
              className={`relative flex ${FRAME_CLS.coachPhoto} w-[236px] shrink-0 snap-start items-center justify-center overflow-hidden rounded-[14px] bg-black transition-transform duration-100 active:scale-[0.97]`}
            >
              {photo ? (
                <img
                  {...responsiveImage(photo, { widths: IMAGE_WIDTHS.card, sizes: "236px" })}
                  onError={(e) => showOriginalImage(e.currentTarget, photo)}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 h-full w-full object-cover"
                />
              ) : (
                <span className="font-display text-[72px] font-black text-accent/25">{initials}</span>
              )}
              <div
                className="absolute inset-0"
                style={{ background: "linear-gradient(180deg,rgba(0,0,0,0) 45%,rgba(0,0,0,.85) 100%)" }}
                aria-hidden="true"
              />
              <div className="absolute bottom-3.5 left-3.5 right-3.5 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="card-white-text font-display text-[26px] font-semibold leading-[1.05] text-white [overflow-wrap:anywhere]">
                    {name}
                  </h3>
                  {coach.belt_rank ? (
                    <span className="card-soft-white mt-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/75">
                      <span
                        className="h-[3px] w-[22px] shrink-0 rounded-full"
                        style={{ backgroundColor: beltColor(coach.belt_rank) }}
                        aria-hidden="true"
                      />
                      {beltDisplayLabel(coach.belt_rank)}
                    </span>
                  ) : null}
                </div>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-background">
                  <ArrowRight className="h-4 w-4" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
