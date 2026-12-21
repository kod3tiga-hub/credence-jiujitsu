import { mobileSectionId } from "@/lib/scrollToSection";
import { WORK_WITH_US_PATH } from "@/lib/homepageSectionFallbacks";
import { MobileAngleButton, MobileHeading, MobileKicker } from "./mobileUi";

/**
 * Mobile Work With Us teaser (below `lg`): label, heading, the supporting line, the numbers
 * in a 2-column grid, the photo and the button to the full page. Dark, like every mobile
 * guest section.
 */
export default function WorkWithUsMobile({
  badgeText,
  heading,
  headingAccent,
  subtitle,
  stats,
  image,
  buttonText,
}: {
  badgeText: string;
  heading: string;
  headingAccent: string;
  subtitle: string;
  stats: { value: string; label: string; index: number }[];
  image: string;
  buttonText: string;
}) {
  return (
    <section id={mobileSectionId("work-with-us")} className="scroll-mt-20 border-t border-[#262626] bg-background px-5 pb-16 pt-14 text-white lg:hidden">
      <MobileKicker>{badgeText}</MobileKicker>
      <MobileHeading text={heading} accent={headingAccent} stacked className="mt-4" />
      {subtitle ? <p className="mt-3.5 text-base leading-[1.65] text-white/70">{subtitle}</p> : null}

      {stats.length > 0 ? (
        <dl className="mt-7 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#262626] bg-[#262626]">
          {stats.map((stat) => (
            <div key={stat.index} className="bg-background px-4 py-4">
              <dt className="sr-only">{stat.label}</dt>
              <dd className="font-display text-[30px] font-black leading-none tabular-nums">{stat.value}</dd>
              <dd className="mt-1.5 text-[11px] uppercase tracking-[0.14em] text-white/55">{stat.label}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {/* Secondary frame on purpose: 4:3 on phones; the desktop main frame is FRAME_CLS.homeWorkWithUs. */}
      <div className="relative mt-7 aspect-[4/3] overflow-hidden rounded-xl bg-black/30">
        <img src={image} alt="Training at Credence Jiu Jitsu" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover [filter:grayscale(.35)_contrast(1.05)]" />
      </div>

      <MobileAngleButton to={WORK_WITH_US_PATH} className="mt-7">
        {buttonText}
      </MobileAngleButton>
    </section>
  );
}
