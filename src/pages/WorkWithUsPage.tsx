import type { ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import Footer from "@/components/Footer";
import { usePageSection } from "@/hooks/useContent";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import PageCtaBand from "@/components/shared/PageCtaBand";
import CtaAngleButton from "@/components/shared/CtaAngleButton";
import { MobileSwitch, mobileHeroImage } from "@/components/mobile/mobileUi";
import WorkWithUsPageMobile from "@/components/mobile/pages/WorkWithUsPageMobile";
import { Handshake, Megaphone, Trophy, Camera, Package, Shirt, Medal, Building, Calendar, Star, Heart, Users, Download } from "lucide-react";
import { resolveCtaImage } from "@/lib/pageCtaDefaults";
import { getSectionDefaults } from "@/lib/pageSectionDefaults";
import { getOptimizedImageUrl, logoImage, showOriginalImage } from "@/lib/imageDelivery";
import HeroPhoto from "@/components/shared/HeroPhoto";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";
import { scrollToSection } from "@/lib/scrollToSection";
import { workWithUsContent } from "@/lib/workWithUs";
import PartnershipInquiryForm from "@/components/workWithUs/PartnershipInquiryForm";

const iconMap: Record<string, any> = {
  Handshake, Megaphone, Trophy, Camera, Package, Shirt, Medal, Building, Calendar, Star, Heart, Users,
};

/** Where every "Partner With Us" button goes: the Contact section (the form, WhatsApp, media kit). */
const CONTACT_ID = "contact";

/** The `─ LABEL` rule above a section heading; the label itself carries its CMS anchor. */
function Kicker({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-2.5">
      <span className="h-0.5 w-6 bg-accent" />
      {children}
    </div>
  );
}

const KICKER_LABEL_CLS = `${KICKER_CLS} text-accent`;

/**
 * `/work-with-us`: the page for sponsors, partners and collaborators.
 * Dark interior page: hero · audience numbers · ways to partner · event photos
 * and partner logos · how it works · contact · closing band. Every list hides its section while
 * empty. Copy is edited in Admin → Pages → Work With Us.
 */
export default function WorkWithUsPage() {
  const { data: heroData } = usePageSection("work-with-us", "hero");
  const { data: audienceData } = usePageSection("work-with-us", "audience");
  const { data: waysData } = usePageSection("work-with-us", "ways");
  const { data: proofData } = usePageSection("work-with-us", "proof");
  const { data: stepsData } = usePageSection("work-with-us", "steps");
  const { data: contactData } = usePageSection("work-with-us", "contact");
  const { data: ctaData } = usePageSection("work-with-us", "cta");
  const { data: academyWhatsApp } = useAdminWhatsApp();

  const hero = { ...getSectionDefaults("work-with-us", "hero"), ...heroData };
  const cta = { ...getSectionDefaults("work-with-us", "cta"), ...ctaData };
  const page = workWithUsContent({
    audience: { ...getSectionDefaults("work-with-us", "audience"), ...audienceData },
    ways: { ...getSectionDefaults("work-with-us", "ways"), ...waysData },
    proof: { ...getSectionDefaults("work-with-us", "proof"), ...proofData },
    steps: { ...getSectionDefaults("work-with-us", "steps"), ...stepsData },
    contact: { ...getSectionDefaults("work-with-us", "contact"), ...contactData },
    academyWhatsApp,
  });
  const { audience, ways, proof, steps, contact } = page;

  // The stored photo; HeroPhoto sizes it to the screen.
  const heroBg = String(hero.background_image_url || "").trim();
  const ctaImage = resolveCtaImage(cta.image_url, hero.background_image_url);
  const goToContact = () => scrollToSection(CONTACT_ID);
  // The first section under the hero gets the tightened top; the lists can hide any of them.
  const shown = { audience: audience.items.length > 0, ways: ways.items.length > 0, proof: proof.photos.length > 0 || proof.partners.length > 0, steps: steps.items.length > 0 };
  const firstShown = (Object.keys(shown) as (keyof typeof shown)[]).find((key) => shown[key]) ?? "contact";
  const top = (key: keyof typeof shown | "contact") => (key === firstShown ? "pt-10 md:pt-12" : "pt-16 md:pt-20");

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>Work With Us | Credence Jiu Jitsu</title>
        <meta name="description" content="Partner with Credence Jiu Jitsu in Kelapa Gading, Jakarta — in-gym branding, events, content, products, merch and athlete sponsorship." />
        <meta property="og:title" content="Work With Us | Credence Jiu Jitsu" />
        <meta property="og:description" content="Sponsors, brands and collaborators: partner with a Brazilian Jiu-Jitsu community that trains with purpose." />
        <link rel="canonical" href="https://www.credencejiujitsu.com/work-with-us" />
      </Helmet>
      {/* Mobile design below lg; the desktop page (children) is untouched and shows from lg. */}
      <MobileSwitch
        mobile={
          <WorkWithUsPageMobile
            hero={{
              image: mobileHeroImage(hero.background_image_url),
              heading: hero.heading_1,
              accent: hero.heading_2,
              subtitle: hero.subtitle,
              buttonText: contact.mediaKitUrl ? hero.kit_button_text : hero.button_text,
            }}
            content={page}
            onPartner={goToContact}
          />
        }
      >
      <main>
        {/* Hero - editorial full-bleed, centered */}
        <section data-cms-section="hero" className="relative flex min-h-[44vh] flex-col overflow-hidden bg-background">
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
              <p data-cms-section="hero" data-cms-field="subtitle" className={`mt-5 max-w-3xl text-lg text-white/80 md:text-xl ${PUBLIC_TYPE.pageSubtitle}`}>
                {hero.subtitle}
              </p>
            )}
            {/* With a media kit uploaded the button invites the deck; both scroll to Contact. */}
            <div className="mt-8">
              {contact.mediaKitUrl ? (
                <CtaAngleButton text={hero.kit_button_text} onClick={goToContact} cmsSection="hero" cmsField="kit_button_text" />
              ) : (
                <CtaAngleButton text={hero.button_text} onClick={goToContact} cmsSection="hero" cmsField="button_text" />
              )}
            </div>
          </div>
        </section>

        {/* Audience snapshot - hidden until a number is entered */}
        {shown.audience && (
          <section data-cms-section="audience" className={`container-custom ${top("audience")}`}>
            <Kicker><span data-cms-section="audience" data-cms-field="kicker" className={KICKER_LABEL_CLS}>{audience.kicker}</span></Kicker>
            <h2 data-cms-section="audience" data-cms-field="heading" className={`section-heading ${PUBLIC_TYPE.sectionTitle} mb-8`}>
              {audience.heading}
            </h2>
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border md:grid-cols-3">
              {audience.items.map((item) => (
                <div key={item.index} className="bg-card px-6 py-7">
                  <dt className="sr-only">{item.label}</dt>
                  <dd data-cms-section="audience" data-cms-field={`items.${item.index}.value`} className={`font-display text-4xl font-black leading-none text-white tabular-nums md:text-5xl ${PUBLIC_TYPE.figure}`}>
                    {item.value}
                  </dd>
                  <dd data-cms-section="audience" data-cms-field={`items.${item.index}.label`} className="mt-3 text-xs uppercase tracking-[0.16em] text-foreground/70">
                    {item.label}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}

        {/* Ways to partner */}
        {shown.ways && (
          <section data-cms-section="ways" className={`container-custom ${top("ways")}`}>
            <Kicker><span data-cms-section="ways" data-cms-field="kicker" className={KICKER_LABEL_CLS}>{ways.kicker}</span></Kicker>
            <h2 data-cms-section="ways" data-cms-field="heading" className={`section-heading ${PUBLIC_TYPE.sectionTitle} mb-8`}>
              {ways.heading}
            </h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {ways.items.map((card) => {
                const Icon = iconMap[card.icon] || Handshake;
                return (
                  <article key={card.index} className="relative overflow-hidden rounded-xl border border-border bg-card p-6 transition-colors hover:border-accent/50">
                    <span className="absolute left-0 top-0 h-full w-1 bg-accent/70" />
                    <span className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-accent/15 text-accent">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 data-cms-section="ways" data-cms-field={`items.${card.index}.title`} className="mb-2 font-display text-lg font-black uppercase tracking-wide text-foreground">
                      {card.title}
                    </h3>
                    <p data-cms-section="ways" data-cms-field={`items.${card.index}.description`} className="text-sm leading-relaxed text-foreground/70">
                      {card.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Visual proof - event photos + partner logos, each hidden while empty */}
        {shown.proof && (
          <section data-cms-section="proof" className={`container-custom ${top("proof")}`}>
            <Kicker><span data-cms-section="proof" data-cms-field="kicker" className={KICKER_LABEL_CLS}>{proof.kicker}</span></Kicker>
            <h2 data-cms-section="proof" data-cms-field="heading" className={`section-heading ${PUBLIC_TYPE.sectionTitle} mb-8`}>
              {proof.heading}
            </h2>
            {proof.photos.length > 0 && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {proof.photos.map((photo) => (
                  <figure key={photo.index} className="overflow-hidden rounded-xl border border-border bg-card">
                    {/* Not a photo frame from IMAGE_SPECS: event photos are picked Free, so the tile crops them. */}
                    <div className="aspect-[4/3] overflow-hidden">
                      <img
                        src={getOptimizedImageUrl(photo.imageUrl, { width: 720, quality: 80, format: "webp" })}
                        alt={photo.caption || "Credence Jiu Jitsu event"}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover bw-technical"
                      />
                    </div>
                    {photo.caption && (
                      <figcaption data-cms-section="proof" data-cms-field={`photos.${photo.index}.caption`} className="px-4 py-3 text-xs uppercase tracking-[0.12em] text-foreground/70">
                        {photo.caption}
                      </figcaption>
                    )}
                  </figure>
                ))}
              </div>
            )}
            {proof.partners.length > 0 && (
              <div className={proof.photos.length > 0 ? "mt-12" : undefined}>
                <p data-cms-section="proof" data-cms-field="partners_heading" className={`${KICKER_CLS} mb-5 text-foreground/70`}>
                  {proof.partners_heading}
                </p>
                <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
                  {proof.partners.map((partner) => {
                    const logo = (
                      <>
                        <span className="flex h-16 items-center justify-center">
                          <img {...logoImage(partner.logoUrl, 64)} onError={(e) => showOriginalImage(e.currentTarget, partner.logoUrl)} alt={partner.name} loading="lazy" decoding="async" className="max-h-16 w-auto max-w-full object-contain opacity-80 transition-opacity group-hover:opacity-100" />
                        </span>
                        <span data-cms-section="proof" data-cms-field={`partners.${partner.index}.name`} className="mt-3 block text-center text-[11px] uppercase tracking-[0.12em] text-foreground/60">
                          {partner.name}
                        </span>
                      </>
                    );
                    return (
                      <li key={partner.index} className="rounded-xl border border-border bg-card p-4">
                        {partner.linkUrl ? (
                          <a href={partner.linkUrl} target="_blank" rel="noopener noreferrer" className="group block">
                            {logo}
                          </a>
                        ) : (
                          <div className="group">{logo}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* How it works */}
        {shown.steps && (
          <section data-cms-section="steps" className={`container-custom ${top("steps")}`}>
            <Kicker><span data-cms-section="steps" data-cms-field="kicker" className={KICKER_LABEL_CLS}>{steps.kicker}</span></Kicker>
            <h2 data-cms-section="steps" data-cms-field="heading" className={`section-heading ${PUBLIC_TYPE.sectionTitle} mb-8`}>
              {steps.heading}
            </h2>
            <ol className="grid gap-5 md:grid-cols-3">
              {steps.items.map((step, index) => (
                <li key={step.index} className="rounded-xl border border-border bg-card p-6">
                  <span className={`font-display text-4xl font-black leading-none text-accent tabular-nums ${PUBLIC_TYPE.figure}`}>{String(index + 1).padStart(2, "0")}</span>
                  <h3 data-cms-section="steps" data-cms-field={`items.${step.index}.title`} className="mt-4 font-display text-lg font-black uppercase tracking-wide text-foreground">
                    {step.title}
                  </h3>
                  <p data-cms-section="steps" data-cms-field={`items.${step.index}.description`} className="mt-2 text-sm leading-relaxed text-foreground/70">
                    {step.description}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Contact - the recorded inquiry form, a direct WhatsApp chat, media kit */}
        <section id={CONTACT_ID} data-cms-section="contact" className={`container-custom scroll-mt-24 pb-20 md:pb-28 ${top("contact")}`}>
          <div className="grid gap-10 rounded-xl border border-border bg-card p-8 md:p-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
          <div>
            <Kicker><span data-cms-section="contact" data-cms-field="kicker" className={KICKER_LABEL_CLS}>{contact.kicker}</span></Kicker>
            <h2 data-cms-section="contact" data-cms-field="heading" className={`section-heading ${PUBLIC_TYPE.sectionTitle}`}>
              {contact.heading}
            </h2>
            <p data-cms-section="contact" data-cms-field="text" className={`mt-4 max-w-2xl text-lg leading-relaxed text-foreground/70 ${PUBLIC_TYPE.pageSubtitle}`}>
              {contact.text}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-5">
              {/* A quick question without the form: the form is the main way in. */}
              {contact.whatsappUrl && (
                <CtaAngleButton text={contact.whatsapp_button_text} url={contact.whatsappUrl} variant="secondary" cmsSection="contact" cmsField="whatsapp_button_text" />
              )}
              {contact.mediaKitUrl && (
                <a
                  href={contact.mediaKitUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 font-barlow text-sm font-bold uppercase tracking-[0.16em] text-accent transition-all hover:gap-3"
                >
                  <Download className="h-4 w-4" />
                  <span data-cms-section="contact" data-cms-field="media_kit_text">{contact.media_kit_text}</span>
                </a>
              )}
            </div>
          </div>
          <PartnershipInquiryForm
            typeOptions={contact.typeOptions}
            opening={contact.whatsappOpening}
            whatsappNumber={contact.whatsappNumber}
          />
          </div>
        </section>

        {/* CTA - repeats the main button: scrolls to Contact */}
        <PageCtaBand
          cta={{ heading: cta.heading, subtitle: cta.subtitle, button_1_text: cta.button_1_text, button_1_url: "" }}
          kicker="Partner with Credence"
          image={ctaImage}
          onButtonClick={goToContact}
        />
      </main>
      </MobileSwitch>
      <Footer />
    </div>
  );
}
