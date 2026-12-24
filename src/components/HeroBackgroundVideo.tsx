import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Which hero copy the video belongs to: the desktop hero (from `lg`) or the phone hero. */
export type HeroVideoScreen = "desktop" | "phone";

/** The background films, served from `public/hero/`. Each poster is the first frame after the fade-in. */
export const HERO_VIDEOS: Record<HeroVideoScreen, { src: string; poster: string }> = {
  desktop: { src: "/hero/hero-desktop.mp4", poster: "/hero/hero-desktop.webp" },
  phone: { src: "/hero/hero-mobile.mp4", poster: "/hero/hero-mobile.webp" },
};

/** `lg` - the same line `DesktopCopy` / `PhoneCopy` switch on. */
export const HERO_DESKTOP_QUERY = "(min-width: 1024px)";
export const HERO_REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * Admin → Homepage → Hero → **Play background video**. A missing key means on, so the video
 * plays without anyone having to switch it on first; only an explicit `false` turns it off.
 */
export function heroVideoEnabled(content: { show_background_video?: unknown } | null | undefined): boolean {
  return content?.show_background_video !== false;
}

type PlayInput = {
  screen: HeroVideoScreen;
  enabled: boolean;
  isDesktop: boolean;
  reducedMotion: boolean;
  prerendering: boolean;
};

/**
 * Whether this copy's film may load. Each copy loads only on its own screen, so a phone never
 * downloads the desktop film and a desktop never downloads the phone one - even after a resize
 * has left both copies mounted. The prerender capture never gets a video, so the static HTML
 * holds only the photo and no screen starts a download before the app decides.
 */
export function shouldPlayHeroVideo({ screen, enabled, isDesktop, reducedMotion, prerendering }: PlayInput): boolean {
  if (!enabled || reducedMotion || prerendering) return false;
  return screen === "desktop" ? isDesktop : !isDesktop;
}

function watch(query: MediaQueryList, listener: () => void): () => void {
  // Safari before 14 only knows addListener.
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }
  query.addListener(listener);
  return () => query.removeListener(listener);
}

/** Decided after mount (never in the first render), so the prerendered markup and the handover render match. */
function useHeroVideoAllowed(screen: HeroVideoScreen, enabled: boolean): boolean {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof window.matchMedia !== "function") {
      setAllowed(false);
      return;
    }
    const desktop = window.matchMedia(HERO_DESKTOP_QUERY);
    const reduced = window.matchMedia(HERO_REDUCED_MOTION_QUERY);
    const update = () =>
      setAllowed(
        shouldPlayHeroVideo({
          screen,
          enabled,
          isDesktop: desktop.matches,
          reducedMotion: reduced.matches,
          prerendering: window.location.hash === "#prerender",
        }),
      );
    update();
    const stopDesktop = watch(desktop, update);
    const stopReduced = watch(reduced, update);
    return () => {
      stopDesktop();
      stopReduced();
    };
  }, [screen, enabled]);

  return allowed;
}

type HeroBackgroundVideoProps = {
  screen: HeroVideoScreen;
  /** The CMS switch (`heroVideoEnabled`). */
  enabled: boolean;
  className?: string;
  /**
   * Optional layer drawn right above the film (e.g. a gradient that keeps the headline readable).
   * It fades in and out with the film, so it is only there while the video is visible: with the
   * switch off, reduced motion, before playback or after an error the hero is the photo alone.
   */
  scrimClassName?: string;
};

/**
 * The looping, silent hero film. It stays transparent over the hero photo until it is actually
 * playing, so the photo shows while it loads, when autoplay is refused (iOS Low Power Mode),
 * with reduced motion, and if the file fails. Absolutely positioned, so it never moves the layout.
 */
export default function HeroBackgroundVideo({ screen, enabled, className, scrimClassName }: HeroBackgroundVideoProps) {
  const allowed = useHeroVideoAllowed(screen, enabled);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  // React sets the `muted` property but not the attribute; some mobile browsers only autoplay
  // a video they see as muted from the start.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.defaultMuted = true;
    video.muted = true;
  }, [allowed]);

  if (!allowed || failed) return null;
  const film = HERO_VIDEOS[screen];

  return (
    <>
    <video
      ref={videoRef}
      src={film.src}
      poster={film.poster}
      autoPlay
      muted
      loop
      playsInline
      preload="metadata"
      aria-hidden="true"
      tabIndex={-1}
      data-hero-video={screen}
      onPlaying={() => setPlaying(true)}
      onError={() => setFailed(true)}
      className={cn(
        "pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-700",
        playing ? "opacity-100" : "opacity-0",
        className,
      )}
    />
    {scrimClassName && (
      <div
        aria-hidden="true"
        data-hero-video-scrim={screen}
        className={cn(
          "pointer-events-none absolute inset-0 transition-opacity duration-700",
          playing ? "opacity-100" : "opacity-0",
          scrimClassName,
        )}
      />
    )}
    </>
  );
}
