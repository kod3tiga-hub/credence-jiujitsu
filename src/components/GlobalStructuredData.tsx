import { Helmet } from "react-helmet-async";
import { useLocation, useSiteSettings } from "@/hooks/useContent";

const LABEL_TO_DAYS: Record<string, string[]> = {
  "every day": ["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"],
  "monday - friday": ["Monday","Tuesday","Wednesday","Thursday","Friday"],
  "monday to friday": ["Monday","Tuesday","Wednesday","Thursday","Friday"],
  "weekdays": ["Monday","Tuesday","Wednesday","Thursday","Friday"],
  "weekend": ["Saturday","Sunday"],
  "saturday": ["Saturday"],
  "sunday": ["Sunday"],
  "monday": ["Monday"],
  "tuesday": ["Tuesday"],
  "wednesday": ["Wednesday"],
  "thursday": ["Thursday"],
  "friday": ["Friday"],
};

function to24h(timeStr: string): string {
  timeStr = timeStr.trim();
  const ampm = /(\d{1,2}):(\d{2})\s*(AM|PM)/i.exec(timeStr);
  if (ampm) {
    let h = parseInt(ampm[1]);
    const m = ampm[2];
    if (ampm[3].toUpperCase() === "PM" && h !== 12) h += 12;
    if (ampm[3].toUpperCase() === "AM" && h === 12) h = 0;
    return `${String(h).padStart(2, "0")}:${m}`;
  }
  const simple = /(\d{1,2}):(\d{2})/.exec(timeStr);
  if (simple) return `${simple[1].padStart(2, "0")}:${simple[2]}`;
  return timeStr;
}

export function GlobalStructuredData() {
  const { data: location } = useLocation();
  const { data: settings } = useSiteSettings();

  const hours = (location?.operating_hours as any[]) || [];

  const openingHoursSpec = hours
    .map((h: { label: string; hours: string }) => {
      const label = (h.label || "").toLowerCase().trim();
      const days = LABEL_TO_DAYS[label];
      if (!days) return null;
      const match = /^(.+?)\s*[-–]\s*(.+)$/.exec(h.hours || "");
      if (!match) return null;
      return {
        "@type": "OpeningHoursSpecification",
        dayOfWeek: days,
        opens: to24h(match[1]),
        closes: to24h(match[2]),
      };
    })
    .filter(Boolean);

  // Same @id as the static graph in index.html, on purpose: JSON-LD nodes that share an @id merge
  // into one entity, so this runtime copy refreshes the static business with the CMS values
  // (address, phone, opening hours). Keep the two ids identical.
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": ["Organization", "LocalBusiness", "SportsActivityLocation", "MartialArtsSchool"],
    "@id": "https://www.credencejiujitsu.com/#organization",
    name: "Credence Jiu Jitsu",
    // The brand is spelled WITHOUT a hyphen - that is how the academy writes it and how people
    // search for it. "Credence Jiu-Jitsu" stays below as a variant so it still matches this entity.
    alternateName: ["Credence Jiujitsu", "Credence Jiu-Jitsu", "Credence BJJ", "Credence Jiu Jitsu Academy", "Credence Jiu-Jitsu Academy"],
    description:
      "A disciplined yet welcoming Brazilian Jiu-Jitsu academy in Kelapa Gading, Jakarta Utara. Train with purpose, build confidence, and grow with the team.",
    url: "https://www.credencejiujitsu.com",
    sport: "Brazilian Jiu-Jitsu",
  };

  if (location?.address) {
    // Only emit the keys that actually hold a value - an empty postalCode is a malformed
    // PostalAddress, not a neutral one.
    const address: Record<string, string> = {
      "@type": "PostalAddress",
      streetAddress: location.address,
      addressCountry: "ID",
    };
    if (location.city) address.addressLocality = location.city;
    if (location.postal_code) address.postalCode = location.postal_code;
    jsonLd.address = address;
  }

  const phone = location?.phone || settings?.contact_phone;
  if (phone) jsonLd.telephone = phone;

  const mapUrl = (location as { google_maps_url?: string; map_url?: string } | undefined)?.google_maps_url
    || (location as { map_url?: string } | undefined)?.map_url;
  if (mapUrl) jsonLd.hasMap = mapUrl;

  if (openingHoursSpec.length > 0) {
    jsonLd.openingHoursSpecification = openingHoursSpec;
  }

  // sameAs is deliberately NOT built from site_settings.{instagram,facebook,youtube}_url: those
  // still hold seeded placeholders, and a sameAs to a profile that does not exist weakens the
  // entity. The verified profiles live in index.html's static graph (merged via the shared @id).

  return (
    <Helmet>
      <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
    </Helmet>
  );
}
