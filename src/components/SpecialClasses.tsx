import { CalendarDays, Clock3, MapPin, Users } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { SPECIAL_CLASSES_SECTION_FALLBACKS } from "@/lib/homepageSectionFallbacks";
import { scrollToSection } from "@/lib/scrollToSection";
import { Button } from "@/components/ui/button";
import { useHomepageSection } from "@/hooks/useContent";
import { useSpecialClasses } from "@/hooks/useSpecialClasses";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import SpecialClassesMobile from "@/components/mobile/SpecialClassesMobile";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { classLevelLabel } from "@/lib/classLevel";
import { SPECIAL_CLASS_LABEL, SPECIAL_CLASS_TAG_CLS } from "@/lib/specialClasses";
import { parseYmd, todayJakartaYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { MaskedWords, RevealText } from "@/components/shared/WelcomeTitle";
import SectionEyebrow from "@/components/shared/SectionEyebrow";
import credenceOverlayLogo from "@/assets/credence-logo-white.png";
import type { SpecialClassSession } from "@/services/specialClasses/specialClassQueries";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

/**
 * The homepage Special Classes section. Its copy is CMS-editable (Admin → Content →
 * Homepage → Special Classes); the events come from the `special_classes` table, which
 * the Schedule Manager writes - a special class is a session, not a piece of content.
 *
 * The section renders only when it is switched on AND at least one special class is
 * coming up, so it never announces an empty promise.
 */

/** What one card needs, all derived - nothing here is typed by an admin twice. */
interface CardData {
  id: string;
  label: string;
  title: string;
  coach: string;
  dateLabel: string;
  dateMeta: string;
  timeLabel: string;
  durationLabel: string;
  typeLabel: string;
  levelLabel: string;
  location: string;
  spotsLabel: string;
  priceLabel: string;
  priceNote: string;
  replaceText: string;
  description: string;
  highlights: string[];
  posterUrl: string;
  happeningLabel: string;
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const countWords = (value: string): number => value.trim().split(/\s+/).filter(Boolean).length;

const minutesBetween = (start: string, end: string): number => {
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  if ([sh, sm, eh, em].some((n) => Number.isNaN(n))) return 0;
  return eh * 60 + em - (sh * 60 + sm);
};

/** "Happening Today" / "Tomorrow" / "This Week", counted in Jakarta days. */
const happeningLabelFor = (sessionDate: string, todayYmd: string): string => {
  const diffDays = Math.round(
    (parseYmd(sessionDate).getTime() - parseYmd(todayYmd).getTime()) / 86_400_000,
  );
  if (diffDays <= 0) return "Happening Today";
  if (diffDays === 1) return "Happening Tomorrow";
  if (diffDays <= 7) return "Happening This Week";
  return "Upcoming Event";
};

function toCard(session: SpecialClassSession, todayYmd: string): CardData {
  const date = parseYmd(session.sessionDate);
  const duration = minutesBetween(session.startTime, session.endTime);
  return {
    id: session.id,
    label: session.label,
    title: session.title,
    coach: session.coachName,
    dateLabel: `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`,
    dateMeta: WEEKDAYS[date.getDay()],
    timeLabel: session.endTime ? `${session.startTime} - ${session.endTime} WIB` : `${session.startTime} WIB`,
    durationLabel: duration > 0 ? `${duration} min` : "",
    typeLabel: session.className,
    levelLabel: session.skillLevel ? classLevelLabel(session.skillLevel) : "",
    location: session.room || "",
    spotsLabel: session.spotsLeft === null ? "" : `${session.spotsLeft} spots left`,
    priceLabel: session.priceLabel || "",
    priceNote: session.priceNote || "",
    replaceText: session.kind === "takeover" ? session.className : "",
    description: session.description || "",
    highlights: session.highlights,
    posterUrl: session.posterUrl || "",
    happeningLabel: happeningLabelFor(session.sessionDate, todayYmd),
  };
}

/**
 * One clearly-marked example, so the CMS editor can still edit the headings. It mirrors
 * the default the Schedule creates - a Special Class as its own session, open to
 * everyone - not a takeover, so it replaces no class and has no capacity to count down.
 */
const SAMPLE_CARD: CardData = {
  id: "sample",
  label: SPECIAL_CLASS_LABEL,
  title: "Sample Special Class",
  coach: "Coach",
  dateLabel: "Sep 28, 2026",
  dateMeta: "Monday",
  timeLabel: "18:30 - 20:00 WIB",
  durationLabel: "90 min",
  typeLabel: "Open to everyone",
  levelLabel: "All Levels",
  location: "Mat Area 1",
  spotsLabel: "",
  priceLabel: "IDR 250.000",
  priceNote: "Free for members",
  replaceText: "",
  description: "This is an example — create a real special class in the Schedule.",
  highlights: ["Example highlight"],
  posterUrl: "",
  happeningLabel: "Upcoming Event",
};

export default function SpecialClasses() {
  const navigate = useNavigate();
  const { data, isLoading } = useHomepageSection("special_classes");
  const { data: sessions = [], isLoading: sessionsLoading } = useSpecialClasses();
  const isCmsPreview = useIsCmsPreview();

  if (isLoading) {
    return <section className="min-h-[300px] bg-background animate-pulse" aria-hidden="true" />;
  }

  if (!data) return null;

  const c = data;
  // Switched off hides it on the site, not in the editor preview.
  if (c.is_enabled === false && !isCmsPreview) return null;

  const todayYmd = todayJakartaYmd();
  const cards = sessions.map((session) => toCard(session, todayYmd));
  // Nothing scheduled = nothing to announce. The editor sees a sample instead, so the
  // heading fields stay editable there (the reminder to create one lives in the tab).
  if (cards.length === 0) {
    if (sessionsLoading || !isCmsPreview) return null;
    cards.push(SAMPLE_CARD);
  }

  const sectionId = typeof c.section_id === "string" && c.section_id.trim()
    ? c.section_id
    : SPECIAL_CLASSES_SECTION_FALLBACKS.section_id;

  const primaryButtonText = typeof c.primary_button_text === "string" && c.primary_button_text.trim()
    ? c.primary_button_text
    : "";
  const primaryButtonUrl = typeof c.primary_button_url === "string" && c.primary_button_url.trim()
    ? c.primary_button_url
    : SPECIAL_CLASSES_SECTION_FALLBACKS.primary_button_url;

  const secondaryButtonUrl = typeof c.secondary_button_url === "string" && c.secondary_button_url.trim()
    ? c.secondary_button_url
    : "";
  // The second button has no default link: without one it is left out.
  const secondaryButtonText = typeof c.secondary_button_text === "string" && c.secondary_button_text.trim() && secondaryButtonUrl
    ? c.secondary_button_text
    : "";
  // "#section" scrolls to that homepage section, like the hero buttons.
  const goTo = (url: string) => {
    if (url.startsWith("#")) scrollToSection(url.slice(1));
    else navigate(url);
  };

  const headingLine1 = c.heading_line_1 || "";
  const headingLine2 = c.heading_line_2 || "";
  const headingLine3 = c.heading_line_3 || "";
  const hasSingleEvent = cards.length === 1;

  // Keep the masked-word rise staggered continuously across the stacked heading lines.
  const line1Words = countWords(headingLine1);
  const line2Words = countWords(headingLine2);

  return (
    <MobileSwitch
      mobile={
        <SpecialClassesMobile
          sectionId={sectionId}
          lines={[headingLine1, headingLine2, headingLine3]}
          cards={cards}
          buttonText={primaryButtonText}
          buttonUrl={primaryButtonUrl}
        />
      }
    >
    <section
      id={sectionId}
      className="relative overflow-hidden border-y border-border bg-background scroll-mt-24"
    >
      {/* Watermark crest - subtle brand depth on the dark band, anchored to the top-right corner
          so its arcs stay clear of the heading, subtitle and card. */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
        <img
          src={credenceOverlayLogo}
          alt=""
          className="absolute -right-[12%] -top-[6%] w-[48vw] max-w-[620px] min-w-[320px] object-contain opacity-[0.04]"
          loading="lazy"
        />
      </div>

      <div className="container-custom section-padding-compact relative z-[1] space-y-10">
        {/*  Section header  */}
        <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="max-w-3xl">
            <SectionEyebrow animated className="mb-3" cmsField="badge_text">{c.badge_text}</SectionEyebrow>
            <h2 className="font-display uppercase leading-[0.88] text-[clamp(42px,6vw,84px)] font-black tracking-[-0.01em]">
              <span className="block text-foreground">
                <MaskedWords text={headingLine1} cmsField="heading_line_1" />
              </span>
              <span className="block text-accent">
                <MaskedWords text={headingLine2} startIndex={line1Words} cmsField="heading_line_2" />
              </span>
              {headingLine3 ? (
                <span className="block text-foreground">
                  <MaskedWords text={headingLine3} startIndex={line1Words + line2Words} cmsField="heading_line_3" />
                </span>
              ) : null}
            </h2>
            {c.subtitle ? (
              <RevealText
                as="p"
                delay={0.4}
                className="mt-4 max-w-2xl text-[13px] leading-relaxed text-muted-foreground"
              >
                <span data-cms-field="subtitle">{c.subtitle}</span>
              </RevealText>
            ) : null}
          </div>

          {(primaryButtonText || secondaryButtonText) && !hasSingleEvent ? (
            <div className="flex flex-wrap gap-3">
              {primaryButtonText ? (
                <Button variant="sage" className="rounded-xl" onClick={() => goTo(primaryButtonUrl)}>
                  <span data-cms-field="primary_button_text">{primaryButtonText}</span>
                </Button>
              ) : null}
              {secondaryButtonText ? (
                <Button variant="sageOutline" className="rounded-xl" onClick={() => goTo(secondaryButtonUrl)}>
                  <span data-cms-field="secondary_button_text">{secondaryButtonText}</span>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>

        {hasSingleEvent ? (
          <SingleEventFeature
            card={cards[0]}
            primaryButtonText={primaryButtonText}
            primaryButtonUrl={primaryButtonUrl}
            secondaryButtonText={secondaryButtonText}
            secondaryButtonUrl={secondaryButtonUrl}
            onNavigate={goTo}
          />
        ) : (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {cards.map((card) => (
              <EventCard
                key={card.id}
                card={card}
                ctaText={primaryButtonText}
                ctaUrl={primaryButtonUrl}
                onNavigate={goTo}
              />
            ))}
          </div>
        )}
      </div>
    </section>
    </MobileSwitch>
  );
}

type SingleEventFeatureProps = {
  card: CardData;
  primaryButtonText: string;
  primaryButtonUrl: string;
  secondaryButtonText: string;
  secondaryButtonUrl: string;
  onNavigate: (to: string) => void;
};

function SingleEventFeature({
  card,
  primaryButtonText,
  primaryButtonUrl,
  secondaryButtonText,
  secondaryButtonUrl,
  onNavigate,
}: SingleEventFeatureProps) {
  const bulletPoints = card.highlights.length > 0
    ? card.highlights
    : card.description
      ? [card.description]
      : [];

  const metaCells = [
    { label: "Date", value: card.dateLabel, meta: card.dateMeta },
    { label: "Time", value: card.timeLabel, meta: card.durationLabel },
    { label: "Type", value: card.typeLabel, meta: card.levelLabel },
    { label: "Drop-In", value: card.priceLabel, meta: card.priceNote },
  ];

  return (
    <article className="relative overflow-hidden rounded-xl border border-border bg-card">
      <div className="grid grid-cols-1 xl:grid-cols-2">
        {/*  Left: copy  */}
        <div className="flex flex-col border-b border-border bg-secondary/40 p-6 md:p-8 xl:border-b-0 xl:border-r">
          {/* The section header above already carries the eyebrow and the big heading, so the
              card leads with the event itself instead of repeating them. */}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-accent/40 bg-accent/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
                {card.happeningLabel}
              </span>
              <span className={cn("inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em]", SPECIAL_CLASS_TAG_CLS)}>
                {card.label}
              </span>
            </div>
            <h3 className="mt-4 font-display font-black uppercase leading-[0.9] tracking-[-0.01em] text-foreground text-[clamp(32px,4vw,56px)] break-words">
              {card.title}
            </h3>
            {card.coach ? (
              <p className="mt-3 text-sm uppercase tracking-[0.14em] text-foreground/70">
                with <span className="font-semibold text-foreground">{card.coach}</span>
              </p>
            ) : null}
          </div>

          {card.description ? (
            <div className="mt-6 rounded-lg border border-border bg-muted/40 px-4 py-4 md:px-5 md:py-5">
              <p className="text-[10px] uppercase tracking-[0.16em] text-muted-foreground">Event Description</p>
              <p className="mt-2 text-base leading-relaxed text-foreground/80 md:text-lg">{card.description}</p>
            </div>
          ) : null}

          <div className="mt-5 space-y-4">
            {card.replaceText ? (
              <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
                <span className="mr-2 text-muted-foreground">Replacing</span>
                <span className="font-semibold">{card.replaceText}</span>
              </div>
            ) : null}
            {bulletPoints.length > 0 ? (
              <ul className="space-y-1.5 text-sm text-muted-foreground">
                {bulletPoints.map((point, idx) => (
                  <li key={`single-point-${idx}`} className="flex items-start gap-2">
                    <span className="mt-[2px] text-accent">—</span>
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>

        {/*  Right: media + meta + actions  */}
        <div className="flex flex-col">
          <div className="relative h-[320px] overflow-hidden border-b border-border bg-black md:h-[390px] xl:h-[460px]">
            {card.posterUrl ? (
              <img
                {...responsiveImage(card.posterUrl, { widths: IMAGE_WIDTHS.half, sizes: "(min-width: 768px) 50vw, 100vw" })}
                onError={(e) => showOriginalImage(e.currentTarget, card.posterUrl)}
                alt={card.title}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover object-center bw-technical"
              />
            ) : (
              <div className="relative flex h-full min-h-[300px] w-full items-center justify-center">
                {/* Not a photo frame: the outer ring, sized off the height at 1:1 so the rings
                    stay circles; a percentage of both sides stretched them into overlapping ovals. */}
                <div className="absolute aspect-square h-[72%] rounded-full border border-border" />
                {/* Not a photo frame either: the inner ring. */}
                <div className="absolute aspect-square h-[52%] rounded-full border border-dashed border-border" />
                <div className="relative z-[1] text-center">
                  <p className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Photo Instructor</p>
                  <p className="mt-1 text-[11px] text-muted-foreground/70">Add a poster in the Schedule</p>
                </div>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-background/40 via-transparent to-transparent" />
          </div>

          {/* 4-up only while the card is one column; beside the copy (xl) a 4-up row left
              each cell ~150 px and wrapped every value onto two lines. */}
          <div className="grid grid-cols-2 gap-px border-b border-border bg-border md:grid-cols-4 xl:grid-cols-2">
            {metaCells.map((cell) => (
              <div key={cell.label} className="bg-card p-5 md:p-6">
                <p className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground">{cell.label}</p>
                <p className="mt-1 font-display text-lg leading-tight text-foreground md:text-xl">{cell.value || "—"}</p>
                {cell.meta ? <p className="mt-0.5 text-[11px] text-muted-foreground">{cell.meta}</p> : null}
              </div>
            ))}
          </div>

          <div className="flex flex-1 flex-col justify-between gap-3 p-5 md:flex-row md:items-end md:p-6">
            <div>
              {card.location ? (
                <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground">{card.location}</p>
              ) : null}
            </div>
            <div className="flex flex-col items-start gap-2 md:items-end">
              {card.spotsLabel ? (
                <span className="rounded-full border border-accent/40 px-3 py-1 text-[11px] uppercase tracking-[0.08em] text-accent">
                  {card.spotsLabel}
                </span>
              ) : null}
              <div className="flex flex-wrap items-center gap-2">
                {primaryButtonText ? (
                  <Button variant="sage" size="sm" className="rounded-xl" onClick={() => onNavigate(primaryButtonUrl)}>
                    <span data-cms-field="primary_button_text">{primaryButtonText}</span>
                  </Button>
                ) : null}
                {secondaryButtonText ? (
                  <Button variant="sageOutline" size="sm" className="rounded-xl" onClick={() => onNavigate(secondaryButtonUrl)}>
                    <span data-cms-field="secondary_button_text">{secondaryButtonText}</span>
                  </Button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

type EventCardProps = {
  card: CardData;
  ctaText: string;
  ctaUrl: string;
  onNavigate: (to: string) => void;
};

function EventCard({ card, ctaText, ctaUrl, onNavigate }: EventCardProps) {
  return (
    <article className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 md:p-6">
      <div className="absolute inset-x-0 top-0 h-[2px] bg-accent/40" aria-hidden="true" />

      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[180px,1fr]">
        <div className={cn("relative overflow-hidden rounded-lg border border-border bg-black", FRAME_CLS.poster)}>
          {card.posterUrl ? (
            <img
              {...responsiveImage(card.posterUrl, { widths: IMAGE_WIDTHS.card, sizes: "(min-width: 768px) 180px, 100vw" })}
              onError={(e) => showOriginalImage(e.currentTarget, card.posterUrl)}
              alt={card.title}
              loading="lazy"
              decoding="async"
              className="h-full w-full scale-[1.06] object-cover bw-technical-hover group-hover:scale-100"
            />
          ) : (
            <div className="flex h-full w-full flex-col justify-between bg-muted/40 p-4">
              <p className="text-[10px] uppercase tracking-[0.16em] text-accent">Poster Preview</p>
              <p className="font-display text-xl uppercase leading-none text-foreground">{card.label}</p>
              <p className="text-[11px] text-muted-foreground">Add a poster in the Schedule</p>
            </div>
          )}
          <span className="absolute left-3 top-3 rounded-full bg-accent px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-accent-foreground">
            {card.happeningLabel}
          </span>
        </div>

        <div className="space-y-4">
          <div>
            <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em]", SPECIAL_CLASS_TAG_CLS)}>
              {card.label}
            </span>
            <h3 className="mt-2 font-display text-2xl uppercase leading-tight text-foreground md:text-3xl">
              {card.title}
            </h3>
            {card.coach ? <p className="mt-1 text-sm text-muted-foreground">{card.coach}</p> : null}
          </div>

          <div className="grid grid-cols-1 gap-2.5 text-sm text-foreground/80 sm:grid-cols-2">
            <div className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-accent" />{card.dateLabel}</div>
            <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-accent" />{card.timeLabel}</div>
            {card.location ? (
              <div className="flex items-center gap-2"><MapPin className="h-4 w-4 text-accent" />{card.location}</div>
            ) : null}
            {card.spotsLabel ? (
              <div className="flex items-center gap-2"><Users className="h-4 w-4 text-accent" />{card.spotsLabel}</div>
            ) : null}
          </div>

          {(card.priceLabel || ctaText) ? (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
              <p className="text-lg font-semibold tracking-wide text-foreground">{card.priceLabel}</p>
              {ctaText ? (
                <Button variant="sage" size="sm" className="rounded-xl" onClick={() => onNavigate(ctaUrl)}>
                  {ctaText}
                </Button>
              ) : null}
            </div>
          ) : null}

          {card.description ? (
            <p className="text-sm leading-relaxed text-muted-foreground">{card.description}</p>
          ) : null}
        </div>
      </div>
    </article>
  );
}
