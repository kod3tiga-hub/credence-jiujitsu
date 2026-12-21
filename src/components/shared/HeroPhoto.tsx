import { useIsCmsPreview } from "@/contexts/CmsPreviewContext";
import { BLANK_PIXEL, IMAGE_WIDTHS, responsiveImage, showOriginalImage } from "@/lib/imageDelivery";

/**
 * A page hero's full-width background photo: sized to the screen through the
 * image CDN and fetched first, since it is the largest paint on most desktop pages.
 *
 * `desktopOnly` is for a hero inside `MobileSwitch`'s desktop branch (`hidden lg:contents`):
 * a hidden `<img>` that is not lazy still downloads, so below `lg` a blank pixel stands in
 * and a phone never fetches the photo it does not show. The CMS preview always shows it.
 */
export default function HeroPhoto({
  url,
  className,
  desktopOnly = false,
  alt = "",
}: {
  /** The stored photo (Supabase URL, untransformed). */
  url: string;
  className?: string;
  desktopOnly?: boolean;
  /** Only when the photo says something the page does not; otherwise it stays decorative. */
  alt?: string;
}) {
  const isCmsPreview = useIsCmsPreview();
  if (!url) return null;

  const image = (
    <img
      {...responsiveImage(url, { widths: IMAGE_WIDTHS.full, sizes: "100vw", quality: 80 })}
      onError={(e) => showOriginalImage(e.currentTarget, url)}
      alt={alt}
      aria-hidden={alt ? undefined : "true"}
      loading="eager"
      decoding="async"
      {...({ fetchpriority: "high" } as Record<string, string>)}
      className={className}
    />
  );

  if (!desktopOnly || isCmsPreview) return image;
  return (
    <picture>
      <source media="(max-width: 1023px)" srcSet={BLANK_PIXEL} />
      {image}
    </picture>
  );
}
