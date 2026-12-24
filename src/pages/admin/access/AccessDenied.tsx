import { Link } from "react-router-dom";
import { ShieldOff } from "lucide-react";
import { useEffect } from "react";
import { useAuthContext } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useLocation } from "react-router-dom";

export default function AccessDenied() {
  const { user, managedAdminSequence } = useAuthContext();
  const { pathname } = useLocation();

  // Log access denial attempt once on mount. The database writes the row for the signed-in
  // moderator: the log takes no browser insert from a moderator.
  useEffect(() => {
    const logAccessDenial = async () => {
      if (!user?.id || !managedAdminSequence) return;

      try {
        await supabase.rpc('log_moderator_access_denied', { p_path: pathname });
      } catch (error) {
        console.error('Error logging access denial:', error);
      }
    };

    logAccessDenial();
  }, [user?.id, managedAdminSequence, pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center space-y-6">
        <div className="flex justify-center">
          <div className="rounded-full bg-destructive/10 p-4">
            <ShieldOff className="h-8 w-8 text-destructive" />
          </div>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl font-black tracking-wide text-foreground">
            ACCESS DENIED
          </h1>
          <p className="text-sm text-muted-foreground">
            You do not have permission to access this page.
          </p>
        </div>

        <Link
          to="/admin"
          className="inline-flex items-center justify-center rounded-xl bg-accent px-6 py-2.5 text-sm font-semibold text-background hover:bg-accent/90 transition-colors"
        >
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
