import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { useNavigate } from "react-router-dom";
import { useHomepageSection } from "@/hooks/useContent";
import { cn } from "@/lib/utils";
import SectionEyebrow from "@/components/shared/SectionEyebrow";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { MaskedWords, RevealText } from "@/components/shared/WelcomeTitle";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import WorkWithUsMobile from "@/components/mobile/WorkWithUsMobile";
import { getOptimizedImageUrl } from "@/lib/imageDelivery";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { WORK_WITH_US_PATH, WORK_WITH_US_SECTION_FALLBACKS, workWithUsStats } from "@/lib/homepageSectionFallbacks";
import authHero1280Webp from "@/assets/auth/auth-training-1280.webp";
import { PUBLIC_TYPE } from "@/lib/typeStyles";

/**
 * Work With Us teaser: the last homepage section before the
 * footer. A label, a one-sentence headline, one supporting line, up to four numbers, one
 * photo and one button to `/work-with-us` - no form, no packages.
 */
const BUTTON_CLIP = "[clip-path:polygon(0_0,calc(100%-15px)_0,100%_15px,100%_100%,15px_100%,0_calc(100%-15px))]";

export default function WorkWithUs() {
  const navigate = useNavigate();
  const isCmsPreview = useIsCmsPreview();
  const { data, isLoading } = useHomepageSection("work_with_us");

  if (isLoading) {
    return <section className="min-h-[320px] bg-background animate-pulse" aria-hidden="true" />;
  }

  if (!data) return null;
  if (data.is_enabled === false && !isCmsPreview) return null;

  const c = data;
  const text = (key: keyof typeof WORK_WITH_US_SECTION_FALLBACKS) =>
    String(c[key] || "").trim() || WORK_WITH_US_SECTION_FALLBACKS[key];
  const heading = text("heading");
  const headingAccent = text("heading_accent");
  const headingWordCount = heading.split(/\s+/).filter(Boolean).length;
  const stats = workWithUsStats(c.stats);
  const imageUrl = String(c.image_url || "").trim();
  const image = imageUrl ? getOptimizedImageUrl(imageUrl, { width: 960, quality: 80, format: "webp" }) : authHero1280Webp;
  const openPage = () => navigate(WORK_WITH_US_PATH);

  return (
    <>
    <PhoneCopy>
      <WorkWithUsMobile
        badgeText={text("badge_text")}
        heading={heading}
        headingAccent={headingAccent}
        subtitle={text("subtitle")}
        stats={stats}
        image={imageUrl ? getOptimizedImageUrl(imageUrl, { width: 768, quality: 80, format: "webp" }) : authHero1280Webp}
        buttonText={text("button_text")}
      />
    </PhoneCopy>
    <DesktopCopy>
    <section id="work-with-us" className="relative overflow-hidden border-t border-border/40 bg-background section-padding">
      <div className="container-custom grid items-center gap-12 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <SectionEyebrow animated className="mb-3.5" cmsField="badge_text">{text("badge_text")}</SectionEyebrow>
          <h2 className={`section-heading ${PUBLIC_TYPE.sectionTitle}`}>
            <span className="block text-foreground">
              <MaskedWords text={heading} cmsField="heading" />
            </span>
            <span className="block text-accent">
              <MaskedWords text={headingAccent} startIndex={headingWordCount} cmsField="heading_accent" />
            </span>
          </h2>

          <RevealText as="p" delay={0.4} className="mt-5 max-w-[520px] text-[15px] leading-[1.7] text-foreground/70">
            <span data-cms-field="subtitle">{text("subtitle")}</span>
          </RevealText>

          {/* A number with no value is left out; with none, the row is hidden. */}
          {stats.length > 0 ? (
            <dl className={cn("mt-10 grid gap-px overflow-hidden rounded-xl border border-border bg-border", stats.length >= 4 ? "grid-cols-4" : stats.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
              {stats.map((stat) => (
                <div key={stat.index} className="bg-background px-5 py-5">
                  <dt className="sr-only">{stat.label}</dt>
                  <dd className={`font-display text-[clamp(28px,2.6vw,40px)] font-black leading-none text-white tabular-nums ${PUBLIC_TYPE.figure}`}>
                    <span data-cms-field={`stats.${stat.index}.value`}>{stat.value}</span>
                  </dd>
                  <dd className="mt-2 text-[11px] uppercase tracking-[0.14em] text-foreground/60" data-cms-field={`stats.${stat.index}.label`}>
                    {stat.label}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}

          <RevealText as="div" delay={0.55} className="mt-10">
            {/* The homepage CTA button (CTASection.tsx). Inside the CMS preview the hover layer is
                left out - it would cover the label, so a click could not edit it. */}
            <Button
              variant="ghost"
              size="lg"
              onClick={openPage}
              className="group relative overflow-visible bg-transparent text-black hover:bg-transparent rounded-none font-barlow font-bold uppercase tracking-[0.16em]"
            >
              <span className={cn("absolute inset-0 z-0 bg-white", BUTTON_CLIP)} />
              <span className={`relative z-10 inline-flex items-center gap-2 transition-opacity duration-150${isCmsPreview ? "" : " group-hover:opacity-0"}`}>
                <span data-cms-field="button_text">{text("button_text")}</span>
                <ArrowRight className="w-4 h-4 text-black" />
              </span>
              {!isCmsPreview && <span className={cn("hero-cta-shimmer absolute inset-0 z-20 inline-flex items-center justify-center gap-2 overflow-hidden bg-accent text-black opacity-0 transition-[transform,opacity] duration-200 ease-overshoot group-hover:-translate-x-[5px] group-hover:-translate-y-[5px] group-hover:opacity-100", BUTTON_CLIP)}>
                {text("button_text")}
                <ArrowRight className="w-4 h-4 text-black" />
              </span>}
            </Button>
          </RevealText>
        </div>

        <div className="lg:col-span-5">
          <div className={cn("relative overflow-hidden border border-accent/20 bg-black/30", FRAME_CLS.homeWorkWithUs)}>
            <img src={image} alt="Training at Credence Jiu Jitsu" className="absolute inset-0 h-full w-full object-cover bw-technical" loading="lazy" decoding="async" />
            <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent" />
            <div className="absolute top-5 right-5 h-16 w-16 border-t-2 border-r-2 border-accent/70" aria-hidden="true" />
            <div className="absolute bottom-5 left-5 h-16 w-16 border-b-2 border-l-2 border-accent/70" aria-hidden="true" />
          </div>
        </div>
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
