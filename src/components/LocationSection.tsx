import { DesktopCopy, PhoneCopy } from "@/components/mobile/mobileUi";
import { useState } from "react";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { MapPin, Phone, Clock, Copy, Check, ArrowUpRight, MessageCircle } from "lucide-react";
import { useHomepageSection, useLocation as useLocationData, useGallery } from "@/hooks/useContent";
import { useAdminWhatsApp } from "@/hooks/useMembership";
import { whatsappLink } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import { LazyMotion, domAnimation, m } from "framer-motion";
import { MaskedWords, RevealText } from "@/components/shared/WelcomeTitle";
import LocationMobile from "@/components/mobile/LocationMobile";
import MapEmbed from "@/components/shared/MapEmbed";
import { academyAddress, openingHoursStatus } from "@/lib/academyLocation";
import { LOCATION_SECTION_FALLBACKS } from "@/lib/homepageSectionFallbacks";
import { IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

const RISE_EASE = [0.19, 1, 0.22, 1] as const;

export default function LocationSection() {
  // The editor previews a switched-off section too: hidden on the site, not in the preview.
  const isCmsPreview = useIsCmsPreview();
  const { data, isLoading } = useHomepageSection("location");
  const { data: location } = useLocationData();
  const { data: galleryPhotos } = useGallery(undefined, 1);
  const { data: academyWhatsApp } = useAdminWhatsApp();
  const [copied, setCopied] = useState(false);

  if (isLoading) {
    return <section className="min-h-[420px] animate-pulse" style={{ backgroundColor: "hsl(var(--dark-band))" }} aria-hidden="true" />;
  }

  if (!data || (data.is_enabled === false && !isCmsPreview)) return null;

  const c = data;
  const F = LOCATION_SECTION_FALLBACKS;
  const academyLabel = c.badge_text || F.badge_text;
  const heading = c.heading || c.heading_line1 || F.heading;
  const headingAccent = c.heading_accent || F.heading_accent;

  const { fullAddress, localeTag, mapsLink, mapEmbedSrc } = academyAddress(location);
  const phone = location?.phone || "";
  // The academy WhatsApp every other WhatsApp button uses (Memberships → Plans → WhatsApp);
  // the Locations number only while that one is not set.
  const whatsappHref = whatsappLink(academyWhatsApp || location?.whatsapp_number);

  const managedLocationPhoto = c.location_image_url || c.image_url || "";
  const gymPhoto = managedLocationPhoto || galleryPhotos?.[0]?.image_url || "";

  const directionsLabel = c.map_button_text || F.map_button_text;
  const hoursHeadingText = c.hours_heading_text || F.hours_heading_text;
  const hoursEmptyText = c.hours_empty_text || F.hours_empty_text;
  const whatsappText = c.whatsapp_text || F.whatsapp_text;
  const addressLabel = c.address_label || F.address_label;
  const openText = c.open_text || F.open_text;
  const closedText = c.closed_text || F.closed_text;
  const offerText = c.offer_text || "";

  // Open/Closed + today highlight - derived from new Date() against parsed hours.
  const { rows: hoursRows, isOpen } = openingHoursStatus(location?.operating_hours);

  const handleCopy = () => {
    try {
      if (navigator.clipboard && fullAddress) navigator.clipboard.writeText(fullAddress);
    } catch {
      /* clipboard unavailable - ignore */
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <>
    <PhoneCopy>
      <LocationMobile
        heading={heading}
        headingAccent={headingAccent}
        mapEmbedSrc={mapEmbedSrc}
        fullAddress={fullAddress}
        mapsLink={mapsLink}
        directionsLabel={directionsLabel}
        hasHours={hoursRows.length > 0}
        isOpen={isOpen}
        todayHours={hoursRows.find((row) => row.isToday)?.hours || ""}
        openText={openText}
        closedText={closedText}
      />
    </PhoneCopy>
    <DesktopCopy>
    <section id="location" className="section-padding overflow-hidden" style={{ backgroundColor: "hsl(var(--dark-band))" }}>
      <div className="container-custom">
        <LazyMotion features={domAnimation}>
          <div className="grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] gap-7 lg:gap-12 items-center">
            {/* Photo - the hero, with the headline overlaid (reads like a web hero, not a slide title) */}
            <m.div
              className="group relative min-h-[420px] lg:min-h-[560px] rounded-xl overflow-hidden bg-card"
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: false, amount: 0.15 }}
              transition={{ duration: 0.85, ease: RISE_EASE }}
            >
              {mapEmbedSrc ? (
                <MapEmbed
                  layout="desktop"
                  src={mapEmbedSrc}
                  allowFullScreen
                  className="absolute inset-0 w-full h-full border-0"
                />
              ) : (
                gymPhoto && (
                  <img
                    {...responsiveImage(gymPhoto, { widths: IMAGE_WIDTHS.half, sizes: "50vw" })}
                    onError={(e) => showOriginalImage(e.currentTarget, gymPhoto)}
                    alt="Our academy"
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )
              )}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    "linear-gradient(180deg, hsl(0 0% 10% / 0.72) 0%, hsl(0 0% 10% / 0.1) 28%, hsl(0 0% 10% / 0) 52%, hsl(0 0% 10% / 0.92) 100%)",
                }}
              />

              {/* Top row: locale tag + live status */}
              <div className="absolute top-5 left-5 right-5 md:top-6 md:left-7 md:right-7 flex items-center justify-between gap-3 pointer-events-none">
                {localeTag && (
                  <span className="inline-flex items-center gap-2 text-[10px] tracking-[0.2em] uppercase font-bold text-neutral-100">
                    <MapPin className="w-3.5 h-3.5 text-accent" />
                    {localeTag}
                  </span>
                )}
                {hoursRows.length > 0 && (
                  <span
                    className={cn(
                      "inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.04em] uppercase px-3 py-1.5 rounded-full",
                      isOpen ? "bg-accent/15 text-accent" : "bg-white/[0.08] text-neutral-300",
                    )}
                  >
                    <span
                      className={cn(
                        "w-[7px] h-[7px] rounded-full",
                        isOpen
                          ? "bg-accent shadow-[0_0_0_3px_hsl(var(--accent)/0.22)]"
                          : "bg-neutral-500",
                      )}
                    />
                    <span data-cms-field={isOpen ? "open_text" : "closed_text"}>{isOpen ? openText : closedText}</span>
                  </span>
                )}
              </div>

              {/* Bottom: overlaid headline (the directions button sits under the hours) */}
              <div className="absolute left-5 right-5 bottom-5 md:left-8 md:right-8 md:bottom-7 flex items-end justify-between gap-4 flex-wrap pointer-events-none">
                <div>
                  <RevealText
                    as="p"
                    y={0}
                    delay={0}
                    duration={0.55}
                    className="text-[11px] tracking-[0.16em] uppercase font-bold text-black mb-2.5"
                    data-cms-field="badge_text"
                  >
                    {academyLabel}
                  </RevealText>
                  <h2 className="font-display font-black uppercase leading-[0.88] tracking-[-0.01em] text-white text-[clamp(40px,5.4vw,74px)] [text-shadow:0_2px_24px_rgba(0,0,0,0.7)]">
                    <span className="block">
                      <MaskedWords text={heading} baseDelay={0.12} cmsField="heading" />
                    </span>
                    <span className="block">
                      <MaskedWords
                        text={headingAccent}
                        startIndex={heading.trim().split(/\s+/).filter(Boolean).length}
                        baseDelay={0.12}
                        cmsField="heading_accent"
                      />
                    </span>
                  </h2>
                </div>
              </div>
            </m.div>

            {/* Info - open column, hairline dividers (no boxed card) */}
            <m.div
              className="flex flex-col"
              initial={{ opacity: 0, y: 40 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: false, amount: 0.15 }}
              transition={{ duration: 0.85, ease: RISE_EASE, delay: 0.15 }}
            >
              <div className="pb-5 border-b border-white/10">
                <p className="text-[10px] tracking-[0.18em] uppercase font-bold text-accent mb-2" data-cms-field="address_label">{addressLabel}</p>
                <div className="flex items-start gap-3">
                  {/* Two lines at most; the full address is in the tooltip and what Copy copies. */}
                  <p className="flex-1 min-w-0 line-clamp-2 text-base leading-relaxed text-neutral-100 font-medium" title={fullAddress}>
                    {fullAddress}
                  </p>
                  {fullAddress && (
                    <button
                      type="button"
                      onClick={handleCopy}
                      aria-label={copied ? "Address copied" : "Copy address"}
                      title={copied ? "Copied" : "Copy address"}
                      className={cn(
                        "shrink-0 flex h-10 w-10 items-center justify-center rounded-lg border transition-colors",
                        copied ? "border-accent text-accent" : "border-white/20 text-neutral-400 hover:border-accent/50 hover:text-neutral-100",
                      )}
                    >
                      {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    </button>
                  )}
                </div>
              </div>

              {(phone || whatsappHref) && (
                <div className="flex flex-wrap gap-x-6 gap-y-3 py-4 border-b border-white/10">
                  {phone && (
                    <a
                      href={`tel:${phone}`}
                      className="inline-flex items-center gap-2.5 text-neutral-100 hover:text-accent transition-colors"
                    >
                      <Phone className="w-4 h-4 text-accent shrink-0" />
                      <span className="text-sm font-semibold">{phone}</span>
                    </a>
                  )}
                  {whatsappHref && (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2.5 text-neutral-100 hover:text-accent transition-colors"
                    >
                      <MessageCircle className="w-4 h-4 text-accent shrink-0" />
                      <span className="text-sm font-semibold" data-cms-field="whatsapp_text">{whatsappText}</span>
                    </a>
                  )}
                </div>
              )}

              <div className="pt-4">
                <p className="inline-flex items-center gap-2 text-[10px] tracking-[0.16em] uppercase font-bold text-accent mb-3">
                  <Clock className="w-3.5 h-3.5" />
                  <span data-cms-field="hours_heading_text">{hoursHeadingText}</span>
                </p>
                <div className="space-y-1.5">
                  {hoursRows.map((row, index) => (
                    <div
                      key={`${row.label}-${index}`}
                      className={cn(
                        "flex items-center justify-between gap-3 px-3.5 py-3 rounded-lg border",
                        row.isToday ? "bg-accent/10 border-accent/30" : "bg-white/5 border-white/10",
                      )}
                    >
                      <span
                        className={cn(
                          "text-[13px]",
                          row.isToday ? "text-accent font-bold" : "text-neutral-400 font-medium",
                        )}
                      >
                        {row.label}
                        {row.isToday ? " · Today" : ""}
                      </span>
                      <span className="text-sm font-bold tabular-nums text-white">
                        {row.hours}
                      </span>
                    </div>
                  ))}
                  {hoursRows.length === 0 && (
                    <p className="text-sm text-neutral-400"><span data-cms-field="hours_empty_text">{hoursEmptyText}</span></p>
                  )}
                </div>
              </div>

              {mapsLink && (
                <a
                  href={mapsLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-6 w-full inline-flex items-center justify-center gap-2 h-[54px] rounded-xl bg-accent text-background text-[13px] font-bold tracking-[0.08em] uppercase hover:bg-accent/90 transition-colors"
                >
                  <span data-cms-field="map_button_text">{directionsLabel}</span>
                  <ArrowUpRight className="w-4 h-4" />
                </a>
              )}
              {offerText && (
                <p className="mt-2.5 text-center text-xs text-neutral-400" data-cms-field="offer_text">{offerText}</p>
              )}
            </m.div>
          </div>
        </LazyMotion>
      </div>
    </section>
    </DesktopCopy>
    </>
  );
}
