import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuthContext } from "@/contexts/AuthContext";
import { completeRegistrationPath, needsRegistrationCompletion } from "@/lib/registrationCompletion";
import { useRegistrationChildCount } from "@/hooks/useRegistrationChildCount";
import { OpeningLoader } from "@/components/shared/OpeningLoader";

interface ProtectedRouteProps {
  requireAdmin?: boolean;
  requireMember?: boolean;
  /** Coach-only pages (the teaching check-in portal). */
  requireCoach?: boolean;
  /**
   * Member-only pages: an active coach is sent here instead. A coach is not a member, so
   * Home, the member Profile, Membership, Family, Friends, Shop, and My Orders are closed.
   */
  redirectCoachTo?: string;
}

export default function ProtectedRoute({ requireAdmin = false, requireMember = false, requireCoach = false, redirectCoachTo }: ProtectedRouteProps) {
  const { user, profile, isAdmin, isModerator, isCoach, loading, authResolved, roleCheckError } = useAuthContext();
  const location = useLocation();
  const [showBlockingLoader, setShowBlockingLoader] = useState(false);
  const childCount = useRegistrationChildCount(requireMember);

  useEffect(() => {
    if (loading || !authResolved) {
      const timer = window.setTimeout(() => setShowBlockingLoader(true), 180);
      return () => window.clearTimeout(timer);
    }

    setShowBlockingLoader(false);
  }, [loading, authResolved]);

  // Block route rendering until auth + role resolution finishes (and, for a "My child" sign-up,
  // until its children are counted - the registration gate needs them).
  if (loading || !authResolved || (user && childCount === undefined)) {
    if (!showBlockingLoader) return null;
    return <OpeningLoader />;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (roleCheckError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-6">
        <div className="max-w-md w-full rounded-lg border border-border bg-card p-5 space-y-4 text-center">
          <h2 className="text-lg font-semibold text-foreground">We couldn’t load your account</h2>
          <p className="text-sm text-muted-foreground">
            Your connection may be unstable. Check your internet and try again.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center justify-center rounded-md bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:opacity-90 transition-opacity"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (requireAdmin && !isAdmin && !isModerator) {
    return <Navigate to="/dashboard" replace />;
  }

  // Staff (admins AND moderators) belong in /admin, not the member portal.
  // Moderators have no member data, so the portal renders empty for them.
  if (requireMember && (isAdmin || isModerator)) {
    return <Navigate to="/admin" replace />;
  }

  // An unfinished registration (closed midway, or a Google account made before any question)
  // finishes the sign-up before the portal opens; /register resumes at the first unanswered step.
  if (requireMember && needsRegistrationCompletion({ profile, appMetadata: user.app_metadata, userMetadata: user.user_metadata, childCount, isAdmin, isModerator, isCoach })) {
    return <Navigate to={completeRegistrationPath(location.pathname + location.search)} replace />;
  }

  // The coach portal disappears the moment the coach link is removed.
  if (requireCoach && !isCoach) {
    return <Navigate to="/dashboard" replace />;
  }

  if (redirectCoachTo && isCoach) {
    return <Navigate to={redirectCoachTo} replace />;
  }

  return <Outlet />;
}
