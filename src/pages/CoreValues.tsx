import { Helmet } from "react-helmet-async";
import Footer from "@/components/Footer";
import { usePageSection } from "@/hooks/useContent";
import PageCtaBand from "@/components/shared/PageCtaBand";
import { MobileSwitch, mobileHeroImage } from "@/components/mobile/mobileUi";
import { CoreValuesMobile } from "@/components/mobile/pages/AboutPagesMobile";
import { Shield, Target, Heart, Users, Award, Lightbulb, Flame, Handshake, Compass, Zap } from "lucide-react";
import { PAGE_CTA_DEFAULTS, resolveCtaImage } from "@/lib/pageCtaDefaults";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import HeroPhoto from "@/components/shared/HeroPhoto";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";

const iconMap: Record<string, any> = {
  Shield, Target, Heart, Users, Award, Lightbulb, Flame, Handshake, Compass, Zap,
};

type ValueItem = { icon?: string; title?: string; description?: string };

export default function CoreValues() {
  const { data: heroData } = usePageSection("core-values", "hero");
  const { data: introData } = usePageSection("core-values", "intro");
  const { data: valuesData } = usePageSection("core-values", "values");
  const { data: creedData } = usePageSection("core-values", "creed");
  const { data: ctaData } = usePageSection("core-values", "cta");

  const hero = { ...getSectionDefaults("core-values", "hero"), ...heroData };
  const intro = { ...getSectionDefaults("core-values", "intro"), ...introData };
  const creed = { ...getSectionDefaults("core-values", "creed"), ...creedData };
  const cta = { ...PAGE_CTA_DEFAULTS["core-values"], ...ctaData };

  const values: ValueItem[] =
    Array.isArray(valuesData?.items) && valuesData.items.length > 0
      ? (valuesData.items as ValueItem[])
      : (getSectionDefaults("core-values", "values").items as ValueItem[]);

  // The stored photo; HeroPhoto sizes it to the screen.
  const heroBg = String(hero.background_image_url || "").trim();
  const ctaImage = resolveCtaImage(cta.image_url, hero.background_image_url);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>Core Values | Credence Jiu Jitsu</title>
        <meta name="description" content="The core values behind Credence Jiu Jitsu — respect, discipline, humility, community, grit, and integrity. The principles every member trains by." />
        <meta property="og:title" content="Core Values | Credence Jiu Jitsu" />
        <meta property="og:description" content="The principles that shape how we train, compete, and treat each other at Credence Jiu Jitsu." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/core-values" />
      </Helmet>
      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch
        mobile={
          <CoreValuesMobile
            hero={{ image: mobileHeroImage(hero.background_image_url), heading: hero.heading_1, accent: hero.heading_2, subtitle: hero.subtitle }}
            intro={{ title: String(intro.title || ""), description: String(intro.description || "") }}
            values={values}
            creed={{ quote: String(creed.quote || ""), author: String(creed.author || "") }}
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

        {/* Values grid */}
        <section data-cms-section="values" className="container-custom pt-10 pb-20 md:pb-24">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {values.map((value, index) => {
              const Icon = iconMap[value.icon || "Shield"] || Shield;
              return (
                <article
                  key={`${value.title}-${index}`}
                  className="group relative overflow-hidden rounded-xl border border-border bg-card p-6 transition-colors hover:border-accent/50"
                >
                  <span className="absolute left-0 top-0 h-full w-1 bg-accent/70" />
                  <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-accent/15 text-accent">
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3
                    data-cms-section="values"
                    data-cms-field={`items.${index}.title`}
                    className="mb-2 font-display text-lg font-black uppercase tracking-wide text-foreground"
                  >
                    {value.title}
                  </h3>
                  <p
                    data-cms-section="values"
                    data-cms-field={`items.${index}.description`}
                    className="text-sm leading-relaxed text-foreground/70"
                  >
                    {value.description}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        {/* Creed - editorial pull-quote band */}
        <section data-cms-section="creed" className="border-y border-border bg-card/40">
          <div className="container-custom py-16 text-center md:py-20">
            <div className="mb-5 flex items-center justify-center gap-3">
              <span className="h-px w-8 bg-accent" />
              <span data-cms-section="creed" data-cms-field="kicker" className={`${KICKER_CLS} text-foreground/70`}>
                {creed.kicker}
              </span>
              <span className="h-px w-8 bg-accent" />
            </div>
            <blockquote
              data-cms-section="creed"
              data-cms-field="quote"
              className={`mx-auto max-w-3xl font-display text-2xl font-black uppercase leading-[1.15] tracking-tight text-white md:text-4xl ${PUBLIC_TYPE.blockTitle}`}
            >
              {creed.quote}
            </blockquote>
            <p data-cms-section="creed" data-cms-field="author" className="mt-6 text-sm uppercase tracking-[0.2em] text-foreground/60">
              {creed.author}
            </p>
          </div>
        </section>

        {/* CTA - dark editorial closing band */}
        <PageCtaBand cta={cta} kicker="Live the values" image={ctaImage} />
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
