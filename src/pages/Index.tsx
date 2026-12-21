import { Helmet } from "react-helmet-async";
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useClasses, usePageContent } from "@/hooks/useContent";
import Hero from "@/components/Hero";
import { SectionBoundary, lazyWithRetry } from "@/lib/lazyWithRetry";
import { useStaticHandover } from "@/lib/prerenderBoot";
import { scrollToSection, settleOnSection, type HomepageJumpState } from "@/lib/scrollToSection";

// Footer pulls in framer-motion; keeping it lazy + deferred keeps vendor-motion out of the
// homepage's eager entry chunk (it loads when the user scrolls near the bottom).
const Footer = lazyWithRetry(() => import("@/components/Footer"));
const Community = lazyWithRetry(() => import("@/components/Community"));
const Schedule = lazyWithRetry(() => import("@/components/Schedule"));
const Classes = lazyWithRetry(() => import("@/components/Classes"));
const Coaches = lazyWithRetry(() => import("@/components/Coaches"));
const Testimonials = lazyWithRetry(() => import("@/components/Testimonials"));
const PricingSection = lazyWithRetry(() => import("@/components/PricingSection"));
const GalleryPreview = lazyWithRetry(() => import("@/components/GalleryPreview"));
const FAQSection = lazyWithRetry(() => import("@/components/FAQSection"));
const CTASection = lazyWithRetry(() => import("@/components/CTASection"));
const LocationSection = lazyWithRetry(() => import("@/components/LocationSection"));
const SpecialClasses = lazyWithRetry(() => import("@/components/SpecialClasses"));
const WorkWithUs = lazyWithRetry(() => import("@/components/WorkWithUs"));
const ComingUp = lazyWithRetry(() => import("@/components/ComingUp"));

const defaultSectionOrder = [
  "hero",
  "community",
  "schedule",
  "coming_up",
  "special_classes",
  "gallery",
  "classes",
  "coaches",
  "testimonials",
  "pricing",
  "faq",
  "cta",
  "location",
  "work_with_us",
];

const sectionComponents: Record<string, React.ComponentType<any>> = {
  hero: Hero,
  community: Community,
  schedule: Schedule,
  coming_up: ComingUp,
  special_classes: SpecialClasses,
  gallery: GalleryPreview,
  classes: Classes,
  coaches: Coaches,
  testimonials: Testimonials,
  pricing: PricingSection,
  faq: FAQSection,
  cta: CTASection,
  location: LocationSection,
  work_with_us: WorkWithUs,
};

type DeferredSectionProps = {
  sectionKey: string;
  eager: boolean;
  onActivate?: (sectionKey: string) => void;
  children: React.ReactNode;
};

function DeferredSection({ sectionKey, eager, onActivate, children }: DeferredSectionProps) {
  const [isVisible, setIsVisible] = useState(eager);
  const markerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (eager && !isVisible) {
      setIsVisible(true);
    }
  }, [eager, isVisible]);

  useEffect(() => {
    if (isVisible || eager) return;
    const marker = markerRef.current;
    if (!marker) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting) return;
        setIsVisible(true);
        onActivate?.(sectionKey);
        observer.disconnect();
      },
      {
        // Activate a little before the user reaches the section.
        rootMargin: "320px 0px",
      }
    );

    observer.observe(marker);
    return () => observer.disconnect();
  }, [isVisible, eager, onActivate, sectionKey]);

  useEffect(() => {
    if (isVisible) {
      onActivate?.(sectionKey);
    }
  }, [isVisible, onActivate, sectionKey]);

  if (isVisible) {
    return <>{children}</>;
  }

  return <div ref={markerRef} className="min-h-[220px] bg-muted/20" aria-hidden="true" />;
}

/**
 * True when this document came from scripts/prerender.mjs (it stamps #root with data-prerendered).
 * Read once at module load, before React replaces the prerendered markup with a client render. On a
 * prerendered document every section mounts up front: deferring them again would shrink the
 * rendered DOM Google indexes to two sections and get the homepage graded a Soft 404.
 */
const IS_PRERENDERED =
  typeof document !== "undefined" &&
  document.getElementById("root")?.dataset.prerendered === "1";

const Index = () => {
  const skipEntrance = useStaticHandover();
  const [activatedSections, setActivatedSections] = useState<Set<string>>(new Set(["hero", "community"]));
  const location = useLocation();
  // A link that wants a section without a #hash (the announcement bar's View class).
  const jumpTo = (location.state as HomepageJumpState | null)?.jumpTo ?? null;
  const hasHashTarget = Boolean(location.hash) || Boolean(jumpTo);
  const shouldLoadClasses =
    hasHashTarget || activatedSections.has("classes");

  const { data: homepageClasses } = useClasses({
    enabled: shouldLoadClasses,
    staleTime: 10 * 60 * 1000,
  });
  const { data: homepageContent, isLoading: isHomepageContentLoading } = usePageContent("homepage");

  const orderedSectionKeys = useMemo(() => {
    if (isHomepageContentLoading && (!homepageContent || (homepageContent as any[]).length === 0)) {
      // Prevent hidden sections from flashing before CMS visibility config loads.
      return ["hero", "community"];
    }

    const contentByKey = new Map<string, any>(
      (homepageContent || []).map((row: any) => [row.section_key, row]),
    );

    return [...defaultSectionOrder]
      .filter((key) => {
        const row = contentByKey.get(key);
        if (!row) return true;
        const content = row.content as Record<string, unknown> | null;
        return content?.is_enabled !== false;
      })
      .sort((a, b) => {
        const aOrder = contentByKey.get(a)?.order;
        const bOrder = contentByKey.get(b)?.order;
        const aRank = typeof aOrder === "number" ? aOrder : Number.MAX_SAFE_INTEGER;
        const bRank = typeof bOrder === "number" ? bOrder : Number.MAX_SAFE_INTEGER;
        return aRank - bRank;
      });
  }, [homepageContent, isHomepageContentLoading]);

  // Scroll to hash section when arriving from another page
  useEffect(() => {
    if (location.hash) {
      const id = location.hash.substring(1);
      setTimeout(() => {
        scrollToSection(id);
      }, 100);
    }
  }, [location.hash]);

  // Land on the requested section behind a short fade - never a smooth scroll past the sections
  // above it. Every section mounts at once for it (isEagerSection); settleOnSection keeps the
  // content hidden until they stop shifting. A layout effect, so the first frame is already hidden.
  useLayoutEffect(() => {
    if (!jumpTo) return;
    const reveal = settleOnSection(jumpTo);
    // Forget the request, so a reload of this entry starts at the top like any other.
    try {
      window.history.replaceState({ ...window.history.state, usr: null }, "");
    } catch {
      // The jump already happened; a reload would just jump again.
    }
    return reveal;
  }, [jumpTo, location.key]);

  const handleSectionActivated = (sectionKey: string) => {
    setActivatedSections((prev) => {
      if (prev.has(sectionKey)) return prev;
      const next = new Set(prev);
      next.add(sectionKey);
      return next;
    });
  };

  // Arriving with a hash means the visitor is aimed at a section further down, so deferring the
  // sections below would just hide the thing they asked for - render everything at once instead.
  // scripts/prerender.mjs leans on this too: it loads each route with a "#prerender" fragment so the
  // static capture contains the whole homepage rather than whatever an IntersectionObserver happened
  // to reach in time. Keep the hash branch; removing it silently thins out the prerendered homepage.
  const isEagerSection = (key: string) => {
    if (IS_PRERENDERED || hasHashTarget) return true;
    return key === "hero" || key === "community";
  };

  return (
    // The fade already played on the prerendered copy this render replaces (prerenderBoot.ts).
    <div className={skipEntrance ? "min-h-screen bg-background" : "min-h-screen bg-background animate-fadeIn"}>
      <Helmet>
        {/* Keep these three in step with the static copies in index.html - Helmet overwrites them on
            mount, so a mismatch means the crawler and the visitor read two different titles. The
            city belongs in the title: "Credence Jiujitsu" is a local brand query. */}
        <title>Credence Jiu Jitsu | BJJ School in Kelapa Gading, Jakarta</title>
        <meta name="description" content="Credence Jiu Jitsu (Credence Jiujitsu) — a disciplined yet welcoming Brazilian Jiu-Jitsu academy in Kelapa Gading, Jakarta Utara. Adults Gi, No-Gi, Kids BJJ and Open Mat classes." />
        <meta property="og:title" content="Credence Jiu Jitsu | BJJ School in Kelapa Gading, Jakarta" />
        <meta property="og:description" content="A disciplined yet welcoming Brazilian Jiu-Jitsu academy in Kelapa Gading, Jakarta Utara. Adults Gi, No-Gi, Kids BJJ and Open Mat." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/" />
      </Helmet>
      <main data-homepage-main>
        {orderedSectionKeys.map((key) => {
          const SectionComponent = sectionComponents[key];
          if (!SectionComponent) return null;

          return (
            <DeferredSection
              key={key}
              sectionKey={key}
              eager={isEagerSection(key)}
              onActivate={handleSectionActivated}
            >
              {/* One boundary per section, not one for the page: a chunk that cannot be fetched leaves
                 only its section absent, instead of AppErrorBoundary replacing the whole homepage with
                 "Page Failed To Render" (which Google grades a Soft 404). */}
              <SectionBoundary>
                <Suspense
                  fallback={<div className="min-h-[220px] bg-muted/20 animate-pulse" aria-hidden="true" />}
                >
                  {key === "classes" ? (
                    <SectionComponent classesData={homepageClasses} />
                  ) : (
                    <SectionComponent />
                  )}
                </Suspense>
              </SectionBoundary>
            </DeferredSection>
          );
        })}
      </main>
      {/* Eager with a hash too, like the sections: otherwise the "#prerender" capture only catches
          the footer when the scroll sweep happens to reach it. */}
      <DeferredSection sectionKey="footer" eager={IS_PRERENDERED || hasHashTarget}>
        <SectionBoundary>
          <Suspense fallback={<div className="min-h-[220px] bg-muted/20" aria-hidden="true" />}>
            <Footer />
          </Suspense>
        </SectionBoundary>
      </DeferredSection>
    </div>
  );
};

export default Index;
