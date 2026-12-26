import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import type { CSSProperties } from "react";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { SECTION_ITEM_LIMITS } from "@/lib/homepageSectionFallbacks";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { Link } from "react-router-dom";
import { useClasses, useHomepageSection } from "@/hooks/useContent";
import type { Database } from "@/integrations/supabase/types";
import { getClassPath } from "@/lib/classPath";
import { MaskedWords, RevealText } from "@/components/shared/WelcomeTitle";
import SectionEyebrow from "@/components/shared/SectionEyebrow";
import ClassesMobile from "@/components/mobile/ClassesMobile";
import {
  chunkByRowLayout,
  maxRowCards,
  normalizeRowLayout,
  resolveRowLayout,
  rowGridTracks,
  rowLeadTracks,
} from "@/lib/cardRowLayout";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

type ClassRow = Database["public"]["Tables"]["classes"]["Row"];

type ClassesProps = {
  classesData?: ClassRow[];
};

function compactTitle(name: string): string {
  return name.replace(/\s+class$/i, "").trim();
}

export default function Classes({ classesData }: ClassesProps) {
  // The editor previews a switched-off section too: hidden on the site, not in the preview.
  const isCmsPreview = useIsCmsPreview();
  const { data: classesQuery, isLoading } = useClasses({ enabled: !classesData });
  const classes = classesData ?? classesQuery ?? [];
  const { data: sectionConfig, isLoading: isSectionLoading } = useHomepageSection("classes");

  if (isSectionLoading) {
    return <section className="min-h-[320px] bg-white animate-pulse" aria-hidden="true" />;
  }

  if (!sectionConfig || (sectionConfig.is_enabled === false && !isCmsPreview)) return null;

  if (isLoading || classes.length === 0) {
    return <section className="min-h-[320px] bg-white animate-pulse" aria-hidden="true" />;
  }

  const badgeText = typeof sectionConfig.badge_text === "string" ? sectionConfig.badge_text.trim() : "";
  const heading = typeof sectionConfig.heading === "string" ? sectionConfig.heading.trim() : "";
  const headingAccent = typeof sectionConfig.heading_accent === "string" ? sectionConfig.heading_accent.trim() : "";
  // Keep the heading→accent word stagger continuous across the two spans.
  const headingWordCount = heading.trim().split(/\s+/).filter(Boolean).length;
  const subtitle = typeof sectionConfig.subtitle === "string" ? sectionConfig.subtitle.trim() : "";
  const itemLimit = typeof sectionConfig.item_limit === "number" && sectionConfig.item_limit > 0
    ? sectionConfig.item_limit
    : SECTION_ITEM_LIMITS.classes;
  const selectedIds = Array.isArray(sectionConfig.selected_class_ids)
    ? (sectionConfig.selected_class_ids as string[])
    : [];

  const selectedItems = selectedIds
    .map((id) => classes.find((item) => item.id === id))
    .filter(Boolean) as ClassRow[];

  // An explicit homepage selection renders in full (it is the list the admin arranged);
  // the limit only caps the default "first N classes" fallback.
  const items = selectedItems.length > 0 ? selectedItems : classes.slice(0, itemLimit);

  // Optional per-row card counts set in Admin → Homepage → Classes (e.g. [4, 3]).
  // `null` keeps the default flowing 3-per-row grid. The stored shape is
  // rebalanced to the live card count, so 7 classes always render as 7 cards.
  const rowLayout = resolveRowLayout(
    normalizeRowLayout((sectionConfig as Record<string, unknown>).row_layout),
    items.length,
  );
  const rows = chunkByRowLayout(items, rowLayout, 3);
  // Every card is sized against the fullest row, so all cards stay identical and
  // shorter rows sit centred (half-card track grid - see cardRowLayout.ts).
  const widestRow = maxRowCards(rows);
  const trackCount = rowGridTracks(widestRow);
  const widthClass = widestRow >= 5
    ? "max-w-[1280px] md:w-[92%]"
    : widestRow === 4
      ? "max-w-[1120px] md:w-[88%]"
      : "max-w-[845px] md:w-[80%]";

  return (
    <>
      {/* Mobile design (below lg); the desktop band below only shows from lg. */}
      <PhoneCopy><ClassesMobile items={items} heading={heading} headingAccent={headingAccent} /></PhoneCopy>
      <DesktopCopy>
        <section id="classes" className="homepage-light-section bg-white text-[#0b0b0b] section-padding-compact scroll-mt-24">
          <div className="container-custom">
            {(badgeText || heading || headingAccent || subtitle) && (
              <div className="mb-4 text-center md:mb-5">
                {badgeText && (
                  <SectionEyebrow animated align="center" className="mb-3" cmsField="badge_text">{badgeText}</SectionEyebrow>
                )}

                {(heading || headingAccent) && (
                  <h2 className="section-heading">
                    <MaskedWords text={heading} cmsField="heading" />
                    {headingAccent ? (
                      <>
                        {" "}
                        <span className="text-accent">
                          <MaskedWords text={headingAccent} startIndex={headingWordCount} cmsField="heading_accent" />
                        </span>
                      </>
                    ) : null}
                  </h2>
                )}

                {subtitle && (
                  <RevealText
                    as="p"
                    delay={0.4}
                    className="mt-4 mx-auto max-w-2xl text-[13px] leading-relaxed text-muted-foreground"
                    data-cms-field="subtitle"
                  >
                    {subtitle}
                  </RevealText>
                )}
              </div>
            )}

            <div className={`mx-auto w-full ${widthClass}`}>
              {/* One grid per configured row so a "4 + 3" layout keeps its shape from
              lg upward; below that the cards always stack 1/2 per row. */}
              <div className="space-y-5">
                {rows.map((row, rowIndex) => {
                  const lead = rowLeadTracks(row.items.length, widestRow);
                  return (
                    <div
                      key={`row-${rowIndex}`}
                      className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:[grid-template-columns:repeat(var(--track-count),minmax(0,1fr))]"
                      style={{ "--track-count": trackCount } as CSSProperties}
                    >
                      {/* Half-card spacer that centres a short row; only a grid item from lg up. */}
                      {lead > 0 && (
                        <div aria-hidden="true" className="hidden lg:block" style={{ gridColumn: `span ${lead}` }} />
                      )}
                      {row.items.map((item) => (
                        <Link
                          key={item.id}
                          to={getClassPath(item.slug || item.id)}
                          aria-label={`View ${item.name}`}
                          data-cms-card={item.id}
                          className={`group relative isolate ${FRAME_CLS.classCard} overflow-hidden rounded-xl bg-black shadow-xl lg:[grid-column:span_2/span_2]`}
                        >
                          {item.image_url && (
                            <img
                              {...responsiveImage(item.image_url, { widths: IMAGE_WIDTHS.card, sizes: "(min-width: 1024px) 420px, 90vw" })}
                              onError={(e) => showOriginalImage(e.currentTarget, item.image_url)}
                              alt=""
                              className="absolute inset-0 h-full w-full object-cover bw-soft-hover scale-100 lg:scale-[1.2] lg:group-hover:scale-100"
                              loading="lazy"
                            />
                          )}
                          <div className="absolute inset-0 bg-black/40 transition-colors duration-300 group-hover:bg-black/20" />
                          {/* Title rests in the raised position on touch (the CTA below is always
                          visible there); the hover shift is restored from lg upward. */}
                          <div className="absolute inset-x-4 top-1/2 -translate-y-[65%] lg:-translate-y-1/2 lg:group-hover:-translate-y-[65%] transition-transform duration-300 ease-out text-center">
                            <h3 className="card-white-text font-display text-[clamp(20px,4.5vw,30px)] font-black uppercase leading-none tracking-[-0.02em] text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.65)]">
                              {compactTitle(item.name)}
                            </h3>
                          </div>
                          <div className="absolute inset-x-4 bottom-6 flex justify-center opacity-100 translate-y-0 lg:opacity-0 lg:translate-y-3 lg:group-hover:opacity-100 lg:group-hover:translate-y-0 transition-all duration-300 ease-out">
                            <span className="card-white-text text-[10px] font-bold uppercase tracking-[0.16em] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] transition-transform duration-200 hover:scale-110">
                              View Class
                            </span>
                          </div>
                        </Link>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </DesktopCopy>
    </>
  );
}
