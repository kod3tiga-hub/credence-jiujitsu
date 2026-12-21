import { Link } from "react-router-dom";
import { CalendarDays, MapPin, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { getOptimizedImageUrl } from "@/lib/imageDelivery";
import { mobileSectionId } from "@/lib/scrollToSection";
import { NEWS_ARCHIVE_PATH } from "@/lib/homepageSectionFallbacks";
import { newsCardTagCls, type ComingUpCard } from "@/lib/newsPublic";
import credenceOverlayLogo from "@/assets/credence-logo-white.png";
import { MobileArrowLink, MobileHeading, MobileKicker } from "./mobileUi";

/**
 * Homepage *Coming up* below `lg`: the label and stacked heading, then the
 * cards as a swipe row (one card fills the width), and a link to `/news`. Dark, like every mobile
 * guest section; the cards are the ones `ComingUp.tsx` derived.
 */
export default function ComingUpMobile({
  badgeText,
  heading,
  headingAccent,
  cards,
  buttonText,
  onOpenSpecial,
}: {
  badgeText: string;
  heading: string;
  headingAccent: string;
  cards: ComingUpCard[];
  buttonText: string;
  onOpenSpecial: () => void;
}) {
  const single = cards.length === 1;
  return (
    <section id={mobileSectionId("coming-up")} className="scroll-mt-20 border-t border-[#262626] bg-background py-16 text-white lg:hidden">
      <div className="px-5">
        <MobileKicker>{badgeText}</MobileKicker>
        <MobileHeading text={heading} accent={headingAccent} stacked className="mb-6 mt-4" />
      </div>

      <div className={cn("flex gap-3 px-5", !single && "scrollbar-hide snap-x snap-mandatory scroll-pl-5 overflow-x-auto pb-1")}>
        {cards.map((card) => {
          const inner = (
            <>
              <div className={cn("relative overflow-hidden bg-black", FRAME_CLS.poster)}>
                {card.imageUrl ? (
                  <img
                    src={getOptimizedImageUrl(card.imageUrl, { width: 600, quality: 80, format: "webp" })}
                    alt={card.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-[#161616] via-background to-black">
                    <img src={credenceOverlayLogo} alt="" aria-hidden="true" className="h-14 w-auto opacity-30" />
                  </div>
                )}
              </div>
              <div className="flex flex-1 flex-col gap-2.5 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.1em]", newsCardTagCls(card.kind))}>
                    {card.kindLabel}
                  </span>
                  {card.dateLabel ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/60">
                      <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                      {card.dateLabel}
                    </span>
                  ) : null}
                </div>
                <h3 className="font-display text-[19px] font-black uppercase leading-tight line-clamp-3">{card.title}</h3>
                {card.timeLabel || card.place ? (
                  <p className="flex items-start gap-1.5 text-[13px] leading-snug text-white/65">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{[card.timeLabel, card.place].filter(Boolean).join(" · ")}</span>
                  </p>
                ) : null}
                {card.meta ? (
                  <p className="mt-auto flex items-center gap-1.5 pt-1 text-[13px] font-semibold text-accent">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    {card.meta}
                  </p>
                ) : null}
              </div>
            </>
          );
          const frame = cn(
            "flex shrink-0 flex-col overflow-hidden rounded-[14px] border border-[#262626] bg-[#121212] text-left transition-opacity active:opacity-80",
            single ? "w-full" : "w-[280px] snap-start",
          );
          return card.href ? (
            <Link key={card.key} to={card.href} className={frame}>
              {inner}
            </Link>
          ) : (
            <button key={card.key} type="button" onClick={onOpenSpecial} className={frame}>
              {inner}
            </button>
          );
        })}
      </div>

      <div className="mt-6 px-5">
        <MobileArrowLink to={NEWS_ARCHIVE_PATH} className="text-accent">
          {buttonText}
        </MobileArrowLink>
      </div>
    </section>
  );
}
