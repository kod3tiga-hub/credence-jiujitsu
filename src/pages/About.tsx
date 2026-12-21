import { Helmet } from "react-helmet-async";
import { Link } from "react-router-dom";
import Footer from "@/components/Footer";
import { usePageSection } from "@/hooks/useContent";
import PageHero from "@/components/shared/PageHero";
import PageCtaBand from "@/components/shared/PageCtaBand";
import { MobileSwitch, mobileHeroImage } from "@/components/mobile/mobileUi";
import { AboutMobile } from "@/components/mobile/pages/AboutPagesMobile";
import { Shield, Target, Heart, Users, Award, Lightbulb } from "lucide-react";
import { PAGE_CTA_DEFAULTS, resolveCtaImage } from "@/lib/pageCtaDefaults";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";
import { PUBLIC_TYPE } from "@/lib/typeStyles";

const iconMap: Record<string, any> = { Shield, Target, Heart, Users, Award, Lightbulb };

/** Core Values in one row on desktop when they fit (six values, six across), so About stays about two screens. */
const VALUE_COLUMNS: Record<number, string> = { 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5", 6: "lg:grid-cols-6" };

const defaultValues = [
  { icon: "Shield", title: "RESPECT", description: "Mutual respect is the foundation of our community on and off the mat." },
  { icon: "Target", title: "DISCIPLINE", description: "Consistent practice and dedication drive success in everything we do." },
  { icon: "Heart", title: "PASSION", description: "Our love for BJJ drives us to continuously improve and share the art." },
  { icon: "Users", title: "COMMUNITY", description: "A family united by the gentle art, supporting each other's growth." },
  { icon: "Award", title: "EXCELLENCE", description: "We strive for the highest standards in training and personal development." },
  { icon: "Lightbulb", title: "GROWTH", description: "Embracing challenges as opportunities to learn and evolve." },
];

const defaultStats = [
  { number: "50+", label: "Members" },
  { number: "7+", label: "Years" },
  { number: "25+", label: "Classes" },
  { number: "100%", label: "Passion" },
];

const defaultStory = {
  pullQuote: "We believe that Brazilian Jiu-Jitsu is more than a martial art — it's a way of life that builds character, discipline, and lasting bonds.",
  paragraphs: [
    "Credence BJJ Academy was founded in 2014 with a clear purpose: to build a world-class training environment where practitioners of every level can grow, be challenged, and belong to something greater than themselves.",
    "What started as a small group of passionate grapplers has grown into a thriving community of dedicated martial artists. Our experienced coaches bring decades of combined knowledge, guiding every student toward their full potential.",
  ],
  closing: "At Credence, Jiu-Jitsu is more than a sport — it is a lifestyle, a discipline, and a path to becoming the best version of yourself.",
};

const defaultShowcase = {
  kicker: "Who We Are",
  titleLine1: "THE MAT",
  titleLine2: "IS OURS.",
  description:
    "Credence isn't just a gym - it's a community built on respect, sweat, and growth. We blend the traditional discipline of Brazilian Jiu-Jitsu with an energy that's distinctly Jakarta. No ego. All mat.",
  tags: ["Est. 2021", "Jakarta Utara", "IBJJF Affiliated", "All Levels Welcome"],
  buttonText: "Our Story",
  buttonUrl: "/locations",
  statNumber: "100%",
  statLabel: "Mat Culture",
  imageUrl: "",
  teamImageUrl: "",
};

const toList = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? "").trim()).filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/\r?\n|\||,|•/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
};

export default function About() {
  const { data: heroData } = usePageSection("about", "hero");
  const { data: mvData, isLoading: mvLoading } = usePageSection("about", "mission_vision");
  const { data: valuesData } = usePageSection("about", "values");
  const { data: statsData } = usePageSection("about", "stats");
  const { data: storyData } = usePageSection("about", "hero_title");
  const { data: showcaseData } = usePageSection("about", "showcase");
  const { data: ctaData } = usePageSection("about", "cta");
  const cta = { ...PAGE_CTA_DEFAULTS.about, ...ctaData };

  if (mvLoading) {
    return (
      <div className="min-h-screen bg-background animate-pulse">
        {/* Showcase hero skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-2 min-h-[560px]">
          <div className="bg-card px-6 sm:px-10 lg:px-[60px] py-14 md:py-20 flex flex-col justify-center gap-5">
            <div className="h-3 w-24 rounded bg-muted/40" />
            <div className="h-20 w-3/4 rounded bg-muted/40" />
            <div className="h-4 w-full rounded bg-muted/25" />
            <div className="h-4 w-5/6 rounded bg-muted/25" />
            <div className="flex gap-2 mt-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-7 w-24 rounded-full bg-muted/30" />
              ))}
            </div>
          </div>
          <div className="bg-secondary min-h-[420px]" />
        </div>
        {/* Story skeleton */}
        <div className="py-10 bg-background">
          <div className="container-custom space-y-4">
            <div className="h-3 w-24 rounded bg-muted/30" />
            <div className="grid md:grid-cols-5 gap-10">
              <div className="md:col-span-2 h-24 rounded bg-muted/25" />
              <div className="md:col-span-3 space-y-3">
                <div className="h-3 w-full rounded bg-muted/25" />
                <div className="h-3 w-5/6 rounded bg-muted/25" />
                <div className="h-3 w-4/5 rounded bg-muted/25" />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const mv = { ...getSectionDefaults("about", "mission_vision"), ...mvData };
  const valuesHeading = { ...getSectionDefaults("about", "values"), ...valuesData };
  const values = valuesData?.items || defaultValues;
  const stats = statsData?.items || defaultStats;

  // Story and stats feed the phone copy only; the desktop page hides both sections.
  const story = (() => {
    if (typeof storyData === "object" && storyData) {
      return {
        pullQuote: storyData.pullQuote || defaultStory.pullQuote,
        paragraphs: storyData.paragraphs || defaultStory.paragraphs,
        closing: storyData.closing || defaultStory.closing,
        raw: storyData.story as string | null || null,
      };
    }
    return { ...defaultStory, raw: null };
  })();

  const pageHero = { ...getSectionDefaults("about", "hero"), ...heroData };
  const ctaImage = resolveCtaImage(cta.image_url, pageHero.background_image_url);

  const showcase = {
    ...defaultShowcase,
    ...(showcaseData || {}),
    tags: toList(showcaseData?.tags).length > 0 ? toList(showcaseData?.tags) : defaultShowcase.tags,
  };

  const showcaseImage = typeof showcase.imageUrl === "string" && showcase.imageUrl.trim() ? showcase.imageUrl : "";
  const teamImage = typeof showcase.teamImageUrl === "string" && showcase.teamImageUrl.trim() ? showcase.teamImageUrl : "";

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>About Credence Jiu Jitsu | BJJ Academy</title>
        <meta name="description" content="Learn about Credence Jiu Jitsu — our story, values, and mission. A disciplined yet welcoming Brazilian Jiu-Jitsu academy building champions on and off the mat." />
        <meta property="og:title" content="About Credence Jiu Jitsu | BJJ Academy" />
        <meta property="og:description" content="Learn about Credence Jiu Jitsu — our story, values, and mission." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/about" />
      </Helmet>
      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch
        mobile={
          <AboutMobile
            hero={{
              image: mobileHeroImage(pageHero.background_image_url),
              heading: pageHero.heading_1,
              accent: pageHero.heading_2,
              subtitle: pageHero.subtitle,
            }}
            showcase={{
              image: showcaseImage || mobileHeroImage(pageHero.background_image_url),
              titleLine1: String(showcase.titleLine1 || ""),
              titleLine2: String(showcase.titleLine2 || ""),
              description: String(showcase.description || ""),
              tags: showcase.tags,
            }}
            story={{ pullQuote: String(story.pullQuote || ""), paragraph: String(story.paragraphs?.[0] || "") }}
            stats={(stats as { number?: string; label?: string }[]).map((s) => ({ number: String(s.number || ""), label: String(s.label || "") }))}
            mission={String(mv.mission || "")}
            vision={String(mv.vision || "")}
            missionLabel={String(mv.mission_label || "")}
            visionLabel={String(mv.vision_label || "")}
          />
        }
      >
      <main>
        <PageHero
          desktopOnly
          heading_1={pageHero.heading_1}
          heading_2={pageHero.heading_2}
          subtitle={pageHero.subtitle}
          backgroundUrl={pageHero.background_image_url}
          cmsSection="hero"
        />

        {/* Desktop About is about two screens: hero, The Mat Is Ours
            (small logo + whole-team photo), Mission & Vision, Core Values. The Story and Stats
            sections are hidden here, not deleted: their CMS text is kept and phones still show it. */}
        <section data-cms-section="showcase" className="grid grid-cols-1 lg:grid-cols-2 min-h-[560px] lg:min-h-[440px]">
          <div className="bg-card px-6 sm:px-10 lg:px-[60px] py-14 md:py-20 lg:py-12 flex flex-col justify-center relative overflow-hidden">
            <div className="absolute top-0 left-0 bottom-0 w-[3px] bg-accent" />
            {teamImage && showcaseImage ? (
              <img
                src={showcaseImage}
                alt="Credence Jiu Jitsu"
                className="mb-5 h-14 w-14 object-contain"
                loading="lazy"
                decoding="async"
              />
            ) : null}
            <div className="flex items-center gap-2.5 mb-3.5">
              <div className="w-5 h-0.5 bg-accent" />
              <span data-cms-section="showcase" data-cms-field="kicker" className="text-[10px] tracking-[0.16em] uppercase text-accent font-semibold">{showcase.kicker}</span>
            </div>

            <h2 className={`font-display font-black leading-[0.9] mb-6 text-[clamp(52px,7vw,95px)] ${PUBLIC_TYPE.sectionTitle} uppercase`}>
              <span data-cms-section="showcase" data-cms-field="titleLine1" className="block">{showcase.titleLine1}</span>
              <span data-cms-section="showcase" data-cms-field="titleLine2" className="block text-accent">{showcase.titleLine2}</span>
            </h2>

            <p data-cms-section="showcase" data-cms-field="description" className="text-[17px] lg:text-[15px] text-foreground/65 leading-[1.8] lg:leading-[1.7] max-w-[470px] font-light mb-8 lg:mb-6">
              {showcase.description}
            </p>

            <div className="flex flex-wrap gap-2 mb-9 lg:mb-7">
              {showcase.tags.map((tag: string, i: number) => (
                <span
                  key={tag}
                  data-cms-section="showcase"
                  data-cms-field={`tags.${i}`}
                  className="text-[11px] tracking-[0.07em] uppercase px-3.5 py-1.5 rounded border border-border/70 text-muted-foreground/80"
                >
                  {tag}
                </span>
              ))}
            </div>

            <Link to={showcase.buttonUrl || "/locations"} className="inline-flex items-center gap-2 text-[13px] tracking-[0.07em] uppercase text-accent font-barlow hover:gap-3.5 transition-all w-fit">
              <span data-cms-section="showcase" data-cms-field="buttonText">{showcase.buttonText}</span>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M3 8h10M9 4l4 4-4 4" />
              </svg>
            </Link>

            <div className="absolute -right-2 -bottom-6 font-display text-[130px] text-accent/5 leading-none pointer-events-none font-black">5</div>
          </div>

          <div className="relative overflow-hidden bg-secondary min-h-[420px] lg:min-h-full">
            {teamImage ? (
              <img
                {...responsiveImage(teamImage, { widths: IMAGE_WIDTHS.half, sizes: "(min-width: 1024px) 50vw, 100vw" })}
                onError={(e) => showOriginalImage(e.currentTarget, teamImage)}
                alt="The Credence Jiu Jitsu team"
                className="absolute inset-0 w-full h-full object-cover bw-technical"
                loading="lazy"
                decoding="async"
              />
            ) : showcaseImage ? (
              // No team photo yet (added in Admin > Pages): the current image stays,
              // shown small in the middle instead of filling the half.
              <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-card to-black">
                <img
                  {...responsiveImage(showcaseImage, { widths: IMAGE_WIDTHS.half, sizes: "240px" })}
                  onError={(e) => showOriginalImage(e.currentTarget, showcaseImage)}
                  alt="Credence Jiu Jitsu"
                  className="h-auto w-[220px] max-w-[45%] object-contain bw-technical"
                  loading="lazy"
                  decoding="async"
                />
              </div>
            ) : (
              <div className="absolute inset-0 bg-gradient-to-br from-card to-black" />
            )}
            <div className="absolute inset-0 bg-[linear-gradient(to_right,hsl(var(--card))_0%,transparent_30%)]" />
            <div className="absolute bottom-8 right-8 bg-accent p-4 px-5 rounded-md">
              <div data-cms-section="showcase" data-cms-field="statNumber" className={`font-display font-black text-[42px] ${PUBLIC_TYPE.figure} text-accent-foreground leading-none`}>{showcase.statNumber}</div>
              <div data-cms-section="showcase" data-cms-field="statLabel" className="text-[10px] tracking-[0.1em] uppercase text-accent-foreground/75 mt-0.5">{showcase.statLabel}</div>
            </div>
          </div>
        </section>

        {/* Mission & Vision, compact */}
        <section data-cms-section="mission_vision" className="pt-10 pb-6 bg-background">
          <div className="container-custom">
            <div className="grid md:grid-cols-2 gap-6">
              <div className="border-l-4 border-accent bg-card p-5 rounded-r-xl">
                <div className="flex items-center gap-2 mb-2">
                  <Target className="w-5 h-5 text-accent" />
                  <h2 className="text-sm font-bold tracking-widest uppercase text-accent" data-cms-section="mission_vision" data-cms-field="mission_label">{mv.mission_label}</h2>
                </div>
                <p data-cms-section="mission_vision" data-cms-field="mission" className="text-sm text-muted-foreground leading-relaxed">{mv.mission}</p>
              </div>
              <div className="border-l-4 border-accent bg-card p-5 rounded-r-xl">
                <div className="flex items-center gap-2 mb-2">
                  <Shield className="w-5 h-5 text-accent" />
                  <h2 className="text-sm font-bold tracking-widest uppercase text-accent" data-cms-section="mission_vision" data-cms-field="vision_label">{mv.vision_label}</h2>
                </div>
                <p data-cms-section="mission_vision" data-cms-field="vision" className="text-sm text-muted-foreground leading-relaxed">{mv.vision}</p>
              </div>
            </div>
          </div>
        </section>

        {/* Core Values, on the dark page itself with no grey band */}
        <section data-cms-section="values" className="pt-6 pb-14 bg-background">
          <div className="container-custom">
            <h2 className="text-2xl font-bold mb-6">
              <span className="text-foreground" data-cms-section="values" data-cms-field="heading">{valuesHeading.heading}</span>{" "}
              <span className="text-accent" data-cms-section="values" data-cms-field="heading_accent">{valuesHeading.heading_accent}</span>
            </h2>
            <div className={`grid grid-cols-2 md:grid-cols-3 gap-4 ${VALUE_COLUMNS[values.length] ?? "lg:grid-cols-4"}`}>
              {values.map((value: any, i: number) => {
                const Icon = iconMap[value.icon] || Shield;
                return (
                  <div
                    key={value.title}
                    className="bg-card p-5 rounded-xl border border-border border-t-2 border-t-accent hover:-translate-y-1 hover:bg-secondary/20 transition-all duration-200 flex flex-col h-full"
                  >
                    <Icon className="w-6 h-6 text-accent mb-3" />
                    <h3 data-cms-section="values" data-cms-field={`items.${i}.title`} className="font-bold text-foreground text-sm tracking-wider mb-1.5">{value.title}</h3>
                    <p data-cms-section="values" data-cms-field={`items.${i}.description`} className="text-muted-foreground text-xs leading-relaxed flex-1">{value.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <PageCtaBand cta={cta} kicker="Join the team" image={ctaImage} fallbackUrl="/#schedule" />
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
