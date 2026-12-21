import MemberShell from "@/components/portal/MemberShell";
import CoachShell from "@/components/portal/CoachShell";
import { MemberProvider } from "@/contexts/MemberContext";
import { useAuthContext } from "@/contexts/AuthContext";
import { useLiveMemberNotifications } from "@/hooks/useLiveNotifications";

/**
 * The portal frame: an active coach gets the coach shell (Check-In · Schedule · History ·
 * Profile), everyone else the member shell. Both share one realtime channel for new
 * notifications (pop-up, bell, badge).
 */
export default function DashboardLayout() {
  const { isCoach } = useAuthContext();
  useLiveMemberNotifications();
  return <MemberProvider>{isCoach ? <CoachShell /> : <MemberShell />}</MemberProvider>;
}
