import { Helmet } from "react-helmet-async";
import { FRAME_CLS_MD } from "@/lib/imageSpecs";
import { Link } from "react-router-dom";
import Footer from "@/components/Footer";
import { useCoaches, usePageSection } from "@/hooks/useContent";
import { cn } from "@/lib/utils";
import { getCoachPathSegment } from "@/lib/coachPath";
import { PAGE_CTA_DEFAULTS, resolveCtaImage } from "@/lib/pageCtaDefaults";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import PageHero from "@/components/shared/PageHero";
import PageCtaBand from "@/components/shared/PageCtaBand";
import { MobileSwitch } from "@/components/mobile/mobileUi";
import CoachesPageMobile from "@/components/mobile/pages/CoachesMobile";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

function normalizeBeltRank(beltRank: string | null | undefined) {
  const rank = (beltRank || "").toLowerCase().trim();
  if (!rank) return "unknown";
  return rank.replace(/\s*belt\s*$/, "").trim();
}

function getBeltColor(beltRank: string | null | undefined) {
  const rank = normalizeBeltRank(beltRank);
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

export default function CoachesPage() {
  const { data: coaches, isLoading } = useCoaches();
  const { data: heroData } = usePageSection("coaches", "hero");
  const { data: ctaData } = usePageSection("coaches", "cta");
  const coachCount = coaches?.length ?? 0;
  const cta = { ...PAGE_CTA_DEFAULTS.coaches, ...ctaData };
  const hero = { ...getSectionDefaults("coaches", "hero"), ...heroData };
  const ctaImage = resolveCtaImage(cta.image_url, hero.background_image_url);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">        <main className="container-custom py-20">
          <div className="animate-pulse space-y-8">
            <div className="h-12 bg-muted rounded w-1/2 mx-auto" />
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-[460px] bg-muted rounded-xl" />
              ))}
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Our Coaches | Credence Jiu Jitsu</title>
        <meta name="description" content="Meet the Credence Jiu Jitsu coaching team — experienced BJJ black belts dedicated to helping you grow on and off the mat." />
        <meta property="og:title" content="Our Coaches | Credence Jiu Jitsu" />
        <meta property="og:description" content="Meet the Credence Jiu Jitsu coaching team — experienced BJJ black belts dedicated to your growth." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/coaches" />
      </Helmet>
      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch
        mobile={
          <CoachesPageMobile
            hero={hero}
            coaches={(coaches || []).map((coach) => ({
              id: coach.id,
              name: coach.full_name,
              title: coach.title || "Coach",
              photo: coach.profile_image || coach.photo_url || "",
              path: `/coaches/${getCoachPathSegment(coach)}`,
              beltColor: getBeltColor(coach.belt_rank),
            }))}
          />
        }
      >
      <main>
        <PageHero
          desktopOnly
          heading_1={hero.heading_1}
          heading_2={hero.heading_2}
          subtitle={hero.subtitle}
          backgroundUrl={hero.background_image_url}
          cmsSection="hero"
        />

        <section className="py-8 bg-background">
          <div className="container-custom">
            <div
              className={cn(
                "grid gap-8",
                coachCount === 1 && "grid-cols-1 max-w-[700px] mx-auto",
                coachCount === 2 && "grid-cols-1 sm:grid-cols-2 max-w-[1000px] mx-auto",
                coachCount >= 3 && "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
              )}
            >
              {coaches?.map((coach, index) => {
                const initials = coach.full_name
                  .split(" ")
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2);
                const beltColor = getBeltColor(coach.belt_rank);

                return (
                  <Link
                    key={coach.id}
                    to={`/coaches/${getCoachPathSegment(coach)}`}
                    className={cn(
                      "group relative overflow-hidden block",
                      "animate-in fade-in slide-in-from-bottom-4 fill-mode-forwards"
                    )}
                    style={{ animationDelay: `${index * 100}ms` }}
                  >
                    {/* Secondary frame on purpose: 1:1 below md. Unseen today - this markup shows from lg, phones get the mobile page. */}
                    <div className={cn("relative aspect-square overflow-hidden bg-black", FRAME_CLS_MD.coachPhoto)}>
                      {coach.profile_image || coach.photo_url ? (
                        <img
                          {...responsiveImage(coach.profile_image || coach.photo_url || "", { widths: IMAGE_WIDTHS.card, sizes: "(min-width: 1024px) 30vw, 50vw" })}
                          onError={(e) => showOriginalImage(e.currentTarget, coach.profile_image || coach.photo_url || "")}
                          alt={coach.full_name}
                          // Lazy also keeps a phone (which shows CoachesMobile) from fetching this hidden copy.
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover bw-technical-hover scale-[1.2] group-hover:scale-100"
                        />
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center bg-card">
                          <span className="text-7xl font-black text-[#8baf9833] select-none">
                            {initials}
                          </span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-black/40 transition-colors duration-300 group-hover:bg-black/20" />
                      <div className="absolute inset-x-0 bottom-0 p-5">
                        <span
                          className="block h-1 w-10 rounded-full mb-2.5"
                          style={{ backgroundColor: beltColor }}
                        />
                        <h2 className="text-white font-black uppercase tracking-wide text-lg md:text-xl leading-tight drop-shadow-[0_2px_12px_rgba(0,0,0,0.7)]">
                          {coach.full_name}
                        </h2>
                        <div className="mt-3 opacity-0 translate-y-3 transition-all duration-300 ease-out group-hover:opacity-100 group-hover:translate-y-0">
                          <span className="inline-block text-[10px] font-bold uppercase tracking-[0.16em] text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)] transition-transform duration-200 hover:scale-110">
                            View Coach
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        <PageCtaBand cta={cta} kicker="Learn from our coaches" image={ctaImage} fallbackUrl="/schedule" />
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
