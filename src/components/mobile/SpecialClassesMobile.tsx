import { Link } from "react-router-dom";
import { ArrowRight, Calendar, Clock, User } from "lucide-react";
import { mobileSectionId } from "@/lib/scrollToSection";
import { cn } from "@/lib/utils";
import { SPECIAL_CLASS_TAG_CLS } from "@/lib/specialClasses";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { ANGLE_CLIP } from "./mobileUi";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

export type MobileSpecialCard = {
  id: string;
  label: string;
  title: string;
  coach: string;
  dateLabel: string;
  dateMeta: string;
  timeLabel: string;
  priceLabel: string;
  priceNote: string;
  description: string;
  posterUrl: string;
  happeningLabel: string;
};

const SPECIAL_COLOR = "#f97316";

/**
 * Homepage Special Classes below `lg`: the stacked heading, then one card per upcoming
 * special class - a single card fills the width, several become a swipe row. Orange is
 * the special-class colour the schedule uses too.
 */
export default function SpecialClassesMobile({
  sectionId,
  lines,
  cards,
  buttonText,
  buttonUrl,
}: {
  sectionId: string;
  lines: string[];
  cards: MobileSpecialCard[];
  buttonText: string;
  buttonUrl: string;
}) {
  const single = cards.length === 1;
  return (
    <section id={mobileSectionId(sectionId)} className="scroll-mt-20 border-y border-[#1f1f1f] bg-background py-16 text-white lg:hidden">
      <h2 className="mb-6 px-5 font-display text-[32px] font-black uppercase leading-[0.9] tracking-[-0.01em]">
        {lines.map((line, i) =>
          line ? (
            <span key={i} className={cn("block", i === 1 && "text-accent")}>
              {line}
            </span>
          ) : null,
        )}
      </h2>

      <div className={cn("flex gap-3 px-5", !single && "scrollbar-hide snap-x snap-mandatory scroll-pl-5 overflow-x-auto pb-1")}>
        {cards.map((card) => (
          <article
            key={card.id}
            className={cn(
              "flex shrink-0 flex-col overflow-hidden rounded-[14px] border border-[#262626] bg-[#121212]",
              single ? "w-full" : "w-[300px] snap-start",
            )}
          >
            {card.posterUrl ? (
              <div className={cn("relative overflow-hidden bg-black", FRAME_CLS.poster)}>
                <img
                  {...responsiveImage(card.posterUrl, { widths: IMAGE_WIDTHS.card, sizes: single ? "100vw" : "300px" })}
                  onError={(e) => showOriginalImage(e.currentTarget, card.posterUrl)}
                  alt={card.title}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
              </div>
            ) : null}
            <span className="h-[3px]" style={{ backgroundColor: SPECIAL_COLOR }} aria-hidden="true" />
            <div className="flex flex-1 flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className="rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.1em]"
                  style={{ backgroundColor: `${SPECIAL_COLOR}26`, color: "#fdba74" }}
                >
                  {card.happeningLabel}
                </span>
                <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]", SPECIAL_CLASS_TAG_CLS)}>{card.label}</span>
              </div>
              <h3 className="font-display text-[28px] font-bold leading-[1.05]">{card.title}</h3>
              <div className="flex flex-col gap-1.5 text-[13px] text-white/75">
                <span className="flex items-center gap-2">
                  <Calendar className="h-3.5 w-3.5 text-accent" />
                  {card.dateMeta}, {card.dateLabel}
                </span>
                <span className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-accent" />
                  {card.timeLabel}
                </span>
                {card.coach ? (
                  <span className="flex items-center gap-2">
                    <User className="h-3.5 w-3.5 text-accent" />
                    {card.coach}
                  </span>
                ) : null}
              </div>
              {card.description ? <p className="line-clamp-3 text-[13px] leading-[1.55] text-white/65">{card.description}</p> : null}
              {card.priceLabel ? (
                <p className="text-base font-bold">
                  {card.priceLabel}
                  {card.priceNote ? <span className="ml-2 text-[13px] font-medium text-white/55">{card.priceNote}</span> : null}
                </p>
              ) : null}
              {buttonText ? (
                <Link
                  to={buttonUrl}
                  className={cn(
                    "mt-auto flex h-[48px] items-center justify-center gap-2 bg-accent text-[13px] font-bold uppercase tracking-[0.12em] text-background transition-transform active:scale-[0.97]",
                    ANGLE_CLIP,
                  )}
                >
                  {buttonText}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : null}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
