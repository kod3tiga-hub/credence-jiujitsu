import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { heldOf, type HeldPass } from "@/lib/visitPassMember";

/**
 * The package a booking used (`bookings.membership_id`), for the cancel dialog's sentence about
 * the visit. `null` = unknown or none (a coach booking, an older booking): the dialog
 * then says nothing about a visit rather than promise something it can't know. A failed read is `null` too -
 * the sentence is an extra, never a gate on cancelling.
 */
export function useBookingPackage(bookingId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ["member-schedule", "booking-package", bookingId],
    enabled: enabled && !!bookingId,
    staleTime: 0,
    queryFn: async (): Promise<HeldPass | null> => {
      // Untyped: the nested embed makes the generated types recurse past TS's depth limit.
      const { data, error } = await (supabase as any)
        .from("bookings")
        .select("membership:user_memberships!bookings_membership_id_fkey(bookings_remaining, end_date, plan:membership_plans!user_memberships_plan_id_fkey(name, plan_type, price, sale_channel))")
        .eq("id", bookingId)
        .maybeSingle();
      if (error || !data?.membership) return null;
      return heldOf(data.membership);
    },
  });
}
