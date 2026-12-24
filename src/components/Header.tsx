import { useState, useEffect, useLayoutEffect, useRef } from "react";
import { TrialWhatsAppLine } from "@/components/shared/TrialWhatsAppLine";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, Instagram, Youtube, Facebook, ArrowRight, ArrowUpRight, PartyPopper } from "lucide-react";
import { cn } from "@/lib/utils";
import { getClassPath } from "@/lib/classPath";
import { useClasses, useHomepageSection } from "@/hooks/useContent";
import LoginButton from "@/components/LoginButton";
import { MobileAngleButton, MobileLoginPrompt } from "@/components/mobile/mobileUi";
import { PublicInstallRow } from "@/components/shared/InstallApp";
import { HEADER_SECTION_FALLBACKS, isClassesMenuItem, isRemovedNavItem } from "@/lib/homepageSectionFallbacks";
import { useAuthContext } from "@/contexts/AuthContext";
import { scrollToSection } from "@/lib/scrollToSection";
import { parseYmd } from "@/lib/format";
import { useViewSpecialClass } from "@/hooks/useViewSpecialClass";
import logo120Avif from "@/assets/IMG_3120-120.avif";
import logo200Avif from "@/assets/IMG_3120-200.avif";
import logo320Avif from "@/assets/IMG_3120-320.avif";
import logo120Webp from "@/assets/IMG_3120-120.webp";
import logo200Webp from "@/assets/IMG_3120-200.webp";
import logo320Webp from "@/assets/IMG_3120-320.webp";
import { logoBoxSize, logoImage, showOriginalImage } from "@/lib/imageDelivery";

type NavItem = {
  label: string;
  href?: string;
  children?: NavItem[];
  /** The Classes menu - it also lists an upcoming special class. */
  isClassesMenu?: boolean;
};

// How long the picker takes to grow out of the bar (and shrink back into it).
const MENU_MORPH_MS = 420;

// One row of the picker: a big display label with its icon on the right. Its height
// (and the label size with it) comes from `--menu-row-h`, which the picker sets so every
// top-level row fits the screen without scrolling - only an
// opened dropdown may make the list scroll.
const MENU_ROW_CLS =
  "flex min-h-[var(--menu-row-h,52px)] w-full items-center justify-between gap-3 text-left font-display text-[length:clamp(20px,calc(var(--menu-row-h,52px)*0.5),26px)] font-black uppercase leading-[1.1] tracking-[0.02em] transition-[color,transform] duration-200 active:scale-[0.97] active:text-accent";

// The rows never get shorter than a comfortable tap target or taller than the design.
const MENU_ROW_MIN = 40;
const MENU_ROW_MAX = 56;

// The picker's rows rise in one after another once the surface has grown.
function riseIn(shown: boolean, delay: number, offset: number): React.CSSProperties {
  const d = shown ? delay : 0;
  return {
    opacity: shown ? 1 : 0,
    transform: shown ? "translateY(0)" : `translateY(${offset}px)`,
    transition: `opacity .35s ease ${d}s, transform .45s cubic-bezier(.32,.72,0,1) ${d}s`,
  };
}

function instagramHandle(url: string) {
  const handle = url.match(/instagram\.com\/([^/?#]+)/i)?.[1];
  return handle ? `@${handle}` : "Instagram";
}

export default function Header({ previewMode = false }: { previewMode?: boolean } = {}) {
  // Read the real scroll position on mount, so an already-scrolled page does not render the
  // full bar first and then glide the logo into the pill.
  const [isScrolled, setIsScrolled] = useState(() => typeof window !== "undefined" && window.scrollY > 24);
  // The picker is mounted while open *and* while it shrinks back; `menuExpanded` is the
  // visual state the morph animates towards.
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [menuExpanded, setMenuExpanded] = useState(false);
  // The bar's shape at the moment the picker opened - the morph grows from it and
  // shrinks back into it, so opening from the pill and from the full bar both line up.
  const [menuOrigin, setMenuOrigin] = useState<{ clip: string; barBottom: number } | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<number>();
  const navigate = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === "/";
  // Tracked in JS (not a `lg:` class) because the fit measurement below needs it.
  const [isDesktopNav, setIsDesktopNav] = useState(
    () => typeof window === "undefined" || window.matchMedia("(min-width: 1024px)").matches,
  );
  // Inner pages keep their plain dark bar only on the full desktop bar; below `lg` every guest page
  // shares the homepage's scrolled pill (mobile guest design).
  const useInnerPageScrolledBackground = !previewMode && !isHome && isScrolled && isDesktopNav;
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const logoRef = useRef<HTMLAnchorElement>(null);
  const loginRef = useRef<HTMLDivElement>(null);
  // Last known natural widths. They survive the nav being unmounted, so the bar can
  // decide to bring it back without needing to render it first.
  const navWidthRef = useRef(0);
  const logoWidthRef = useRef(0);
  const loginWidthRef = useRef(0);
  const [navFits, setNavFits] = useState(true);
  const [logoShift, setLogoShift] = useState(0);
  const [loginShift, setLoginShift] = useState(0);
  // The full bar needs the breakpoint AND the measured room for it; below either one
  // the same picker the phone uses takes over, rather than the bar collapsing on itself.
  const showDesktopNav = isDesktopNav && navFits;
  // previewMode (CMS header preview) locks the navbar to its top-of-page shape.
  //
  // Deliberately NOT keyed on `showDesktopNav`/`navFits`: the morph animates the padding, so a
  // mid-morph measurement fed back into the morph's own condition loops ("Maximum update depth
  // exceeded"). `isDesktopNav` is the breakpoint alone (a media query), never the measurement.
  const useScrolledStyle = !previewMode && isScrolled && (isHome || !isDesktopNav);
  // Mobile pill: Instagram on the left, the logo centred, the menu button on the right.
  const isMobileBar = !isDesktopNav;
  // Opening the picker on a phone turns the pill back into the full bar: the logo slides
  // from the centre to the left and grows, as in the mobile design. Closing reverses it.
  const pillShape = useScrolledStyle && !(isMobileBar && menuExpanded);
  const useMobilePill = pillShape && isMobileBar;
  // Shared easing for the mobile bar's logo / Instagram morph.
  const MORPH = "cubic-bezier(.32,.72,0,1)";
  // The pill's logo grows to 1.15x on hover and while pressed. The link's own transform
  // already carries the nudge (desktop) or the centring (phone), so the scale is a CSS
  // variable those transforms multiply in, set only while the bar is a pill.
  const PILL_LOGO_SCALE_CLS = "[--logo-scale:1] hover:[--logo-scale:1.15] active:[--logo-scale:1.15]";
  const { user } = useAuthContext();
  const { data, isLoading, isFetching } = useHomepageSection("header");
  const { data: classes, isError: classesError } = useClasses();

  const rawNavItems = (Array.isArray(data?.nav_links) ? data.nav_links : []) as NavItem[];
  // There is no /faq page: strip any FAQ entry left in the CMS nav (top-level or dropdown child).
  // cmsIndex keeps each item's index in nav_links so inline preview edits map to the right entry.
  const navItems = rawNavItems
    .map((item, cmsIndex) => ({ ...item, cmsIndex }))
    .filter((item) => !isRemovedNavItem(item))
    .map((item) => {
      const deFaqed = item.children
        ? { ...item, children: item.children.filter((child) => !isRemovedNavItem(child)) }
        : item;

      // The Header tab uses the same rule to say these sub-links come from Class List.
      if (!isClassesMenuItem(deFaqed)) return deFaqed;
      if (!classes || classesError) return { ...deFaqed, isClassesMenu: true };

      return {
        ...deFaqed,
        isClassesMenu: true,
        children: [
          ...classes.map((classItem) => ({
            label: classItem.name,
            href: getClassPath(classItem.slug || classItem.id),
          })),
        ],
      };
    });
  // A special class is listed under Classes only while one is coming up. It opens the homepage
  // Special Classes section the same way the announcement bar's View class does.
  const { go: viewSpecialClass, sessions: specialSessions } = useViewSpecialClass({ withSessions: true });
  const nextSpecial = specialSessions[0] ?? null;
  const nextSpecialLabel = nextSpecial
    ? parseYmd(nextSpecial.sessionDate.slice(0, 10)).toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })
      + (specialSessions.length > 1 ? ` +${specialSessions.length - 1}` : "")
    : "";
  const socials = data?.social_links || {};
  const joinText = String(data?.join_text || "").trim() || HEADER_SECTION_FALLBACKS.join_text;
  const instagramCardText = String(data?.instagram_card_text || "").trim() || HEADER_SECTION_FALLBACKS.instagram_card_text;
  const showLoginButton = !isLoading && data?.show_login_button !== false;
  const logoUrl = String(data?.logo_url || "").trim();
  const logoWidth = Number(data?.logo_width) || 0;
  const logoHeight = Number(data?.logo_height) || 0;
  const rawOffsetX = data?.logo_offset_x;
  const hasOffsetX = rawOffsetX !== undefined && rawOffsetX !== null && rawOffsetX !== "" && !Number.isNaN(Number(rawOffsetX));
  const rawLoginOffsetX = data?.login_button_offset_x;
  const hasLoginOffsetX = rawLoginOffsetX !== undefined && rawLoginOffsetX !== null && rawLoginOffsetX !== "" && !Number.isNaN(Number(rawLoginOffsetX));
  // Both nudges are hand-tuned pixel offsets, applied as transforms (a margin would grow the
  // logo's own box) and clamped to the room the centred nav leaves, so they never push the logo
  // into CLASSES or LOGIN into MERCH.
  const cmsLogoOffset = hasOffsetX ? Number(rawOffsetX) : 0;
  const cmsLoginOffset = hasLoginOffsetX ? Number(rawLoginOffsetX) : 0;
  const hasCustomLogoSize = logoWidth > 0 || logoHeight > 0;
  const logoStyle: React.CSSProperties = {};
  if (logoWidth > 0) logoStyle.width = `${logoWidth}px`;
  if (logoHeight > 0) logoStyle.height = `${logoHeight}px`;

  const isActive = (href?: string, children?: NavItem[]) => {
    if (!href && children) {
      return children.some((child) => child.href && location.pathname === child.href);
    }
    if (!href) return false;
    if (href === "/") return location.pathname === "/";
    if (href.startsWith("/#")) return location.pathname === "/" && location.hash === href.slice(1);
    return location.pathname.startsWith(href.replace(/\/$/, ""));
  };

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 24);
    handleScroll();
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktopNav(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // While the bar changes shape (full bar ⇄ pill, up to 450ms) a measurement is both wrong and
  // expensive (each read forces a full-page style recalculation), so it waits for the shape to
  // settle and runs once at the end.
  const MORPH_SETTLE_MS = 480;
  const morphUntilRef = useRef(0);
  const shapeMountedRef = useRef(false);
  useLayoutEffect(() => {
    if (!shapeMountedRef.current) {
      shapeMountedRef.current = true;
      return;
    }
    morphUntilRef.current = performance.now() + MORPH_SETTLE_MS;
  }, [pillShape]);

  // The 3-column grid keeps the nav from being overlapped, but it can still be squeezed. Measure
  // the real widths (they depend on the CMS nav labels and logo) and hand over to the picker
  // before that happens. Zooming runs through the same path as a window resize.
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row) return;

    // Clear air each flank keeps between itself and the nav - the clamp and the
    // fit test share it, so "it fits" always means "it fits without touching".
    const SIDE_PAD = 24;

    const measure = () => {
      const rowWidth = row.clientWidth;
      if (!rowWidth) return;

      const nav = navRef.current;
      if (nav) navWidthRef.current = Math.max(nav.offsetWidth, nav.scrollWidth);
      // Measure the width the logo actually *paints*, not its box: the box is a fixed reservation
      // (188px in the pill, 270px for the bundled mark) that `object-contain object-left` leaves
      // mostly empty on the right.
      const logo = logoRef.current?.querySelector("img");
      if (logo?.offsetWidth) {
        const { naturalWidth, naturalHeight, offsetWidth, offsetHeight } = logo;
        logoWidthRef.current =
          naturalWidth && naturalHeight
            ? Math.min(offsetWidth, (offsetHeight * naturalWidth) / naturalHeight)
            : offsetWidth;
      }
      if (loginRef.current?.offsetWidth) loginWidthRef.current = loginRef.current.offsetWidth;

      const navWidth = navWidthRef.current;
      // Never measured (first paint below `lg`): leave the current decision alone.
      if (!navWidth) return;

      // Both flanking tracks are `1fr`, so each side gets exactly half of what the nav
      // leaves over - the bar fits when the wider of the two flanks fits in that half.
      const side = (rowWidth - navWidth) / 2;
      const fits = side >= Math.max(logoWidthRef.current, loginWidthRef.current) + SIDE_PAD;
      setNavFits(fits);

      // The nudges belong to the full-bleed bar; inside the narrow centred capsule they would only
      // push both ends inward. They are measured on the bar and switched off at render time in the
      // pill (`barLogoShift`), so neither shape waits for the settle-delayed measurement.
      if (useScrolledStyle) return;
      const freeLeft = Math.max(0, side - logoWidthRef.current - SIDE_PAD);
      const freeRight = Math.max(0, side - loginWidthRef.current - SIDE_PAD);
      setLogoShift(fits ? Math.min(Math.max(cmsLogoOffset, 0), freeLeft) : 0);
      setLoginShift(fits ? Math.max(Math.min(cmsLoginOffset, 0), -freeRight) : 0);
    };

    // Mid-morph, every request collapses into one measurement after the shape has settled.
    let settleTimer = 0;
    const scheduleMeasure = () => {
      window.clearTimeout(settleTimer);
      const wait = morphUntilRef.current - performance.now();
      if (wait > 0) settleTimer = window.setTimeout(measure, wait);
      else measure();
    };

    scheduleMeasure();
    // A logo still decoding reports no natural size, so its aspect ratio can't cap the box yet.
    const logoImg = logoRef.current?.querySelector("img");
    if (logoImg && !logoImg.complete) logoImg.addEventListener("load", scheduleMeasure, { once: true });
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(row);
    if (navRef.current) observer.observe(navRef.current);
    window.addEventListener("resize", scheduleMeasure);
    // Eurostile loads late and widens every label; remeasure once it has landed.
    document.fonts?.ready.then(scheduleMeasure).catch(() => {});
    return () => {
      window.clearTimeout(settleTimer);
      observer.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      logoImg?.removeEventListener("load", scheduleMeasure);
    };
  }, [cmsLogoOffset, cmsLoginOffset, navItems.length, showLoginButton, logoUrl, useScrolledStyle, isDesktopNav, navFits]);

  // Grow the picker out of the bar: clip it to the bar's current box (pill or full bar),
  // paint that frame, then let the clip open to the whole screen.
  const openMenu = () => {
    window.clearTimeout(closeTimerRef.current);
    const bar = barRef.current;
    if (bar) {
      const rect = bar.getBoundingClientRect();
      // `rounded-full` computes to 9999px; clamp it to the real capsule radius or the
      // interpolation would stay an ellipse for most of the animation.
      const radius = Math.min(parseFloat(getComputedStyle(bar).borderTopLeftRadius) || 0, rect.height / 2);
      const top = Math.max(0, rect.top);
      const right = Math.max(0, window.innerWidth - rect.right);
      const bottom = Math.max(0, window.innerHeight - rect.bottom);
      const left = Math.max(0, rect.left);
      setMenuOrigin({
        clip: `inset(${top}px ${right}px ${bottom}px ${left}px round ${radius}px)`,
        barBottom: rect.bottom,
      });
    }
    setMenuExpanded(false);
    setMobileMenuOpen(true);
    requestAnimationFrame(() => requestAnimationFrame(() => setMenuExpanded(true)));
  };

  // Shrink back into the bar, then unmount.
  const closeMenu = () => {
    setMenuExpanded(false);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => setMobileMenuOpen(false), MENU_MORPH_MS);
  };

  // Navigation replaces the page underneath, so there is nothing to shrink back into.
  const closeMenuNow = () => {
    window.clearTimeout(closeTimerRef.current);
    setMenuExpanded(false);
    setMobileMenuOpen(false);
  };

  const toggleMenu = () => {
    if (menuExpanded) closeMenu();
    else if (mobileMenuOpen) {
      // Tapped again while it was shrinking: grow back from where it is.
      window.clearTimeout(closeTimerRef.current);
      setMenuExpanded(true);
    } else openMenu();
  };

  useEffect(() => () => window.clearTimeout(closeTimerRef.current), []);

  // Size the picker's rows to the room it actually has: the list area is a flex-1 box
  // between the bar's spacer and the pinned actions, so its height does not depend on
  // the rows. Whatever the Instagram card leaves is split across the top-level rows.
  const menuListRef = useRef<HTMLDivElement>(null);
  const menuSocialRef = useRef<HTMLAnchorElement>(null);
  const [menuRowH, setMenuRowH] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!mobileMenuOpen) return;
    const box = menuListRef.current;
    if (!box) return;
    const measure = () => {
      const social = menuSocialRef.current;
      const socialH = social ? social.offsetHeight + (parseFloat(getComputedStyle(social).marginTop) || 0) : 0;
      const rows = Math.max(navItems.length, 1);
      // Each row carries a 1px bottom border.
      const perRow = Math.floor((box.clientHeight - socialH - rows) / rows);
      setMenuRowH(Math.max(MENU_ROW_MIN, Math.min(MENU_ROW_MAX, perRow)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(box);
    return () => ro.disconnect();
  }, [mobileMenuOpen, navItems.length]);

  // Widening back to the full bar hides the overlay; drop the state too so the scroll
  // lock below is released with it.
  useEffect(() => {
    if (showDesktopNav) closeMenuNow();
  }, [showDesktopNav]);

  // Any navigation (including browser back) closes the picker.
  useEffect(() => {
    closeMenuNow();
  }, [location.pathname, location.hash]);

  // While the picker is open: lock the page behind it and flag the document so the
  // floating WhatsApp CTA (a z-[70] sibling of the header wrapper, see App.tsx) can
  // be hidden - it would otherwise punch through the blur.
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.setAttribute("data-mobile-nav", "open");
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.documentElement.removeAttribute("data-mobile-nav");
      window.removeEventListener("keydown", handleKey);
    };
  }, [mobileMenuOpen]);

  // Handle hash links for same-page navigation
  const handleNavClick = (href: string) => {
    closeMenuNow();
    if (href.startsWith("/#") && window.location.pathname === "/") {
      scrollToSection(href.substring(2));
    }
  };

  // Phone logo: 44px in the pill, 64px on the full bar, growing and shrinking with the
  // morph. The left pull only applies at full size (the bundled mark has side padding).
  const barLogoShift = useScrolledStyle ? 0 : logoShift;
  const barLoginShift = useScrolledStyle ? 0 : loginShift;

  // The height the logo is drawn at, so its file is fetched at 1×–3× that:
  // 64px on the phone bar, else the CMS height, else the default h-32 (128px).
  const logoDisplayHeight = isMobileBar ? 64 : logoHeight > 0 ? logoHeight : 128;

  const mobileLogoStyle: React.CSSProperties = {
    height: useMobilePill ? 44 : 64,
    marginLeft: useMobilePill || hasOffsetX ? 0 : -24,
    transition: `height .45s ${MORPH}, margin-left .45s ${MORPH}`,
  };

  return (
      <header
        // Read by AppLayoutRoutes: the pill's height is not the space the page reserves.
        data-shape={pillShape ? "pill" : "bar"}
        className={cn(
          "w-full border-b border-transparent bg-transparent px-0 transition-all duration-300 ease-out",
          pillShape && "px-3 pt-2 md:px-5"
        )}
      >
      <div
        ref={barRef}
        className={cn(
          "hero-nav-container relative max-w-none border border-transparent transition-[max-width,border-radius,border-color,background-color,box-shadow,backdrop-filter,padding] duration-300 ease-out",
          // Above the picker while it is mounted: the logo and the menu button stay put
          // while the picker grows out of the bar underneath them.
          mobileMenuOpen ? "z-[60]" : "z-10",
          pillShape &&
            "max-w-[1180px] rounded-full border border-white/20 bg-black/75 px-4 shadow-[0_12px_35px_rgba(0,0,0,0.42)] backdrop-blur-xl md:px-6",
          useInnerPageScrolledBackground &&
            "border-white/10 bg-black/70 shadow-[0_12px_35px_rgba(0,0,0,0.32)] backdrop-blur-xl",
          // The pill's own surface fades out as the picker takes over its shape.
          menuExpanded && "!border-transparent !bg-transparent !shadow-none !backdrop-blur-none"
        )}
        /* Inline max-width wins over `.hero-nav-container { max-width:1440px }` (the `max-w-none`
           utility loses that cascade): full-bleed normally, so the logo sits at the far left, and a
           centred 1180px capsule when scrolled. */
        style={{ maxWidth: pillShape ? "1180px" : "none" }}
      >
        {/* One grid, three tracks: the two flanking `1fr` columns are always equal, so the nav is
            centred on the bar *and* is a real layout item the logo and login button cannot slide under.
            `minmax(0,…)` lets the flanks shrink instead of pushing the bar wider than the screen. */}
        <div
          ref={rowRef}
          className={cn(
            "relative items-center transition-[height] ease-out",
            // Phones: the logo and Instagram are positioned (so they can glide), the menu
            // button sits at the right. Desktop keeps the three-track grid.
            isMobileBar
              ? "flex justify-end duration-450"
              : "grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] duration-300",
            pillShape ? "h-[60px] lg:h-[68px]" : "h-[91px]"
          )}
        >
          {isMobileBar && socials.instagram ? (
            <a
              href={socials.instagram}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Follow Credence on Instagram"
              tabIndex={useMobilePill ? undefined : -1}
              className="absolute left-0 top-1/2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-white/[0.18] text-white active:bg-accent/20"
              style={{
                opacity: useMobilePill ? 1 : 0,
                transform: `translateY(-50%) scale(${useMobilePill ? 1 : 0.6})`,
                pointerEvents: useMobilePill ? "auto" : "none",
                transition: `opacity .35s ease, transform .45s ${MORPH}`,
              }}
            >
              <Instagram className="h-[18px] w-[18px]" />
            </a>
          ) : null}
          <Link
            ref={logoRef}
            data-header-part="logo"
            to="/"
            onClick={closeMenuNow}
            className={cn(
              "z-10 flex max-w-full shrink-0 items-center transition-[width] duration-300 ease-out",
              pillShape && PILL_LOGO_SCALE_CLS,
              isMobileBar && "absolute top-1/2 !w-fit",
              useScrolledStyle
                // `w-fit`, not a fixed reservation: `object-contain` leaves the right of a
                // fixed box empty, and that empty half is an anchor sitting over the nav.
                ? "w-fit overflow-hidden"
                : hasCustomLogoSize
                  // Custom size: let the logo define its own box so the CMS width/height
                  // aren't clipped by the default fixed-width container. `w-fit` keeps that
                  // box around the image, so the link can't sit invisibly over the nav.
                  ? "w-fit overflow-hidden"
                  : "w-[150px] md:w-[270px] overflow-hidden"
            )}
            style={
              isMobileBar
                ? {
                    // Full bar: pulled into the gutter so the painted mark starts on the
                    // same 20px line as the picker's menu text (measured at 390px).
                    left: useMobilePill ? "50%" : "-17px",
                    transform: `translate(${useMobilePill ? "-50%" : "0px"}, -50%) scale(var(--logo-scale, 1))`,
                    transition: `left .45s ${MORPH}, transform .45s ${MORPH}`,
                  }
                : pillShape
                  ? { transform: "scale(var(--logo-scale, 1))", transition: "width .3s ease-out, transform .2s ease-out" }
                  : barLogoShift
                    ? { transform: `translateX(${barLogoShift}px)` }
                    : undefined
            }
          >
            {logoUrl ? (
              <img
                {...logoImage(logoUrl, logoDisplayHeight)}
                onError={(e) => showOriginalImage(e.currentTarget, logoUrl)}
                // The CMS size gives the box its shape before the file arrives.
                width={logoBoxSize(data)?.width}
                height={logoBoxSize(data)?.height}
                alt="Credence"
                className={cn(
                  "object-contain object-left",
                  isMobileBar
                    ? "w-auto max-w-none"
                    : cn(
                        hasOffsetX ? "" : useScrolledStyle ? "" : "-ml-[24px]",
                        useScrolledStyle
                          ? "h-[44px] w-auto max-w-full lg:h-[50px]"
                          : hasCustomLogoSize ? "max-w-none" : "h-16 w-full md:h-32"
                      )
                )}
                style={
                  isMobileBar
                    ? mobileLogoStyle
                    : Object.keys(logoStyle).length && !useScrolledStyle ? logoStyle : undefined
                }
                loading="eager"
                decoding="async"
                // The phone homepage's largest first paint, so fetched first.
                {...({ fetchpriority: "high" } as Record<string, string>)}
              />
            ) : isLoading || isFetching ? (
              /* Reserve the logo space while the header content loads OR revalidates -
                 avoids a flash of the bundled default logo before the CMS logo lands
                 (e.g. when a stale cache without a logo is being refreshed). */
              <span className={cn("block w-[150px] transition-[height] duration-300 ease-out md:w-[216px]", useScrolledStyle ? "h-20 md:h-24" : "h-16 md:h-32")} aria-hidden="true" />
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
                  width={270}
                  height={160}
                  className={cn(
                    "max-w-full object-contain object-left transition-[height] duration-300 ease-out",
                    isMobileBar
                      ? "w-auto max-w-none"
                      : cn(useScrolledStyle ? "" : "-ml-[24px]", useScrolledStyle ? "h-[44px] w-auto lg:h-[50px]" : "h-16 w-full md:h-32")
                  )}
                  style={isMobileBar ? mobileLogoStyle : undefined}
                  loading="eager"
                  decoding="async"
                />
              </picture>
            )}
          </Link>

          {/* Desktop Nav - the centre track, so it is centred on the bar by the grid */}
          {showDesktopNav ? (
            <nav
              ref={navRef}
              data-header-part="nav"
              className={cn(
                "z-20 flex items-center justify-center whitespace-nowrap font-barlow transition-[gap] duration-300 ease-out",
                // `xl:` keeps the normal desktop spacing; the tighter tier only buys room in the
                // narrower band.
                useScrolledStyle ? "gap-3.5 xl:gap-5" : "gap-4 xl:gap-7"
              )}
            >
              {navItems.map((item) => {
                const active = isActive(item.href, item.children);
                return (
                <div
                  key={item.label}
                  className="relative"
                >
                  {item.children ? (
                    previewMode ? (
                      // CMS preview: non-interactive (no dropdown toggle), label inline-editable.
                      <span
                        className={cn(
                          "flex items-center gap-1 text-xs font-bold tracking-[0.16em] uppercase",
                          active ? "text-accent" : "text-primary/80"
                        )}
                      >
                        <span data-cms-field={`nav_links.${item.cmsIndex}.label`}>{item.label}</span>
                        <ChevronDown className="w-4 h-4" />
                      </span>
                    ) : (
                      <button
                        onClick={() => setOpenDropdown(openDropdown === item.label ? null : item.label)}
                        className={cn(
                          "flex items-center gap-1 text-xs font-bold tracking-[0.16em] uppercase transition-colors duration-300 sage-underline",
                          active ? "text-accent" : "text-primary/80 hover:text-accent"
                        )}
                      >
                        {item.label}
                        <ChevronDown className={cn("w-4 h-4 transition-transform", openDropdown === item.label && "rotate-180")} />
                      </button>
                    )
                  ) : (
                    previewMode ? (
                      // CMS preview: non-navigating, label inline-editable.
                      <span
                        data-cms-field={`nav_links.${item.cmsIndex}.label`}
                        className={cn(
                          "text-xs font-bold tracking-[0.16em] uppercase",
                          active ? "text-accent border-b-2 border-accent pb-1" : "text-primary/80"
                        )}
                      >
                        {item.label}
                      </span>
                    ) : (
                      <Link
                        to={item.href!}
                        onClick={() => handleNavClick(item.href!)}
                        className={cn(
                          "text-xs font-bold tracking-[0.16em] uppercase transition-colors duration-300",
                          active
                            ? "text-accent border-b-2 border-accent pb-1"
                            : "text-primary/80 hover:text-accent sage-underline"
                        )}
                      >
                        {item.label}
                      </Link>
                    )
                  )}
                  {item.children && openDropdown === item.label && (
                    <div className="absolute top-full left-0 pt-2 animate-fade-in">
                      {/* Same language as the mobile picker's sub-list: a left rail per row,
                          accent rail + text on the current page and on hover. */}
                      <div className="min-w-[220px] rounded-xl border border-border bg-card p-3 shadow-lg">
                        {item.children.map((child) => (
                          <Link
                            key={child.label}
                            to={child.href}
                            className={cn(
                              "flex min-h-[40px] items-center border-l-2 pl-4 pr-3 text-[12px] font-semibold uppercase tracking-[0.08em] transition-[color,border-color,background-color,padding] duration-200 hover:border-accent hover:bg-accent/[0.08] hover:pl-[22px] hover:text-accent",
                              location.pathname === child.href
                                ? "border-accent text-accent"
                                : "border-[#333] text-[#a6a6a6]",
                            )}
                            onClick={() => setOpenDropdown(null)}
                          >
                            {child.label}
                          </Link>
                        ))}
                        {item.isClassesMenu && nextSpecial && (
                          <>
                            <div className="my-2 border-t border-border" aria-hidden="true" />
                            <button
                              type="button"
                              onClick={() => { setOpenDropdown(null); viewSpecialClass(); }}
                              className="flex min-h-[40px] w-full items-center justify-between gap-3 border-l-2 border-orange-500 pl-4 pr-3 text-left text-[12px] font-semibold uppercase tracking-[0.08em] text-orange-400 transition-[color,background-color,padding] duration-200 hover:bg-orange-500/[0.08] hover:pl-[22px] hover:text-orange-300"
                            >
                              <span className="flex items-center gap-2">
                                <PartyPopper className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                Special Class
                              </span>
                              <span className="shrink-0 rounded-full bg-orange-500/15 px-2 py-0.5 text-[10px] tracking-[0.06em]">
                                {nextSpecialLabel}
                              </span>
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                );
              })}
              {socials.instagram ? (
                <a
                  href={socials.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Follow Credence on Instagram"
                  className="flex items-center justify-center text-primary/70 transition-colors hover:text-accent"
                >
                  <Instagram className="h-[18px] w-[18px]" />
                </a>
              ) : null}
              {socials.youtube ? (
                <a
                  href={socials.youtube}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Visit Credence on YouTube"
                  className="flex items-center justify-center text-primary/70 transition-colors hover:text-accent"
                >
                  <Youtube className="h-[18px] w-[18px]" />
                </a>
              ) : null}
              {socials.facebook ? (
                <a
                  href={socials.facebook}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Visit Credence on Facebook"
                  className="flex items-center justify-center text-primary/70 transition-colors hover:text-accent"
                >
                  <Facebook className="h-[18px] w-[18px]" />
                </a>
              ) : null}
            </nav>
          ) : isMobileBar ? null : (
            /* The centre track still needs an item, or the logo and the actions would
               slide into columns 1 and 2 while the nav is folded into the picker.
               (In the mobile pill the logo itself is the centre item.) */
            <span aria-hidden="true" />
          )}

          {/* Third track: the login button on the full bar, the picker button otherwise.
              Both sit in their own column, so neither can drift across the nav.
              Padding takes the picker's hit area to ~44px without moving the icon. */}
          <div data-header-part="actions" className="z-10 flex items-center justify-end">
            {showDesktopNav ? (
              showLoginButton ? (
                <div
                  ref={loginRef}
                  className={cn("flex items-center gap-3", useScrolledStyle ? "" : "xl:mr-4")}
                  style={barLoginShift ? { transform: `translateX(${barLoginShift}px)` } : undefined}
                >
                  <LoginButton onAfterSuccess={() => navigate("/login")} />
                </div>
              ) : null
            ) : (
              <button
                type="button"
                className={cn(
                  "-mr-2 flex h-11 w-11 items-center justify-center text-primary transition-transform duration-450",
                  // On the full phone bar the icon centres on the picker's chevron circles.
                  isMobileBar && !useMobilePill && "translate-x-2",
                )}
                aria-label={menuExpanded ? "Close menu" : "Open menu"}
                aria-expanded={menuExpanded}
                aria-controls="mobile-nav"
                onClick={toggleMenu}
              >
                {/* Three lines that fold into an X. */}
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="block">
                  {[
                    { y: 6, open: "translateY(6px) rotate(45deg)" },
                    { y: 12, open: "scaleX(0)" },
                    { y: 18, open: "translateY(-6px) rotate(-45deg)" },
                  ].map((line) => (
                    <line
                      key={line.y}
                      x1="4"
                      x2="20"
                      y1={line.y}
                      y2={line.y}
                      style={{
                        transform: menuExpanded ? line.open : "none",
                        opacity: menuExpanded && line.y === 12 ? 0 : 1,
                        transformBox: "fill-box",
                        transformOrigin: "center",
                        transition: "transform .4s cubic-bezier(.32,.72,0,1), opacity .25s ease",
                      }}
                    />
                  ))}
                </svg>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile page picker: a full-screen blurred surface (not a dropdown) that grows out of the
          bar's own shape via clip-path and shrinks back into it on close. It has no logo or close
          button of its own: the bar stays on top (z-[60]) and its menu button turns into the X. */}
      {mobileMenuOpen && (
        <div
          id="mobile-nav"
          role="dialog"
          aria-label="Site navigation"
          className="fixed inset-0 z-50 flex flex-col bg-[rgba(10,10,10,0.94)] backdrop-blur-[40px] transition-[clip-path] ease-sheet motion-reduce:transition-none"
          style={{
            clipPath: menuExpanded || !menuOrigin ? "inset(0px 0px 0px 0px round 0px)" : menuOrigin.clip,
            transitionDuration: `${MENU_MORPH_MS}ms`,
          }}
        >
          {/* Room for the bar, which sits above the picker - measured from the pill, and the
              bar grows back to full height (64 px logo) as it opens, so leave a real gap. */}
          <div className="shrink-0" style={{ height: (menuOrigin?.barBottom ?? 91) + 20 }} aria-hidden="true" />

          <div
            ref={menuListRef}
            style={menuRowH ? ({ "--menu-row-h": `${menuRowH}px` } as React.CSSProperties) : undefined}
            className={cn(
              "scrollbar-hide flex-1 overflow-y-auto overscroll-contain px-5 transition-opacity ease-out motion-reduce:transition-none",
              // In after the surface has mostly grown; out first, before it shrinks.
              menuExpanded ? "opacity-100 duration-300" : "opacity-0 duration-150",
            )}
          >
            <nav>
              <ul>
                {navItems.map((item, index) => {
                  const active = isActive(item.href, item.children);
                  const ddOpen = openDropdown === item.label;
                  return (
                    <li key={item.label} className="border-b border-[#262626]" style={riseIn(menuExpanded, 0.12 + index * 0.04, 14)}>
                      {item.children ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setOpenDropdown(ddOpen ? null : item.label)}
                            aria-expanded={ddOpen}
                            className={cn(MENU_ROW_CLS, ddOpen || active ? "text-accent" : "text-white")}
                          >
                            {item.label}
                            <span
                              className={cn(
                                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-[transform,background-color,border-color,color] duration-300 ease-sheet",
                                ddOpen ? "rotate-180 border-accent bg-accent text-background" : "border-white/[0.14] bg-transparent text-accent",
                              )}
                            >
                              <ChevronDown className="h-4 w-4" strokeWidth={2.2} />
                            </span>
                          </button>
                          <div
                            className="grid transition-[grid-template-rows] duration-400 ease-sheet"
                            style={{ gridTemplateRows: ddOpen ? "1fr" : "0fr" }}
                          >
                            <div className="overflow-hidden">
                              <ul
                                className={cn(
                                  "flex flex-col pb-3 transition-[opacity,transform] duration-300",
                                  ddOpen ? "translate-y-0 opacity-100" : "-translate-y-1.5 opacity-0",
                                )}
                              >
                                {item.children.map((child) => (
                                  <li key={child.label}>
                                    <Link
                                      to={child.href}
                                      onClick={closeMenuNow}
                                      tabIndex={ddOpen ? undefined : -1}
                                      className={cn(
                                        "flex min-h-[44px] items-center border-l-2 pl-4 text-[13px] font-semibold uppercase tracking-[0.08em] transition-[color,border-color,padding] duration-200 active:border-accent active:bg-accent/[0.08] active:pl-[22px] active:text-accent",
                                        location.pathname === child.href
                                          ? "border-accent text-accent"
                                          : "border-[#333] text-[#a6a6a6]",
                                      )}
                                    >
                                      {child.label}
                                    </Link>
                                  </li>
                                ))}
                                {item.isClassesMenu && nextSpecial && (
                                  <li className="mt-2 border-t border-[#262626] pt-2">
                                    <button
                                      type="button"
                                      onClick={() => { closeMenuNow(); viewSpecialClass(); }}
                                      tabIndex={ddOpen ? undefined : -1}
                                      className="flex min-h-[44px] w-full items-center justify-between gap-3 border-l-2 border-orange-500 pl-4 pr-1 text-left text-[13px] font-semibold uppercase tracking-[0.08em] text-orange-400 transition-[color,background-color,padding] duration-200 active:bg-orange-500/[0.08] active:pl-[22px] active:text-orange-300"
                                    >
                                      <span className="flex items-center gap-2">
                                        <PartyPopper className="h-4 w-4 shrink-0" aria-hidden="true" />
                                        Special Class
                                      </span>
                                      <span className="shrink-0 rounded-full bg-orange-500/15 px-2 py-0.5 text-[11px] tracking-[0.06em]">
                                        {nextSpecialLabel}
                                      </span>
                                    </button>
                                  </li>
                                )}
                              </ul>
                            </div>
                          </div>
                        </>
                      ) : (
                        <Link
                          to={item.href!}
                          onClick={() => handleNavClick(item.href!)}
                          className={cn(MENU_ROW_CLS, active ? "text-accent" : "text-white")}
                        >
                          {item.label}
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center text-white/35">
                            <ArrowRight className="h-4 w-4" />
                          </span>
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>

              {socials.instagram ? (
                <a
                  ref={menuSocialRef}
                  href={socials.instagram}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 flex items-center justify-between gap-3 pb-2 text-white active:text-accent"
                  style={riseIn(menuExpanded, 0.32, 12)}
                >
                  <span>
                    <span className="mb-1.5 flex items-center gap-2">
                      <Instagram className="h-3.5 w-3.5 text-accent" />
                      <span className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">{instagramCardText}</span>
                    </span>
                    <span className="block text-base font-black uppercase tracking-[0.02em]">{instagramHandle(socials.instagram)}</span>
                  </span>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/[0.14] text-accent">
                    <ArrowUpRight className="h-[15px] w-[15px]" strokeWidth={2.2} />
                  </span>
                </a>
              ) : null}
            </nav>
          </div>

          {/* Actions pinned under the list: Join for a guest (with the WhatsApp trial line), then Login,
              then the install line on a phone browser. */}
          <div
            className="flex shrink-0 flex-col gap-2.5 px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-4"
            style={riseIn(menuExpanded, 0.32, 12)}
          >
            {!user ? (
              <>
                <MobileAngleButton to="/register" onClick={closeMenuNow}>
                  {joinText}
                </MobileAngleButton>
                <TrialWhatsAppLine />
              </>
            ) : null}
            {showLoginButton ? (
              <MobileLoginPrompt onClick={closeMenuNow} prompt={!user} />
            ) : null}
            <PublicInstallRow />
          </div>
        </div>
      )}
      </header>
  );
}
