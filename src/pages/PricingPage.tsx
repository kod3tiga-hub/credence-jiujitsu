import { Helmet } from "react-helmet-async";
import { useEffect, useMemo, useState } from "react";
import Footer from "@/components/Footer";
import { useClasses, useMembershipPlans, usePageSection } from "@/hooks/useContent";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import PageCtaBand from "@/components/shared/PageCtaBand";
import { ArrowRight, CheckCircle2, Info, MessageCircle, Users } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { PAGE_CTA_DEFAULTS, resolveCtaImage } from "@/lib/pageCtaDefaults";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import HeroPhoto from "@/components/shared/HeroPhoto";
import { contrastTextColor } from "@/lib/classCardColors";
import { resolvePlanCardColor } from "@/lib/planColors";
import { classLevelLabel } from "@/lib/classLevel";
import PricingMobile, { type MobilePlan } from "@/components/mobile/pages/PricingMobile";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";
import { isVisitPass } from "@/lib/membershipStatus";
import { getPassPath, visitPassOfferLine } from "@/lib/visitPassMember";

type PlanRow = {
  id: string;
  name: string;
  price: number;
  plan_type: string | null;
  target_audience: string | null;
  access_track: string | null;
  description: string | null;
  duration_months: number | null;
  features: string[] | string | null;
  // Class IDs this package can book - rendered as real class names on the card.
  class_access: string[] | string | null;
  // Per-package accent hex set in Admin -> Memberships (NULL = audience default).
  card_color: string | null;
};

// The duration pills also carry an "all" option that lists every package at once.
type DurationFilter = number | "all";

const money = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

function normalizeAudience(plan: PlanRow): "adults" | "kids" {
  const audience = (plan.target_audience || "").toLowerCase().trim();
  if (audience === "kids" || audience === "kid") return "kids";
  if (audience === "adult" || audience === "adults") return "adults";
  return plan.name.toLowerCase().includes("kids") ? "kids" : "adults";
}

function formatRupiah(value: number) {
  return `Rp ${money.format(Math.round(value))}`;
}

function parseFeatures(raw: PlanRow["features"]) {
  if (Array.isArray(raw)) return raw.filter(Boolean);
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter(Boolean) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export default function Pricing() {
  const location = useLocation();
  const { data: plansData, isLoading } = useMembershipPlans();
  const { data: heroData } = usePageSection("pricing", "hero");
  const { data: pricingOverview } = usePageSection("pricing", "overview");
  const { data: pricingHowTo } = usePageSection("pricing", "how_to_purchase");
  const { data: pricingCtaData } = usePageSection("pricing", "cta");
  const hero = { ...getSectionDefaults("pricing", "hero"), ...heroData };
  const pricingCta = { ...PAGE_CTA_DEFAULTS.pricing, ...pricingCtaData };
  const ctaImage = resolveCtaImage(pricingCta.image_url, hero.background_image_url);
  // The stored photo; HeroPhoto sizes it to the screen.
  const heroBg = String(hero.background_image_url || "").trim();
  const { data: whatsappNumber } = useAdminWhatsApp();
  const { user } = useAuthContext();
  const { data: classList } = useClasses();
  // Memoised so the derived useMemos below keep a stable dependency.
  const plans = useMemo(() => (plansData || []) as unknown as PlanRow[], [plansData]);

  // class_access stores class IDs; the cards must show the real Class Manager
  // names ("All Level", "Beginner Class", …), never the access_track slug.
  const classNames = useMemo(() => {
    const byId = new Map((classList || []).map((cls) => [cls.id, cls.name] as [string, string]));
    // Keep the admin-defined class order so every card lists them consistently.
    const order = new Map((classList || []).map((cls, index) => [cls.id, index] as [string, number]));
    return (plan: PlanRow): string[] =>
      parseFeatures(plan.class_access)
        .filter((id) => byId.has(id))
        .sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
        .map((id) => byId.get(id) as string);
  }, [classList]);

  const asStringArray = (value: unknown): string[] => {
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  };

  const asStepArray = (value: unknown): Array<{ step: string; title: string; desc: string }> => {
    if (!Array.isArray(value)) return [];
    return value
      .map((item) => {
        if (!item || typeof item !== "object") return null;
        const raw = item as Record<string, unknown>;
        return {
          step: typeof raw.step === "string" && raw.step.trim() ? raw.step : "",
          title: typeof raw.title === "string" && raw.title.trim() ? raw.title : "",
          desc: typeof raw.desc === "string" && raw.desc.trim() ? raw.desc : "",
        };
      })
      .filter((item): item is { step: string; title: string; desc: string } => !!item && !!item.step && !!item.title && !!item.desc);
  };

  // Overview labels + how-to copy are CMS-editable (Admin → Pages → Pricing).
  // Defaults live in the section registry so the editor and the page share one
  // source - DB values win per key, missing keys fall back to the registry.
  const overview = { ...getSectionDefaults("pricing", "overview"), ...pricingOverview } as Record<string, string>;
  const dropInLabel = overview.drop_in_label;
  const dropInSubtext = overview.drop_in_subtext;
  const monthlyDurationLabel = overview.monthly_duration_label;
  const monthSuffix = overview.month_suffix;
  const monthsSuffix = overview.months_suffix;
  const saveLabelPrefix = overview.save_label_prefix;
  const saveLabelSuffix = overview.save_label_suffix;
  const monthlyEquivalentSuffix = overview.monthly_equivalent_suffix;
  const saveVsMonthlyTemplate = overview.save_vs_monthly_template;
  const joinWhatsappLabel = overview.join_whatsapp_label;
  const classAccessLabel = overview.class_access_label;
  const includeHeading = overview.include_heading;
  const allDurationsLabel = overview.all_durations_label;

  const howTo = { ...getSectionDefaults("pricing", "how_to_purchase"), ...pricingHowTo } as Record<string, unknown>;
  const howToTitle = howTo.title as string;
  const howToSubtitle = howTo.subtitle as string;
  const howToSteps = asStepArray(howTo.items);
  const resolvedHowToSteps = howToSteps.length > 0
    ? howToSteps
    : asStepArray(getSectionDefaults("pricing", "how_to_purchase").items);
  const purchaseWhatsappLabel = howTo.purchase_cta_label as string;
  const howToNotice = howTo.notice_text as string;

  // Monthly membership tiers only - daily passes / drop-in visits are shown
  // in their own section, so key off plan_type rather than any hardcoded price.
  const monthlyPlans = useMemo(
    () => plans.filter((p) => (p.plan_type || "").toLowerCase() === "monthly"),
    [plans],
  );

  const dailyPlans = useMemo(
    () => plans.filter((p) => isVisitPass(p) || (p.duration_months || 0) <= 0),
    [plans],
  );

  const durations = useMemo(
    () =>
      Array.from(new Set(monthlyPlans.map((p) => p.duration_months || 1)))
        .filter((n) => n > 0)
        .sort((a, b) => a - b),
    [monthlyPlans],
  );

  const monthlyByAudienceDuration = useMemo(() => {
    const map = {
      adults: new Map<number, PlanRow>(),
      kids: new Map<number, PlanRow>(),
    };

    monthlyPlans.forEach((plan) => {
      const group = normalizeAudience(plan);
      const months = plan.duration_months || 1;
      const existing = map[group].get(months);
      if (!existing || plan.price < existing.price) {
        map[group].set(months, plan);
      }
    });

    return map;
  }, [monthlyPlans]);

  const [duration, setDuration] = useState<DurationFilter>(1);

  useEffect(() => {
    if (duration !== "all" && !durations.includes(duration)) {
      setDuration(durations[0] || 1);
    }
  }, [durations, duration]);

  useEffect(() => {
    if (!location.hash || isLoading) return;

    const targetId = location.hash.replace("#", "");
    const target = document.getElementById(targetId);
    if (!target) return;

    const headerOffset = 96;
    const top = target.getBoundingClientRect().top + window.pageYOffset - headerOffset;

    requestAnimationFrame(() => {
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    });
  }, [location.hash, isLoading]);

  const durationDiscountMap = useMemo(() => {
    const map = new Map<number, number>();

    ["adults", "kids"].forEach((key) => {
      const audienceKey = key as "adults" | "kids";
      const base = monthlyByAudienceDuration[audienceKey].get(1);
      if (!base) return;

      monthlyByAudienceDuration[audienceKey].forEach((p, months) => {
        if (months <= 1) return;
        const normalTotal = base.price * months;
        const percent = Math.max(0, Math.round(((normalTotal - p.price) / normalTotal) * 100));
        map.set(months, Math.max(map.get(months) || 0, percent));
      });
    });

    return map;
  }, [monthlyByAudienceDuration]);

  const selectedDailyPlans = useMemo(() => {
    return dailyPlans
      .filter((p) => !!p)
      .sort((a, b) => (normalizeAudience(a) === "adults" ? -1 : 1));
  }, [dailyPlans]);

  const selectedMonthlyPlans = useMemo(() => {
    // "All" lists every package (adults / kids, all-levels / beginner / girls …)
    // grouped by audience, then duration, then price so the grid reads in order.
    if (duration === "all") {
      return [...monthlyPlans].sort((a, b) => {
        const audienceA = normalizeAudience(a) === "adults" ? 0 : 1;
        const audienceB = normalizeAudience(b) === "adults" ? 0 : 1;
        if (audienceA !== audienceB) return audienceA - audienceB;

        const monthsA = a.duration_months || 1;
        const monthsB = b.duration_months || 1;
        if (monthsA !== monthsB) return monthsA - monthsB;

        return a.price - b.price;
      });
    }

    return monthlyPlans
      .filter((p) => (p.duration_months || 1) === duration)
      .sort((a, b) => (normalizeAudience(a) === "adults" ? -1 : 1));
  }, [monthlyPlans, duration]);

  // The full class set per audience = union of every package's class_access.
  // A package that grants all of it is a standard duration tier and keeps the
  // short track label ("All Levels" / "All Classes"); a narrower one (Beginner,
  // Girls Class) is labelled by its real class names so the two are easy to
  // tell apart at a glance.
  const audienceFullAccess = useMemo(() => {
    const build = (audience: "adults" | "kids") => {
      const ids = new Set<string>();
      plans
        .filter((plan) => normalizeAudience(plan) === audience)
        .forEach((plan) => parseFeatures(plan.class_access).forEach((id) => ids.add(id)));
      return ids;
    };
    return { adults: build("adults"), kids: build("kids") };
  }, [plans]);

  const accessLabelFor = (plan: PlanRow): string => {
    const audience = normalizeAudience(plan);
    const granted = new Set(parseFeatures(plan.class_access));
    const fullSet = audienceFullAccess[audience];
    const isFullAccess =
      fullSet.size > 0 && Array.from(fullSet).every((id) => granted.has(id));

    if (isFullAccess) {
      return audience === "adults" ? classLevelLabel(plan.access_track) : "All Classes";
    }
    return classNames(plan).join(" · ");
  };

  const sharedMembershipFeatures = useMemo(() => {
    const preferred = selectedMonthlyPlans.find((plan) => parseFeatures(plan.features).length > 0);
    if (preferred) return parseFeatures(preferred.features).slice(0, 6);

    const fallback = monthlyPlans.find((plan) => parseFeatures(plan.features).length > 0);
    return fallback ? parseFeatures(fallback.features).slice(0, 6) : [];
  }, [selectedMonthlyPlans, monthlyPlans]);

  const baseAdultsPlan = monthlyByAudienceDuration.adults.get(1) || null;
  const baseKidsPlan = monthlyByAudienceDuration.kids.get(1) || null;

  const buildWhatsAppLink = (plan: PlanRow) => {
    if (!whatsappNumber) return "#";

    const isDaily = isVisitPass(plan) || (plan.duration_months || 0) <= 0;
    const category = normalizeAudience(plan) === "kids" ? "Kids" : "Adults";
    const formatted = money.format(plan.price);
    const message = isDaily
      ? `Hi! I'd like to purchase a Daily Pass (${category} - ${formatted}). Please send payment details.`
      : `Hi! I'd like to sign up for ${plan.name} (${formatted}). Please send payment details.`;

    return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  };

  const purchaseWhatsAppLink = whatsappNumber ? `https://wa.me/${whatsappNumber}` : "#";

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">        <main className="mx-auto max-w-[1080px] px-4 py-20 md:px-8">
          <div className="space-y-6 animate-pulse">
            <div className="h-10 w-64 rounded bg-accent/15" />
            <div className="h-20 rounded-xl bg-accent/10" />
            <div className="h-64 rounded-xl bg-accent/10" />
            <div className="h-72 rounded-xl bg-accent/10" />
            <div className="h-80 rounded-xl bg-accent/10" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  // Mobile model (below lg) - the same plans and labels the desktop grid shows.
  const mobilePlans: MobilePlan[] = [...monthlyPlans]
    .sort((a, b) => {
      const audA = normalizeAudience(a) === "adults" ? 0 : 1;
      const audB = normalizeAudience(b) === "adults" ? 0 : 1;
      if (audA !== audB) return audA - audB;
      const mA = a.duration_months || 1;
      const mB = b.duration_months || 1;
      return mA !== mB ? mA - mB : a.price - b.price;
    })
    .map((plan) => {
      const isAdults = normalizeAudience(plan) === "adults";
      const months = plan.duration_months || 1;
      const base = isAdults ? baseAdultsPlan : baseKidsPlan;
      return {
        id: plan.id,
        months,
        isKids: !isAdults,
        label: `${isAdults ? "Adults" : "Kids"} · ${months === 1 ? "1 Month" : `${months} Months`}`,
        access: accessLabelFor(plan),
        price: money.format(Math.round(plan.price)),
        perMonth: formatRupiah(plan.price / months),
        description: plan.description || "",
        classes: classNames(plan),
        color: resolvePlanCardColor(plan.card_color, isAdults ? "adults" : "kids"),
        savePercent:
          months > 1 && base ? Math.max(0, Math.round(((base.price * months - plan.price) / (base.price * months)) * 100)) : 0,
        whatsappLink: buildWhatsAppLink(plan),
      };
    });

  const mobilePage = (
    <PricingMobile
      hero={hero}
      dropInLabel={dropInLabel}
      dropIns={selectedDailyPlans.map((plan) => {
        const isAdults = normalizeAudience(plan) === "adults";
        return {
          id: plan.id,
          name: plan.name || `${isAdults ? "Adults" : "Kids"} Visit Pass`,
          price: `${Math.round(plan.price / 1000)}K`,
          offer: visitPassOfferLine(plan, classList || []),
          to: getPassPath(plan.id, !!user),
          color: resolvePlanCardColor(plan.card_color, isAdults ? "adults" : "kids"),
        };
      })}
      durations={[
        ...durations.map((value) => ({
          value,
          label: value === 1 ? `1 ${monthSuffix}` : `${value} ${monthsSuffix}`,
          discount: durationDiscountMap.get(value) || 0,
        })),
        { value: "all" as const, label: allDurationsLabel, discount: 0 },
      ]}
      plans={mobilePlans}
      features={sharedMembershipFeatures}
      labels={{
        savePrefix: saveLabelPrefix,
        saveSuffix: saveLabelSuffix,
        perMonthSuffix: monthlyEquivalentSuffix,
        saveVsMonthly: saveVsMonthlyTemplate,
        classAccess: classAccessLabel,
        join: joinWhatsappLabel,
        include: includeHeading,
      }}
      howTo={{
        title: howToTitle,
        steps: resolvedHowToSteps,
        ctaLabel: purchaseWhatsappLabel,
        link: purchaseWhatsAppLink,
        notice: howToNotice,
      }}
    />
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>Membership Pricing | Credence Jiu Jitsu</title>
        <meta name="description" content="View Credence Jiu Jitsu membership plans for Adults Gi, No-Gi, and Kids BJJ. Flexible pricing options for every level and goal." />
        <meta property="og:title" content="Membership Pricing | Credence Jiu Jitsu" />
        <meta property="og:description" content="View our flexible BJJ membership plans — Adults Gi, No-Gi, and Kids BJJ." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/pricing" />
      </Helmet>
      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch mobile={mobilePage}>
      <main>
        {/* Hero - editorial full-bleed, centered (matches schedule/class detail) */}
        <section
          data-cms-section="hero"
          className="relative flex min-h-[44vh] flex-col overflow-hidden bg-background"
        >
          {heroBg && (
            <div className="absolute inset-0">
              <HeroPhoto url={heroBg} desktopOnly className="h-full w-full object-cover bw-technical" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/70 to-background/30" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-background/80 to-transparent" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-background/85 via-background/35 to-transparent" />

          <div className="container-custom relative z-10 flex flex-1 flex-col items-center justify-center py-20 text-center md:py-24">
            <h1 className={`text-5xl md:text-6xl ${PUBLIC_TYPE.pageTitle} font-black tracking-wider text-white`}>
              <span data-cms-section="hero" data-cms-field="heading_1" className="text-white">
                {hero.heading_1}
              </span>{" "}
              <span data-cms-section="hero" data-cms-field="heading_2" className="text-accent">
                {hero.heading_2}
              </span>
            </h1>
            {hero.subtitle && (
              <p
                data-cms-section="hero"
                data-cms-field="subtitle"
                className={`mt-5 max-w-3xl text-lg text-white/80 md:text-xl ${PUBLIC_TYPE.pageSubtitle}`}
              >
                {hero.subtitle}
              </p>
            )}
          </div>
        </section>

        {/* Overview = the drop-in row + duration pills + package grid + shared features.
            The wrapper carries the CMS anchor so Admin → Pages can activate and scroll to it. */}
        <div data-cms-section="overview">
        <section className="mx-auto max-w-[1080px] px-4 pb-0 pt-10 md:px-10">
          <p
            data-cms-section="overview"
            data-cms-field="drop_in_label"
            className={`mb-3 ${KICKER_CLS} text-foreground/60`}
          >
            {dropInLabel}
          </p>
          <p data-cms-section="overview" data-cms-field="drop_in_subtext" className="-mt-1 mb-4 text-sm text-foreground/70">
            {dropInSubtext}
          </p>
          <div className={`grid gap-6 ${selectedDailyPlans.length > 1 ? "md:grid-cols-2" : "grid-cols-1"}`}>
            {selectedDailyPlans.map((plan) => {
              const isAdults = normalizeAudience(plan) === "adults";
              const audienceLabel = isAdults ? "Adults" : "Kids";
              const planColor = resolvePlanCardColor(plan.card_color, isAdults ? "adults" : "kids");

              return (
                <article key={plan.id} className="flex items-center justify-between gap-4 rounded-xl border border-border bg-card p-6 md:p-8">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                      style={{ backgroundColor: `${planColor}26`, color: planColor }}
                    >
                      <Users className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-lg font-semibold text-foreground">{plan.name || `${audienceLabel} Visit Pass`}</p>
                      <p className="mt-1 text-[11px] font-medium uppercase leading-[1.55] tracking-[0.08em] text-foreground/55">
                        {visitPassOfferLine(plan, classList || [])}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-5">
                    <div className="text-right">
                      <p className="text-3xl font-black leading-none">{Math.round(plan.price / 1000)}K</p>
                      <p className="text-xs text-foreground/70">per pass</p>
                    </div>
                    <Link
                      to={getPassPath(plan.id, !!user)}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-opacity hover:opacity-90"
                      style={{ backgroundColor: planColor, color: contrastTextColor(planColor) }}
                    >
                      Get pass
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="px-4 pb-0 pt-8 text-center md:px-10">
          <p
            data-cms-section="overview"
            data-cms-field="monthly_duration_label"
            className={`mb-4 ${KICKER_CLS} text-foreground/60`}
          >
            {monthlyDurationLabel}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5 md:gap-3">
            {/* "All" lists every package at once; the rest filter by duration. */}
            {(["all", ...durations] as DurationFilter[]).map((value) => {
              const isAll = value === "all";
              const discount = isAll ? 0 : durationDiscountMap.get(value as number) || 0;
              const label = isAll
                ? allDurationsLabel
                : value === 1
                  ? `1 ${monthSuffix}`
                  : `${value} ${monthsSuffix}`;

              return (
                <button
                  key={String(value)}
                  type="button"
                  onClick={() => setDuration(value)}
                  className={`inline-flex h-10 min-w-[120px] items-center justify-center rounded-xl border px-3.5 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 md:h-11 md:min-w-[136px] md:px-4 ${
                    duration === value
                      ? "border-accent bg-accent/15 text-accent"
                      : "border-border text-foreground/70 hover:border-accent hover:text-accent"
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <span {...(isAll ? { "data-cms-section": "overview", "data-cms-field": "all_durations_label" } : {})}>{label}</span>
                    {discount > 0 ? (
                      <span className="rounded-full bg-amber-500 px-1.5 py-[2px] text-[10px] font-bold text-black">
                        {saveLabelPrefix} {discount}{saveLabelSuffix}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section id="pricing-details" className="mx-auto max-w-[1080px] px-4 pb-0 pt-8 md:px-10 lg:max-w-[1200px]">
          {/* Four compact cards per row on desktop in every view; a
              fifth plan starts the next row, a short row is centred. */}
          <div className="flex flex-wrap justify-center gap-4">
            {selectedMonthlyPlans.map((plan) => {
              const isAdults = normalizeAudience(plan) === "adults";
              const audienceLabel = isAdults ? "Adults" : "Kids";
              const months = plan.duration_months || 1;
              const durationLabel = months === 1 ? "1 Month" : `${months} Months`;
              // Standard duration tiers keep the short track label; restricted
              // packages (Beginner, Girls Class) name their real classes instead.
              const accessLabel = accessLabelFor(plan);
              const planClasses = classNames(plan);
              const perMonth = plan.price / months;
              const base = isAdults ? baseAdultsPlan : baseKidsPlan;
              const savePercent =
                months > 1 && base
                  ? Math.max(0, Math.round(((base.price * months - plan.price) / (base.price * months)) * 100))
                  : 0;
              const planColor = resolvePlanCardColor(plan.card_color, isAdults ? "adults" : "kids");

              return (
                <article
                  key={plan.id}
                  className="flex w-full flex-col rounded-xl border bg-card p-5 sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-3rem)/4)]"
                  style={{ borderColor: `${planColor}cc` }}
                >
                  <div className="mb-3 min-h-[48px]">
                    <p
                      className="text-[11px] font-semibold uppercase tracking-[0.1em]"
                      style={{ color: planColor }}
                    >
                      {audienceLabel} · {durationLabel}
                    </p>
                    {accessLabel ? (
                      <p className="mt-1.5 text-[11px] font-medium uppercase leading-[1.55] tracking-[0.08em] text-foreground/55">
                        {accessLabel}
                      </p>
                    ) : null}
                  </div>

                  <div className="mb-1.5">
                    <p
                      className="inline-flex items-baseline gap-1.5 whitespace-nowrap text-[clamp(1.5rem,1.9vw,1.75rem)] font-black leading-[0.94] tracking-[-0.02em] [font-variant-numeric:tabular-nums]"
                    >
                      <span className="text-[0.68em] font-bold text-white/90">Rp</span>
                      <span>{money.format(Math.round(plan.price))}</span>
                    </p>
                  </div>
                  <p className="mb-2 text-xs text-foreground/70">
                    {formatRupiah(perMonth)}{" "}
                    <span data-cms-section="overview" data-cms-field="monthly_equivalent_suffix">
                      {monthlyEquivalentSuffix}
                    </span>
                  </p>
                  {plan.description ? (
                    <p className="mb-3 text-xs leading-5 text-foreground/60">
                      {plan.description}
                    </p>
                  ) : null}

                  {/* Every class this package can actually book, by its real name. */}
                  {planClasses.length > 0 ? (
                    <div className="mb-3">
                      <p data-cms-section="overview" data-cms-field="class_access_label" className={`${KICKER_CLS} mb-2 text-foreground/45`}>{classAccessLabel}</p>
                      <ul className="flex flex-wrap gap-1.5">
                        {planClasses.map((className) => (
                          <li
                            key={className}
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-background/40 px-2.5 py-[3px] text-[11px] text-foreground/70"
                          >
                            <CheckCircle2 className="h-3 w-3 shrink-0" style={{ color: planColor }} />
                            {className}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                  {savePercent > 0 ? (
                    <p
                      className="mb-3 text-sm font-semibold"
                      style={{ color: planColor }}
                    >
                      {saveVsMonthlyTemplate.replace("{percent}", String(savePercent))}
                    </p>
                  ) : null}
                  <div className="mb-4 mt-auto h-px bg-border" />

                  <a
                    href={buildWhatsAppLink(plan)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-semibold transition-opacity hover:opacity-90"
                    style={{ backgroundColor: planColor, color: contrastTextColor(planColor) }}
                  >
                    <span data-cms-section="overview" data-cms-field="join_whatsapp_label">
                      {joinWhatsappLabel}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </a>
                </article>
              );
            })}
          </div>
        </section>

        {sharedMembershipFeatures.length > 0 ? (
          <section className="mx-auto max-w-[1080px] px-4 pb-0 pt-6 md:px-10 lg:max-w-[1200px]">
            <article className="rounded-xl border border-white/10 bg-card/40 p-5 md:p-6">
              <p
                data-cms-section="overview"
                data-cms-field="include_heading"
                className={`${KICKER_CLS} text-foreground/60`}
              >
                {includeHeading}
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5">
                {sharedMembershipFeatures.map((feature) => (
                  <span
                    key={feature}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-background/40 px-3 py-1 text-xs text-foreground/70"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
                    {feature}
                  </span>
                ))}
              </div>
            </article>
          </section>
        ) : null}
        </div>

        <section
          data-cms-section="how_to_purchase"
          className="mt-16 bg-[#89a992] px-4 py-8 text-center md:mt-20 md:px-10 md:py-10"
        >
          <div className="mx-auto w-full max-w-[1080px]">
            <h2
              data-cms-section="how_to_purchase"
              data-cms-field="title"
              className="text-3xl font-black uppercase tracking-[0.02em] text-black md:text-4xl"
            >
              {howToTitle}
            </h2>
            <p
              data-cms-section="how_to_purchase"
              data-cms-field="subtitle"
              className="mx-auto mt-3 max-w-xl text-lg text-black/80 md:text-xl"
            >
              {howToSubtitle}
            </p>

            <div className="mt-7 grid gap-5 md:grid-cols-3">
              {resolvedHowToSteps.map((item, i) => (
                <article
                  key={item.step}
                  className="text-center"
                >
                  <div
                    data-cms-section="how_to_purchase"
                    data-cms-field={`items.${i}.step`}
                    className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-black text-xl font-black text-[#89a992]"
                  >
                    {item.step}
                  </div>
                  <h3 data-cms-section="how_to_purchase" data-cms-field={`items.${i}.title`} className="mb-2 text-2xl font-black text-black">{item.title}</h3>
                  <p data-cms-section="how_to_purchase" data-cms-field={`items.${i}.desc`} className="mx-auto max-w-[260px] text-base leading-7 text-black/75">{item.desc}</p>
                </article>
              ))}
            </div>

            <a
              href={purchaseWhatsAppLink}
              target="_blank"
              rel="noopener noreferrer"
              className="mx-auto mt-7 inline-flex h-12 min-w-[260px] items-center justify-center gap-2 bg-black px-6 text-base font-black uppercase tracking-[0.03em] text-[#89a992] transition-all duration-300 hover:-translate-y-0.5 hover:bg-black/90"
            >
              <MessageCircle className="h-4 w-4" />
              <span data-cms-section="how_to_purchase" data-cms-field="purchase_cta_label">
                {purchaseWhatsappLabel}
              </span>
            </a>

              <div className="mt-5 rounded-xl border border-black/20 bg-black/10 px-4 py-3 text-left">
                <p className="flex items-center gap-2 text-sm text-black/80">
                  <Info className="h-4 w-4" />
                <span data-cms-section="how_to_purchase" data-cms-field="notice_text">
                  {howToNotice}
                </span>
              </p>
            </div>
          </div>
        </section>

        {/* CTA - dark editorial closing band (matches schedule) */}
        <PageCtaBand cta={pricingCta} kicker="Find your plan" image={ctaImage} />
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
