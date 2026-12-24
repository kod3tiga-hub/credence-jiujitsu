import { Helmet } from "react-helmet-async";
import Footer from "@/components/Footer";
import { usePageSection } from "@/hooks/useContent";
import PageCtaBand from "@/components/shared/PageCtaBand";
import { MobileSwitch, mobileHeroImage } from "@/components/mobile/mobileUi";
import { MemberPolicyMobile } from "@/components/mobile/pages/AboutPagesMobile";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { PAGE_CTA_DEFAULTS, resolveCtaImage } from "@/lib/pageCtaDefaults";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { RichText } from "@/components/shared/RichText";
import { richBodyRows } from "@/lib/richText";
import HeroPhoto from "@/components/shared/HeroPhoto";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";

type PolicyItem = { title?: string; intro?: string; content: string };

export default function MemberPolicy() {
  const { data: heroData } = usePageSection("member-policy", "hero");
  const { data: introData } = usePageSection("member-policy", "intro");
  const { data: policiesData } = usePageSection("member-policy", "policies");
  const { data: agreementData } = usePageSection("member-policy", "agreement");
  const { data: ctaData } = usePageSection("member-policy", "cta");

  const hero = { ...getSectionDefaults("member-policy", "hero"), ...heroData };
  const intro = { ...getSectionDefaults("member-policy", "intro"), ...introData };
  const policies = { ...getSectionDefaults("member-policy", "policies"), ...policiesData };
  const agreement = { ...getSectionDefaults("member-policy", "agreement"), ...agreementData };
  const cta = { ...PAGE_CTA_DEFAULTS["member-policy"], ...ctaData };

  // A policy still saved with plain bullets is converted on read.
  const items: PolicyItem[] = richBodyRows<PolicyItem>(
    Array.isArray(policies?.items) && policies.items.length > 0
      ? policies.items
      : getSectionDefaults("member-policy", "policies").items,
  );

  // The stored photo; HeroPhoto sizes it to the screen.
  const heroBg = String(hero.background_image_url || "").trim();
  const ctaImage = resolveCtaImage(cta.image_url, hero.background_image_url);

  const { data: whatsappNumber } = useAdminWhatsApp();
  const whatsappLink = whatsappNumber
    ? `https://wa.me/${String(whatsappNumber).replace(/\D/g, "")}?text=${encodeURIComponent("Hi! I have a question about the Credence BJJ member policy.")}`
    : "/locations";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>Member Policy | Credence Jiu Jitsu</title>
        <meta name="description" content="The Credence Jiu Jitsu member policy — membership, billing, attendance, mat etiquette, hygiene, safety, and cancellation rules that keep training fair and welcoming." />
        <meta property="og:title" content="Member Policy | Credence Jiu Jitsu" />
        <meta property="og:description" content="The house rules that keep training safe, fair, and welcoming for every Credence member." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/member-policy" />
      </Helmet>
      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch
        mobile={
          <MemberPolicyMobile
            hero={{ image: mobileHeroImage(hero.background_image_url), heading: hero.heading_1, accent: hero.heading_2, subtitle: hero.subtitle }}
            intro={{ title: String(intro.title || ""), description: String(intro.description || "") }}
            policies={items}
            agreement={{
              kicker: String(agreement.kicker || ""),
              title: String(agreement.title || ""),
              description: String(agreement.description || ""),
            }}
          />
        }
      >
      <main>
        {/* Hero - editorial full-bleed, centered */}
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

        {/* Intro */}
        <section data-cms-section="intro" className="container-custom pt-10 md:pt-12">
          <div className="max-w-3xl">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="h-0.5 w-6 bg-accent" />
              <span data-cms-section="intro" data-cms-field="kicker" className={`${KICKER_CLS} text-accent`}>
                {intro.kicker}
              </span>
            </div>
            <h2 data-cms-section="intro" data-cms-field="title" className={`section-heading ${PUBLIC_TYPE.sectionTitle} mb-5`}>
              {intro.title}
            </h2>
            <p data-cms-section="intro" data-cms-field="description" className="text-lg leading-relaxed text-foreground/70">
              {intro.description}
            </p>
          </div>
        </section>

        {/* Policy sections */}
        <section data-cms-section="policies" className="container-custom pt-10">
          {policies.label && (
            <div className="mb-5 flex items-center gap-2.5">
              <span className="h-0.5 w-6 bg-accent" />
              <span data-cms-section="policies" data-cms-field="label" className={`${KICKER_CLS} text-foreground/60`}>{policies.label}</span>
            </div>
          )}
          <div className="grid gap-5 md:grid-cols-2">
            {items.map((item, index) => (
              <article
                key={`${item.title}-${index}`}
                className="rounded-xl border border-border bg-card p-6 md:p-7"
              >
                <div className="mb-3 flex items-baseline gap-3">
                  <span className="font-display text-lg font-black tabular-nums text-accent">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3
                    data-cms-section="policies"
                    data-cms-field={`items.${index}.title`}
                    className="font-display text-lg font-black uppercase tracking-wide text-foreground"
                  >
                    {item.title}
                  </h3>
                </div>
                {item.intro && (
                  <p data-cms-section="policies" data-cms-field={`items.${index}.intro`} className="mb-4 text-sm leading-relaxed text-foreground/70">{item.intro}</p>
                )}
                {/* Rich text: edited in the Pages side panel, not on the preview. */}
                <RichText html={item.content} className="rich-text-checks text-sm leading-relaxed text-foreground/70" />
              </article>
            ))}
          </div>
        </section>

        {/* Agreement */}
        <section data-cms-section="agreement" className="container-custom pt-10 pb-20 md:pb-24">
          <div className="rounded-xl border border-accent/40 bg-card p-7 md:p-9">
            <div className="mb-4 flex items-center gap-2.5">
              <span className="h-0.5 w-6 bg-accent" />
              <span data-cms-section="agreement" data-cms-field="kicker" className={`${KICKER_CLS} text-accent`}>
                {agreement.kicker}
              </span>
            </div>
            <h2 data-cms-section="agreement" data-cms-field="title" className={`mb-4 font-display text-2xl font-black uppercase leading-[1.05] tracking-tight text-white md:text-3xl ${PUBLIC_TYPE.blockTitle}`}>
              {agreement.title}
            </h2>
            <p data-cms-section="agreement" data-cms-field="description" className="max-w-3xl text-base leading-relaxed text-foreground/70">
              {agreement.description}
            </p>
          </div>
        </section>

        {/* CTA - dark editorial closing band */}
        <PageCtaBand cta={cta} kicker="Need a hand?" image={ctaImage} fallbackUrl={whatsappLink} />
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
