import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import LocationMobile from "../LocationMobile";
import { MobileHeading, MobilePhotoHero, MobileTick } from "../mobileUi";
import { KICKER_CLS } from "@/lib/typeStyles";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

/**
 * The About-family pages below `lg` - About, Core Values, Member Policy, Locations. They
 * share the photo hero and take only content the desktop page already derives from the
 * CMS; the sticky trial bar replaces their closing CTA bands.
 */

type Hero = { image: string; heading?: string; accent?: string; subtitle?: string };

/** "The principles we train by" → "The principles" + accent "we train by"; three words or fewer accent the last one. */
function splitHeading(title: string): [string, string] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return [title, ""];
  const accentCount = words.length <= 3 ? 1 : 3;
  return [words.slice(0, -accentCount).join(" "), words.slice(-accentCount).join(" ")];
}


// About

export function AboutMobile({
  hero,
  showcase,
  story,
  stats,
  mission,
  vision,
  missionLabel = "Mission",
  visionLabel = "Vision",
}: {
  hero: Hero;
  showcase: { image: string; titleLine1: string; titleLine2: string; description: string; tags: string[] };
  story: { pullQuote: string; paragraph: string };
  stats: { number: string; label: string }[];
  mission: string;
  vision: string;
  /** Admin → Pages → About → Mission & Vision (the same labels as desktop). */
  missionLabel?: string;
  visionLabel?: string;
}) {
  const shownStats = stats.slice(0, 3);
  const rows = [
    [missionLabel, mission],
    [visionLabel, vision],
  ].filter(([, text]) => text);

  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePhotoHero image={hero.image} heading={hero.heading} accent={hero.accent} subtitle={hero.subtitle} />

      <section className="bg-background pt-1">
        {showcase.image ? (
          <div className="relative mx-4 aspect-[4/3] overflow-hidden rounded-2xl">
            <img
              {...responsiveImage(showcase.image, { widths: IMAGE_WIDTHS.half, sizes: "100vw" })}
              onError={(e) => showOriginalImage(e.currentTarget, showcase.image)}
              alt=""
              // Lazy also keeps a desktop (where this copy is hidden) from fetching it.
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover [filter:grayscale(.35)_contrast(1.05)]"
            />
          </div>
        ) : null}
        <div className="px-5 pb-9 pt-7">
          <h2 className="font-display text-[44px] font-black uppercase leading-[0.86] tracking-[-0.02em]">
            {showcase.titleLine1}
            {showcase.titleLine1 && showcase.titleLine2 ? <br /> : null}
            <span className="text-accent">{showcase.titleLine2}</span>
          </h2>
          {showcase.description ? <p className="mt-4 text-base leading-[1.65] text-white/[0.72]">{showcase.description}</p> : null}
          {showcase.tags.length > 0 ? (
            <div className="mt-4 flex flex-wrap gap-1.5">
              {showcase.tags.map((tag) => (
                <span key={tag} className="rounded-full border border-white/[0.14] px-3 py-1.5 text-[11px] uppercase tracking-[0.06em] text-white/75">
                  {tag}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      {story.pullQuote || story.paragraph ? (
        <section className="px-5 py-10" style={{ backgroundColor: "hsl(var(--dark-band))" }}>
          {story.pullQuote ? (
            <blockquote className="mt-2.5 text-[32px] font-bold leading-[1.3] [text-wrap:pretty]">{story.pullQuote}</blockquote>
          ) : null}
          {story.paragraph ? <p className="mt-[22px] text-base leading-[1.7] text-white/70">{story.paragraph}</p> : null}
        </section>
      ) : null}

      {shownStats.length > 0 ? (
        <section className="grid border-y border-[#262626] bg-background" style={{ gridTemplateColumns: `repeat(${shownStats.length}, minmax(0, 1fr))` }}>
          {shownStats.map((stat, i) => (
            <div key={`${stat.label}-${i}`} className="px-1 py-5 text-center" style={{ borderLeft: i === 0 ? "none" : "1px solid #262626" }}>
              <p className="font-display text-[32px] font-black leading-none text-accent">{stat.number}</p>
              <p className="mt-1.5 text-[11px] uppercase tracking-[0.1em] text-white/60">{stat.label}</p>
            </div>
          ))}
        </section>
      ) : null}

      {rows.length > 0 ? (
        <section className="bg-background px-5 pb-10 pt-7">
          {rows.map(([label, text], i) => (
            <div key={label} className="py-[18px]" style={{ borderTop: i === 0 ? "none" : "1px solid #262626" }}>
              <p className={`mb-2 ${KICKER_CLS} text-accent`}>{label}</p>
              <p className="text-base leading-[1.6] text-white/85">{text}</p>
            </div>
          ))}
        </section>
      ) : null}

      <section className="bg-background px-5 pb-10">
        <Link
          to="/core-values"
          className="flex min-h-[56px] items-center justify-between rounded-[14px] border border-[#262626] bg-[#121212] px-4 text-base font-bold text-white transition-transform active:scale-[0.97]"
        >
          Our core values
          <ArrowRight className="h-4 w-4 text-accent" />
        </Link>
      </section>
    </div>
  );
}

// Core Values

export function CoreValuesMobile({
  hero,
  intro,
  values,
  creed,
}: {
  hero: Hero;
  intro: { title: string; description: string };
  values: { title?: string; description?: string }[];
  creed: { quote: string; author: string };
}) {
  const [title, accent] = splitHeading(intro.title || "");
  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePhotoHero image={hero.image} heading={hero.heading} accent={hero.accent} subtitle={hero.subtitle} />
      <section className="bg-background px-5 pb-9 pt-2">
        <MobileHeading text={title} accent={accent} />
        {intro.description ? <p className="mt-3.5 text-base leading-[1.65] text-white/70">{intro.description}</p> : null}
        <div className="mt-6 border-t border-[#262626]">
          {values.map((value, i) => (
            <div key={`${value.title}-${i}`} className="border-b border-[#262626] py-[18px]">
              <p className="text-base font-black uppercase">{value.title}</p>
              {value.description ? <p className="mt-1.5 text-[13px] leading-[1.55] text-white/65">{value.description}</p> : null}
            </div>
          ))}
        </div>
      </section>
      {creed.quote ? (
        <section className="border-y border-[#262626] bg-[#121212] px-6 py-11 text-center">
          <blockquote className="font-display text-[32px] font-black uppercase leading-[1.2] [text-wrap:pretty]">{creed.quote}</blockquote>
          {creed.author ? <p className="mt-4 text-[11px] uppercase tracking-[0.16em] text-white/45">{creed.author}</p> : null}
        </section>
      ) : null}
    </div>
  );
}

// Member Policy

export function MemberPolicyMobile({
  hero,
  intro,
  policies,
  agreement,
}: {
  hero: Hero;
  intro: { title: string; description: string };
  policies: { title?: string; intro?: string; bullets?: string[] }[];
  agreement: { kicker: string; title: string; description: string };
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [title, accent] = splitHeading(intro.title || "");

  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePhotoHero image={hero.image} heading={hero.heading} accent={hero.accent} subtitle={hero.subtitle} />
      <section className="bg-background px-5 pb-9 pt-2">
        <MobileHeading text={title} accent={accent} />
        {intro.description ? <p className="mb-[22px] mt-3.5 text-base leading-[1.65] text-white/70">{intro.description}</p> : null}

        <div className="border-t border-[#262626]">
          {policies.map((policy, i) => {
            const isOpen = open === i;
            const num = String(i + 1).padStart(2, "0");
            return (
              <div key={`${policy.title}-${i}`} className="border-b border-[#262626]">
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : i)}
                  aria-expanded={isOpen}
                  className="flex min-h-[64px] w-full items-center gap-3.5 py-3.5 text-left text-white transition-transform active:scale-[0.985]"
                >
                  <span className="min-w-6 text-[13px] font-black text-accent">{num}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-base font-bold">{policy.title}</span>
                    {policy.intro ? <span className="mt-[3px] block text-[13px] text-white/50">{policy.intro}</span> : null}
                  </span>
                  <span
                    className={cn(
                      "flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border transition-colors duration-300",
                      isOpen ? "border-accent bg-accent text-background" : "border-accent/40 text-accent",
                    )}
                  >
                    <Plus className={cn("h-[15px] w-[15px] transition-transform duration-300", isOpen && "rotate-45")} />
                  </span>
                </button>
                <div
                  className="grid transition-[grid-template-rows] duration-360 ease-sheet"
                  style={{ gridTemplateRows: isOpen ? "1fr" : "0fr" }}
                >
                  <div className="overflow-hidden">
                    <div
                      className={cn(
                        "flex flex-col gap-2.5 pb-[18px] pl-[38px] transition-[opacity,transform] delay-50 duration-300",
                        isOpen ? "translate-y-0 opacity-100" : "translate-y-1.5 opacity-0",
                      )}
                    >
                      {(policy.bullets || []).map((bullet, b) => (
                        <MobileTick key={b}>{bullet}</MobileTick>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {agreement.title ? (
          <div className="mt-7 rounded-[14px] border border-accent/30 bg-accent/10 p-[18px]">
            {agreement.kicker ? <p className={`mb-2 ${KICKER_CLS} text-accent`}>{agreement.kicker}</p> : null}
            <p className="text-base font-bold leading-[1.3]">{agreement.title}</p>
            {agreement.description ? <p className="mt-2.5 text-[13px] leading-[1.6] text-white/70">{agreement.description}</p> : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}

// Locations

export function LocationsPageMobile({
  hero,
  map,
  facilities,
  parking,
  labels = { parking: "Parking", accessibility: "Accessibility", directions: "Get Directions" },
}: {
  hero: Hero;
  map: {
    mapEmbedSrc: string;
    fullAddress: string;
    mapsLink: string;
    hasHours: boolean;
    isOpen: boolean;
    todayHours: string;
  };
  facilities: { heading_1?: string; heading_2?: string; subtitle?: string; items: { title?: string; description?: string }[] };
  /** Admin → Pages → Locations (Parking & Accessibility, Academy Details). */
  labels?: { parking: string; accessibility: string; directions: string };
  parking: { heading_1?: string; heading_2?: string; parking: string[]; accessibility: string[] };
}) {
  const groups = [
    [labels.parking, parking.parking],
    [labels.accessibility, parking.accessibility],
  ].filter(([, items]) => (items as string[]).length > 0) as [string, string[]][];

  return (
    <div className="theme-dark bg-background text-white lg:hidden">
      <MobilePhotoHero image={hero.image} heading={hero.heading} accent={hero.accent} subtitle={hero.subtitle} />
      <LocationMobile variant="page" directionsLabel={labels.directions} {...map} />

      {facilities.items.length > 0 ? (
        <section className="px-5 py-10" style={{ backgroundColor: "hsl(var(--dark-band))" }}>
          <MobileHeading text={facilities.heading_1} accent={facilities.heading_2} />
          {facilities.subtitle ? <p className="mb-[18px] mt-2.5 text-[13px] text-[#a6a6a6]">{facilities.subtitle}</p> : <div className="h-[18px]" />}
          <div className="grid grid-cols-2 gap-2">
            {facilities.items.map((item, i) => (
              <div key={`${item.title}-${i}`} className="rounded-[14px] border border-[#262626] bg-[#121212] p-3.5">
                <p className="text-base font-bold">{item.title}</p>
                {item.description ? <p className="mt-[5px] text-[13px] leading-normal text-[#a6a6a6]">{item.description}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {groups.length > 0 ? (
        <section className="bg-background px-5 py-10">
          <MobileHeading text={parking.heading_1} accent={parking.heading_2} />
          {groups.map(([label, items]) => (
            <div key={label} className="mt-5">
              <p className={`mb-2.5 ${KICKER_CLS} text-white/55`}>{label}</p>
              <div className="flex flex-col gap-2.5">
                {items.map((item, i) => (
                  <MobileTick key={i}>{item}</MobileTick>
                ))}
              </div>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}
