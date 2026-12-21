import HeroPhoto from "@/components/shared/HeroPhoto";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { useStaticHandover } from "@/lib/prerenderBoot";
import { PUBLIC_TYPE } from "@/lib/typeStyles";

interface PageHeroProps {
  heading_1: string;
  heading_2: string;
  subtitle?: string;
  backgroundUrl?: string;
  cmsSection?: string;
  /** Inside `MobileSwitch`'s desktop branch: a phone skips the photo (see `HeroPhoto`). */
  desktopOnly?: boolean;
}

export default function PageHero({
  heading_1,
  heading_2,
  subtitle,
  backgroundUrl,
  cmsSection,
  desktopOnly = false,
}: PageHeroProps) {
  // The fade already played on the prerendered copy this render replaces (prerenderBoot.ts).
  const skipEntrance = useStaticHandover();
  const bgSrc = String(backgroundUrl || "").trim();

  return (
    <section
      data-cms-section={cmsSection}
      className={`relative ${FRAME_CLS.pageHero} flex items-center justify-center overflow-hidden`}
    >
      {/* Black base: without a photo the bg-black/60 scrim would sit on the white canvas of a
          theme-light page and read as grey. With a photo the image covers it. */}
      <div className="absolute inset-0 bg-black">
        {bgSrc && (
          <HeroPhoto url={bgSrc} desktopOnly={desktopOnly} className="w-full h-full object-cover bw-technical" />
        )}
        <div className="absolute inset-0 bg-black/60" />
      </div>
      <div className={skipEntrance ? "container-custom relative z-10 text-center" : "container-custom relative z-10 text-center animate-in fade-in slide-in-from-bottom-4 duration-700"}>
        <h1 className={`text-5xl md:text-6xl ${PUBLIC_TYPE.pageTitle} font-black tracking-wider mb-4 text-white`}>
          <span data-cms-section={cmsSection} data-cms-field="heading_1" className="text-white/80">
            {heading_1}
          </span>{" "}
          <span data-cms-section={cmsSection} data-cms-field="heading_2" className="text-accent">
            {heading_2}
          </span>
        </h1>
        {subtitle && (
          <p
            data-cms-section={cmsSection}
            data-cms-field="subtitle"
            className={`text-xl ${PUBLIC_TYPE.pageSubtitle} text-white/80 max-w-3xl mx-auto`}
          >
            {subtitle}
          </p>
        )}
      </div>
    </section>
  );
}
