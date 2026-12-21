import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuthContext } from "@/contexts/AuthContext";
import { todayJakartaYmd } from "@/lib/format";
import { displayMembership, isFreeTrial, isVisitPass, visitPassEndsMessage } from "@/lib/membershipStatus";

export interface MembershipWithPlan {
  id: string;
  user_id: string;
  plan_id: string;
  status: string | null;
  category: string | null;
  start_date: string;
  end_date: string;
  bookings_remaining: number | null;
  plan: {
    name: string;
    plan_type: string | null;
    target_audience: string | null;
    price: number;
    duration_months: number | null;
    /** The visits of a visit pass; null = counted by time. */
    booking_limit?: number | null;
    class_access: string[] | null;
  } | null;
}

export function useUserMembership() {
  const { user } = useAuthContext();

  return useQuery({
    queryKey: ["user-membership", user?.id],
    queryFn: async (): Promise<MembershipWithPlan | null> => {
      if (!user) return null;

      // The active membership running today. A renewal paid early is its own active row
      // that starts after the running one ends, so the newest row is not necessarily it.
      const { data, error } = await supabase
        .from("user_memberships")
        .select("*, plan:membership_plans(name, plan_type, target_audience, price, duration_months, booking_limit, class_access)")
        .eq("user_id", user.id)
        .in("status", ["active", "pending"])
        .order("created_at", { ascending: false })
        .limit(20);

      if (error) throw error;
      const rows = (data || []) as unknown as MembershipWithPlan[];
      return displayMembership(rows);
    },
    enabled: !!user,
  });
}

// Exported so the app-boot prefetch (App.tsx) can warm the ["admin-whatsapp"] cache in parallel
// with the homepage content instead of it being discovered at render time.
export async function fetchAdminWhatsApp(): Promise<string> {
  const { data, error } = await supabase
    .from("site_settings")
    .select("setting_value")
    .eq("setting_key", "admin_whatsapp_number")
    .single();

  if (error) throw error;
  // setting_value is JSON, so it could be a quoted string
  const val = data?.setting_value;
  if (typeof val === "string") return val.replace(/"/g, "");
  if (typeof val === "number") return String(val);
  if (val && typeof val === "object") {
    const candidate = (val as Record<string, unknown>).number ?? (val as Record<string, unknown>).value;
    if (typeof candidate === "string") return candidate.replace(/"/g, "");
    if (typeof candidate === "number") return String(candidate);
    return "";
  }
  return "";
}

export function useAdminWhatsApp() {
  return useQuery({
    queryKey: ["admin-whatsapp"],
    queryFn: fetchAdminWhatsApp,
  });
}

export function getMembershipDaysRemaining(endDate: string): number {
  const end = new Date(endDate);
  const now = new Date();
  const diff = end.getTime() - now.getTime();
  return Math.max(0, Math.ceil(diff / (1000 * 60 * 60 * 24)));
}

export function isMembershipActive(membership: MembershipWithPlan | null): boolean {
  if (!membership) return false;
  if (membership.status !== "active") return false;
  const today = todayJakartaYmd();
  // A visit pass (Daily Pass, Free Trial, Open Mat Pass…) is gated by its remaining visits and,
  // when it has one, its end date.
  if (isVisitPass(membership.plan)) {
    if (membership.end_date && membership.end_date < today) return false;
    return (membership.bookings_remaining ?? 0) > 0;
  }
  // For monthly, check end date
  return membership.end_date >= today;
}

/**
 * The browser's copy of the booking rule, for a friendly message; the database repeats it
 * (`booking_package_choice`). `sessionDate` lets a visit pass refuse a class after its end date.
 * One membership is read here - a member who holds a monthly package and a pass at once is judged by the
 * one the portal shows, and the database decides which pays.
 */
export function canBook(
  membership: MembershipWithPlan | null,
  opts?: { isCoach?: boolean; sessionDate?: string | null },
): { allowed: boolean; reason: string } {
  // An active coach trains without a membership. Audience, capacity, duplicate and time
  // checks still apply - only the membership gate is waived.
  if (opts?.isCoach) return { allowed: true, reason: "" };

  if (!membership || membership.status !== "active") {
    return { allowed: false, reason: "You need an active membership to book classes." };
  }

  const today = todayJakartaYmd();

  if (isVisitPass(membership.plan)) {
    if (membership.end_date && membership.end_date < today) {
      return { allowed: false, reason: isFreeTrial(membership.plan) ? "Your free trial has expired." : "Your membership has expired." };
    }
    if ((membership.bookings_remaining ?? 0) <= 0) {
      return { allowed: false, reason: "Your Visit Pass has no visits left." };
    }
    if (membership.end_date && opts?.sessionDate && opts.sessionDate > membership.end_date) {
      return { allowed: false, reason: visitPassEndsMessage(membership.end_date) };
    }
    return { allowed: true, reason: "" };
  }

  // Monthly
  if (membership.end_date < today) {
    return { allowed: false, reason: "Your membership has expired." };
  }

  return { allowed: true, reason: "" };
}

/**
 * Class-level access gate. A package's `class_access` lists the class IDs it can book
 * (shared across all durations in the same audience/type bucket). An empty/missing list
 * means no class-level restriction is configured, so booking is allowed. This mirrors the
 * authoritative DB trigger `fn_enforce_member_booking_rules` for friendlier client UX.
 */
export function canBookClass(
  membership: MembershipWithPlan | null,
  classId: string | null | undefined,
): { allowed: boolean; reason: string } {
  const access = membership?.plan?.class_access;
  if (!access || access.length === 0) return { allowed: true, reason: "" };
  if (classId && access.includes(classId)) return { allowed: true, reason: "" };
  return { allowed: false, reason: "Your membership is not eligible for this class." };
}

export function canCancel(membership: MembershipWithPlan | null): boolean {
  // Every package cancels the same way: more than 4 hours before class (the database enforces it).
  return !!membership && membership.status === "active";
}
