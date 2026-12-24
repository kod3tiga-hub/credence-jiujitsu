import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { useHomepageSection } from "@/hooks/useContent";
import { cn } from "@/lib/utils";
import { ArrowRight } from "lucide-react";
import { MaskedWords, RevealText } from "@/components/shared/WelcomeTitle";
import { CtaScrollZoomImage } from "@/components/shared/CtaScrollZoomImage";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import CTAMobile from "@/components/mobile/CTAMobile";
import logo320Webp from "@/assets/IMG_3120-320.webp";
import { scrollToSection } from "@/lib/scrollToSection";
import { CTA_SECTION_FALLBACKS } from "@/lib/homepageSectionFallbacks";
import { logoBoxSize } from "@/lib/imageDelivery";

export default function CTASection() {
  const navigate = useNavigate();
  const isCmsPreview = useIsCmsPreview();
  const { data, isLoading } = useHomepageSection("cta");
  // The mobile band uses the header logo as its watermark, so the two always match.
  const { data: headerData } = useHomepageSection("header");

  if (isLoading) {
    return <section className="min-h-[280px] bg-background animate-pulse" aria-hidden="true" />;
  }

  if (!data) return null;

  const c = data;
  const buttonUrl = String(c.button_url || "").trim() || CTA_SECTION_FALLBACKS.button_url;
  const buttonText = String(c.button_text || "").trim();
  // Same rule as the hero buttons: "#schedule" scrolls to that homepage section.
  const handleButton = () => {
    if (buttonUrl.startsWith("#")) scrollToSection(buttonUrl.slice(1));
    else navigate(buttonUrl);
  };
  const bgImage = String(c.background_image_url || "").trim();

  // Keep the heading → accent word-rise stagger continuous across the two spans.
  const heading = String(c.heading || "");
  const headingAccent = String(c.heading_accent || "");
  const headingWordCount = heading.trim().split(/\s+/).filter(Boolean).length;

  return (
    <>
    <PhoneCopy>
      <CTAMobile
        heading={heading}
        headingAccent={headingAccent}
        subheading={String(c.subheading || "")}
        logoUrl={String(headerData?.logo_url || "").trim() || logo320Webp}
        logoBox={String(headerData?.logo_url || "").trim() ? logoBoxSize(headerData) : undefined}
      />
    </PhoneCopy>
    <DesktopCopy>
    <section
      className={cn(
        "section-padding bg-background relative overflow-hidden",
        bgImage && "min-h-[600px] md:min-h-[760px] flex items-center"
      )}
    >
      {bgImage ? (
        <CtaScrollZoomImage image={bgImage} />
      ) : (
        <>
          <div className="absolute inset-0 grid-pattern opacity-50" />
          <div className="absolute top-0 left-1/4 w-96 h-96 bg-accent/5 rounded-full blur-3xl" />
          <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-accent/5 rounded-full blur-3xl" />
        </>
      )}

      <div className="relative container-custom text-center w-full">
        <div className="max-w-3xl mx-auto space-y-8 translate-y-6 md:translate-y-[100px]">
          <h2 className="section-heading">
            <MaskedWords text={heading} cmsField="heading" />
            <br />
            <span className="text-accent">
              <MaskedWords text={headingAccent} startIndex={headingWordCount} cmsField="heading_accent" />
            </span>
          </h2>

          <RevealText as="p" delay={0.4} className={bgImage ? "text-lg text-white/85 max-w-xl mx-auto" : "text-lg text-muted-foreground max-w-xl mx-auto"}>
            <span data-cms-field="subheading">{c.subheading}</span>
          </RevealText>

          {/* A button whose text is empty is left out. */}
          {buttonText && <RevealText as="div" delay={0.55} className="pt-4">
            <Button
              variant="ghost"
              size="lg"
              onClick={handleButton}
              className="group relative overflow-visible bg-transparent text-black hover:bg-transparent rounded-none font-barlow font-bold uppercase tracking-[0.16em]"
            >
              <span className="absolute inset-0 z-0 bg-white [clip-path:polygon(0_0,calc(100%-15px)_0,100%_15px,100%_100%,15px_100%,0_calc(100%-15px))]" />
              <span className={`relative z-10 inline-flex items-center gap-2 transition-opacity duration-150${isCmsPreview ? "" : " group-hover:opacity-0"}`}>
                <span data-cms-field="button_text">{buttonText}</span>
                <ArrowRight className="w-4 h-4 text-black" />
              </span>
              {/* The hover layer covers the label, so inside the CMS preview it is left
                  out - otherwise a click lands on it and the label cannot be edited. */}
              {!isCmsPreview && <span className="hero-cta-shimmer absolute inset-0 z-20 inline-flex items-center justify-center gap-2 overflow-hidden bg-accent text-black opacity-0 transition-[transform,opacity] duration-200 ease-overshoot group-hover:-translate-x-[5px] group-hover:-translate-y-[5px] group-hover:opacity-100 [clip-path:polygon(0_0,calc(100%-15px)_0,100%_15px,100%_100%,15px_100%,0_calc(100%-15px))]">
                {buttonText}
                <ArrowRight className="w-4 h-4 text-black" />
              </span>}
            </Button>
          </RevealText>}

          <RevealText as="p" delay={0.65} className={bgImage ? "text-sm text-white/70" : "text-sm text-muted-foreground"}>
            <span data-cms-field="subtext">{c.subtext}</span>
          </RevealText>
        </div>
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
