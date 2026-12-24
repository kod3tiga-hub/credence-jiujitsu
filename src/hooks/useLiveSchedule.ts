import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LIVE_KEY } from "@/services/schedule/publicSchedule";

/** Tables in the `supabase_realtime` publication that change what a timetable shows. */
export const LIVE_SCHEDULE_TABLES = ["class_schedule", "schedule_overrides", "special_classes", "bookings"] as const;

/** A bulk edit (DELETE SLOTS, a restore) fires one event per row; refetch once. */
const REFRESH_DEBOUNCE_MS = 400;

let channelSeq = 0;

/**
 * Refreshes every `["public-schedule", …]` query the moment an admin changes the schedule,
 * instead of waiting for the 30 s poll in `LIVE_QUERY` (which stays as the fallback).
 * Realtime applies RLS per subscriber: a guest hears schedule changes, a member only their
 * own bookings - so other members' bookings still reach the seat counts through the poll.
 */
export function useLiveScheduleRefresh() {
  const queryClient = useQueryClient();

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: LIVE_KEY }), REFRESH_DEBOUNCE_MS);
    };

    // A unique topic per mount: two timetables on one screen must not share a channel.
    const channel = supabase.channel(`public-schedule-live-${++channelSeq}`);
    for (const table of LIVE_SCHEDULE_TABLES) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    }
    channel.subscribe();

    return () => {
      clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);
}
