import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { useHomepageSection, useMembershipPlans, useClasses } from "@/hooks/useContent";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { MessageCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { classLevelLabel } from "@/lib/classLevel";
import ScrollReveal from "./shared/ScrollReveal";
import SectionEyebrow from "./shared/SectionEyebrow";
import SectionLink from "./shared/SectionLink";
import { PRICING_BADGE_FALLBACK, SECTION_LINK_FALLBACKS } from "@/lib/homepageSectionFallbacks";
import PricingSectionMobile from "./mobile/PricingSectionMobile";
import { isVisitPass } from "@/lib/membershipStatus";
import { getPassPath, visitPassOfferLine } from "@/lib/visitPassMember";

type AdultTrack = "all-levels" | "beginner";

type PlanGroup = {
  track: AdultTrack | null;
  label: string | null;
  monthly: any[];
  includes: string[];
  classAccessNames: string[];
  popularId?: string;
  bestValueId?: string;
};

export default function Pricing() {
  // The editor previews a switched-off section too: hidden on the site, not in the preview.
  const isCmsPreview = useIsCmsPreview();
  const { data: plans, isLoading } = useMembershipPlans();
  const { data: classList } = useClasses();
  const { data: sectionConfig, isLoading: isSectionLoading } = useHomepageSection("pricing");
  const { data: whatsappNumber } = useAdminWhatsApp();
  const { user } = useAuthContext();
  const [audienceFilter, setAudienceFilter] = useState<"adult" | "kids">("adult");

  if (isSectionLoading) {
    return <section className="min-h-[320px] bg-white animate-pulse" aria-hidden="true" />;
  }

  const config = sectionConfig ?? {};

  if (config.is_enabled === false && !isCmsPreview) return null;

  if (isLoading) {
    return (
      <section className="homepage-light-section section-padding bg-white">
        <div className="container-custom">
          <div className="text-center animate-pulse">
            <div className="h-8 bg-accent/20 rounded w-64 mx-auto mb-4" />
            <div className="h-4 bg-accent/10 rounded w-96 mx-auto" />
          </div>
        </div>
      </section>
    );
  }

  const formatIDR = (value: number) =>
    new Intl.NumberFormat("id-ID", { minimumFractionDigits: 0 }).format(value);

  const buildWhatsAppLink = (plan: any) => {
    if (!whatsappNumber) return "#";
    const isDaily = isVisitPass(plan) || plan.duration_months <= 1;
    const category = plan.target_audience || (plan.name?.toLowerCase().includes("kids") ? "Kids" : "Adults");
    const formattedPrice = formatIDR(plan.price);
    const message = isDaily
      ? `Hi! I'd like to visit and purchase a Daily Pass (${category} - ${formattedPrice}). Please let me know the payment details. Thank you!`
      : `Hi! I'd like to sign up for the ${plan.name} membership package. Please let me know the payment details. Thank you!`;
    return `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  };

  const parseFeatures = (raw: unknown): string[] => {
    if (Array.isArray(raw)) {
      return raw.filter((f): f is string => typeof f === "string" && f.trim().length > 0);
    }
    if (typeof raw === "string") {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed)
          ? parsed.filter((f): f is string => typeof f === "string" && f.trim().length > 0)
          : [];
      } catch {
        return [];
      }
    }
    return [];
  };

  const getPlanType = (plan: any): "monthly" | "daily_pass" => {
    const rawType = String(plan?.plan_type || "").toLowerCase();
    const duration = Number(plan?.duration_months || 0);
    const name = String(plan?.name || "").toLowerCase();
    const isDaily = isVisitPass(plan) || rawType === "daily" || duration <= 0 || name.includes("daily");
    return isDaily ? "daily_pass" : "monthly";
  };

  const isAdult = (p: any) => {
    const name = (p.name || "").toLowerCase();
    const audience = (p.target_audience || "").toLowerCase();
    return audience.includes("adult") || (!audience.includes("kid") && !name.includes("kid"));
  };

  // Adult plans carry an access_track ('all-levels' | 'beginner'); default to all-levels.
  const trackOf = (p: any): AdultTrack =>
    String(p?.access_track || "all-levels").toLowerCase() === "beginner" ? "beginner" : "all-levels";

  const selectedIds = Array.isArray(config.selected_plan_ids)
    ? config.selected_plan_ids as string[]
    : [];
  // Only ticked plans show. No fallback to "all plans" when the selection is empty,
  // and deactivated plans drop out automatically (useMembershipPlans returns active only).
  const filteredPlans = selectedIds
    .map((id) => (plans || []).find((plan) => plan.id === id))
    .filter(Boolean);

  const adultPlans = filteredPlans.filter(isAdult).sort((a, b) => a.duration_months - b.duration_months) || [];
  const kidsPlans = filteredPlans.filter((p) => !isAdult(p)).sort((a, b) => a.duration_months - b.duration_months) || [];

  const sourcePlans = audienceFilter === "adult" ? adultPlans : kidsPlans;

  // class_access stores class IDs (shared per audience/type bucket); map them to names.
  const classNameById = new Map<string, string>(
    (classList || []).map((cls) => [cls.id, cls.name] as [string, string]),
  );

  // Derive a self-contained group (its own tiers, daily pass, includes, and badges).
  const buildGroup = (track: AdultTrack | null, groupPlans: any[]): PlanGroup => {
    const monthly = groupPlans
      .filter((p) => getPlanType(p) === "monthly")
      .sort((a, b) => Number(a.duration_months || 0) - Number(b.duration_months || 0));
    const includes = monthly.length > 0 ? parseFeatures(monthly[0]?.features) : [];
    // What classes this package's members can book - surfaced on the Beginner card.
    const classAccessIds = Array.from(
      new Set(groupPlans.flatMap((p) => parseFeatures(p?.class_access))),
    );
    const classAccessNames = classAccessIds
      .map((id) => classNameById.get(id))
      .filter((name): name is string => Boolean(name));
    const popularId =
      monthly.find((p) => Number(p?.duration_months || 0) === 1)?.id || monthly[0]?.id;
    const bestValueId =
      monthly.length > 1
        ? [...monthly].sort((a, b) => Number(b.duration_months || 0) - Number(a.duration_months || 0))[0]?.id
        : undefined;
    return {
      track,
      label: track ? classLevelLabel(track) : null,
      monthly,
      includes,
      classAccessNames,
      popularId,
      bestValueId,
    };
  };

  // Adults split into two stacked tracks; kids stay a single group.
  const groups: PlanGroup[] =
    audienceFilter === "adult"
      ? (["all-levels", "beginner"] as const)
          .map((track) => buildGroup(track, sourcePlans.filter((p) => trackOf(p) === track && getPlanType(p) === "monthly")))
          .filter((g) => g.monthly.length > 0)
      : [buildGroup(null, sourcePlans.filter((p) => getPlanType(p) === "monthly"))];

  // "For visitors": the ticked Visit Passes sold to the public (useMembershipPlans leaves the
  // admin-only ones out). Each opens the sign-up with the pass chosen, or the portal for a signed-in member.
  const visitPasses = sourcePlans.filter((p) => isVisitPass(p));
  const visitorCards = visitPasses.map((plan) => ({
    plan,
    offer: visitPassOfferLine(plan, classList || []),
    to: getPassPath(plan.id, !!user),
  }));

  const hasAnyPlans = groups.some((g) => g.monthly.length > 0) || visitPasses.length > 0;

  const badgeText = config.badge_text || PRICING_BADGE_FALLBACK;
  const heading = config.heading;
  const headingAccent = config.heading_accent;
  const subtitle = typeof config.subtitle === "string" ? config.subtitle.trim() : "";
  const ctaText = config.cta_text || SECTION_LINK_FALLBACKS.pricing.cta_text;
  const ctaUrl = config.cta_url || SECTION_LINK_FALLBACKS.pricing.cta_url;
  const footnote = config.note_text;
  const resolvedCtaUrl = ctaUrl === "/pricing" ? "/pricing#pricing-details" : ctaUrl;
  const audienceLabel = audienceFilter === "adult" ? "Adults" : "Kids";
  const groupTitle = (group: PlanGroup) => `${audienceLabel}${group.label ? ` · ${group.label}` : ""}`;

  const renderPlanCard = (plan: any, popularId?: string, bestValueId?: string) => {
    const months = Number(plan.duration_months || 0);
    const perMonthLabel = months > 1
      ? `Rp ${formatIDR(Math.round(plan.price / months))} / mo`
      : "per month";
    const badge =
      plan.id === popularId ? "Popular"
        : plan.id === bestValueId ? "Best Value"
          : undefined;
    const isPopular = plan.id === popularId;

    return (
      <article
        key={plan.id}
        className={cn(
          "flex w-full flex-col rounded-xl p-6 sm:w-[calc(50%_-_0.55rem)] lg:w-[calc(25%_-_0.8rem)]",
          isPopular
            ? "bg-accent shadow-[0_22px_45px_-18px_rgba(0,0,0,0.45)]"
            : "bg-card",
        )}
      >
        {/* Top row: badge only (right-aligned; reserves height so prices stay aligned) */}
        <div className="mb-6 flex min-h-[26px] items-start justify-end gap-2">
          {badge ? (
            <span
              className={cn(
                "rounded-full px-3 py-1 text-[10px] font-bold uppercase tracking-[0.1em]",
                isPopular
                  ? "bg-black/85 text-accent"
                  : "pricing-white-text border border-accent/40 bg-accent/15",
              )}
            >
              {badge}
            </span>
          ) : null}
        </div>

        {/* Price */}
        <div className="flex items-baseline gap-1.5">
          <span
            className={cn(
              "text-base font-semibold leading-none",
              isPopular ? "text-black/90" : "pricing-white-text",
            )}
          >
            Rp
          </span>
          <span
            className={cn(
              "whitespace-nowrap text-[clamp(1.35rem,1.85vw,1.85rem)] font-semibold leading-none tracking-[-0.02em] [font-variant-numeric:tabular-nums]",
              isPopular ? "text-black" : "pricing-white-text",
            )}
          >
            {formatIDR(plan.price)}
          </span>
        </div>
        <p className={cn("mt-2 text-sm [font-variant-numeric:tabular-nums]", isPopular ? "text-black/55" : "pricing-soft-white")}>
          {perMonthLabel}
        </p>

        {/* CTA */}
        <a
          href={buildWhatsAppLink(plan)}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "mt-7 flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-bold uppercase tracking-[0.08em] transition-colors",
            isPopular
              ? "pricing-white-text bg-charcoal hover:bg-charcoal/85"
              : "pricing-white-text border border-white/10 bg-white/[0.03] hover:border-accent/50 hover:text-accent",
          )}
        >
          <MessageCircle className="h-4 w-4" />
          Join via WhatsApp
        </a>
      </article>
    );
  };

  const renderIncludes = (group: PlanGroup) => {
    // Beginner cards list the classes those memberships can actually book;
    // every other group keeps showing its membership perks.
    const isBeginner = group.track === "beginner";
    const items = isBeginner ? group.classAccessNames : group.includes;
    if (items.length === 0) return null;
    return (
      <div className="grid grid-cols-1 overflow-hidden rounded-xl bg-card">
        <div className="p-6 text-left lg:p-7">
          <div className="flex flex-wrap gap-2.5">
            {items.map((item) => (
              <span
                key={item}
                className="pricing-soft-white rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm"
              >
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderVisitors = () => {
    if (visitorCards.length === 0) return null;
    return (
      <div className="space-y-6">
        <span className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.18em] text-black">
          <span className="h-px w-8 bg-black" aria-hidden="true" />
          For visitors · {audienceLabel}
        </span>
        <div className="flex flex-wrap justify-center gap-4">
          {visitorCards.map(({ plan, offer, to }) => (
            <article key={plan.id} className="flex w-full flex-col rounded-xl bg-card p-6 sm:w-[calc(50%_-_0.55rem)] lg:w-[calc(25%_-_0.8rem)]">
              <p className="pricing-white-text text-base font-semibold leading-tight">{plan.name}</p>
              <p className="pricing-soft-white mt-1.5 min-h-[40px] text-sm">{offer}</p>
              <div className="mt-4 flex items-baseline gap-1.5">
                <span className="pricing-white-text text-base font-semibold leading-none">Rp</span>
                <span className="pricing-white-text whitespace-nowrap text-[clamp(1.35rem,1.85vw,1.85rem)] font-semibold leading-none tracking-[-0.02em] [font-variant-numeric:tabular-nums]">
                  {formatIDR(plan.price)}
                </span>
              </div>
              <Link
                to={to}
                className="pricing-white-text mt-7 flex h-12 w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/10 bg-white/[0.03] text-sm font-bold uppercase tracking-[0.08em] transition-colors hover:border-accent/50 hover:text-accent"
              >
                Get pass
              </Link>
            </article>
          ))}
        </div>
      </div>
    );
  };

  // Mobile model (below lg): each group's monthly tiers as compact rows, then the visitors' passes.
  const mobileGroups = [
    ...groups.map((group) => ({
      title: groupTitle(group),
      rows: group.monthly.map((plan: any) => {
        const months = Number(plan.duration_months || 1);
        return {
          id: plan.id,
          label: months === 1 ? "1 Month" : `${months} Months`,
          price: `Rp ${formatIDR(plan.price)}`,
          sub: months > 1 ? `Rp ${formatIDR(Math.round(plan.price / months))} / mo` : "per month",
          badge: plan.id === group.popularId ? "Popular" : plan.id === group.bestValueId ? "Best Value" : undefined,
          link: buildWhatsAppLink(plan),
        };
      }),
    })),
    ...(visitorCards.length > 0
      ? [{
          title: `For visitors · ${audienceLabel}`,
          rows: visitorCards.map(({ plan, offer, to }) => ({
            id: plan.id,
            label: plan.name,
            price: `Rp ${formatIDR(plan.price)}`,
            sub: offer,
            link: to,
            internal: true,
            action: "Get pass",
          })),
        }]
      : []),
  ].filter((group) => group.rows.length > 0);

  return (
    <>
    {hasAnyPlans && (
      <PhoneCopy>
      <PricingSectionMobile
        heading={typeof heading === "string" ? heading : ""}
        headingAccent={typeof headingAccent === "string" ? headingAccent : ""}
        audience={audienceFilter}
        onAudience={setAudienceFilter}
        showSwitch={adultPlans.length > 0 && kidsPlans.length > 0}
        groups={mobileGroups}
        ctaText={ctaText}
        ctaUrl={resolvedCtaUrl}
      />
      </PhoneCopy>
    )}
    <DesktopCopy>
    <section className="homepage-light-section bg-white section-padding">
      <div className="container-custom">
        {/* Header: eyebrow + split heading + audience toggle */}
        <ScrollReveal>
          <div className="mb-10 flex flex-col gap-8 md:mb-12 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0 space-y-4">
              <SectionEyebrow cmsField="badge_text">{badgeText}</SectionEyebrow>
              <h2 className="section-heading break-words">
                <span data-cms-field="heading">{heading}</span> <span className="text-accent" data-cms-field="heading_accent">{headingAccent}</span>
              </h2>
              {subtitle ? (
                <p className="max-w-[520px] text-[13px] leading-[1.65] text-black/55" data-cms-field="subtitle">
                  {subtitle}
                </p>
              ) : null}
            </div>

            <div className="inline-flex shrink-0 items-center self-start rounded-full border-2 border-black/20 bg-white p-1.5 shadow-sm md:self-auto">
              {(["adult", "kids"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={audienceFilter === value}
                  onClick={() => setAudienceFilter(value)}
                  className={cn(
                    "rounded-full px-7 py-3 text-sm font-bold uppercase tracking-[0.1em] transition-colors",
                    audienceFilter === value
                      ? "bg-accent text-accent-foreground"
                      : "text-black/45 hover:text-black/70",
                  )}
                >
                  {value === "adult" ? "Adults" : "Kids"}
                </button>
              ))}
            </div>
          </div>
        </ScrollReveal>

        {/* Plan groups (stacked per adult track; single group for kids) */}
        {hasAnyPlans ? (
          <ScrollReveal delay={0.1}>
            <div className="space-y-14">
              {groups.map((group) => (
                <div key={group.track ?? "single"} className="space-y-6">
                  {group.label ? (
                    <span className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.18em] text-black">
                      <span className="h-px w-8 bg-black" aria-hidden="true" />
                      {groupTitle(group)}
                    </span>
                  ) : null}

                  {group.monthly.length > 0 ? (
                    <div className="flex flex-wrap justify-center gap-4">
                      {group.monthly.map((plan) => renderPlanCard(plan, group.popularId, group.bestValueId))}
                    </div>
                  ) : null}

                  {renderIncludes(group)}
                </div>
              ))}
              {renderVisitors()}
            </div>
          </ScrollReveal>
        ) : (
          <p className="text-center text-sm text-muted-foreground">No plans available for this category yet.</p>
        )}

        {/* Footer note + full pricing link */}
        <ScrollReveal delay={0.3}>
          <div className="mt-10 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <p className="text-sm text-black/45" data-cms-field="note_text">{footnote}</p>
            <SectionLink to={resolvedCtaUrl}><span data-cms-field="cta_text">{ctaText}</span></SectionLink>
          </div>
        </ScrollReveal>
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
