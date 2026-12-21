import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import type { CSSProperties } from "react";
import { FRAME_CLS_MD } from "@/lib/imageSpecs";
import { SECTION_ITEM_LIMITS } from "@/lib/homepageSectionFallbacks";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { Link } from "react-router-dom";
import { useCoaches, useHomepageSection } from "@/hooks/useContent";
import { getCoachPathSegment } from "@/lib/coachPath";
import { MaskedWords, RevealText } from "@/components/shared/WelcomeTitle";
import SectionEyebrow from "@/components/shared/SectionEyebrow";
import CoachesMobile from "@/components/mobile/CoachesMobile";
import {
  chunkByRowLayout,
  maxRowCards,
  normalizeRowLayout,
  resolveRowLayout,
  rowGridTracks,
  rowLeadTracks,
} from "@/lib/cardRowLayout";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

function normalizeBeltRank(beltRank: string | null | undefined) {
  const rank = (beltRank || "").toLowerCase().trim();
  if (!rank) return "unknown";
  return rank.replace(/\s*belt\s*$/, "").trim();
}

function getBeltColor(beltRank: string | null | undefined) {
  const rank = normalizeBeltRank(beltRank);
  const map: Record<string, string> = {
    white: "#e6e2d8",
    blue: "#3e68ff",
    purple: "#7d49c9",
    brown: "#7c4a1e",
    black: "#c8c4bc",
    coral: "#ef5c5c",
    red: "#c63232",
  };
  return map[rank] || "#9aa39c";
}

function CoachCard({ coach, index }: { coach: any; index: number }) {
  const displayName = coach.full_name || coach.name || "Coach";
  const initials = displayName
    .split(" ")
    .map((w: string) => w[0])
    .join("")
    .slice(0, 2);
  const beltColor = getBeltColor(coach.belt_rank);
  const detailPath = getCoachPathSegment(coach);

  return (
    <Link
      to={`/coaches/${detailPath}`}
      data-cms-card={coach.id}
      className="group relative isolate overflow-hidden rounded-xl shadow-xl block animate-in fade-in slide-in-from-bottom-4 fill-mode-forwards lg:[grid-column:span_2/span_2]"
      style={{ animationDelay: `${index * 100}ms` }}
    >
      {/* Secondary frame on purpose: 1:1 below md. Unseen today - this markup shows from lg, phones get the mobile page. */}
      <div className={`relative aspect-square ${FRAME_CLS_MD.coachPhoto} overflow-hidden bg-black`}>
        {coach.profile_image || coach.photo_url ? (
          <img
            {...responsiveImage(coach.profile_image || coach.photo_url || "", { widths: IMAGE_WIDTHS.card, sizes: "(min-width: 1024px) 440px, 90vw" })}
            onError={(e) => showOriginalImage(e.currentTarget, coach.profile_image || coach.photo_url || "")}
            alt={displayName}
            // Lazy also keeps a phone (which shows CoachesMobile) from fetching this hidden copy.
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover bw-soft-hover scale-100 lg:scale-[1.2] lg:group-hover:scale-100"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-card">
            <span className="text-7xl font-black text-accent/20 select-none">
              {initials}
            </span>
          </div>
        )}
        <div className="absolute inset-0 bg-black/40 transition-colors duration-300 group-hover:bg-black/20" />
        <div className="absolute inset-x-0 bottom-0 p-5">
          <span
            className="block h-1 w-10 rounded-full mb-2.5"
            style={{ backgroundColor: beltColor }}
          />
          <h3 className="card-white-text text-white font-black uppercase tracking-wide text-[1.6875rem] md:text-[1.875rem] leading-[1.05] drop-shadow-[0_2px_12px_rgba(0,0,0,0.7)]">
            {displayName}
          </h3>
          {/* Expanded at rest on touch (no :hover there); collapsed + hover-expand from lg up */}
          <div className="grid grid-rows-[1fr] lg:grid-rows-[0fr] transition-[grid-template-rows] duration-300 ease-out lg:group-hover:grid-rows-[1fr]">
            <div className="overflow-hidden">
              <span className="card-white-text inline-block origin-left pt-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] transition-transform duration-200 hover:scale-110">
                View more
              </span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

export default function Coaches() {
  // The editor previews a switched-off section too: hidden on the site, not in the preview.
  const isCmsPreview = useIsCmsPreview();
  const { data: sectionConfig, isLoading: isSectionLoading } = useHomepageSection("coaches");
  const { data: liveCoaches } = useCoaches();

  if (isSectionLoading) return null;
  if (!sectionConfig) return null;
  if (sectionConfig.is_enabled === false && !isCmsPreview) return null;

  const heading = typeof sectionConfig.heading === "string" ? sectionConfig.heading.trim() : "";
  const headingAccent = typeof sectionConfig.heading_accent === "string" ? sectionConfig.heading_accent.trim() : "";
  // Keep the heading→accent word stagger continuous across the two spans.
  const headingWordCount = heading.trim().split(/\s+/).filter(Boolean).length;
  const subtitle = typeof sectionConfig.subtitle === "string" ? sectionConfig.subtitle.trim() : "";
  const badgeText = typeof sectionConfig.badge_text === "string" ? sectionConfig.badge_text.trim() : "";
  const itemLimit = typeof sectionConfig.item_limit === "number" && sectionConfig.item_limit > 0
    ? sectionConfig.item_limit
    : SECTION_ITEM_LIMITS.coaches;
  const selectedIds: string[] = Array.isArray(sectionConfig.selected_coach_ids)
    ? sectionConfig.selected_coach_ids
    : [];

  const allCoaches = liveCoaches || [];
  let displayCoaches: typeof allCoaches;

  if (selectedIds.length > 0) {
    const ordered = selectedIds
      .map((id) => allCoaches.find((c) => c.id === id))
      .filter((c): c is NonNullable<typeof c> => !!c);
    // An explicit selection renders in full (it is the list the admin arranged);
    // the limit only caps the default "first N coaches" fallback.
    displayCoaches = ordered.length > 0 ? ordered : allCoaches.slice(0, itemLimit);
  } else {
    displayCoaches = allCoaches.slice(0, itemLimit);
  }

  // Optional per-row card counts set in Admin → Homepage → Coaches (e.g. [4, 3]).
  // `null` keeps the default flowing 3-per-row grid.
  const rowLayout = resolveRowLayout(
    normalizeRowLayout((sectionConfig as Record<string, unknown>).row_layout),
    displayCoaches.length,
  );
  const coachRows = chunkByRowLayout(displayCoaches, rowLayout, 3);
  // Every card is sized against the fullest row, so all cards stay identical and
  // shorter rows sit centred (half-card track grid - see cardRowLayout.ts).
  const widestRow = maxRowCards(coachRows);
  const trackCount = rowGridTracks(widestRow);
  // Running index across rows keeps the card entry stagger continuous.
  const rowStartIndex = coachRows.reduce<number[]>((acc, row, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1] + coachRows[i - 1].items.length);
    return acc;
  }, []);

  return (
    <>
    <PhoneCopy><CoachesMobile coaches={displayCoaches} heading={heading} headingAccent={headingAccent} beltColor={getBeltColor} /></PhoneCopy>
    <DesktopCopy>
    <section id="coaches" className="homepage-light-section section-padding w-full bg-white text-[#0b0b0b]">
      <div className="container-custom">
        {/* Header - welcoming scroll-in: eyebrow draws, heading rises word-by-word, subtitle fades up */}
        <div className="mx-auto mb-10 max-w-[820px] text-center">
          {badgeText ? (
            <SectionEyebrow animated align="center" className="mb-3.5" cmsField="badge_text">{badgeText}</SectionEyebrow>
          ) : null}
          {(heading || headingAccent) ? (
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
          ) : null}
          {subtitle ? (
            <RevealText as="p" delay={0.4} className="mx-auto mt-4 max-w-[520px] text-[13px] text-muted-foreground" data-cms-field="subtitle">
              {subtitle}
            </RevealText>
          ) : null}
        </div>

        {/* One grid per configured row so a "4 + 3" layout keeps its shape from
            lg upward; below that the cards always stack 1/2 per row. */}
        <div className="space-y-4 md:space-y-5 lg:space-y-6">
          {coachRows.map((row, rowIndex) => {
            const lead = rowLeadTracks(row.items.length, widestRow);
            return (
              <div
                key={`row-${rowIndex}`}
                className="grid auto-rows-fr grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5 lg:gap-6 lg:[grid-template-columns:repeat(var(--track-count),minmax(0,1fr))]"
                style={{ "--track-count": trackCount } as CSSProperties}
              >
                {/* Half-card spacer that centres a short row; only a grid item from lg up. */}
                {lead > 0 && (
                  <div aria-hidden="true" className="hidden lg:block" style={{ gridColumn: `span ${lead}` }} />
                )}
                {row.items.map((coach, i) => (
                  <CoachCard key={coach.id} coach={coach} index={rowStartIndex[rowIndex] + i} />
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
