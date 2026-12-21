import { Link } from "react-router-dom";
import { Instagram, MapPin, Phone } from "lucide-react";
import { logoImage, showOriginalImage } from "@/lib/imageDelivery";

type FooterLink = { label: string; href: string };

function instagramHandle(url: string) {
  const match = url.match(/instagram\.com\/([^/?#]+)/i);
  return match ? `@${match[1]}` : "Instagram";
}

/**
 * Mobile footer (below `lg`). The bottom padding clears the sticky trial bar, so the
 * copyright line is never hidden underneath it.
 */
export default function FooterMobile({
  logoSrc,
  logoBox,
  description,
  academyLinks,
  resourceLinks,
  phone,
  address,
  instagramUrl,
  copyright,
  academyTitle,
  resourcesTitle,
  legalLinks,
}: {
  logoSrc: string;
  /** The CMS logo's width/height, so the box keeps its shape before the file arrives. */
  logoBox?: { width: number; height: number };
  description: string;
  academyLinks: FooterLink[];
  resourceLinks: FooterLink[];
  phone: string;
  address: string;
  instagramUrl: string;
  copyright: string;
  academyTitle: string;
  resourcesTitle: string;
  /** Privacy / Terms / Cookies - the label from the Footer tab, else the short one. */
  legalLinks: { to: string; label: string }[];
}) {
  const columns = [
    { title: academyTitle, links: academyLinks },
    { title: resourcesTitle, links: resourceLinks },
  ].filter((col) => col.links.length > 0);

  const contactRow = "flex min-h-[44px] items-center gap-3 text-[13px] text-neutral-300";

  return (
    <footer className="theme-dark border-t border-[#333] bg-background px-5 pb-28 pt-8 text-white lg:hidden">
      <Link to="/" className="inline-block">
        <img
          {...logoImage(logoSrc, 40)}
          onError={(e) => showOriginalImage(e.currentTarget, logoSrc)}
          width={logoBox?.width}
          height={logoBox?.height}
          alt="Credence"
          className="-ml-1.5 h-10 w-auto object-contain"
          loading="lazy"
          decoding="async"
        />
      </Link>
      {description ? <p className="mb-6 mt-3 text-[13px] leading-[1.6] text-[#a6a6a6]">{description}</p> : null}

      {columns.length > 0 ? (
        <div className="grid grid-cols-2 gap-x-4 border-t border-[#262626] pt-4">
          {columns.map((col) => (
            <div key={col.title}>
              <h2 className="mb-1 text-[11px] font-bold uppercase tracking-[0.16em] text-[#a6a6a6]/75">{col.title}</h2>
              {col.links.map((link) => (
                <Link key={`${link.label}-${link.href}`} to={link.href} className="flex h-10 items-center text-[13px] text-neutral-300">
                  {link.label}
                </Link>
              ))}
            </div>
          ))}
        </div>
      ) : null}

      {phone || address || instagramUrl ? (
        <div className="mt-4 flex flex-col border-t border-[#262626] pt-2">
          {phone ? (
            <a href={`tel:${phone}`} className={contactRow}>
              <Phone className="h-4 w-4 shrink-0 text-accent" />
              {phone}
            </a>
          ) : null}
          {address ? (
            <div className={`${contactRow} py-2`}>
              <MapPin className="h-4 w-4 shrink-0 self-start text-accent" />
              <span className="whitespace-pre-line leading-snug">{address}</span>
            </div>
          ) : null}
          {instagramUrl ? (
            <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className={contactRow}>
              <Instagram className="h-4 w-4 shrink-0 text-accent" />
              {instagramHandle(instagramUrl)}
            </a>
          ) : null}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-[#262626] pt-4 text-[11px] text-[#8a8a8a]">
        <span>
          © {new Date().getFullYear()} {copyright}
        </span>
        <span className="flex gap-3.5">
          {legalLinks.map((link) => (
            <Link key={link.to} to={link.to} className="text-[#8a8a8a]">
              {link.label}
            </Link>
          ))}
        </span>
      </div>
    </footer>
  );
}
