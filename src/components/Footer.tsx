import { PhoneCopy, useShowDesktopCopy } from "@/components/mobile/mobileUi";
import { type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { Instagram, Youtube, Facebook, Phone, MapPin } from "lucide-react";
import { useHomepageSection, useLocation as useLocationData } from "@/hooks/useContent";
import { academyAddress } from "@/lib/academyLocation";
import { useScrollParallax } from "@/hooks/useScrollParallax";
import logo120Avif from "@/assets/IMG_3120-120.avif";
import logo200Avif from "@/assets/IMG_3120-200.avif";
import logo320Avif from "@/assets/IMG_3120-320.avif";
import logo120Webp from "@/assets/IMG_3120-120.webp";
import logo200Webp from "@/assets/IMG_3120-200.webp";
import logo320Webp from "@/assets/IMG_3120-320.webp";
import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import FooterMobile from "@/components/mobile/FooterMobile";
import { FOOTER_LEGAL_LINKS, FOOTER_SECTION_FALLBACKS, isShownFooterLink, withWorkWithUsLink } from "@/lib/homepageSectionFallbacks";
import { logoBoxSize, logoImage, showOriginalImage } from "@/lib/imageDelivery";

export default function Footer() {
  const isCmsPreview = useIsCmsPreview();
  // a phone never builds the desktop footer (its own `hidden lg:block` stays).
  const showDesktopFooter = useShowDesktopCopy();
  const { data, isLoading } = useHomepageSection("footer");
  // Use the same CMS logo the navbar uses so the two always match.
  const { data: headerData } = useHomepageSection("header");
  // One source each: the phone and address come from
  // Settings → Locations, the social links from the Header tab.
  const { data: location } = useLocationData();
  // Scroll-coupled parallax drift: columns rise into place at staggered depths as
  // the footer enters view, echoing the CTA band's zoom-out (same scroll mechanism).
  // Must run before any early return so hook order stays stable.
  const { ref: parallaxRef, progress } = useScrollParallax<HTMLDivElement>();

  if (isLoading || !data) return null;

  const c = data;
  const logoUrl = String(headerData?.logo_url || "").trim();
  // The header's CMS logo size, for the logo's shape before its file arrives.
  const logoBox = logoBoxSize(headerData);
  // Links to /faq and /classes (no such pages; the homepage sections cover them) are left
  // out; the Footer tab marks them so the admin sees why.
  // The fixed "Work with us" link closes the Academy column.
  const academyLinks = withWorkWithUsLink((Array.isArray(c.academy_links) ? c.academy_links : []).filter(isShownFooterLink));
  const resourceLinks = (Array.isArray(c.resource_links) ? c.resource_links : []).filter(isShownFooterLink);
  const titles = {
    academy: String(c.academy_title || "").trim() || FOOTER_SECTION_FALLBACKS.academy_title,
    resources: String(c.resources_title || "").trim() || FOOTER_SECTION_FALLBACKS.resources_title,
    contact: String(c.contact_title || "").trim() || FOOTER_SECTION_FALLBACKS.contact_title,
  };

  // Bigger offset = faster drift; all settle to 0 once the footer is fully revealed.
  const drift = (offset: number): CSSProperties => ({
    transform: `translate3d(0, ${(offset * (1 - progress)).toFixed(1)}px, 0)`,
    willChange: progress < 1 ? "transform" : undefined,
  });

  const headerSocials = (headerData?.social_links || {}) as Record<string, unknown>;
  const socialUrl = (key: string) => (typeof headerSocials[key] === "string" ? String(headerSocials[key]).trim() : "");
  const socials = [
    { url: socialUrl("instagram"), label: "Instagram", Icon: Instagram },
    { url: socialUrl("youtube"), label: "YouTube", Icon: Youtube },
    { url: socialUrl("facebook"), label: "Facebook", Icon: Facebook },
  ].filter((s) => s.url);

  const phone = String(location?.phone || "").trim();
  const { address: street, cityLine } = academyAddress(location);
  const address = [street, cityLine].filter(Boolean).join("\n");

  return (
    <>
    <PhoneCopy>
      <FooterMobile
        logoSrc={logoUrl || logo320Webp}
        logoBox={logoUrl ? logoBox : undefined}
        description={String(c.description || "")}
        academyLinks={academyLinks}
        resourceLinks={resourceLinks}
        phone={phone}
        address={address}
        instagramUrl={socialUrl("instagram")}
        copyright={String(c.copyright_text || "")}
        legalLinks={FOOTER_LEGAL_LINKS.map((link) => ({ to: link.to, label: String(c[link.key] || "").trim() || link.phone }))}
        academyTitle={titles.academy}
        resourcesTitle={titles.resources}
      />
    </PhoneCopy>
    {showDesktopFooter && (
    <footer className={isCmsPreview ? "bg-background border-t border-border" : "hidden lg:block bg-background border-t border-border"}>
      <div ref={parallaxRef} className="container-custom pt-10 md:pt-16 pb-5 md:pb-7">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1.2fr] gap-8 lg:gap-12">
          {/* Brand */}
          <div style={drift(14)}>
            <Link to="/" className="block w-[140px] md:w-[180px] -ml-2">
              {logoUrl ? (
                <img
                  {...logoImage(logoUrl, 64)}
                  onError={(e) => showOriginalImage(e.currentTarget, logoUrl)}
                  width={logoBox?.width}
                  height={logoBox?.height}
                  alt="Credence"
                  className="h-12 md:h-16 w-full object-contain object-left"
                  loading="lazy"
                  decoding="async"
                />
              ) : (
                <picture>
                  <source
                    type="image/avif"
                    srcSet={`${logo120Avif} 120w, ${logo200Avif} 200w, ${logo320Avif} 320w`}
                    sizes="(max-width: 768px) 120px, 180px"
                  />
                  <source
                    type="image/webp"
                    srcSet={`${logo120Webp} 120w, ${logo200Webp} 200w, ${logo320Webp} 320w`}
                    sizes="(max-width: 768px) 120px, 180px"
                  />
                  <img
                    src={logo200Webp}
                    alt="Credence"
                    width={180}
                    height={80}
                    className="h-12 md:h-16 w-full object-contain object-left"
                    loading="lazy"
                    decoding="async"
                  />
                </picture>
              )}
            </Link>
            <p className="mt-4 mb-5 max-w-[290px] text-[13px] leading-relaxed text-muted-foreground" data-cms-field="description">
              {c.description}
            </p>
            {socials.length > 0 && (
              <div className="flex items-center gap-2.5">
                {socials.map(({ url, label, Icon }) => (
                  <a
                    key={label}
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Visit Credence on ${label}`}
                    className="flex h-[38px] w-[38px] items-center justify-center rounded-[9px] border border-border text-muted-foreground transition-colors hover:text-accent hover:border-accent/50"
                  >
                    <Icon className="h-[17px] w-[17px]" />
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* The Academy */}
          <div style={drift(34)}>
            <h2 className="mb-4 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground/75">
              <span data-cms-field="academy_title">{titles.academy}</span>
            </h2>
            <ul className="flex flex-col gap-3">
              {academyLinks.map((link: { label: string; href: string }) => (
                <li key={link.label}>
                  <Link to={link.href} className="text-sm text-muted-foreground transition-colors hover:text-accent">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Resources */}
          <div style={drift(48)}>
            <h2 className="mb-4 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground/75">
              <span data-cms-field="resources_title">{titles.resources}</span>
            </h2>
            <ul className="flex flex-col gap-3">
              {resourceLinks.map((link: { label: string; href: string }) => (
                <li key={link.label}>
                  <Link to={link.href} className="text-sm text-muted-foreground transition-colors hover:text-accent">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Contact */}
          <div style={drift(68)}>
            <h2 className="mb-4 text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground/75">
              <span data-cms-field="contact_title">{titles.contact}</span>
            </h2>
            <ul className="flex flex-col gap-3.5">
              {phone && (
                <li>
                  <a
                    href={`tel:${phone}`}
                    className="inline-flex items-center gap-2.5 text-sm text-muted-foreground transition-colors hover:text-accent"
                  >
                    <Phone className="h-[15px] w-[15px] text-accent shrink-0" />
                    <span>{phone}</span>
                  </a>
                </li>
              )}
              {address && (
                <li>
                  <div className="flex items-start gap-2.5 text-sm leading-snug text-muted-foreground">
                    <MapPin className="mt-0.5 h-[15px] w-[15px] text-accent shrink-0" />
                    <span style={{ whiteSpace: "pre-line" }}>{address}</span>
                  </div>
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-border">
        <div style={drift(8)} className="container-custom py-4 flex flex-col md:flex-row items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            © {new Date().getFullYear()} <span data-cms-field="copyright_text">{c.copyright_text}</span>
          </p>
          <div className="flex items-center gap-5">
            {FOOTER_LEGAL_LINKS.map((link) => (
              <Link key={link.key} to={link.to} className="text-xs text-muted-foreground transition-colors hover:text-accent">
                <span data-cms-field={link.key}>{String(c[link.key] || "").trim() || link.desktop}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
    )}
    </>
  );
}
