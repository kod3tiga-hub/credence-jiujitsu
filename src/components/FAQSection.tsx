import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { supabase } from "@/integrations/supabase/client";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { useQuery } from "@tanstack/react-query";
import { MessageCircle } from "lucide-react";
import ScrollReveal from "./shared/ScrollReveal";
import SectionEyebrow from "./shared/SectionEyebrow";
import SectionLink from "./shared/SectionLink";
import { MaskedWords, RevealText } from "./shared/WelcomeTitle";
import FAQExplorer, { orderOf } from "./shared/FAQExplorer";
import FAQMobile from "./mobile/FAQMobile";
import { useFAQs, useHomepageSection } from "@/hooks/useContent";

export default function FAQSection() {
  // The editor previews a switched-off section too: hidden on the site, not in the preview.
  const isCmsPreview = useIsCmsPreview();
  const { data: sectionConfig, isLoading: isSectionLoading } = useHomepageSection("faq");
  const { data: allFaqs, isLoading } = useFAQs();

  // Keep hook order stable across renders.
  const { data: location } = useQuery({
    queryKey: ["main-location-whatsapp"],
    queryFn: async () => {
      const { data } = await supabase
        .from("locations")
        .select("whatsapp_number")
        .eq("is_main_location", true)
        .eq("is_active", true)
        .limit(1)
        .single();
      return data;
    },
  });

  if (sectionConfig?.is_enabled === false && !isCmsPreview) return null;

  if (isSectionLoading) {
    return <section className="min-h-[300px] bg-white animate-pulse" aria-hidden="true" />;
  }

  if (!sectionConfig) return null;

  // Homepage shows only FAQs flagged "Feature on homepage".
  // Sort by display_order, falling back to the legacy `order` column - the same rule
  // FAQExplorer uses, so the mobile and desktop accordions match.
  const featuredFaqs = (allFaqs || [])
    .filter((item) => item.is_published !== false && item.is_featured)
    .sort((a, b) => orderOf(a) - orderOf(b));

  const pickText = (...values: unknown[]) => {
    for (const value of values) {
      if (typeof value !== "string") continue;
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
    return "";
  };

  const readCmsText = (source: unknown, aliases: string[]) => {
    const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
    const targets = aliases.map(normalize);
    const queue: unknown[] = [source];

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current || typeof current !== "object") continue;

      for (const [key, value] of Object.entries(current as Record<string, unknown>)) {
        if (typeof value === "string" && targets.includes(normalize(key))) {
          const trimmed = value.trim();
          if (trimmed) return trimmed;
        }
      }

      for (const value of Object.values(current as Record<string, unknown>)) {
        if (value && typeof value === "object" && !Array.isArray(value)) {
          queue.push(value);
        }
      }
    }

    return "";
  };

  const badgeText = pickText(readCmsText(sectionConfig, ["badge_text", "badge"]));
  const heading = pickText(readCmsText(sectionConfig, ["heading", "title", "heading_line_1", "heading_line1"]));
  const headingAccent = pickText(readCmsText(sectionConfig, ["heading_accent", "title_accent", "heading_line_2", "heading_line2"]));
  // Keep the heading→accent word stagger continuous across the two spans.
  const headingWordCount = heading.trim().split(/\s+/).filter(Boolean).length;
  const subtitle = pickText(readCmsText(sectionConfig, ["subtitle", "sub_title", "subheading", "description", "body_text"]));
  const ctaText = pickText(readCmsText(sectionConfig, ["cta_text", "cta_label", "button_text", "link_text"]));
  const ctaUrl = pickText(readCmsText(sectionConfig, ["cta_url", "cta_link", "button_url", "link_url", "url"]));

  if (isLoading) {
    return (
      <section className="homepage-light-section section-padding-compact bg-white">
        <div className="container-custom">
          <div className="text-center animate-pulse">
            <div className="h-8 bg-accent/20 rounded w-64 mx-auto mb-4" />
            <div className="h-4 bg-accent/10 rounded w-96 mx-auto" />
          </div>
        </div>
      </section>
    );
  }

  // Nothing starred for the homepage → hide the section entirely rather than
  // showing an empty "No match found" block.
  if (featuredFaqs.length === 0) return null;

  return (
    <>
    <PhoneCopy>
      <FAQMobile
        faqs={featuredFaqs.map((f) => ({ id: f.id, question: f.question, answer: f.answer }))}
        kicker={badgeText}
        heading={heading}
        headingAccent={headingAccent}
      />
    </PhoneCopy>
    <DesktopCopy>
    <section className="homepage-light-section section-padding-compact bg-white" id="faq">
      <div className="container-custom">
        {/* Header - welcoming scroll-in: eyebrow draws, heading rises word-by-word, subtitle fades up */}
        <div className="mx-auto mb-10 max-w-[820px] text-center">
          {badgeText && (
            <SectionEyebrow animated align="center" cmsField="badge_text" className="mb-3.5">
              {badgeText}
            </SectionEyebrow>
          )}
          <h2 className="section-heading">
            <span data-cms-field="heading">
              <MaskedWords text={heading} />
            </span>{" "}
            <span data-cms-field="heading_accent" className="text-accent">
              <MaskedWords text={headingAccent} startIndex={headingWordCount} />
            </span>
          </h2>
          {subtitle && (
            <RevealText
              as="p"
              delay={0.4}
              data-cms-field="subtitle"
              className="mx-auto mt-4 max-w-[520px] text-[13px] text-muted-foreground"
            >
              {subtitle}
            </RevealText>
          )}
        </div>

        {/* Search + filters + accordion */}
        <FAQExplorer faqs={featuredFaqs} />

        {/* View All FAQs: a CTA still pointing at the /faq page (which does not exist) is hidden. */}
        {ctaText && ctaUrl && ctaUrl !== "/faq" && (
          <ScrollReveal delay={0.2}>
            <div className="mt-10 text-center">
              <SectionLink to={ctaUrl} variant="outline"><span data-cms-field="cta_text">{ctaText}</span></SectionLink>
            </div>
          </ScrollReveal>
        )}

        {/* WhatsApp Contact Nudge */}
        <div className="mt-14 border-t border-border pt-10 text-center">
          <p className="mb-2 font-display text-2xl font-black uppercase text-foreground">
            Still have questions?
          </p>
          <p className="mb-6 text-muted-foreground">
            Our team is ready to help you get started.
          </p>
          <a
            href={`https://wa.me/${location?.whatsapp_number || ""}?text=${encodeURIComponent("Hi! I have a question about Credence Jiu Jitsu.")}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-6 py-3 font-semibold text-accent-foreground transition-opacity hover:opacity-90"
          >
            <MessageCircle className="h-5 w-5" />
            Chat on WhatsApp
          </a>
        </div>
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
