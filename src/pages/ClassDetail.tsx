import { Helmet } from "react-helmet-async";
import { FRAME_CLS } from "@/lib/imageSpecs";
import { TrialWhatsAppLine } from "@/components/shared/TrialWhatsAppLine";
import { useEffect, useMemo } from "react";
import { useParams, Link, useNavigate, useLocation } from "react-router-dom";
import Footer from "@/components/Footer";
import { useClass, useClassSchedule, usePageSection } from "@/hooks/useContent";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { beltDisplayLabel } from "@/lib/beltUtils";
import { useAuthContext } from "@/contexts/AuthContext";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Clock, Users, Target, Backpack, User, UserCheck } from "lucide-react";
import { classJoinLabel, classJoinRuleOf } from "@/lib/classEligibility";
import { getClassImage } from "@/lib/classImages";
import { getClassPath } from "@/lib/classPath";
import { classLevelLabel } from "@/lib/classLevel";
import { todayJakartaYmd } from "@/lib/format";
import { cn } from "@/lib/utils";
import CtaAngleButton from "@/components/shared/CtaAngleButton";
import SectionLink from "@/components/shared/SectionLink";
import { MaskedWords, RevealText } from "@/components/shared/WelcomeTitle";
import ScrollReveal from "@/components/shared/ScrollReveal";
import { useClassCapacityLimits } from "@/hooks/useClassCapacityLimits";
import { effectiveCapacity } from "@/lib/classCapacity";
import ClassDetailMobile from "@/components/mobile/pages/ClassDetailMobile";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";
import HeroPhoto from "@/components/shared/HeroPhoto";

// Medium section heading - deliberately smaller than the hero's `.section-heading`
// so the hero stays the single statement headline and inner sections read calmer.
const INNER_HEADING =
  `font-display font-black uppercase leading-[0.88] tracking-[-0.01em] text-[clamp(30px,4.5vw,52px)] ${PUBLIC_TYPE.blockTitle}`;

// Category + level mirror the class manager (classes.category + classes.skill_level),
// NOT the legacy classes.class_type column (which is "adult_gi" on every row).
const CATEGORY_LABELS: Record<string, string> = { adults: "Adults", kids: "Kids", open: "Open" };

const normalizeListField = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
      .filter(Boolean);
  }

  if (typeof value === "string") {
    const raw = value.trim();
    if (!raw) return [];

    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
          .filter(Boolean);
      }
    } catch {
      // Not JSON, continue with text split.
    }

    return raw
      .split(/\r?\n|,|•|-\s+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  if (value && typeof value === "object") {
    const candidate = (value as Record<string, unknown>).items;
    if (Array.isArray(candidate)) {
      return candidate
        .map((item) => (typeof item === "string" ? item.trim() : String(item ?? "").trim()))
        .filter(Boolean);
    }
  }

  return [];
};

/** Belt-rank → swatch hex, mirroring the homepage Coaches section. */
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

/** Fetch all unique coaches assigned to a specific class (primary + extra). */
function useClassCoaches(classId: string) {
  return useQuery({
    queryKey: ["class-coaches", classId],
    queryFn: async () => {
      if (!classId) return [];
      const { data } = await supabase
        .from("class_schedule")
        .select("coach_id, extra_coach_ids")
        .eq("class_id", classId)
        // The regular roster, so one-time sessions (special classes) stay out of it.
        .is("specific_date", null)
        .eq("is_cancelled", false);

      const ids = new Set<string>();
      (data || []).forEach((s: any) => {
        if (s.coach_id) ids.add(s.coach_id);
        (s.extra_coach_ids || []).forEach((id: string) => ids.add(id));
      });
      if (ids.size === 0) return [];

      const { data: coaches } = await supabase
        .from("coaches")
        .select("id, full_name, photo_url, profile_image, belt_rank, bio, slug")
        .in("id", Array.from(ids))
        .eq("is_active", true);
      return coaches || [];
    },
    enabled: !!classId,
  });
}

/** Editorial coach card - mirrors the homepage Coaches section treatment. */
function CoachCard({ coach, index }: { coach: any; index: number }) {
  const slug = coach.slug || coach.id;
  const displayName = coach.full_name || "Coach";
  const photo = coach.profile_image || coach.photo_url || "";
  const initials = displayName
    .split(" ")
    .map((w: string) => w[0])
    .join("")
    .slice(0, 2);
  const beltColor = getBeltColor(coach.belt_rank);

  return (
    <Link
      to={`/coaches/${slug}`}
      className="group relative block overflow-hidden animate-in fade-in slide-in-from-bottom-4 fill-mode-forwards"
      style={{ animationDelay: `${index * 100}ms` }}
    >
      <div className={cn("relative overflow-hidden rounded-lg bg-black", FRAME_CLS.coachPhoto)}>
        {photo ? (
          <img
            {...responsiveImage(photo, { widths: IMAGE_WIDTHS.card, sizes: "(min-width: 1024px) 25vw, 50vw" })}
            onError={(e) => showOriginalImage(e.currentTarget, photo)}
            alt={displayName}
            // Lazy also keeps a phone (which shows ClassDetailMobile) from fetching this hidden copy.
            loading="lazy"
            decoding="async"
            className="absolute inset-0 h-full w-full object-cover bw-technical-hover scale-[1.2] group-hover:scale-100"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center bg-card">
            <span className="text-7xl font-black text-accent/20 select-none">{initials}</span>
          </div>
        )}
        <div className="absolute inset-0 bg-black/40 transition-colors duration-300 group-hover:bg-black/20" />
        <div className="absolute inset-x-0 bottom-0 p-5">
          <span className="mb-2.5 block h-1 w-10 rounded-full" style={{ backgroundColor: beltColor }} />
          <h3 className="card-white-text text-white font-black uppercase tracking-wide text-lg md:text-xl leading-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.7)]">
            {displayName}
          </h3>
          {/* Collapsed by default; expands on hover and pushes the name up */}
          <div className="grid grid-rows-[0fr] transition-[grid-template-rows] duration-300 ease-out group-hover:grid-rows-[1fr]">
            <div className="overflow-hidden">
              <span className="card-white-text inline-block pt-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] transition-transform duration-200 hover:scale-110">
                View more
              </span>
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}

export default function ClassDetail() {
  const { "*": id } = useParams<{ "*": string }>();
  const { data: classItem, isLoading } = useClass(id || '');
  const { data: schedule } = useClassSchedule();
  const { data: coaches } = useClassCoaches(classItem?.id || '');
  const capacityLimitsOn = useClassCapacityLimits();
  // Shared chrome labels for every class detail page (Admin → Pages → Classes →
  // "Class Detail Chrome"). Per-class content still comes from the class record.
  const { data: detailData } = usePageSection("classes", "detail");
  const detail = { ...getSectionDefaults("classes", "detail"), ...detailData };
  const { user } = useAuthContext();
  const navigate = useNavigate();
  const location = useLocation();

  // Build a UUID→coach lookup - must be above early returns (Rules of Hooks)
  const coachMap = useMemo(() => {
    const map = new Map<string, (typeof coaches)[number]>();
    (coaches || []).forEach((c: any) => map.set(c.id, c));
    return map;
  }, [coaches]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  const handleBack = () => {
    if (location.key !== "default") {
      navigate(-1);
      return;
    }
    navigate("/#classes");
  };

  // A guest joins with this class already chosen in the sign-up (/register?program=…).
  const handleBookTrial = () => {
    if (!user) {
      navigate(classItem?.id ? `/register?program=${classItem.id}` : "/register");
    } else {
      navigate("/schedule");
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">
        <main className="container-custom py-20">
          <div className="animate-pulse space-y-8">
            <div className="h-12 w-3/4 rounded bg-accent/20" />
            <div className="h-64 rounded bg-accent/10" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (!classItem) {
    return (
      <div className="min-h-screen bg-background">
        <main className="container-custom py-20 text-center">
          <h1 className="mb-4 text-4xl font-black">{detail.not_found_title}</h1>
          <p className="mb-8 text-foreground/70">{detail.not_found_text}</p>
          <Button onClick={handleBack}>{detail.not_found_button}</Button>
        </main>
        <Footer />
      </div>
    );
  }

  const whatYouLearn = normalizeListField(classItem.what_you_learn);
  const whatToBring = normalizeListField(classItem.what_to_bring);
  // Hero/header banner - prefers the dedicated header image, then the class image, then the type default.
  const heroImage = getClassImage(classItem.class_type, classItem.header_image_url || classItem.image_url);
  // In-page "class image" - rendered in a 16:9 frame, so it prefers the wide
  // image; the card image is a 4:5 portrait and only stands in when none is set.
  const classImage = getClassImage(classItem.class_type, classItem.header_image_url || classItem.image_url);
  // 0 = unlimited - also every class while capacity limits are switched off.
  const classCapacity = effectiveCapacity(classItem.max_capacity, capacityLimitsOn);
  const capacityLabel = classCapacity === 0 ? "Unlimited" : `${classCapacity} students`;
  const categoryLabel = CATEGORY_LABELS[(classItem.category || "adults").toLowerCase()]
    || classItem.category || "Program";
  // Who can join comes from the class's own settings (Class Manager → Who can join), never its name.
  const joinLabel = classJoinLabel(classJoinRuleOf(classItem));
  const heroFacts = [
    { icon: Clock, label: `${classItem.duration_minutes || 60} min` },
    { icon: Users, label: capacityLabel },
    { icon: Target, label: classLevelLabel(classItem.skill_level) },
    ...(joinLabel ? [{ icon: UserCheck, label: joinLabel }] : []),
  ];

  // Filter schedule for this class. A one-time session (a special class) belongs to a
  // single date, so it drops off the timetable once that date has passed.
  const classSchedule = schedule?.filter(
    (s: any) => s.class_id === classItem.id && (!s.specific_date || s.specific_date >= todayJakartaYmd()),
  ) || [];
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const scheduleList = [...classSchedule].sort((a: any, b: any) => {
    const aDate = a.specific_date || "";
    const bDate = b.specific_date || "";
    if (aDate && bDate && aDate !== bDate) return aDate.localeCompare(bDate);
    const aDay = typeof a.day_of_week === "number" ? a.day_of_week : 99;
    const bDay = typeof b.day_of_week === "number" ? b.day_of_week : 99;
    if (aDay !== bDay) return aDay - bDay;
    return String(a.start_time || "").localeCompare(String(b.start_time || ""));
  });

  // Mobile model (below lg) - the same data the desktop sections read.
  const mobileTimes = scheduleList.map((slot: any) => {
    const coachIds: string[] = [...(slot.coach_id ? [slot.coach_id] : []), ...(slot.extra_coach_ids || [])];
    const names = coachIds.map((cid) => coachMap.get(cid)?.full_name || slot.coach?.full_name).filter(Boolean);
    return {
      id: slot.id,
      day: slot.specific_date
        ? new Date(`${slot.specific_date}T00:00:00`).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })
        : typeof slot.day_of_week === "number" ? dayNames[slot.day_of_week] : "Day not set",
      oneTime: !!slot.specific_date,
      time: `${String(slot.start_time || "").slice(0, 5)} - ${String(slot.end_time || "").slice(0, 5)}`,
      coaches: Array.from(new Set(names)).join(" · "),
    };
  });

  // Instructor grid width/columns scale with how many coaches the class has.
  const coachGridClass = coaches && coaches.length === 1
    ? "max-w-sm grid-cols-1"
    : coaches && coaches.length === 2
      ? "max-w-2xl grid-cols-1 sm:grid-cols-2"
      : "max-w-4xl grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>{classItem?.name ? `${classItem.name} | Credence Jiu Jitsu` : "BJJ Classes | Credence Jiu Jitsu"}</title>
        <meta name="description" content={classItem?.name ? `Learn about ${classItem.name} at Credence Jiu Jitsu — class details, schedule, and how to join.` : "Explore BJJ classes at Credence Jiu Jitsu."} />
        <meta property="og:title" content={classItem?.name ? `${classItem.name} | Credence Jiu Jitsu` : "BJJ Classes | Credence Jiu Jitsu"} />
        <link rel="canonical" href={`https://www.credencejiujitsu.com${getClassPath(id || "")}`} />
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "Course",
          "name": classItem.name,
          "description": classItem.description || `${classItem.name} class at Credence Jiu Jitsu.`,
          "provider": {
            "@type": "Organization",
            "name": "Credence Jiu Jitsu",
            "url": "https://www.credencejiujitsu.com"
          },
          "url": `https://www.credencejiujitsu.com${getClassPath(id || "")}`,
          ...(classItem.duration_minutes ? { "timeRequired": `PT${classItem.duration_minutes}M` } : {}),
        })}</script>
      </Helmet>
      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch
        mobile={
          <ClassDetailMobile
            name={classItem.name}
            description={classItem.description || ""}
            fullDescription={classItem.full_description || classItem.description || ""}
            heroImage={heroImage || ""}
            vitals={[
              { label: "Program", value: categoryLabel },
              { label: "Level", value: classLevelLabel(classItem.skill_level) },
              { label: "Duration", value: `${classItem.duration_minutes || 60} min` },
              { label: "Capacity", value: capacityLabel },
              ...(joinLabel ? [{ label: "Who can join", value: joinLabel }] : []),
            ]}
            learn={whatYouLearn}
            bring={whatToBring}
            times={mobileTimes}
            coaches={(coaches || []).map((coach: any) => ({
              id: coach.id,
              name: coach.full_name || "Coach",
              path: `/coaches/${coach.slug || coach.id}`,
              photo: coach.profile_image || coach.photo_url || "",
              beltColor: getBeltColor(coach.belt_rank),
              belt: coach.belt_rank ? beltDisplayLabel(coach.belt_rank) : "",
            }))}
            labels={{
              overview: `${detail.overview_heading} ${detail.overview_heading_accent}`.trim(),
              learn: detail.learn_label,
              bring: detail.bring_label,
              timetableHeading: detail.timetable_heading,
              timetableLink: detail.timetable_link_label,
              teamHeading: `${detail.team_heading} ${detail.team_heading_accent}`.trim(),
            }}
          />
        }
      >
      <main data-cms-section="detail">
        {/* Hero - the one statement headline (full-bleed, bottom-anchored) */}
        <section className="relative flex min-h-[80vh] flex-col overflow-hidden bg-background">
          {heroImage && (
            <div className="absolute inset-0">
              <HeroPhoto url={heroImage} alt={classItem.name} desktopOnly className="h-full w-full object-cover bw-technical" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/30" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-background/80 to-transparent" />
          {/* Left-anchored scrim so the headline/description stay readable over any uploaded photo */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/85 via-background/35 to-transparent" />

          <div className="container-custom relative z-10 flex flex-1 flex-col pb-12 pt-24 md:pb-16 md:pt-28">
            <div className="mt-auto max-w-3xl pt-16">
              <div className="mb-5 flex items-center gap-3">
                <span className="h-px w-8 bg-accent" />
                <span className={cn(KICKER_CLS, "text-white/80")}>
                  {categoryLabel} · {classLevelLabel(classItem.skill_level)}
                </span>
              </div>
              <h1 className={`section-heading ${PUBLIC_TYPE.sectionTitle} text-white`}>
                <MaskedWords text={classItem.name} />
              </h1>
              {classItem.description && (
                <RevealText as="p" delay={0.3} className="mt-5 max-w-2xl text-base leading-relaxed text-white/80 md:text-lg">
                  {classItem.description}
                </RevealText>
              )}
              <div className="mt-7 flex flex-wrap gap-2.5">
                {heroFacts.map(({ icon: Icon, label }) => (
                  <span
                    key={label}
                    className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-2 text-sm font-medium text-white/90 backdrop-blur-sm"
                  >
                    <Icon className="h-4 w-4 text-accent" />
                    {label}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 01 - Overview (kept dark so the hero's bottom gradient blends smoothly) */}
        <section className="section-padding bg-background">
          <div className="container-custom">
            <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
              {/* Left rail - numeral marker + medium heading */}
              <ScrollReveal variant="fade-left" className="lg:col-span-4">
                <div className="flex items-start gap-4">
                  <span className={`font-display text-5xl font-black leading-[0.8] text-accent/55 md:text-6xl ${PUBLIC_TYPE.figure}`}>01</span>
                  <div>
                    <span className={cn(KICKER_CLS, "block text-foreground/70")} data-cms-section="detail" data-cms-field="overview_kicker">{detail.overview_kicker}</span>
                    <h2 className={cn(INNER_HEADING, "mt-2")}>
                      <span data-cms-section="detail" data-cms-field="overview_heading">{detail.overview_heading}</span>{" "}
                      <span className="text-accent" data-cms-section="detail" data-cms-field="overview_heading_accent">{detail.overview_heading_accent}</span>
                    </h2>
                  </div>
                </div>
              </ScrollReveal>

              {/* Right column - lead description + numbered learn list (no cards) */}
              <div className="lg:col-span-8">
                <ScrollReveal variant="fade-right">
                  <div className="whitespace-pre-line text-base leading-relaxed text-foreground/70 md:text-lg">
                    {classItem.full_description || classItem.description || 'No detailed description available.'}
                  </div>
                </ScrollReveal>

                {whatYouLearn.length > 0 ? (
                  <ScrollReveal variant="fade-up" delay={0.1} className="mt-12">
                    <p className={cn(KICKER_CLS, "mb-1 text-accent")} data-cms-section="detail" data-cms-field="learn_label">{detail.learn_label}</p>
                    <div className="mt-4 border-t border-border">
                      {whatYouLearn.map((item: string, index: number) => (
                        <div key={index} className="flex items-start gap-5 border-b border-border py-5">
                          <span className="font-display text-sm font-black tabular-nums leading-7 text-accent/50">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <span className="text-sm leading-7 text-foreground md:text-base">{item}</span>
                        </div>
                      ))}
                    </div>
                  </ScrollReveal>
                ) : classImage ? (
                  <ScrollReveal variant="scale-in" delay={0.1} className="mt-12">
                    <div className={cn("overflow-hidden bg-black", FRAME_CLS.classHeader)}>
                      <img
                        {...responsiveImage(classImage, { widths: IMAGE_WIDTHS.half, sizes: "(min-width: 1024px) 60vw, 100vw" })}
                        onError={(e) => showOriginalImage(e.currentTarget, classImage)}
                        alt={classItem.name}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover bw-technical"
                      />
                    </div>
                  </ScrollReveal>
                ) : null}

                {whatToBring.length > 0 && (
                  <ScrollReveal variant="fade-up" delay={0.15} className="mt-12">
                    <div className="mb-4 flex items-center gap-2.5">
                      <Backpack className="h-4 w-4 shrink-0 text-accent" />
                      <span className={cn(KICKER_CLS, "text-foreground/70")} data-cms-section="detail" data-cms-field="bring_label">{detail.bring_label}</span>
                    </div>
                    <div className="flex flex-wrap gap-2.5">
                      {whatToBring.map((item: string, index: number) => (
                        <span
                          key={index}
                          className="rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-foreground"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </ScrollReveal>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Schedule (header row: title left / link right · hairline timetable) */}
        {scheduleList.length > 0 && (
          <section className="section-padding bg-background">
            <div className="container-custom">
              <ScrollReveal variant="fade-up" className="flex flex-wrap items-end justify-between gap-4 pb-6">
                <div>
                  <p className={cn(KICKER_CLS, "mb-2 text-accent")} data-cms-section="detail" data-cms-field="timetable_kicker">{detail.timetable_kicker}</p>
                  <h2 className={INNER_HEADING} data-cms-section="detail" data-cms-field="timetable_heading">{detail.timetable_heading}</h2>
                </div>
                <SectionLink to="/schedule"><span data-cms-section="detail" data-cms-field="timetable_link_label">{detail.timetable_link_label}</span></SectionLink>
              </ScrollReveal>

              <div className="rounded-xl border border-border bg-card px-6 md:px-8">
                {scheduleList.map((slot: any, index: number) => {
                  const dayLabel = slot.specific_date
                    ? new Date(`${slot.specific_date}T00:00:00`).toLocaleDateString(undefined, {
                        weekday: "long",
                        month: "short",
                        day: "numeric",
                      })
                    : (typeof slot.day_of_week === "number" ? dayNames[slot.day_of_week] : "Day not set");
                  const timeLabel = `${String(slot.start_time || "").slice(0, 5)} - ${String(slot.end_time || "").slice(0, 5)}`;
                  // Build full coach list: primary + extras, resolved via coachMap
                  const allCoachIds: string[] = [
                    ...(slot.coach_id ? [slot.coach_id] : []),
                    ...(slot.extra_coach_ids || []),
                  ];
                  const slotCoaches = allCoachIds.length > 0
                    ? allCoachIds.map((cid: string) => {
                        const c = coachMap.get(cid);
                        return c
                          ? { name: c.full_name, linkId: c.slug || c.id }
                          : { name: slot.coach?.full_name || "TBA", linkId: null };
                      }).filter(Boolean)
                    : [{ name: slot.coach?.full_name || "Coach TBA", linkId: null }];

                  return (
                    <ScrollReveal
                      key={slot.id}
                      variant="fade-up"
                      delay={Math.min(index * 0.05, 0.3)}
                      className="flex flex-col gap-2 border-b border-border py-5 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-lg font-bold text-foreground md:text-xl">{dayLabel}</span>
                        {slot.specific_date ? (
                          <span className="rounded-full bg-accent/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-accent">
                            One-time
                          </span>
                        ) : (
                          <span className="rounded-full border border-border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-foreground/70">
                            Weekly
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-8 gap-y-1 sm:justify-end">
                        <span className="font-display text-base font-bold tabular-nums text-accent">{timeLabel}</span>
                        <span className="flex flex-wrap gap-x-1 text-sm text-foreground/70">
                          {slotCoaches.map((c, i) => (
                            <span key={i}>
                              {c.linkId ? (
                                <Link to={`/coaches/${c.linkId}`} className="text-foreground transition-colors hover:text-accent">
                                  {c.name}
                                </Link>
                              ) : (
                                c.name
                              )}
                              {i < slotCoaches.length - 1 && ", "}
                            </span>
                          ))}
                        </span>
                      </div>
                    </ScrollReveal>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Instructors (dark · editorial image grid) */}
        <section className="section-padding bg-background">
          <div className="container-custom">
            <div className="mx-auto mb-12 max-w-2xl text-center">
              <p className={cn(KICKER_CLS, "mb-3 text-accent")} data-cms-section="detail" data-cms-field="team_kicker">{detail.team_kicker}</p>
              <h2 className={cn(INNER_HEADING, "mx-auto")}>
                <span data-cms-section="detail" data-cms-field="team_heading">{detail.team_heading}</span>{" "}
                <span className="text-accent" data-cms-section="detail" data-cms-field="team_heading_accent">{detail.team_heading_accent}</span>
              </h2>
              <RevealText
                as="p"
                delay={0.3}
                className="mx-auto mt-4 max-w-md text-[13px] leading-relaxed text-foreground/70"
                data-cms-section="detail"
                data-cms-field="team_subtitle"
              >
                {detail.team_subtitle}
              </RevealText>
            </div>

            {coaches && coaches.length > 0 ? (
              <div className={cn("mx-auto grid gap-4 md:gap-5", coachGridClass)}>
                {coaches.map((coach: any, index: number) => (
                  <CoachCard key={coach.id} coach={coach} index={index} />
                ))}
              </div>
            ) : (
              <div className="mx-auto flex max-w-sm items-center justify-center gap-3 rounded-xl border border-dashed border-border py-8 text-foreground/70">
                <User className="h-5 w-5 shrink-0" />
                <p className="text-sm">No coach assigned to this class yet.</p>
              </div>
            )}
          </div>
        </section>

        {/* CTA - plain dark band: heading, subtitle, one button */}
        <section className="relative flex min-h-[440px] items-center overflow-hidden bg-background text-white md:min-h-[520px]">
          <div className="container-custom relative z-10 w-full text-center">
            <div>
              <h2 className="mb-6 text-4xl font-bold leading-tight md:text-5xl" data-cms-section="detail" data-cms-field="cta_heading">
                {detail.cta_heading}
              </h2>
              <p className="mx-auto mb-8 max-w-2xl text-lg opacity-90" data-cms-section="detail" data-cms-field="cta_subtitle">
                {detail.cta_subtitle}
              </p>
              <div className="flex flex-wrap justify-center gap-4">
                <CtaAngleButton variant="primary" text={detail.cta_button_label} onClick={handleBookTrial} cmsSection="detail" cmsField="cta_button_label" />
              </div>
              {!user && <TrialWhatsAppLine className="mt-5 text-[14px]" />}
            </div>
          </div>
        </section>
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
