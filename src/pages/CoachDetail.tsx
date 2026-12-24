import { Helmet } from "react-helmet-async";
import { TrialWhatsAppLine } from "@/components/shared/TrialWhatsAppLine";
import { useEffect } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import Footer from "@/components/Footer";
import { useCoach, usePageSection } from "@/hooks/useContent";
import { useAuthContext } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { ArrowRight, Instagram } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { getClassPath } from "@/lib/classPath";
import { classLevelLabel } from "@/lib/classLevel";
import { BLANK_PIXEL, getImageFallbackUrl, getOptimizedImageUrl } from "@/lib/imageDelivery";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import ScrollReveal from "@/components/shared/ScrollReveal";
import CtaAngleButton from "@/components/shared/CtaAngleButton";
import { CtaScrollZoomImage } from "@/components/shared/CtaScrollZoomImage";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import { CoachDetailMobile } from "@/components/mobile/pages/CoachesMobile";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";

// Section h2 - matches the design's 44px editorial heads (Eurostile bold, tight).
const SECTION_HEADING =
  `font-display font-black uppercase leading-[0.92] tracking-[-0.01em] text-[clamp(30px,4.5vw,44px)] ${PUBLIC_TYPE.blockTitle}`;

const DAY_ABBR3 = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const DAY_INITIALS = ["S", "M", "T", "W", "T", "F", "S"];

/** Belt-rank → swatch hex, mirroring the homepage Coaches section + ClassDetail. */
function getBeltColor(beltRank?: string | null): string {
  const rank = (beltRank || "").toLowerCase().replace(/\s*belt\s*$/, "").trim();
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

function normalizeBelt(raw: string | null): string {
  if (!raw) return "White Belt";
  const lower = raw.toLowerCase().trim();
  if (lower.endsWith("belt")) {
    return lower
      .split(" ")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");
  }
  return lower.charAt(0).toUpperCase() + lower.slice(1) + " Belt";
}

/** Robustly coerce a JSON-string / array / delimited-text field into a string list. */
function toList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((v) => (typeof v === "string" ? v.trim() : String(v ?? "").trim())).filter(Boolean);
  }
  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => (typeof v === "string" ? v.trim() : String(v ?? "").trim())).filter(Boolean);
      }
    } catch {
      // not JSON - fall through to delimited split
    }
    return raw.split(/\r?\n|,|•/).map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

type CoachScheduleSlot = {
  id: string;
  day_of_week: number;
  start_time: string | null;
  end_time: string | null;
  class: { id?: string | null; name?: string | null; skill_level?: string | null; slug?: string | null } | null;
};

function useCoachSchedule(coachId: string) {
  return useQuery({
    queryKey: ["coach-classes", coachId],
    queryFn: async () => {
      if (!coachId) return [];
      // Query both primary coach slots and slots where this coach is an extra
      const [primaryRes, extraRes] = await Promise.all([
        supabase
          .from("class_schedule")
          .select("id, day_of_week, start_time, end_time, class:classes!class_schedule_class_id_fkey(id, name, skill_level, slug)")
          .eq("coach_id", coachId)
          // A weekly list, so one-time sessions (special classes) stay out of it.
          .is("specific_date", null)
          .eq("is_cancelled", false)
          .order("day_of_week")
          .order("start_time"),
        supabase
          .from("class_schedule")
          .select("id, day_of_week, start_time, end_time, class:classes!class_schedule_class_id_fkey(id, name, skill_level, slug)")
          .contains("extra_coach_ids", [coachId])
          .is("specific_date", null)
          .eq("is_cancelled", false)
          .order("day_of_week")
          .order("start_time"),
      ]);
      const seen = new Set<string>();
      return [...(primaryRes.data || []), ...(extraRes.data || [])].filter((s) => {
        if (seen.has(s.id)) return false;
        seen.add(s.id);
        return true;
      });
    },
    enabled: !!coachId,
  });
}

type GroupedClass = {
  name: string;
  level: string | null;
  classId: string | null;
  days: number[];
  start: string;
  end: string;
};

// Group schedule slots by class name, collecting the days each runs on.
function groupByClass(slots: CoachScheduleSlot[]): GroupedClass[] {
  const map: Record<string, GroupedClass> = {};
  for (const slot of slots) {
    const name = slot.class?.name || "Class";
    if (!map[name]) {
      map[name] = {
        name,
        level: slot.class?.skill_level || null,
        classId: slot.class?.slug || slot.class?.id || null,
        days: [],
        start: slot.start_time?.slice(0, 5) || "",
        end: slot.end_time?.slice(0, 5) || "",
      };
    }
    if (typeof slot.day_of_week === "number") map[name].days.push(slot.day_of_week);
  }
  return Object.values(map);
}

/** Compact "magazine" day token: 3-letter for a single day, initials for many (e.g. MWF). */
function dayToken(days: number[]): string {
  const uniq = Array.from(new Set(days)).sort((a, b) => a - b);
  if (uniq.length === 0) return "TBA";
  if (uniq.length === 1) return DAY_ABBR3[uniq[0]] ?? "TBA";
  return uniq.map((d) => DAY_INITIALS[d] ?? "?").join("");
}

/** Full readable day list for the token's tooltip/aria (e.g. "Mon · Wed · Fri"). */
const DAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function dayTokenTitle(days: number[]): string {
  return Array.from(new Set(days))
    .sort((a, b) => a - b)
    .map((d) => DAY_NAMES_SHORT[d] ?? "")
    .filter(Boolean)
    .join(" · ");
}

/** Adaptive font size so long multi-day tokens never overflow their column. */
function tokenSizeClass(len: number): string {
  if (len <= 3) return "text-[28px] sm:text-[34px]";
  if (len <= 4) return "text-2xl sm:text-[30px]";
  if (len <= 5) return "text-xl sm:text-[26px]";
  return "text-lg sm:text-2xl";
}

type LineageNode = { name: string; belt?: string };

function parseLineage(raw: unknown): LineageNode[] {
  if (!raw) return [];
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return value
    .map((node) => {
      if (typeof node === "string") {
        const trimmed = node.trim();
        return trimmed ? { name: trimmed } : null;
      }
      if (!node || typeof node !== "object") return null;
      const name = "name" in node && typeof (node as { name?: unknown }).name === "string"
        ? (node as { name: string }).name.trim()
        : "";
      if (!name) return null;
      const belt = "belt" in node && typeof (node as { belt?: unknown }).belt === "string"
        ? (node as { belt: string }).belt.trim()
        : undefined;
      return { name, belt } as LineageNode;
    })
    .filter((node): node is LineageNode => node !== null);
}

// One-shot cover animations (scoped, prefers-reduced-motion aware). Below-fold
// sections use ScrollReveal instead.
const COVER_ANIM_CSS = `
@keyframes cd-slowZoom { from { transform: scale(1.14); } to { transform: scale(1); } }
@keyframes cd-riseUp { from { opacity: 0; transform: translateY(30px); } to { opacity: 1; transform: none; } }
@keyframes cd-fadeIn { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .cd-anim { animation: none !important; opacity: 1 !important; transform: none !important; }
}
`;

export default function CoachDetail() {
  const { id } = useParams<{ id: string }>();
  const coachKey = id || "";
  const { data: coach, isLoading } = useCoach(coachKey);
  const { data: scheduleData } = useCoachSchedule(coach?.id || "");
  const { data: detailData } = usePageSection("coaches", "detail");
  const { user } = useAuthContext();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [coachKey]);

  const detail = { ...getSectionDefaults("coaches", "detail"), ...(detailData || {}) };

  const handleBack = () => {
    if (location.key !== "default") navigate(-1);
    else navigate("/");
  };

  const handleBookTrial = () => {
    if (!user) navigate("/register");
    else navigate("/schedule");
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <main data-cms-section="detail" className="container-custom py-20">
          <div className="animate-pulse space-y-8">
            <div className="h-12 w-3/4 rounded bg-accent/20" />
            <div className="h-64 rounded bg-accent/10" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!coach) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <main className="container-custom py-20 text-center">
          <h1 className="mb-4 text-4xl font-black">Coach Not Found</h1>
          <p className="mb-8 text-muted-foreground">The coach you're looking for doesn't exist.</p>
          <Button variant="sage" onClick={handleBack}>Go Back</Button>
        </main>
        <Footer />
      </div>
    );
  }

  const coachWithExtras = coach as typeof coach & {
    social_handle?: string | null;
    social_url?: string | null;
    lineage_chain?: unknown;
    teaching_philosophy?: string | null;
    certifications?: unknown;
    hero_image_url?: string | null;
    metrics_years_teaching?: number | null;
    metrics_promoted_students?: number | null;
    metrics_competition_medals?: number | null;
    photo_focus_x?: number | null;
    photo_focus_y?: number | null;
    hero_zoom?: number | null;
    cta_focus_x?: number | null;
    cta_focus_y?: number | null;
    cta_zoom?: number | null;
  };

  const beltLabel = normalizeBelt(coach.belt_rank);
  const beltColor = getBeltColor(coach.belt_rank);
  const specialties = toList(coach.specializations);

  const yearsTraining = coach.experience_years ?? null;
  const studentsPromoted = coachWithExtras.metrics_promoted_students ?? null;
  const competitionMedals = coachWithExtras.metrics_competition_medals ?? null;
  const currentYear = new Date().getFullYear();

  const groupedClasses = groupByClass((scheduleData ?? []) as unknown as CoachScheduleSlot[]);
  const lineageNodes = parseLineage(coachWithExtras.lineage_chain);

  const nameWords = coach.full_name.trim().split(/\s+/).filter(Boolean);
  const nameLine1 = nameWords[0] || coach.full_name;
  const nameLine2 = nameWords.slice(1).join(" ");
  const firstName = nameLine1;
  const initials = coach.full_name.split(" ").map((w) => w[0]).join("").slice(0, 2);

  const title = coach.title || "Coach";
  const socialHandle = coachWithExtras.social_handle?.trim() || null;
  const socialUrl = coachWithExtras.social_url?.trim() || null;
  const igLabel = socialHandle || (socialUrl ? "Instagram" : null);

  // Cover prefers the dedicated hero image, falling back to the profile/card photo.
  const rawPhoto = coachWithExtras.hero_image_url || coach.profile_image || coach.photo_url || "";
  const coverPhoto = rawPhoto ? getOptimizedImageUrl(rawPhoto, { width: 1400, quality: 82, format: "webp" }) : "";
  const focusX = coachWithExtras.photo_focus_x;
  const focusY = coachWithExtras.photo_focus_y;
  const objectPosition =
    typeof focusX === "number" && typeof focusY === "number" ? `${focusX}% ${focusY}%` : "60% 28%";
  // Hero zoom (%) → scale multiplier applied on top of the entry animation.
  const heroScale = Math.max(1, (coachWithExtras.hero_zoom ?? 100) / 100);

  // CTA band framing - its own focal point + zoom (falls back to center / fit).
  const ctaFocusX = coachWithExtras.cta_focus_x;
  const ctaFocusY = coachWithExtras.cta_focus_y;
  const ctaObjectPosition =
    typeof ctaFocusX === "number" && typeof ctaFocusY === "number" ? `${ctaFocusX}% ${ctaFocusY}%` : "center";
  const ctaScale = Math.max(1, (coachWithExtras.cta_zoom ?? 100) / 100);

  // Coverlines - punchy focus areas, padded with a derived tenure line.
  const coverlines = specialties.slice(0, 3);
  if (coverlines.length < 3 && yearsTraining) coverlines.push(`${yearsTraining} years on the mat`);

  // Vitals - only rows that have real data. `href` renders the value as a link.
  const baseLocation = String(detail.base_location || "").trim();
  const createdYear = coach.created_at ? new Date(coach.created_at).getFullYear() : null;
  // Prefer the admin-set "since year", then the record's created year, then a derived estimate.
  const activeSince = coach.since_year ?? createdYear ?? (yearsTraining ? currentYear - yearsTraining : null);
  const vitals: { label: string; value: string; href?: string; field?: string }[] = [
    { label: "Belt", value: beltLabel },
    ...(activeSince ? [{ label: "Active since", value: String(activeSince) }] : []),
    ...(igLabel ? [{ label: "Instagram", value: igLabel, href: socialUrl || undefined }] : []),
    ...(studentsPromoted ? [{ label: "Students promoted", value: String(studentsPromoted) }] : []),
    ...(competitionMedals ? [{ label: "Competition medals", value: String(competitionMedals) }] : []),
    ...(baseLocation ? [{ label: "Base", value: baseLocation, field: "base_location" }] : []),
  ];

  // Story paragraphs (from full_bio, falling back to bio).
  const storyParagraphs = (coach.full_bio || coach.bio || "")
    .split(/\n{2,}|\r\n\r\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const pullQuote = (coachWithExtras.teaching_philosophy || "").trim();

  const ctaSubtitle = String(detail.cta_subtitle || "").replace(/\{name\}/g, firstName);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>{coach?.name ? `${coach.name} | Credence Jiu Jitsu Coach` : "Our Coaches | Credence Jiu Jitsu"}</title>
        <meta name="description" content={coach?.name ? `Meet ${coach.name}, coach at Credence Jiu Jitsu BJJ Academy. View their background, certifications, and teaching schedule.` : "Meet the Credence Jiu Jitsu coaching team."} />
        <meta property="og:title" content={coach?.name ? `${coach.name} | Credence Jiu Jitsu Coach` : "Our Coaches | Credence Jiu Jitsu"} />
        <link rel="canonical" href={`https://www.credencejiujitsu.com/coaches/${coachKey}`} />
      </Helmet>
      <style>{COVER_ANIM_CSS}</style>

      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch
        mobile={
          <CoachDetailMobile
            name={coach.full_name}
            photo={coverPhoto}
            objectPosition={objectPosition}
            vitals={vitals}
            vitalsLabel={detail.vitals_label}
            storyLabel={detail.story_eyebrow}
            story={storyParagraphs}
            record={coach.achievements || ""}
            credentials={coach.credentials || ""}
            quote={pullQuote}
            classes={groupedClasses.map((cls) => ({
              key: cls.name,
              token: dayToken(cls.days),
              name: cls.name,
              level: classLevelLabel(cls.level) || "",
              time: cls.start && cls.end ? `${cls.start}–${cls.end}` : "TBA",
              path: cls.classId ? getClassPath(cls.classId) : null,
            }))}
            classesHeading={detail.rundown_heading}
            scheduleLinkLabel={detail.rundown_link_label}
            lineageHeading={detail.lineage_heading}
            lineage={lineageNodes.map((node) => ({
              name: node.name,
              belt: node.belt || "Black Belt",
              color: getBeltColor(node.belt),
            }))}
            selfBelt={`${beltLabel} · ${title}`}
            recordLabel={detail.record_label}
            credentialsLabel={detail.credentials_label}
          />
        }
      >
      <main>
        {/* Cover (portrait hero · full-bleed) */}
        <section className="relative flex min-h-[86vh] flex-col overflow-hidden bg-black">
            {coverPhoto ? (
              // Wrapper carries the persistent admin zoom (reduced-motion safe); the
              // img keeps the one-shot entry zoom so the two compose cleanly.
              <div
                className="absolute inset-0"
                style={{ transform: `scale(${heroScale})`, transformOrigin: objectPosition }}
              >
                <picture>
                  {/* Phones show CoachDetailMobile; a blank pixel keeps them from fetching this hidden copy. */}
                  <source media="(max-width: 1023px)" srcSet={BLANK_PIXEL} />
                  <img
                    src={coverPhoto}
                    alt={coach.full_name}
                    style={{ objectPosition, animation: "cd-slowZoom 2.6s cubic-bezier(0.22,1,0.36,1) both" }}
                    onError={(e) => {
                      const img = e.currentTarget;
                      const fb = getImageFallbackUrl(img.src);
                      if (fb !== img.src) img.src = fb;
                    }}
                    {...({ fetchpriority: "high" } as Record<string, string>)}
                    className="cd-anim h-full w-full object-cover bw-technical"
                  />
                </picture>
              </div>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center bg-card">
                <span className="text-[22vw] font-black leading-none text-accent/10 select-none">{initials}</span>
              </div>
            )}

            {/* Scrims - left-weighted + bottom fade so copy stays readable over any photo */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/95 via-background/55 to-transparent" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-background/90 via-transparent to-transparent" />

            {/* Rotated edge label (decorative, desktop only) */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-5 top-1/2 hidden -translate-y-1/2 rotate-180 text-[11px] font-bold uppercase tracking-[0.32em] text-white/40 lg:block"
              style={{ writingMode: "vertical-rl" }}
            >
              {title}
            </span>

            <div className="container-custom relative z-10 flex flex-1 flex-col pb-12 pt-24 md:pb-14 md:pt-28">
              {/* Coverlines (left) + belt chip (right) */}
              <div className="flex items-start justify-between gap-4">
                {coverlines.length > 0 ? (
                  <div className="flex max-w-[440px] flex-col gap-3.5">
                    {coverlines.map((line, i) => (
                      <div
                        key={line}
                        className="cd-anim flex items-center gap-3"
                        style={{ animation: `cd-riseUp .7s ease-out ${0.5 + i * 0.12}s both` }}
                      >
                        <span className="h-[2px] w-6 shrink-0 bg-accent" />
                        <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-white/85">{line}</span>
                      </div>
                    ))}
                  </div>
                ) : <span />}

                <div
                  className="cd-anim inline-flex shrink-0 items-center gap-2 rounded-full border border-white/25 bg-black/40 px-3.5 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white backdrop-blur-sm"
                  style={{ animation: "cd-fadeIn 1s ease-out .9s both" }}
                >
                  <span className="h-3.5 w-1 rounded-sm" style={{ backgroundColor: beltColor }} />
                  {beltLabel}
                </div>
              </div>

              {/* Name block (bottom-anchored) */}
              <div className="mt-auto pt-16">
                <span
                  data-cms-section="detail"
                  data-cms-field="cover_story_kicker"
                  className="cd-anim mb-3.5 block text-[11px] font-semibold uppercase tracking-[0.24em] text-accent"
                  style={{ animation: "cd-fadeIn .9s ease-out .4s both" }}
                >
                  {detail.cover_story_kicker}
                </span>
                <h1 className={`font-display font-black uppercase leading-[0.82] tracking-[-0.02em] text-[clamp(56px,13vw,130px)] ${PUBLIC_TYPE.displayTitle}`}>
                  <span className="block overflow-hidden">
                    <span
                      className="cd-anim inline-block text-white"
                      style={{ animation: "cd-riseUp .85s cubic-bezier(0.22,1,0.36,1) .3s both" }}
                    >
                      {nameLine1}
                    </span>
                  </span>
                  {nameLine2 && (
                    <span className="block overflow-hidden">
                      <span
                        className="cd-anim inline-block text-transparent"
                        style={{
                          animation: "cd-riseUp .85s cubic-bezier(0.22,1,0.36,1) .44s both",
                          WebkitTextStroke: "2px hsl(var(--accent))",
                        }}
                      >
                        {nameLine2}
                      </span>
                    </span>
                  )}
                </h1>
              </div>
            </div>
        </section>

        {/* Vitals + story spread */}
        {(vitals.length > 0 || storyParagraphs.length > 0) && (
          <section className="border-t border-border">
            <div className="container-custom grid md:grid-cols-[300px_1fr]">
              <div className="border-b border-border py-10 md:border-b-0 md:border-r md:py-14 md:pr-12">
                <p className={cn(KICKER_CLS, "mb-5 text-white/45")} data-cms-section="detail" data-cms-field="vitals_label">
                  {detail.vitals_label}
                </p>
                {vitals.length > 0 && (
                  <div className="border-t border-border">
                    {vitals.map((row) => (
                      <div key={row.label} className="border-b border-border/70 py-3.5">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-white/40">{row.label}</p>
                        {row.href ? (
                          <a
                            href={row.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1.5 text-base font-semibold text-accent transition-opacity hover:opacity-80"
                          >
                            {row.label === "Instagram" && <Instagram className="h-3.5 w-3.5" />}
                            {row.value}
                          </a>
                        ) : (
                          <p
                            className="mt-1 text-base font-semibold text-foreground tabular-nums"
                            {...(row.field ? { "data-cms-section": "detail", "data-cms-field": row.field } : {})}
                          >
                            {row.value}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="py-10 md:py-14 md:pl-14">
                <ScrollReveal variant="fade-up">
                  <p className={cn(KICKER_CLS, "mb-5 text-accent")} data-cms-section="detail" data-cms-field="story_eyebrow">
                    {detail.story_eyebrow}
                  </p>
                </ScrollReveal>
                {storyParagraphs.length > 0 ? (
                  storyParagraphs.map((para, i) => (
                    <ScrollReveal key={i} variant="fade-up" delay={Math.min(0.1 + i * 0.08, 0.4)}>
                      <p
                        className={cn(
                          "whitespace-pre-line",
                          i === 0
                            ? "text-lg leading-relaxed text-foreground/80 md:text-xl"
                            : "mt-5 text-base leading-relaxed text-foreground/60",
                        )}
                      >
                        {para}
                      </p>
                    </ScrollReveal>
                  ))
                ) : (
                  <p className="text-lg leading-relaxed text-foreground/70">
                    {title} at Credence Jiu Jitsu.
                  </p>
                )}

                {coach.achievements && (
                  <ScrollReveal variant="fade-up" delay={0.2} className="mt-10">
                    <p className={cn(KICKER_CLS, "mb-3 text-accent")} data-cms-field="record_label">{detail.record_label}</p>
                    <p className="whitespace-pre-line text-sm leading-7 text-foreground/70 md:text-base">
                      {coach.achievements}
                    </p>
                  </ScrollReveal>
                )}

                {coach.credentials && (
                  <ScrollReveal variant="fade-up" delay={0.25} className="mt-8">
                    <p className={cn(KICKER_CLS, "mb-3 text-accent")} data-cms-field="credentials_label">{detail.credentials_label}</p>
                    <p className="whitespace-pre-line text-sm leading-7 text-foreground/70 md:text-base">
                      {coach.credentials}
                    </p>
                  </ScrollReveal>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Pull quote */}
        {pullQuote && (
          <section className="border-t border-border">
            <div className="container-custom py-16 text-center md:py-20">
              <ScrollReveal variant="fade-up">
                <span aria-hidden="true" className="block font-display text-[80px] font-black leading-[0.5] text-accent">
                  &ldquo;
                </span>
                <blockquote className="mx-auto mt-3 max-w-[920px] font-display text-2xl font-black leading-[1.25] tracking-[-0.01em] md:text-[40px]">
                  {pullQuote}
                </blockquote>
                <p className="mt-6 text-xs uppercase tracking-[0.2em] text-white/45">— {coach.full_name}</p>
              </ScrollReveal>
            </div>
          </section>
        )}

          {/* Class rundown */}
          {groupedClasses.length > 0 && (
            <section className="border-t border-border">
              <div className="container-custom py-14 md:py-16">
              <ScrollReveal variant="fade-up" className="mb-9 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className={cn(KICKER_CLS, "mb-2 text-accent")} data-cms-section="detail" data-cms-field="rundown_eyebrow">
                    {detail.rundown_eyebrow}
                  </p>
                  <h2 className={SECTION_HEADING} data-cms-section="detail" data-cms-field="rundown_heading">
                    {detail.rundown_heading}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("/schedule")}
                  className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/55 transition-colors hover:text-accent"
                >
                  <span data-cms-section="detail" data-cms-field="rundown_link_label">{detail.rundown_link_label}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </ScrollReveal>

              <div className="border-t border-border">
                {groupedClasses.map((cls, index) => {
                  const isAdvanced = /advanced/i.test(cls.level || "");
                  const tokenColor = isAdvanced ? "#c63232" : "hsl(var(--accent))";
                  const timeLabel = cls.start && cls.end ? `${cls.start}–${cls.end}` : "TBA";
                  const token = dayToken(cls.days);
                  const row = (
                    <div className="grid grid-cols-[96px_1fr] items-center gap-4 py-6 sm:grid-cols-[160px_1fr_auto] sm:gap-8">
                      <span
                        title={dayTokenTitle(cls.days)}
                        className={cn(
                          "font-display font-black leading-[0.8] tracking-[0.02em] whitespace-nowrap",
                          tokenSizeClass(token.length),
                        )}
                        style={{ color: tokenColor, opacity: 0.6 }}
                      >
                        {token}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-xl font-bold text-foreground sm:text-2xl">{cls.name}</h3>
                        <span className="text-[11px] uppercase tracking-[0.12em] text-white/45">
                          {classLevelLabel(cls.level) || "All levels"}
                        </span>
                      </div>
                      <span className="col-span-2 font-display text-base font-semibold tabular-nums text-accent sm:col-span-1 sm:text-[17px]">
                        {timeLabel}
                      </span>
                    </div>
                  );
                  return (
                    <ScrollReveal
                      key={cls.name}
                      variant="fade-up"
                      delay={Math.min(index * 0.06, 0.3)}
                      className="border-b border-border/70"
                    >
                      {cls.classId ? (
                        <button
                          type="button"
                          onClick={() => navigate(getClassPath(cls.classId!))}
                          className="block w-full text-left transition-colors hover:bg-white/[0.02]"
                        >
                          {row}
                        </button>
                      ) : (
                        row
                      )}
                    </ScrollReveal>
                  );
                })}
              </div>
              </div>
            </section>
          )}

          {/* Lineage timeline */}
          {lineageNodes.length > 0 && (
            <section className="border-t border-border">
              <div className="container-custom py-14 md:py-16">
              <ScrollReveal variant="fade-up" className="mb-9">
                <p className={cn(KICKER_CLS, "mb-2 text-accent")} data-cms-section="detail" data-cms-field="lineage_eyebrow">
                  {detail.lineage_eyebrow}
                </p>
                <h2 className={SECTION_HEADING} data-cms-section="detail" data-cms-field="lineage_heading">
                  {detail.lineage_heading}
                </h2>
                {detail.lineage_note && (
                  <p className="mt-3 max-w-xl text-sm text-white/50" data-cms-section="detail" data-cms-field="lineage_note">
                    {detail.lineage_note}
                  </p>
                )}
              </ScrollReveal>

              <div className="relative pl-9">
                <span
                  aria-hidden="true"
                  className="absolute left-[9px] top-2 bottom-2 w-0.5"
                  style={{ background: "linear-gradient(#c63232, hsl(var(--accent)))" }}
                />
                {lineageNodes.map((node, index) => {
                  const dotColor = getBeltColor(node.belt);
                  return (
                    <ScrollReveal
                      key={`${node.name}-${index}`}
                      variant="fade-up"
                      delay={Math.min(index * 0.06, 0.35)}
                      className="relative pb-6 last:pb-0"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute left-[-32px] top-1 h-3 w-3 rounded-full"
                        style={{ backgroundColor: dotColor, boxShadow: "0 0 0 4px hsl(var(--background))" }}
                      />
                      <p className="text-[17px] font-semibold text-foreground">{node.name}</p>
                      <p className="mt-1 text-[11px] uppercase tracking-[0.1em] text-white/45">{node.belt || "Black Belt"}</p>
                    </ScrollReveal>
                  );
                })}
                {/* The coach as the final, emphasized node */}
                <ScrollReveal variant="fade-up" delay={0.4} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute left-[-34px] top-0.5 h-4 w-4 rounded-full bg-accent"
                    style={{ boxShadow: "0 0 0 4px hsl(var(--background))" }}
                  />
                  <p className="text-[19px] font-black text-accent">{coach.full_name}</p>
                  <p className="mt-1 text-[11px] uppercase tracking-[0.1em] text-white/55">{beltLabel} · {title}</p>
                </ScrollReveal>
              </div>
              </div>
            </section>
          )}

        {/* CTA image band · full-bleed */}
        <section className="relative flex min-h-[440px] items-center overflow-hidden border-t border-border bg-black">
            <CtaScrollZoomImage
              image={coverPhoto}
              className="bw-technical"
              overlayClassName={null}
              objectPosition={ctaObjectPosition}
              baseScale={ctaScale}
            />
            <div className="pointer-events-none absolute inset-0 bg-black/45" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/95 via-background/70 to-background/35" />

            <div className="container-custom relative z-10">
              <div className="max-w-[620px]">
              <ScrollReveal variant="fade-up">
                <p className={cn(KICKER_CLS, "mb-4 tracking-[0.28em] text-accent")} data-cms-section="detail" data-cms-field="cta_eyebrow">
                  {detail.cta_eyebrow}
                </p>
                <h2 className={`font-display font-black uppercase leading-[0.98] tracking-[-0.01em] text-[clamp(36px,6vw,52px)] text-white ${PUBLIC_TYPE.blockTitle}`}>
                  <span data-cms-section="detail" data-cms-field="cta_heading_prefix">{detail.cta_heading_prefix}</span>{" "}
                  <span className="text-accent">{firstName}</span>
                </h2>
                <p className="mt-4 max-w-lg text-base leading-relaxed text-white/80 md:text-[17px]">
                  {ctaSubtitle}
                </p>
                <div className="mt-8 flex flex-wrap gap-4">
                  <CtaAngleButton
                    variant="primary"
                    text={detail.cta_primary_label}
                    onClick={handleBookTrial}
                    cmsSection="detail"
                    cmsField="cta_primary_label"
                  />
                </div>
                {!user && <TrialWhatsAppLine className="mt-5 text-left text-[14px]" />}
              </ScrollReveal>
              </div>
            </div>
          </section>
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
