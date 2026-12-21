import { ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { responsiveImage, showOriginalImage } from "@/lib/imageDelivery";
import { googleReviewAlt } from "@/lib/testimonials";
import GoogleLogo from "@/components/shared/GoogleLogo";

interface GoogleReviewShotProps {
  screenshotUrl: string;
  authorName: string | null | undefined;
  /** The review's words - the screenshot's text alternative. */
  content: string | null | undefined;
  /** That exact review on Google; when set, the screenshot and its badge open it. */
  reviewUrl?: string | null;
  /** The screenshot's stored pixel size (`screenshot_width`/`_height`): keeps its space before it loads. */
  width?: number | null;
  height?: number | null;
  /** The page's largest first paint (the first review on the phone /testimonials): fetched first. */
  priority?: boolean;
  className?: string;
}

/**
 * A Google review as Google displays it: the owner's cropped screenshot, unchanged
 * (never retyped), in a white rounded frame with a "Google
 * review" badge on its corner. Shared by `/testimonials` and the homepage, desktop and phone.
 */
export default function GoogleReviewShot({ screenshotUrl, authorName, content, reviewUrl, width, height, priority = false, className }: GoogleReviewShotProps) {
  const image = (
    <img
      // Shown up to ~620px wide (desktop), full width on a phone.
      {...responsiveImage(screenshotUrl, { widths: [480, 640, 828, 1100], sizes: "(min-width: 1024px) 620px, 90vw", quality: 90 })}
      onError={(e) => showOriginalImage(e.currentTarget, screenshotUrl)}
      width={width && height ? width : undefined}
      height={width && height ? height : undefined}
      alt={googleReviewAlt(authorName, content)}
      loading={priority ? "eager" : "lazy"}
      {...(priority ? ({ fetchpriority: "high" } as Record<string, string>) : {})}
      decoding="async"
      className="block h-auto w-full"
    />
  );

  const badgeContent = (
    <>
      <GoogleLogo className="h-3.5 w-3.5" />
      <span>Google review</span>
      {reviewUrl ? <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" /> : null}
    </>
  );
  const badgeCls =
    "absolute -top-3 -right-3 z-10 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-card px-3 py-1 text-[11px] font-semibold tracking-wide text-foreground shadow-lg shadow-black/40";

  return (
    <figure className={cn("relative", className)}>
      {/* White behind the picture: the screenshots are taken in Google's light mode. */}
      <div className="overflow-hidden rounded-xl bg-white ring-1 ring-white/10 shadow-2xl shadow-black/60">
        {reviewUrl ? (
          // Out of the tab order: the badge is the same link for the keyboard.
          <a href={reviewUrl} target="_blank" rel="noopener noreferrer" tabIndex={-1}>
            {image}
          </a>
        ) : (
          image
        )}
      </div>
      {reviewUrl ? (
        <a href={reviewUrl} target="_blank" rel="noopener noreferrer" className={cn(badgeCls, "hover:border-accent/60")}>
          {badgeContent}
        </a>
      ) : (
        <span className={badgeCls}>{badgeContent}</span>
      )}
    </figure>
  );
}
