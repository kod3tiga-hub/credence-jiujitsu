import { lazyWithRetry } from "@/lib/lazyWithRetry";
import { Component, ErrorInfo, ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { AppToaster } from "@/components/shared/AppToaster";
import { AppErrorFallback } from "@/components/shared/AppErrorFallback";
import { isChunkLoadError, reloadForChunkError } from "@/lib/appError";
import { trackCrash } from "@/lib/errorTracking";
import { TooltipProvider } from "@/components/ui/tooltip";
import { type Query } from "@tanstack/react-query";
import { createAppQueryClient } from "@/lib/appQueryClient";
import { endStaticHandover, exposePrerenderCapture, seedPrerenderedQueries } from "@/lib/prerenderBoot";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createSyncStoragePersister } from "@tanstack/query-sync-storage-persister";
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation, useNavigate, useNavigationType, useParams } from "react-router-dom";
import Header from "@/components/Header";
import MobileTrialBar from "@/components/mobile/MobileTrialBar";
import authHero768Webp from "@/assets/auth/auth-training-768.webp";
import authHero1280Webp from "@/assets/auth/auth-training-1280.webp";
import PublicAnnouncements, { fetchPublicAnnouncements } from "@/components/PublicAnnouncements";
import ScrollProgressIndicator from "@/components/ScrollProgressIndicator";
import { useAuthContext } from "@/contexts/AuthContext";
import { useAdminWhatsApp, fetchAdminWhatsApp } from "@/hooks/useMembership";
import { useSiteOptions } from "@/hooks/useSiteOptions";
import { isMaintenanceExemptPath } from "@/lib/siteOptions";
import { fetchPageContentRows } from "@/hooks/useContent";
import { getOptimizedImageUrl } from "@/lib/imageDelivery";
import whatsappLogoBlackWhite from "@/assets/WhatsApp-Black&White-Logo.wine.svg";
import { GlobalStructuredData } from "@/components/GlobalStructuredData";

// Pages
import Index from "./pages/Index";
// Auth (heavy multi-step signup: forms + zod) and NotFound are not needed on the homepage -
// lazy-load them so they leave the main entry chunk and only load on /auth, /login, /register, or 404.
const Auth = lazyWithRetry(() => import("./pages/Auth"));
// The member sign-up (/register/<step>) - its own chunk, guests only reach it from a Join button.
const Register = lazyWithRetry(() => import("./pages/Register"));
const ResetPassword = lazyWithRetry(() => import("./pages/ResetPassword"));
const NotFound = lazyWithRetry(() => import("./pages/NotFound"));
const About = lazyWithRetry(() => import("./pages/About"));
const PricingPage = lazyWithRetry(() => import("./pages/PricingPage"));
const LocationsPage = lazyWithRetry(() => import("./pages/LocationsPage"));
const GalleryPage = lazyWithRetry(() => import("./pages/GalleryPage"));
const CoreValues = lazyWithRetry(() => import("./pages/CoreValues"));
const WorkWithUsPage = lazyWithRetry(() => import("./pages/WorkWithUsPage"));
const NewsPage = lazyWithRetry(() => import("./pages/NewsPage"));
const NewsDetailPage = lazyWithRetry(() => import("./pages/NewsDetailPage"));
const MemberPolicy = lazyWithRetry(() => import("./pages/MemberPolicy"));
const TestimonialsPage = lazyWithRetry(() => import("./pages/TestimonialsPage"));
const CoachesPage = lazyWithRetry(() => import("./pages/CoachesPage"));
const CoachDetail = lazyWithRetry(() => import("./pages/CoachDetail"));
const ClassDetail = lazyWithRetry(() => import("./pages/ClassDetail"));
const TermsOfService = lazyWithRetry(() => import("./pages/TermsOfService"));
const PrivacyPolicy = lazyWithRetry(() => import("./pages/PrivacyPolicy"));
const RefundPolicy = lazyWithRetry(() => import("./pages/RefundPolicy"));
const CookiePolicy = lazyWithRetry(() => import("./pages/CookiePolicy"));
const CommunityGuidelines = lazyWithRetry(() => import("./pages/CommunityGuidelines"));
const BookingSuccess = lazyWithRetry(() => import("./pages/BookingSuccess"));
const Maintenance = lazyWithRetry(() => import("./pages/Maintenance"));
const Merch = lazyWithRetry(() => import("./pages/Merch"));
const SchedulePage = lazyWithRetry(() => import("./pages/SchedulePage"));

// Protected Route & Dashboard Layout
import ProtectedRoute from "./components/ProtectedRoute";
import { SessionGuard } from "@/components/SessionGuard";
import { PushSync } from "@/components/shared/PushSync";
import { PrivateCacheGuard } from "@/components/shared/PrivateCacheGuard";
import { PERSISTED_CACHE_STORAGE_KEY, isPersistedPublicQuery } from "@/lib/persistedQueries";
import { ConfirmDialogProvider } from "@/components/shared/ConfirmDialogProvider";
import { OpeningLoader } from "@/components/shared/OpeningLoader";
const DashboardLayout = lazyWithRetry(() => import("./components/layouts/DashboardLayout"));

// User Portal Pages
const Dashboard = lazyWithRetry(() => import("./pages/user/Dashboard"));
const MySchedule = lazyWithRetry(() => import("./pages/user/MySchedule"));
const BookClass = lazyWithRetry(() => import("./pages/user/BookClass"));
const Membership = lazyWithRetry(() => import("./pages/user/Membership"));
const Profile = lazyWithRetry(() => import("./pages/user/Profile"));
const Notifications = lazyWithRetry(() => import("./pages/user/Notifications"));
const Friends = lazyWithRetry(() => import("./pages/user/Friends"));
const PublicProfile = lazyWithRetry(() => import("./pages/user/PublicProfile"));
const MerchStore = lazyWithRetry(() => import("./pages/user/MerchStore"));
const ShopProduct = lazyWithRetry(() => import("./pages/user/ShopProduct"));
const ShopCart = lazyWithRetry(() => import("./pages/user/ShopCart"));
const Orders = lazyWithRetry(() => import("./pages/user/Orders"));
const ShopOrder = lazyWithRetry(() => import("./pages/user/ShopOrder"));
const Family = lazyWithRetry(() => import("./pages/user/Family"));
const Progress = lazyWithRetry(() => import("./pages/user/Progress"));
const MembershipPlans = lazyWithRetry(() => import("./pages/user/Membership").then((m) => ({ default: m.MembershipPlans })));
const MembershipPlanDetail = lazyWithRetry(() => import("./pages/user/Membership").then((m) => ({ default: m.MembershipPlanDetail })));
const MembershipUpload = lazyWithRetry(() => import("./pages/user/Membership").then((m) => ({ default: m.MembershipUpload })));
const MembershipPayments = lazyWithRetry(() => import("./pages/user/Membership").then((m) => ({ default: m.MembershipPayments })));
const MembershipHowTo = lazyWithRetry(() => import("./pages/user/Membership").then((m) => ({ default: m.MembershipHowTo })));
const MembershipInvoices = lazyWithRetry(() => import("./pages/user/Membership").then((m) => ({ default: m.MembershipInvoices })));
const MembershipInvoiceDetail = lazyWithRetry(() => import("./pages/user/Membership").then((m) => ({ default: m.MembershipInvoiceDetail })));
const CompleteProfile = lazyWithRetry(() => import("./pages/user/CompleteProfile"));
const BookingDetail = lazyWithRetry(() => import("./pages/user/BookingDetail"));
const BookingInfo = lazyWithRetry(() => import("./pages/user/BookingInfo"));
const TrainingHistory = lazyWithRetry(() => import("./pages/user/TrainingHistory"));
const Achievements = lazyWithRetry(() => import("./pages/user/Achievements"));
const PortalNews = lazyWithRetry(() => import("./pages/user/News"));
const PortalNewsItem = lazyWithRetry(() => import("./pages/user/News").then((m) => ({ default: m.PortalNewsItem })));
const PortalCompetitionPage = lazyWithRetry(() => import("./pages/user/News").then((m) => ({ default: m.PortalCompetitionPage })));
const CoachPortal = lazyWithRetry(() => import("./pages/user/Coach"));
const CoachProfile = lazyWithRetry(() => import("./pages/user/CoachProfile"));
const CoachSchedule = lazyWithRetry(() => import("./pages/user/CoachSchedule"));
const CoachHistory = lazyWithRetry(() => import("./pages/user/CoachHistory"));
const CoachClass = lazyWithRetry(() => import("./pages/user/CoachClass"));
const CoachAttendancePage = lazyWithRetry(() => import("./pages/admin/reports/CoachAttendancePage"));
const MemberAttendancePage = lazyWithRetry(() => import("./pages/admin/reports/MemberAttendancePage"));

// Admin Pages
const AdminLayout = lazyWithRetry(() => import("./components/layouts/AdminLayout"));
const AdminDashboard = lazyWithRetry(() => import("./pages/admin/AdminDashboard"));
const PagesManager = lazyWithRetry(() => import("./pages/admin/content/PagesManager"));
const TestimonialsManager = lazyWithRetry(() => import("./pages/admin/content/TestimonialsManager"));
const GalleryManager = lazyWithRetry(() => import("./pages/admin/content/GalleryManager"));
const FAQsManager = lazyWithRetry(() => import("./pages/admin/content/FAQsManager"));
const PartnershipInquiries = lazyWithRetry(() => import("./pages/admin/content/PartnershipInquiries"));
const HomepageEditor = lazyWithRetry(() => import("./pages/admin/content/HomepageEditor"));
const MembersList = lazyWithRetry(() => import("./pages/admin/members/MembersList"));
const ClassesList = lazyWithRetry(() => import("./pages/admin/classes/ClassesList"));
const ScheduleManager = lazyWithRetry(() => import("./pages/admin/classes/ScheduleManager"));
const LocationsManager = lazyWithRetry(() => import("./pages/admin/classes/LocationsManager"));
const CoachesManager = lazyWithRetry(() => import("./pages/admin/coaches/CoachesManager"));
const CoachDetailAdmin = lazyWithRetry(() => import("./pages/admin/coaches/CoachDetail"));
const BookingsList = lazyWithRetry(() => import("./pages/admin/bookings/BookingsList"));
const MemberDetail = lazyWithRetry(() => import("./pages/admin/members/MemberDetail"));
const NotificationSender = lazyWithRetry(() => import("./pages/admin/members/NotificationSender"));
const MembershipsManager = lazyWithRetry(() => import("./pages/admin/memberships/MembershipsManager"));
const PaymentsManager = lazyWithRetry(() => import("./pages/admin/memberships/PaymentsManager"));
const NewsEventsManager = lazyWithRetry(() => import("./pages/admin/news/NewsEventsManager"));

/** The Bookings page moved from /admin/bookings/list - keep old deep links (date, schedule_id, view) working. */
/** Invoices and Payment History became one Payments page - old invoice links keep their query. */
function LegacyInvoicesRedirect() {
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  if (!params.has("tab")) params.set("tab", "invoices");
  return <Navigate to={`/admin/memberships/payments?${params.toString()}`} replace />;
}

function LegacyBookingsListRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/admin/bookings${search}`} replace />;
}

/** Old COACH TRAINING links land on Coach Detail (a coach does not book from the portal). */
function LegacyCoachTrainingRedirect() {
  const { id } = useParams();
  return <Navigate to={`/admin/coaches/${id}`} replace />;
}
const SiteSettings = lazyWithRetry(() => import("./pages/admin/settings/SiteSettings"));
const EmailTemplates = lazyWithRetry(() => import("./pages/admin/settings/EmailTemplates"));
const BackupRestore = lazyWithRetry(() => import("./pages/admin/settings/BackupRestore"));
const SystemLogs = lazyWithRetry(() => import("./pages/admin/settings/SystemLogs"));
const ChangePassword = lazyWithRetry(() => import("./pages/admin/settings/ChangePassword"));
const SettingsHub = lazyWithRetry(() => import("./pages/admin/settings/SettingsHub"));
const UserManual = lazyWithRetry(() => import("./pages/admin/help/UserManual"));
const AdminReports = lazyWithRetry(() => import("./pages/admin/reports/AdminReports"));
const ClassSessionsPage = lazyWithRetry(() => import("./pages/admin/reports/ClassSessionsPage"));
const CoachPerformancePage = lazyWithRetry(() => import("./pages/admin/reports/CoachPerformancePage"));
const PaymentLedgerReportPage = lazyWithRetry(() => import("./pages/admin/reports/PaymentLedgerReportPage"));
const RecentNewMembersReportPage = lazyWithRetry(() => import("./pages/admin/reports/RecentNewMembersReportPage"));
const ExpiringSoonReportPage = lazyWithRetry(() => import("./pages/admin/reports/ExpiringSoonReportPage"));
const RecentlyInactiveReportPage = lazyWithRetry(() => import("./pages/admin/reports/RecentlyInactiveReportPage"));
const RegistrationsTracker = lazyWithRetry(() => import("./pages/admin/registrations/RegistrationsTracker"));
const MerchProducts = lazyWithRetry(() => import("./pages/admin/MerchProducts"));
const MerchOrders = lazyWithRetry(() => import("./pages/admin/MerchOrders"));
const AdminNotificationsPage = lazyWithRetry(() => import("./pages/admin/AdminNotificationsPage"));
const AccessManagement = lazyWithRetry(() => import("./pages/admin/access/AccessManagement"));
const ManagedAdminDetail = lazyWithRetry(() => import("./pages/admin/access/ManagedAdminDetail"));

const queryClient = createAppQueryClient();

// A prerendered page carries the public content it was built from, so the first render shows the
// same page instead of loading blocks (src/lib/prerenderBoot.ts). The capture itself
// ("#prerender", see IS_PRERENDER_CAPTURE below) is where that copy is read from.
seedPrerenderedQueries(queryClient);
if (window.location.hash === "#prerender") exposePrerenderCapture(queryClient);

// Persist public, non-PII content queries to localStorage so repeat visitors see last-known
// content instantly while it revalidates in the background. The whitelist (src/lib/persistedQueries.ts)
// NEVER includes auth / profile / role / user / admin data - only public content query roots.
//
// Every persisted key must be served by a hook with a FINITE staleTime (PUBLIC_CONTENT_STALE_TIME
// in src/hooks/useContent.ts), or the rehydrated entry is fresh forever and never revalidates.
// Check that before adding a key.

// Sync (not async) persister: localStorage is synchronous, so this restores the cache within the
// mount effect instead of after an extra microtask/promise. React Query pauses every useQuery until
// restore completes (isRestoring), so the sync persister surfaces prefetched/cached Hero+Header
// content one render sooner - removing a first-paint skeleton flash on warm loads.
const queryPersister = createSyncStoragePersister({
  storage: window.localStorage,
  key: PERSISTED_CACHE_STORAGE_KEY,
});

const persistOptions = {
  persister: queryPersister,
  // 24h is the hard ceiling on how long a persisted entry can be reused at all. It is NOT what
  // makes content refresh - that is each query's staleTime, which must be finite for this to work.
  maxAge: 1000 * 60 * 60 * 24,
  // Bump to invalidate all persisted caches on a breaking release (a renamed query key, changed
  // cached data, or a key that must stop being persisted).
  buster: "v9",
  dehydrateOptions: {
    shouldDehydrateQuery: (query: Query) =>
      query.state.status === "success" && isPersistedPublicQuery(query.queryKey),
  },
};

// Warm the above-the-fold announcements bar and the WhatsApp number at boot so they fire in
// parallel with the homepage content instead of being discovered later at render time.
queryClient
  .prefetchQuery({ queryKey: ["public-announcements"], queryFn: fetchPublicAnnouncements })
  .catch(() => {});
queryClient
  .prefetchQuery({ queryKey: ["admin-whatsapp"], queryFn: fetchAdminWhatsApp })
  .catch(() => {});

// Pre-warm the entire homepage CMS content at app boot - one request, shared by every section
// via the ["page-content","homepage"] query key (see usePageSection), so sections render without
// a per-section round-trip. Fires in parallel with React init, then pre-downloads the hero
// background image so it appears together with the hero text.
queryClient
  .prefetchQuery({
    queryKey: ["page-content", "homepage"],
    queryFn: () => fetchPageContentRows("homepage"),
  })
  .then(() => {
    const rows = queryClient.getQueryData<Awaited<ReturnType<typeof fetchPageContentRows>>>([
      "page-content",
      "homepage",
    ]);
    // Prime each per-section cache (["page-section","homepage",key]) from the single batch fetch,
    // in the exact shape usePageSection produces, so homepage sections render from cache instead of
    // each firing its own round-trip. Below-fold/deferred sections benefit most (they mount after
    // this resolves); the few eager sections may still fetch once before priming lands.
    (rows || []).forEach((row) => {
      if (!row?.section_key) return;
      const content = (row.content as Record<string, unknown> | null) || {};
      queryClient.setQueryData(["page-section", "homepage", row.section_key], {
        ...content,
        is_enabled: content?.is_enabled !== false,
      });
    });

    const hero = (rows || []).find((row) => row?.section_key === "hero");
    const heroContent = (hero?.content as Record<string, unknown> | null) || {};
    const bgImage = heroContent.background_image_url;
    // Below lg the hero shows its own photo (mobile guest design): the admin's mobile
    // image, else the sign-in page photo. Each preload is scoped with `media`, so a phone
    // never fetches the desktop photo and a desktop never fetches the mobile one.
    const mobileImage = typeof heroContent.mobile_background_image_url === "string"
      ? heroContent.mobile_background_image_url.trim()
      : "";
    const mobileLink = document.createElement("link");
    mobileLink.rel = "preload";
    mobileLink.as = "image";
    mobileLink.media = "(max-width: 1023px)";
    mobileLink.setAttribute(
      "imagesrcset",
      mobileImage
        ? [320, 768, 1280].map((w) => `${getOptimizedImageUrl(mobileImage, { width: w, quality: 80, format: "webp" })} ${w}w`).join(", ")
        : `${authHero768Webp} 768w, ${authHero1280Webp} 1280w`,
    );
    mobileLink.setAttribute("imagesizes", "100vw");
    mobileLink.setAttribute("fetchpriority", "high");
    document.head.appendChild(mobileLink);
    if (typeof bgImage === "string" && bgImage) {
      // Preload the hero LCP image as a single high-priority, responsive request that the
      // Hero <img> then consumes from cache. imagesrcset/imagesizes mirror Hero's srcSet/sizes
      // so the browser fetches the right size per viewport (not always the 1920 variant) and
      // there is one coherent preload strategy rather than a competing new Image() download.
      const widths = [320, 768, 1280, 1920];
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "image";
      link.setAttribute(
        "imagesrcset",
        widths
          .map((w) => `${getOptimizedImageUrl(bgImage, { width: w, quality: 80, format: "webp" })} ${w}w`)
          .join(", "),
      );
      link.setAttribute("imagesizes", "100vw");
      link.setAttribute("fetchpriority", "high");
      link.media = "(min-width: 1024px)";
      document.head.appendChild(link);
    }
  })
  .catch(() => {});

class AppErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string; updating: boolean }> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "", updating: false };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || "Unknown render error" };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Application render error:", error, errorInfo);
    // A chunk missing after a deploy: reload once to fetch the new build (src/lib/appError.ts).
    if (isChunkLoadError(error?.message) && reloadForChunkError()) this.setState({ updating: true });
    // Anything else is a real crash: Sentry never sees an error a boundary caught, so send it here.
    else trackCrash(error, errorInfo?.componentStack);
  }

  render() {
    if (this.state.hasError) return <AppErrorFallback message={this.state.message} updating={this.state.updating} />;
    return this.props.children;
  }
}

// A password-reset link signs the user in only so they can choose a new password. Wherever
// that session lands - /reset-password normally, but an older email pointed at /auth and a
// refused redirect falls back to the site root - send it to the page that sets the password.
function PasswordRecoveryRedirect() {
  const { passwordRecovery } = useAuthContext();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (passwordRecovery && pathname !== "/reset-password") {
      navigate("/reset-password", { replace: true });
    }
  }, [passwordRecovery, pathname, navigate]);

  return null;
}

function ScrollManager() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const positions = useRef<Map<string, number>>(new Map());

  // Disable the browser's own scroll restoration so it doesn't fight ours.
  useEffect(() => {
    if ("scrollRestoration" in window.history) {
      window.history.scrollRestoration = "manual";
    }
  }, []);

  // Continuously record the scroll position for the active history entry.
  useEffect(() => {
    const key = location.key;
    const onScroll = () => positions.current.set(key, window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location.key]);

  useEffect(() => {
    // Keep native/hash-based section navigation behavior when hash exists.
    if (location.hash) return;
    // The homepage jumps to a section itself (announcement bar → Special Classes).
    if ((location.state as { jumpTo?: string } | null)?.jumpTo) return;

    // On Back/Forward (POP), restore the saved position once layout settles;
    // on a fresh navigation (PUSH/REPLACE), jump to the top.
    if (navigationType === "POP") {
      const saved = positions.current.get(location.key) ?? 0;
      requestAnimationFrame(() => window.scrollTo({ top: saved, left: 0, behavior: "auto" }));
    } else {
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }
  }, [location.key, location.pathname, location.search, location.hash, navigationType]);

  return null;
}


// The floating WhatsApp button. On the homepage it pops in after the first scroll; elsewhere it
// is there from the start. Its scroll state lives here, not in AppLayoutRoutes: a state change
// there would re-render the whole route tree (every homepage section, ~40ms) on the frame the
// header begins its pill morph.
function FloatingWhatsAppButton({ href, isHome, hideBelowLg }: { href: string; isHome: boolean; hideBelowLg: boolean }) {
  const [hasScrolledFromHero, setHasScrolledFromHero] = useState(false);
  const [showPopAnim, setShowPopAnim] = useState(false);

  // Pop animation logic
  useEffect(() => {
    if (!isHome) {
      setHasScrolledFromHero(true);
      setShowPopAnim(true);
      return;
    }

    let hasPopped = false;
    const onScroll = () => {
      if (window.scrollY > 24 && !hasPopped) {
        setHasScrolledFromHero(true);
        setShowPopAnim(true);
        hasPopped = true;
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isHome]);

  if (isHome && !hasScrolledFromHero) return null;

  return (
    <>
      <style>{`
        @keyframes popIn {
          0% { transform: scale(0.7); opacity: 0; }
          80% { transform: scale(1.08); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
      `}</style>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat via WhatsApp"
        className={
          // Signed-out visitors below lg get the sticky trial bar, which carries WhatsApp.
          (hideBelowLg ? "max-lg:!hidden " : "") +
          "fixed bottom-5 right-5 z-[70] inline-flex h-[52px] w-[52px] items-center justify-center rounded-full bg-[#89a992] p-1 shadow-[0_14px_28px_rgba(0,0,0,0.25)] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#89a992]/70" +
          (showPopAnim ? " animate-pop-in" : "")
        }
        style={showPopAnim ? { animation: "popIn 420ms cubic-bezier(.42,1.7,.62,1)" } : {}}
      >
        <span className="inline-flex h-full w-full items-center justify-center rounded-full bg-[#89a992]">
          <img
            src={whatsappLogoBlackWhite}
            alt=""
            aria-hidden="true"
            className="h-12 w-12 object-contain"
            loading="lazy"
            decoding="async"
          />
        </span>
      </a>
    </>
  );
}

function AppLayoutRoutes() {
  const { pathname } = useLocation();
  const { user } = useAuthContext();
  const { data: whatsappNumber } = useAdminWhatsApp();
  const fixedWrapperRef = useRef<HTMLDivElement>(null);
  const announcementRef = useRef<HTMLDivElement>(null);
  const isHome = pathname === "/";
  const isClassDetail = pathname.startsWith("/classes/");
  // Coach detail (`/coaches/:id`) is a dark-editorial hero-overlay page like class detail;
  // the `/coaches` list page (exact) stays a light-canvas PageHero page.
  const isCoachDetail = pathname.startsWith("/coaches/");
  // News & Events (`/news`, `/news/<slug>`): dark interior pages with their own hero.
  const isNews = pathname === "/news" || pathname.startsWith("/news/");
  // Guest pages that render a full-bleed PageHero behind a transparent overlay navbar.
  // These pull their content up under the header (like the homepage / class detail).
  const HERO_OVERLAY_PATHS = [
    "/about", "/pricing", "/locations", "/gallery",
    "/core-values", "/member-policy", "/coaches", "/merch", "/schedule",
    "/testimonials", "/terms", "/privacy", "/cookie-policy", "/work-with-us",
  ];
  const isHeroPage = isHome || isClassDetail || isCoachDetail || isNews || HERO_OVERLAY_PATHS.includes(pathname);
  const isAuthPage = pathname === "/auth" || pathname === "/login" || pathname === "/register" || pathname.startsWith("/register/") || pathname === "/reset-password";
  const isAdminRoute = pathname.startsWith("/admin");
  const isUserRoute = pathname.startsWith("/user") || pathname.startsWith("/dashboard");
  const showGlobalHeader = !isAuthPage && !isAdminRoute && !isUserRoute;
  // White page canvas for all public pages except the (dark) homepage, the
  // (dark editorial) class-detail pages, the (dark editorial) schedule page,
  // and the (dark editorial) pricing/membership page.
  // Applied directly to <main> so it's reliable even on a fresh load where the
  // lazy page (and <main>) mounts after a router effect would have run.
  const isSchedule = pathname === "/schedule";
  const isPricing = pathname === "/pricing";
  const isGallery = pathname === "/gallery";
  const isMerch = pathname === "/merch";
  const isCoreValues = pathname === "/core-values";
  const isMemberPolicy = pathname === "/member-policy";
  const isWorkWithUs = pathname === "/work-with-us";
  // About is a dark page.
  const isAbout = pathname === "/about";
  // The legal pages are dark-editorial too.
  const isLegalPage = pathname === "/terms" || pathname === "/privacy" || pathname === "/cookie-policy";
  const isLightCanvas = showGlobalHeader && !isHome && !isClassDetail && !isCoachDetail && !isSchedule && !isPricing && !isGallery && !isMerch && !isCoreValues && !isMemberPolicy && !isWorkWithUs && !isNews && !isLegalPage && !isAbout;
  const rawWhatsApp = typeof whatsappNumber === "string" || typeof whatsappNumber === "number"
    ? `${whatsappNumber}`
    : "";
  const normalizedWhatsApp = rawWhatsApp.replace(/\D/g, "");
  const showPublicWhatsAppButton = showGlobalHeader && normalizedWhatsApp.length > 0;
  // Mobile guest design: a sticky "Join" bar below lg, for signed-out visitors.
  const showMobileTrialBar = showGlobalHeader && !user;
  const guestWhatsAppLink = `https://wa.me/${normalizedWhatsApp}?text=${encodeURIComponent("Hi! I'd like to ask about the class schedule and membership at Credence.")}`;

  // `--announcement-h` / `--wrapper-h` reserve the space above <main>. They are set on <html>, and
  // a custom property there restyles every element on the page (~40ms on the prerendered homepage),
  // so they are written only when the value really changes. The header's height is the full bar's:
  // while it is the scrolled pill, or still morphing back, it is not the space the page reserves.
  useEffect(() => {
    const wrapper = fixedWrapperRef.current;
    const announcementEl = announcementRef.current;
    if (!wrapper || !announcementEl) return;
    const root = document.documentElement;
    const HEADER_SETTLE_MS = 480; // the longest header morph is 450ms
    let headerH = -1;
    let written = "";
    let settleTimer = 0;

    const write = () => {
      const announcementH = announcementEl.offsetHeight;
      const wrapperH = announcementH + Math.max(headerH, 0);
      const next = `${wrapperH}|${announcementH}`;
      if (headerH < 0 || next === written) return;
      written = next;
      root.style.setProperty("--wrapper-h", `${wrapperH}px`);
      root.style.setProperty("--announcement-h", `${announcementH}px`);
    };
    const measureHeader = () => {
      settleTimer = 0;
      const header = wrapper.querySelector<HTMLElement>(":scope > header");
      // A page opened already scrolled starts as the pill: take it until the bar is seen.
      if (header && (header.dataset.shape !== "pill" || headerH < 0)) headerH = header.offsetHeight;
      write();
    };
    const sync = () => {
      window.clearTimeout(settleTimer);
      if (headerH < 0) measureHeader();
      else settleTimer = window.setTimeout(measureHeader, HEADER_SETTLE_MS);
      write();
    };

    const ro = new ResizeObserver(sync);
    ro.observe(wrapper);
    ro.observe(announcementEl);
    return () => {
      window.clearTimeout(settleTimer);
      ro.disconnect();
    };
  }, [showGlobalHeader]);

  return (
    <>
      {showGlobalHeader && (
        <>
          <div ref={fixedWrapperRef} className="fixed top-0 left-0 right-0 z-50 flex flex-col">
            <div ref={announcementRef}>
              <PublicAnnouncements />
            </div>
            <Header />
          </div>
          <ScrollProgressIndicator />
        </>
      )}
      {showMobileTrialBar ? (
        <MobileTrialBar whatsappLink={normalizedWhatsApp ? guestWhatsAppLink : ""} />
      ) : null}
      {showPublicWhatsAppButton ? (
        <FloatingWhatsAppButton href={guestWhatsAppLink} isHome={isHome} hideBelowLg={showMobileTrialBar} />
      ) : null}
      <main
        className={isLightCanvas ? "theme-light" : undefined}
        style={
          showGlobalHeader
            ? {
                paddingTop:
                  isHeroPage
                    ? "var(--announcement-h, 0px)"
                    : "var(--wrapper-h, 91px)",
              }
            : undefined
        }
      >
        <Routes>
          {/* Public Routes */}
          <Route path="/" element={<Index />} />
          <Route path="/about" element={<About />} />
          {/* /contact goes to Locations, which carries the address, hours and WhatsApp. */}
          <Route path="/contact" element={<Navigate to="/locations" replace />} />
          <Route path="/pricing" element={<PricingPage />} />
          <Route path="/locations" element={<LocationsPage />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/testimonials" element={<TestimonialsPage />} />
          <Route path="/core-values" element={<CoreValues />} />
          <Route path="/work-with-us" element={<WorkWithUsPage />} />
          <Route path="/news" element={<NewsPage />} />
          <Route path="/news/:slug" element={<NewsDetailPage />} />
          <Route path="/member-policy" element={<MemberPolicy />} />
          <Route path="/coaches" element={<CoachesPage />} />
          <Route path="/coaches/:id" element={<CoachDetail />} />
          {/* No Classes list page: the homepage Classes section is the list. The class pages
              under /classes/* stay. */}
          <Route path="/classes" element={<Navigate to="/#classes" replace />} />
          <Route path="/classes/*" element={<ClassDetail />} />
          <Route path="/terms" element={<TermsOfService />} />
          <Route path="/privacy" element={<PrivacyPolicy />} />
          <Route path="/refund-policy" element={<RefundPolicy />} />
          <Route path="/cookie-policy" element={<CookiePolicy />} />
          <Route path="/community-guidelines" element={<CommunityGuidelines />} />
          <Route path="/contact/success" element={<Navigate to="/locations" replace />} />
          <Route path="/booking/success" element={<BookingSuccess />} />
          <Route path="/maintenance" element={<Maintenance />} />
          <Route path="/merch" element={<Merch />} />

          {/* Auth Routes */}
          <Route path="/auth" element={<Auth />} />
          <Route path="/login" element={<Auth />} />
          <Route path="/register" element={<Register />} />
          <Route path="/register/:step" element={<Register />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* Protected User Routes */}
          {/* Public Schedule (read-only) */}
          <Route path="/schedule" element={<SchedulePage readOnly />} />

          <Route element={<ProtectedRoute requireMember />}>
            <Route element={<DashboardLayout />}>
              {/* Shared by members and coaches. The Schedule tab is the member's own booking list -
                 browsing and booking the weekly timetable is the Book tab. A coach keeps Schedule
                 for sessions an admin booked. */}
              <Route path="/user/schedule" element={<MySchedule />} />
              <Route path="/user/bookings/:id" element={<BookingDetail />} />
              <Route path="/user/notifications" element={<Notifications />} />
              {/* News & Events in the portal: members and coaches. */}
              <Route path="/user/news" element={<PortalNews />} />
              <Route path="/user/news/:slug" element={<PortalNewsItem />} />
              <Route path="/user/news/competition/:id" element={<PortalCompetitionPage />} />
              {/* Member-only. A coach is not a member, so an
                  active coach is sent to the Coach portal instead. */}
              <Route element={<ProtectedRoute redirectCoachTo="/user/coach" />}>
                {/* A coach does not book from the portal. */}
                <Route path="/user/book-class" element={<BookClass />} />
                <Route path="/user/book-class/info" element={<BookingInfo />} />
                <Route path="/dashboard" element={<Dashboard />} />
                <Route path="/user/dashboard" element={<Dashboard />} />
                <Route path="/user/membership" element={<Membership />} />
                <Route path="/user/membership/plans" element={<MembershipPlans />} />
                <Route path="/user/membership/plans/:id" element={<MembershipPlanDetail />} />
                <Route path="/user/membership/invoices" element={<MembershipInvoices />} />
                <Route path="/user/membership/invoices/:id" element={<MembershipInvoiceDetail />} />
                <Route path="/user/membership/upload" element={<MembershipUpload />} />
                <Route path="/user/membership/payments" element={<MembershipPayments />} />
                <Route path="/user/membership/how-to" element={<MembershipHowTo />} />
                {/* /user/waiver leads to the signature. */}
                <Route path="/user/waiver" element={<Navigate to="/user/complete/waiver" replace />} />
                <Route path="/user/complete/:item" element={<CompleteProfile />} />
                <Route path="/user/family" element={<Family />} />
                <Route path="/user/profile/:id" element={<PublicProfile />} />
                <Route path="/user/friends" element={<Friends />} />
                <Route path="/user/orders" element={<Orders />} />
                <Route path="/user/orders/:id" element={<ShopOrder />} />
                <Route path="/user/merch" element={<MerchStore />} />
                {/* Static, so it outranks /user/merch/:id. */}
                <Route path="/user/merch/cart" element={<ShopCart />} />
                <Route path="/user/merch/:id" element={<ShopProduct />} />
                {/* Progress: derived from the member's own bookings and belt promotions. */}
                <Route path="/user/progress" element={<Progress />} />
                <Route path="/user/progress/history" element={<TrainingHistory />} />
                <Route path="/user/progress/achievements" element={<Achievements />} />
              </Route>
              <Route element={<ProtectedRoute redirectCoachTo="/user/coach/profile" />}>
                <Route path="/profile" element={<Profile />} />
                <Route path="/user/profile" element={<Profile />} />
                {/* Profile sections. Static paths outrank /user/profile/:id. */}
                <Route path="/user/profile/personal" element={<Profile />} />
                <Route path="/user/profile/edit/:section" element={<Profile />} />
                <Route path="/user/profile/settings" element={<Profile />} />
                <Route path="/user/profile/story" element={<Profile />} />
                <Route path="/user/profile/language" element={<Profile />} />
                <Route path="/user/profile/notifications" element={<Profile />} />
                <Route path="/user/profile/privacy" element={<Profile />} />
                <Route path="/user/profile/legal" element={<Profile />} />
                <Route path="/user/profile/legal/:kind" element={<Profile />} />
              </Route>
              {/* Coach-only, inside the member shell: the teaching check-in portal and the
                  coach's own profile (phone, date of birth, gender, password). */}
              <Route element={<ProtectedRoute requireCoach />}>
                <Route path="/user/coach" element={<CoachPortal />} />
                <Route path="/user/coach/profile" element={<CoachProfile />} />
                {/* Teaching schedule, history, class detail. */}
                <Route path="/user/coach/profile/personal" element={<CoachProfile />} />
                <Route path="/user/coach/schedule" element={<CoachSchedule />} />
                <Route path="/user/coach/history" element={<CoachHistory />} />
                <Route path="/user/coach/class" element={<CoachClass />} />
              </Route>
            </Route>
          </Route>

          {/* Protected Admin Routes */}
          <Route element={<ProtectedRoute requireAdmin />}>
            <Route path="/admin" element={<AdminLayout />}>
              <Route index element={<AdminDashboard />} />
              <Route path="content/homepage" element={<HomepageEditor />} />
              <Route path="content/pages" element={<PagesManager />} />
              <Route path="content/testimonials" element={<TestimonialsManager />} />
              <Route path="content/gallery" element={<GalleryManager />} />
              <Route path="content/faqs" element={<FAQsManager />} />
              <Route path="content/partnership" element={<PartnershipInquiries />} />
              <Route path="news" element={<NewsEventsManager />} />
              {/* Announcements links land on News & Events. */}
              <Route path="announcements" element={<Navigate to="/admin/news" replace />} />
              <Route path="classes/list" element={<ClassesList />} />
              <Route path="classes/schedule" element={<ScheduleManager />} />
              <Route path="classes/locations" element={<Navigate to="/admin/settings/locations" replace />} />
              <Route path="settings/locations" element={<LocationsManager />} />
              <Route path="coaches" element={<CoachesManager />} />
              <Route path="coaches/:id" element={<CoachDetailAdmin />} />
              <Route path="coaches/:id/training" element={<LegacyCoachTrainingRedirect />} />
              <Route path="members" element={<MembersList />} />
              <Route path="members/list" element={<MembersList />} />
              {/* members/family and the "Guardian to Verify" alerts (?pending=1) land on Members List,
                  Needs attention on. */}
              <Route path="members/family" element={<Navigate to="/admin/members?attention=1" replace />} />
              <Route path="members/:id" element={<MemberDetail />} />
              {/* members/attendance opens the Member Attendance report. */}
              <Route path="members/attendance" element={<Navigate to="/admin/reports/members/attendance" replace />} />
              <Route path="members/notifications" element={<NotificationSender />} />
              <Route path="memberships/plans" element={<MembershipsManager />} />
              <Route path="memberships/invoices" element={<LegacyInvoicesRedirect />} />
              <Route path="memberships/payments" element={<PaymentsManager />} />
              <Route path="bookings" element={<BookingsList />} />
              <Route path="bookings/list" element={<LegacyBookingsListRedirect />} />
              {/* bookings/waitlist redirects to Bookings (there is no waitlist). */}
              <Route path="bookings/waitlist" element={<Navigate to="/admin/bookings" replace />} />
              <Route path="settings/site" element={<SiteSettings />} />
              <Route path="settings/email-templates" element={<EmailTemplates />} />
              <Route path="settings/backup" element={<BackupRestore />} />
              <Route path="settings" element={<SettingsHub />} />
              <Route path="settings/logs" element={<SystemLogs />} />
              <Route path="settings/password" element={<ChangePassword />} />
              <Route path="help" element={<UserManual />} />
              <Route path="reports" element={<AdminReports />} />
              <Route path="reports/classes/sessions" element={<ClassSessionsPage />} />
              <Route path="reports/coach/performance" element={<CoachPerformancePage />} />
              <Route path="reports/coach/attendance" element={<CoachAttendancePage />} />
              <Route path="reports/revenue/ledger" element={<PaymentLedgerReportPage />} />
              <Route path="reports/members/attendance" element={<MemberAttendancePage />} />
              <Route path="reports/members/recent-new" element={<RecentNewMembersReportPage />} />
              <Route path="reports/members/expiring-soon" element={<ExpiringSoonReportPage />} />
              <Route path="reports/members/recently-inactive" element={<RecentlyInactiveReportPage />} />
              <Route path="reports/members" element={<Navigate to="/admin/reports?tab=members" replace />} />
              <Route path="reports/revenue" element={<Navigate to="/admin/reports?tab=revenue" replace />} />
              <Route path="reports/classes" element={<Navigate to="/admin/reports?tab=classes" replace />} />
              <Route path="registrations" element={<RegistrationsTracker />} />
              <Route path="merch/products" element={<MerchProducts />} />
              <Route path="merch/orders" element={<MerchOrders />} />
              <Route path="notifications" element={<AdminNotificationsPage />} />
              <Route path="access-management" element={<AccessManagement />} />
              <Route path="access-management/:id" element={<ManagedAdminDetail />} />
            </Route>
          </Route>

          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
    </>
  );
}

function AdminPreloader() {
  const { isAdmin, authResolved } = useAuthContext();
  useEffect(() => {
    if (!authResolved || !isAdmin) return;
    import("./pages/admin/bookings/BookingsList");
    import("./pages/admin/classes/ClassesList");
    import("./pages/admin/AdminDashboard");
    import("./pages/admin/members/MembersList");
    import("./pages/admin/content/FAQsManager");
  }, [isAdmin, authResolved]);
  return null;
}

// scripts/prerender.mjs loads each route with "#prerender". The capture must hold the real
// page even while maintenance is on, or the static HTML would say "maintenance" until the
// next deploy.
const IS_PRERENDER_CAPTURE = typeof window !== "undefined" && window.location.hash === "#prerender";

/**
 * Site Settings → Maintenance Mode. A non-staff visitor sees only the Maintenance page;
 * admins and moderators keep the site (with a reminder badge), and the sign-in and admin
 * paths stay open so staff can get in. Rules: src/lib/siteOptions.ts.
 */
function MaintenanceGate({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { user, isAdmin, isModerator, authResolved } = useAuthContext();
  const { data: siteOptions } = useSiteOptions();

  if (!siteOptions?.maintenanceMode || IS_PRERENDER_CAPTURE || isMaintenanceExemptPath(pathname)) {
    return <>{children}</>;
  }
  // A signed-in visitor may be staff - wait for the role instead of flashing the wrong page.
  if (user && !authResolved) return <OpeningLoader />;
  if (isAdmin || isModerator) {
    return (
      <>
        {children}
        <Link
          to="/admin/settings/site"
          className="fixed bottom-5 left-5 z-[70] rounded-full bg-amber-500 px-4 py-2 text-xs font-semibold text-black shadow-lg hover:bg-amber-400 transition-colors"
        >
          Maintenance mode is on — visitors see the maintenance page
        </Link>
      </>
    );
  }
  return <Maintenance />;
}

const App = () => {
  // Everything in the first render has mounted: later mounts play their entrances (prerenderBoot.ts).
  useEffect(() => endStaticHandover(), []);

  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
      <AppErrorBoundary>
        <TooltipProvider>
          <AppToaster />
          <GlobalStructuredData />
          <ConfirmDialogProvider>
            <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
              <SessionGuard />
              <PushSync />
              <PrivateCacheGuard />
              <AdminPreloader />
              <ScrollManager />
              <PasswordRecoveryRedirect />
              <Suspense fallback={<OpeningLoader />}>
                <MaintenanceGate>
                  <AppLayoutRoutes />
                </MaintenanceGate>
              </Suspense>
            </BrowserRouter>
          </ConfirmDialogProvider>
        </TooltipProvider>
      </AppErrorBoundary>
    </PersistQueryClientProvider>
  );
};

export default App;
