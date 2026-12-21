import { useLocation, useNavigate } from "react-router-dom";
import { useHomepageSection } from "@/hooks/useContent";
import { useSpecialClasses } from "@/hooks/useSpecialClasses";
import { fadeJumpToSection, type HomepageJumpState } from "@/lib/scrollToSection";
import { SPECIAL_CLASSES_SECTION_FALLBACKS } from "@/lib/homepageSectionFallbacks";

/** The homepage section that shows special classes, or null when it is switched off. */
function useSpecialClassesSectionId(): string | null {
  const { data } = useHomepageSection("special_classes");
  if (!data || data.is_enabled === false) return null;
  return typeof data.section_id === "string" && data.section_id.trim()
    ? data.section_id.trim()
    : SPECIAL_CLASSES_SECTION_FALLBACKS.section_id;
}

/**
 * "View class" for special classes - the announcement bar's button and the header's Classes
 * menu item. It lands on the homepage Special Classes section without a `#hash` in the URL and
 * without scrolling past the sections above it (a short fade + glide, see scrollToSection.ts);
 * when that section is switched off in the CMS it opens the schedule instead.
 *
 * `withSessions` also loads the upcoming special classes (the header shows its item only while
 * one is coming up); the bar skips that read, its announcement already says one exists.
 */
export function useViewSpecialClass({ withSessions = false }: { withSessions?: boolean } = {}) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const sectionId = useSpecialClassesSectionId();
  const { data: sessions = [] } = useSpecialClasses({ enabled: withSessions });

  const go = () => {
    if (!sectionId) {
      navigate("/schedule");
      return;
    }
    if (pathname === "/" && fadeJumpToSection(sectionId)) return;
    const state: HomepageJumpState = { jumpTo: sectionId };
    navigate("/", { state, replace: pathname === "/" });
  };

  return {
    go,
    /** Upcoming special classes, soonest first (empty unless `withSessions`). */
    sessions,
  };
}
