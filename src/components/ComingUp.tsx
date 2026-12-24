import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useHomepageSection } from "@/hooks/useContent";
import { useComingUp } from "@/hooks/useComingUp";
import { useViewSpecialClass } from "@/hooks/useViewSpecialClass";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { COMING_UP_SECTION_FALLBACKS, NEWS_ARCHIVE_PATH } from "@/lib/homepageSectionFallbacks";
import type { ComingUpCard } from "@/lib/newsPublic";
import { cn } from "@/lib/utils";
import SectionEyebrow from "@/components/shared/SectionEyebrow";
import { MaskedWords, RevealText } from "@/components/shared/WelcomeTitle";
import NewsCard from "@/components/news/NewsCard";
import ComingUpMobile from "@/components/mobile/ComingUpMobile";

/**
 * The homepage *Coming up* carousel: upcoming public events, competitions and special classes
 * (nearest first), then the latest news, at most six cards. A special class opens the Special
 * Classes section. Renders only when switched on AND something is there to show.
 */

/** One clearly-marked example, so the CMS editor can still edit the heading with nothing coming up. */
const SAMPLE_CARD: ComingUpCard = {
  key: "sample",
  kind: "event",
  kindLabel: "Event",
  title: "Sample event — publish one in News & Events",
  dateLabel: "12 Dec 2026",
  timeLabel: "10:00 – 13:00 WIB",
  place: "Credence Jiu Jitsu",
  meta: "",
  imageUrl: "",
  href: null,
  sortKey: "",
};

const ARROW_CLS =
  "inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-card text-foreground transition-colors hover:border-white hover:bg-white hover:text-black disabled:pointer-events-none disabled:opacity-30";

export default function ComingUp() {
  const isCmsPreview = useIsCmsPreview();
  const { data, isLoading } = useHomepageSection("coming_up");
  const enabled = !!data && (data.is_enabled !== false || isCmsPreview);
  const { cards: liveCards, isLoading: cardsLoading } = useComingUp({ enabled });
  const { go: viewSpecialClass } = useViewSpecialClass();

  const rowRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);
  const measure = useCallback(() => {
    const row = rowRef.current;
    if (!row) return;
    setCanPrev(row.scrollLeft > 4);
    setCanNext(row.scrollLeft + row.clientWidth < row.scrollWidth - 4);
  }, []);
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, liveCards.length]);

  if (isLoading) {
    return <section className="min-h-[320px] bg-background animate-pulse" aria-hidden="true" />;
  }
  if (!data) return null;
  // Switched off hides it on the site, not in the editor preview.
  if (data.is_enabled === false && !isCmsPreview) return null;

  // Nothing coming up and no news = nothing to announce. The editor sees a sample instead.
  const cards = liveCards.length > 0 ? liveCards : isCmsPreview && !cardsLoading ? [SAMPLE_CARD] : [];
  if (cards.length === 0) return null;

  const text = (key: keyof typeof COMING_UP_SECTION_FALLBACKS) =>
    String(data[key] || "").trim() || COMING_UP_SECTION_FALLBACKS[key];
  const heading = text("heading");
  const headingAccent = text("heading_accent");
  const headingWordCount = heading.split(/\s+/).filter(Boolean).length;

  const scrollBy = (direction: 1 | -1) => {
    const row = rowRef.current;
    if (!row) return;
    const card = row.querySelector<HTMLElement>("[data-news-card]");
    row.scrollBy({ left: direction * ((card?.offsetWidth ?? 300) + 20), behavior: "smooth" });
  };

  return (
    <>
      <PhoneCopy>
        <ComingUpMobile
          badgeText={text("badge_text")}
          heading={heading}
          headingAccent={headingAccent}
          cards={cards}
          buttonText={text("button_text")}
          onOpenSpecial={viewSpecialClass}
        />
      </PhoneCopy>
      <DesktopCopy>
        <section id="coming-up" className="relative overflow-hidden border-t border-border/40 bg-background section-padding">
          <div className="container-custom">
            <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
              <div className="max-w-2xl">
                <SectionEyebrow animated className="mb-3.5" cmsField="badge_text">{text("badge_text")}</SectionEyebrow>
                <h2 className="section-heading">
                  <MaskedWords text={heading} cmsField="heading" />{" "}
                  <span className="text-accent">
                    <MaskedWords text={headingAccent} startIndex={headingWordCount} cmsField="heading_accent" />
                  </span>
                </h2>
                <RevealText as="p" delay={0.4} className="mt-4 max-w-[560px] text-[15px] leading-[1.7] text-foreground/70">
                  <span data-cms-field="subtitle">{text("subtitle")}</span>
                </RevealText>
              </div>
              <div className="flex items-center gap-3">
                {(canPrev || canNext) && (
                  <>
                    <button type="button" aria-label="Previous" onClick={() => scrollBy(-1)} disabled={!canPrev} className={ARROW_CLS}>
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <button type="button" aria-label="Next" onClick={() => scrollBy(1)} disabled={!canNext} className={ARROW_CLS}>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </>
                )}
                <Link
                  to={NEWS_ARCHIVE_PATH}
                  className="ml-2 inline-flex items-center gap-2 font-barlow text-sm font-bold uppercase tracking-[0.16em] text-accent transition-all hover:gap-3"
                >
                  <span data-cms-field="button_text">{text("button_text")}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>

            <div
              ref={rowRef}
              onScroll={measure}
              className="scrollbar-hide -mx-1 flex snap-x snap-mandatory gap-5 overflow-x-auto px-1 pb-2"
            >
              {cards.map((card) => (
                <div key={card.key} className="w-[calc((100%-2.5rem)/3)] shrink-0 snap-start xl:w-[calc((100%-3.75rem)/4)]">
                  <NewsCard card={card} onOpen={card.kind === "special" ? viewSpecialClass : undefined} className={cn(card.key === "sample" && "pointer-events-none")} />
                </div>
              ))}
            </div>
          </div>
        </section>
      </DesktopCopy>
    </>
  );
}
