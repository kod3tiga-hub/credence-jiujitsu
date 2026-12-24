import { CtaScrollZoomImage } from "@/components/shared/CtaScrollZoomImage";
import CtaAngleButton from "@/components/shared/CtaAngleButton";
import type { PageCtaContent } from "@/lib/pageCtaDefaults";
import { KICKER_CLS, PUBLIC_TYPE } from "@/lib/typeStyles";

/**
 * The closing call-to-action band of every public interior page: a `─ kicker ─` rule, a
 * `font-display` uppercase heading, the subtitle, and one `CtaAngleButton`. With an image it is a
 * tall photo band; without one it is a plain dark band (what `/gallery` wants, being all photos).
 * It carries `theme-dark`, so it stays dark on the white-canvas pages too. The copy is the page's
 * CMS `cta` section; the kicker is fixed per page.
 */


type Props = {
  cta: Pick<PageCtaContent, "heading" | "subtitle" | "button_1_text" | "button_1_url">;
  kicker: string;
  /** Background photo; empty = the imageless band. */
  image?: string;
  /** Where the button goes when the CMS URL is empty. */
  fallbackUrl?: string;
  /** The button acts instead of linking (Work With Us: scroll to Contact). */
  onButtonClick?: () => void;
};

export default function PageCtaBand({ cta, kicker, image, fallbackUrl, onButtonClick }: Props) {
  const hasImage = Boolean(image);

  return (
    <section
      data-cms-section="cta"
      className={
        hasImage
          ? "theme-dark relative flex min-h-[460px] items-center overflow-hidden bg-background text-white md:min-h-[560px]"
          : "theme-dark relative overflow-hidden border-t border-border/50 bg-background py-20 text-white md:py-28"
      }
    >
      {hasImage ? (
        <>
          <CtaScrollZoomImage image={image} className="bw-technical" overlayClassName={null} />
          {/* Dark gradient + centre vignette so the copy stays readable over any photo */}
          <div className="absolute inset-0 bg-gradient-to-t from-background via-background/80 to-background/45" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 72% 62% at 50% 50%, hsl(var(--background) / 0.85) 0%, transparent 78%)",
            }}
          />
        </>
      ) : null}

      <div className="container-custom relative z-10 w-full text-center">
        <div className="mb-5 flex items-center justify-center gap-3">
          <span className="h-px w-8 bg-accent" />
          <span className={`${KICKER_CLS} text-white/80`}>{kicker}</span>
          <span className="h-px w-8 bg-accent" />
        </div>
        <h2
          data-cms-section="cta"
          data-cms-field="heading"
          className={`mx-auto max-w-4xl font-display text-4xl font-black uppercase leading-[0.95] tracking-tight text-white md:text-6xl ${PUBLIC_TYPE.ctaTitle}`}
        >
          {cta.heading}
        </h2>
        <p
          data-cms-section="cta"
          data-cms-field="subtitle"
          className={`mx-auto mt-5 max-w-2xl text-base leading-relaxed text-white/80 md:text-lg ${PUBLIC_TYPE.pageSubtitle}`}
        >
          {cta.subtitle}
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-4">
          <CtaAngleButton
            variant="primary"
            text={cta.button_1_text}
            url={cta.button_1_url}
            fallbackUrl={fallbackUrl}
            onClick={onButtonClick}
            cmsSection="cta"
            cmsField="button_1_text"
          />
        </div>
      </div>
    </section>
  );
}
