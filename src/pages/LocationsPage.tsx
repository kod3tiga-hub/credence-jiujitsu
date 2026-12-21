import { Helmet } from "react-helmet-async";
import Footer from "@/components/Footer";
import { useLocation, useSiteSettings, usePageSection } from "@/hooks/useContent";
import { MapPin, Phone, Clock, Navigation } from "lucide-react";
import { Button } from "@/components/ui/button";
import PageHero from "@/components/shared/PageHero";
import MapEmbed from "@/components/shared/MapEmbed";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { PAGE_CTA_DEFAULTS, resolveCtaImage } from "@/lib/pageCtaDefaults";
import PageCtaBand from "@/components/shared/PageCtaBand";
import { MobileSwitch, mobileHeroImage } from "@/components/mobile/mobileUi";
import { LocationsPageMobile } from "@/components/mobile/pages/AboutPagesMobile";
import { academyAddress, openingHoursStatus } from "@/lib/academyLocation";
import { PUBLIC_TYPE } from "@/lib/typeStyles";

const defaultHours = [
  { label: "Monday - Friday", hours: "6:00 AM - 9:00 PM" },
  { label: "Saturday", hours: "8:00 AM - 6:00 PM" },
  { label: "Sunday", hours: "9:00 AM - 2:00 PM" },
];

export default function Locations() {
  const { data: location, isLoading } = useLocation();
  const { data: settings } = useSiteSettings();
  const { data: heroData } = usePageSection("locations", "hero");
  const { data: detailsData } = usePageSection("locations", "details");
  const { data: facilitiesData } = usePageSection("locations", "facilities");
  const { data: parkingData } = usePageSection("locations", "parking");
  const { data: ctaData } = usePageSection("locations", "cta");

  const hero = { ...getSectionDefaults("locations", "hero"), ...heroData };
  const details = { ...getSectionDefaults("locations", "details"), ...detailsData };
  const fac = { ...getSectionDefaults("locations", "facilities"), ...facilitiesData };
  const parking = { ...getSectionDefaults("locations", "parking"), ...parkingData };
  const cta = { ...PAGE_CTA_DEFAULTS.locations, ...ctaData };
  const ctaImage = resolveCtaImage(cta.image_url, hero.background_image_url);
  // Only a non-empty list is a timetable; a location saved without hours holds `{}`, which
  // must never reach `.map` (it would take the page down).
  const savedHours = location?.operating_hours as unknown;
  const operatingHours = Array.isArray(savedHours) && savedHours.length > 0 ? (savedHours as any[]) : defaultHours;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background">        <main className="container-custom py-20">
          <div className="animate-pulse space-y-8">
            <div className="h-12 bg-accent/20 rounded w-3/4" />
            <div className="h-64 bg-accent/10 rounded" />
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  // Mobile model (below lg): the homepage's map block, then facilities and parking.
  const address = academyAddress(location);
  const hours = openingHoursStatus(location?.operating_hours);
  const mobilePage = (
    <LocationsPageMobile
      hero={{ image: mobileHeroImage(hero.background_image_url), heading: hero.heading_1, accent: hero.heading_2, subtitle: hero.subtitle }}
      map={{
        mapEmbedSrc: address.mapEmbedSrc,
        fullAddress: address.fullAddress,
        mapsLink: address.mapsLink,
        hasHours: hours.rows.length > 0,
        isOpen: hours.isOpen,
        todayHours: hours.rows.find((row) => row.isToday)?.hours || "",
      }}
      facilities={{ ...fac, items: Array.isArray(fac.items) ? fac.items : [] }}
      labels={{ parking: parking.parking_label, accessibility: parking.accessibility_label, directions: details.directions_label }}
      parking={{
        heading_1: parking.heading_1,
        heading_2: parking.heading_2,
        parking: Array.isArray(parking.parking) ? parking.parking : [],
        accessibility: Array.isArray(parking.accessibility) ? parking.accessibility : [],
      }}
    />
  );

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Location & Hours | Credence Jiu Jitsu</title>
        <meta name="description" content="Find Credence Jiu Jitsu — our address, training hours, and facilities. Visit us and start your Brazilian Jiu-Jitsu journey." />
        <meta property="og:title" content="Location & Hours | Credence Jiu Jitsu" />
        <meta property="og:description" content="Find Credence Jiu Jitsu — our address, training hours, and facilities." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/locations" />
      </Helmet>
      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch mobile={mobilePage}>
      <main>
        <PageHero
          desktopOnly
          heading_1={hero.heading_1}
          heading_2={hero.heading_2}
          subtitle={hero.subtitle}
          backgroundUrl={hero.background_image_url}
          cmsSection="hero"
        />

        <section className="py-10">
          <div className="container-custom">
            <div className="grid lg:grid-cols-2 gap-12">
              <div className="space-y-8 animate-in fade-in slide-in-from-left-4 duration-700 delay-200">
                <div data-cms-section="details">
                  <h2 className={`text-3xl font-black tracking-wider mb-6 ${PUBLIC_TYPE.blockTitle}`}>
                    <span className="text-primary" data-cms-section="details" data-cms-field="heading_1">{details.heading_1}</span>{" "}
                    <span className="text-accent-ink" data-cms-section="details" data-cms-field="heading_2">{details.heading_2}</span>
                  </h2>
                  <p className="text-muted-foreground mb-8">
                    {(location as any)?.description || (
                      <span data-cms-section="details" data-cms-field="description_fallback">{details.description_fallback}</span>
                    )}
                  </p>
                </div>

                <div className="space-y-6">
                  <div className="flex gap-4 p-6 bg-muted/30 rounded-lg border border-accent/20 hover:border-accent/40 transition-colors">
                    <div className="flex-shrink-0 w-14 h-14 rounded-full bg-accent/10 flex items-center justify-center">
                      <MapPin className="w-7 h-7 text-accent" />
                    </div>
                    <div>
                      <h3 className="font-bold text-lg mb-2 text-foreground" data-cms-section="details" data-cms-field="address_label">{details.address_label}</h3>
                      <p className="text-foreground/70 leading-relaxed">
                        {location?.address}
                        <br />
                        {location?.city && location?.state && (<>{location.city}, {location.state} {location.postal_code}<br /></>)}
                        {location?.country}
                      </p>
                    </div>
                  </div>

                  {settings?.contact_phone && (
                    <div className="flex gap-4 p-6 bg-muted/30 rounded-lg border border-accent/20 hover:border-accent/40 transition-colors">
                      <div className="flex-shrink-0 w-14 h-14 rounded-full bg-accent/10 flex items-center justify-center">
                        <Phone className="w-7 h-7 text-accent" />
                      </div>
                      <div>
                        <h3 className="font-bold text-lg mb-2 text-foreground" data-cms-section="details" data-cms-field="phone_label">{details.phone_label}</h3>
                        <a href={`tel:${settings.contact_phone}`} className="text-foreground/70 hover:text-accent transition-colors text-lg">{settings.contact_phone}</a>
                      </div>
                    </div>
                  )}

                  <div className="flex gap-4 p-6 bg-muted/30 rounded-lg border border-accent/20 hover:border-accent/40 transition-colors">
                    <div className="flex-shrink-0 w-14 h-14 rounded-full bg-accent/10 flex items-center justify-center">
                      <Clock className="w-7 h-7 text-accent" />
                    </div>
                    <div>
                      <h3 className="font-bold text-lg mb-2 text-foreground" data-cms-section="details" data-cms-field="hours_label">{details.hours_label}</h3>
                      <div className="text-foreground/70 space-y-1">
                        {operatingHours.map((h: any, i: number) => (
                          <p key={i} className="flex justify-between gap-4">
                            <span className="font-semibold">{h.label}:</span>
                            <span>{h.hours}</span>
                          </p>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                {location?.google_maps_url && (
                  <Button asChild size="lg" className="w-full rounded-xl bg-accent hover:bg-accent/90 text-accent-foreground font-bold uppercase">
                    <a href={location.google_maps_url} target="_blank" rel="noopener noreferrer">
                      <Navigation className="w-5 h-5 mr-2" /><span data-cms-section="details" data-cms-field="directions_label">{details.directions_label}</span>
                    </a>
                  </Button>
                )}
              </div>

              <div className="animate-in fade-in slide-in-from-right-4 duration-700 delay-300">
                <div className="sticky top-8">
                  {/* The keyless embed, as on the homepage - google_maps_url is a share link, which Google refuses to show in a frame. */}
                  {address.mapEmbedSrc ? (
                    <div className="rounded-lg overflow-hidden h-[600px] border-4 border-accent/20 shadow-2xl">
                      <MapEmbed layout="desktop" src={address.mapEmbedSrc} allowFullScreen className="block h-full w-full border-0" />
                    </div>
                  ) : (
                    <div className="rounded-lg h-[600px] bg-muted/30 flex items-center justify-center border-4 border-accent/20">
                      <div className="text-center text-muted-foreground">
                        <MapPin className="w-16 h-16 mx-auto mb-4" />
                        <p>Map will be available soon</p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section data-cms-section="facilities" className="py-10 bg-muted/30">
          <div className="container-custom">
            <div className="text-center mb-12 animate-in fade-in slide-in-from-bottom-4 duration-700">
              <h2 className={`text-4xl font-black tracking-wider mb-4 ${PUBLIC_TYPE.blockTitle}`}>
                <span className="text-primary" data-cms-section="facilities" data-cms-field="heading_1">{fac.heading_1}</span>{" "}
                <span className="text-accent-ink" data-cms-section="facilities" data-cms-field="heading_2">{fac.heading_2}</span>
              </h2>
              <p className="text-lg text-foreground/70 max-w-2xl mx-auto" data-cms-section="facilities" data-cms-field="subtitle">{fac.subtitle}</p>
            </div>
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
              {fac.items.map((facility: any, index: number) => (
                <div
                  key={facility.title}
                  className="text-center p-6 bg-background rounded-lg shadow-lg border border-accent/20 opacity-0 animate-in fade-in slide-in-from-bottom-4"
                  style={{ animationDelay: `${200 + index * 100}ms`, animationFillMode: 'forwards' } as React.CSSProperties}
                >
                  <div className="w-12 h-12 rounded-full bg-accent/10 flex items-center justify-center mx-auto mb-4">
                    <div className="w-6 h-6 bg-accent rounded-full" />
                  </div>
                  <h3 data-cms-section="facilities" data-cms-field={`items.${index}.title`} className="text-xl font-bold mb-2">{facility.title}</h3>
                  <p data-cms-section="facilities" data-cms-field={`items.${index}.description`} className="text-muted-foreground text-sm">{facility.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section data-cms-section="parking" className="py-10">
          <div className="container-custom max-w-4xl">
            <div className="bg-accent/10 p-8 rounded-lg border border-accent/30 animate-in fade-in slide-in-from-bottom-4 duration-700">
              <h2 className="text-2xl font-black tracking-wider mb-4 text-center">
                <span className="text-primary" data-cms-section="parking" data-cms-field="heading_1">{parking.heading_1}</span>{" "}
                <span className="text-accent-ink" data-cms-section="parking" data-cms-field="heading_2">{parking.heading_2}</span>
              </h2>
              <div className="grid md:grid-cols-2 gap-8 text-muted-foreground">
                <div>
                  <h3 className="font-bold text-lg mb-2 text-foreground" data-cms-section="parking" data-cms-field="parking_label">{parking.parking_label}</h3>
                  <ul className="space-y-2">
                    {parking.parking.map((item: string, i: number) => (
                      <li key={i}>✓ <span data-cms-section="parking" data-cms-field={`parking.${i}`}>{item}</span></li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h3 className="font-bold text-lg mb-2 text-foreground" data-cms-section="parking" data-cms-field="accessibility_label">{parking.accessibility_label}</h3>
                  <ul className="space-y-2">
                    {parking.accessibility.map((item: string, i: number) => (
                      <li key={i}>✓ <span data-cms-section="parking" data-cms-field={`accessibility.${i}`}>{item}</span></li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        </section>

        <PageCtaBand cta={cta} kicker="Visit the academy" image={ctaImage} />
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
