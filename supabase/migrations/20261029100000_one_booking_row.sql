-- One booking row per person per session, whatever its status:
--  1. existing duplicates are merged into one row (the live one, else the newest), their history
--     (booking_events) moved onto it, and the unique indexes include cancelled rows;
--  2. cancelled → confirmed is a booking: the INSERT triggers (member rules, quotas, snapshots, the
--     notices) also run on that update, so a re-book and an admin Undo of a cancel are checked and
--     announced like a new booking; the last cancel's columns stay as a trace;
--  3. a member (or the child's guardian) may cancel one session at most 5 times (member_cancel_count,
--     rule cancel_limit); staff cancels do not count, and staff can still book them;
--  4. member_book_session is the member's one booking path (SECURITY INVOKER: RLS and the triggers
--     decide), and the database writes the booking_events row of a member's own booking and cancel.

-- 1. The counter
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS member_cancel_count integer NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.bookings.member_cancel_count IS
  'How often the member (or the child''s guardian) cancelled this session themself. Raised by guard_booking_user_update; from 5 on they cannot book it again themself (member_booking_rule_checks rule cancel_limit). Staff cancels do not count.';

-- What existed before this migration: a cancelled row whose cancel was not made by staff or the system
-- (a member cancel left cancelled_by and cancel_reason empty; staff and system cancels fill them).
UPDATE public.bookings b
   SET member_cancel_count = 1
 WHERE b.status = 'cancelled'
   AND ( (b.cancelled_by IS NULL AND b.cancel_reason IS NULL)
      OR (b.cancelled_by IS NOT NULL AND NOT public.can_write_admin_table(b.cancelled_by, 'bookings')) );

-- 2. Merge the duplicates
DO $$
DECLARE
  g        record;
  v_rows   uuid[];
  v_keep   uuid;
  v_last   record;
  v_count  integer;
BEGIN
  FOR g IN
    SELECT 'user' AS kind, b.user_id AS who, b.schedule_id, b.booking_date
      FROM public.bookings b
     WHERE b.user_id IS NOT NULL
     GROUP BY b.user_id, b.schedule_id, b.booking_date
    HAVING count(*) > 1
    UNION ALL
    SELECT 'member', b.member_id, b.schedule_id, b.booking_date
      FROM public.bookings b
     WHERE b.member_id IS NOT NULL
     GROUP BY b.member_id, b.schedule_id, b.booking_date
    HAVING count(*) > 1
  LOOP
    -- Read the group again: an earlier group of the same person may have merged it already.
    SELECT array_agg(b.id ORDER BY (b.status <> 'cancelled') DESC, b.created_at DESC, b.id)
      INTO v_rows
      FROM public.bookings b
     WHERE b.schedule_id IS NOT DISTINCT FROM g.schedule_id
       AND b.booking_date = g.booking_date
       AND CASE WHEN g.kind = 'user' THEN b.user_id = g.who ELSE b.member_id = g.who END;
    CONTINUE WHEN v_rows IS NULL OR array_length(v_rows, 1) < 2;

    v_keep := v_rows[1];

    SELECT b.cancelled_at, b.cancelled_by, b.cancel_reason, b.late_cancel
      INTO v_last
      FROM public.bookings b
     WHERE b.id = ANY (v_rows) AND b.cancelled_at IS NOT NULL
     ORDER BY b.cancelled_at DESC
     LIMIT 1;

    SELECT COALESCE(sum(b.member_cancel_count), 0) INTO v_count
      FROM public.bookings b
     WHERE b.id = ANY (v_rows);

    UPDATE public.booking_events SET booking_id = v_keep WHERE booking_id = ANY (v_rows[2:]);

    UPDATE public.bookings b
       SET cancelled_at        = COALESCE(v_last.cancelled_at, b.cancelled_at),
           cancelled_by        = CASE WHEN v_last.cancelled_at IS NOT NULL THEN v_last.cancelled_by  ELSE b.cancelled_by  END,
           cancel_reason       = CASE WHEN v_last.cancelled_at IS NOT NULL THEN v_last.cancel_reason ELSE b.cancel_reason END,
           late_cancel         = CASE WHEN v_last.cancelled_at IS NOT NULL THEN v_last.late_cancel   ELSE b.late_cancel   END,
           member_cancel_count = v_count
     WHERE b.id = v_keep;

    DELETE FROM public.bookings WHERE id = ANY (v_rows[2:]);

    RAISE NOTICE 'Merged % booking rows into % (% %, slot %, %)',
      array_length(v_rows, 1), v_keep, g.kind, g.who, g.schedule_id, g.booking_date;
  END LOOP;
END $$;

-- 3. One row per person per session, whatever its status
DROP INDEX IF EXISTS public.idx_bookings_active_unique;
DROP INDEX IF EXISTS public.idx_bookings_active_unique_member;

CREATE UNIQUE INDEX idx_bookings_one_per_session
  ON public.bookings (user_id, schedule_id, booking_date);
CREATE UNIQUE INDEX idx_bookings_one_per_session_member
  ON public.bookings (member_id, schedule_id, booking_date) WHERE member_id IS NOT NULL;

-- 4. The cancel limit as a booking rule
-- Same body as before, plus rule 12 cancel_limit (after the Why check's own rules 10 and 11).
CREATE OR REPLACE FUNCTION "public"."member_booking_rule_checks"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date", "p_coach_self" boolean) RETURNS TABLE("rule" "text", "rule_order" integer, "status" "text", "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_slot_found  boolean;
  v_class_id    uuid;
  v_dow         integer;
  v_specific    date;
  v_slot_off    boolean;
  v_class_kids  boolean;
  v_today       date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_usable      integer;
  v_audience_ok integer;
  v_covers      integer;
  v_capacity    integer;
  v_taken       integer;
  v_starts      timestamptz;
  v_package     boolean;
  v_cancels     integer;
BEGIN
  SELECT true, cs.class_id, cs.day_of_week, cs.specific_date,
         (COALESCE(cs.is_cancelled, false) OR NOT COALESCE(cs.is_active, true))
    INTO v_slot_found, v_class_id, v_dow, v_specific, v_slot_off
  FROM public.class_schedule cs
  WHERE cs.id = p_schedule_id;

  rule := 'on_schedule'; rule_order := 1;
  message := 'This class is no longer on the schedule.';
  status := CASE WHEN v_slot_found THEN 'pass' ELSE 'fail' END;
  RETURN NEXT;

  rule := 'runs_on_date'; rule_order := 2;
  message := 'This class doesn''t run on that date.';
  status := CASE
    WHEN v_slot_found IS NULL THEN 'skip'
    WHEN v_slot_off
      OR (v_specific IS NOT NULL AND p_booking_date <> v_specific)
      OR (v_specific IS NULL AND EXTRACT(DOW FROM p_booking_date)::int <> v_dow)
      OR EXISTS (
           SELECT 1 FROM public.schedule_overrides o
           WHERE o.schedule_id = p_schedule_id
             AND o.override_date = p_booking_date
             AND (o.override_type = 'cancelled' OR COALESCE(o.is_cancelled, false))
         )
      THEN 'fail'
    ELSE 'pass'
  END;
  RETURN NEXT;

  v_package := v_slot_found IS NOT NULL AND v_class_id IS NOT NULL AND NOT COALESCE(p_coach_self, false);
  IF v_package THEN
    SELECT (lower(COALESCE(c.class_type, '')) LIKE '%kids%' OR lower(COALESCE(c.name, '')) LIKE '%kids%')
      INTO v_class_kids
    FROM public.classes c
    WHERE c.id = v_class_id;
    v_class_kids := COALESCE(v_class_kids, false);

    SELECT count(*),
           count(*) FILTER (WHERE a.audience_ok),
           count(*) FILTER (WHERE a.audience_ok AND a.access_ok)
      INTO v_usable, v_audience_ok, v_covers
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
    CROSS JOIN LATERAL (
      SELECT
        (mp.target_audience IS NULL
          OR (lower(trim(mp.target_audience)) IN ('kids', 'kid')) = v_class_kids) AS audience_ok,
        (jsonb_array_length(COALESCE(mp.class_access, '[]'::jsonb)) = 0
          OR COALESCE(mp.class_access, '[]'::jsonb) ? v_class_id::text) AS access_ok
    ) a
    WHERE ( (p_user_id   IS NOT NULL AND um.user_id   = p_user_id)
         OR (p_member_id IS NOT NULL AND um.member_id = p_member_id) )
      AND um.status = 'active'
      AND (um.start_date IS NULL OR um.start_date <= p_booking_date)
      AND CASE
            WHEN mp.plan_type IN ('daily_pass', 'trial')
              THEN COALESCE(um.bookings_remaining, 0) > 0
                   AND (um.end_date IS NULL OR um.end_date >= v_today)
            ELSE um.end_date IS NOT NULL AND um.end_date >= v_today
          END;
  END IF;

  rule := 'active_membership'; rule_order := 3;
  message := 'You need an active membership to book classes.';
  status := CASE WHEN NOT v_package THEN 'skip' WHEN v_usable = 0 THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'plan_audience'; rule_order := 4;
  message := 'Your plan doesn''t cover this class.';
  status := CASE WHEN NOT v_package OR v_usable = 0 THEN 'skip' WHEN v_audience_ok = 0 THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'class_access'; rule_order := 5;
  message := 'Your membership is not eligible for this class.';
  status := CASE WHEN NOT v_package OR v_usable = 0 OR v_audience_ok = 0 THEN 'skip' WHEN v_covers = 0 THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  SELECT w.starts_at INTO v_starts
  FROM public.booking_session_window(p_schedule_id, p_booking_date, NULL) w;
  rule := 'not_started'; rule_order := 6;
  message := 'This class has already started.';
  status := CASE WHEN v_slot_found IS NULL THEN 'skip' WHEN v_starts IS NOT NULL AND v_starts <= now() THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  SELECT public.effective_class_capacity(COALESCE(c.max_capacity, c.capacity)) INTO v_capacity
  FROM public.classes c
  WHERE c.id = v_class_id;
  IF v_capacity IS NOT NULL AND v_capacity > 0 THEN
    SELECT count(*) INTO v_taken
    FROM public.bookings b
    WHERE b.schedule_id = p_schedule_id
      AND b.booking_date = p_booking_date
      AND b.status IN ('confirmed', 'attended');
  END IF;
  rule := 'capacity'; rule_order := 7;
  message := 'This class is at full capacity.';
  status := CASE WHEN v_slot_found IS NULL THEN 'skip' WHEN v_capacity > 0 AND v_taken >= v_capacity THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'daily_pass'; rule_order := 8;
  message := 'Daily pass already used for one class.';
  status := CASE WHEN v_slot_found IS NULL THEN 'skip'
                 WHEN public.booking_daily_pass_used(p_user_id, p_member_id, p_schedule_id) THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'trial_quota'; rule_order := 9;
  message := 'Your free trial sessions are all used up.';
  status := CASE WHEN v_slot_found IS NULL THEN 'skip'
                 WHEN public.booking_trial_used_up(p_user_id, p_member_id, p_schedule_id, p_booking_date) THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  -- Their own row for this session, and how often they cancelled it.
  SELECT max(b.member_cancel_count) INTO v_cancels
  FROM public.bookings b
  WHERE b.schedule_id = p_schedule_id
    AND b.booking_date = p_booking_date
    AND ( (p_user_id   IS NOT NULL AND b.user_id   = p_user_id)
       OR (p_member_id IS NOT NULL AND b.member_id = p_member_id) );
  rule := 'cancel_limit'; rule_order := 12;
  message := 'You have cancelled this session 5 times. Message the academy on WhatsApp if you want to join.';
  status := CASE WHEN COALESCE(v_cancels, 0) >= 5 THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;
END;
$$;

-- 5. The member rules on a re-book
-- Same as before; on a re-book (UPDATE) the last cancel's columns stay, and a new row starts with
-- no member cancels.
CREATE OR REPLACE FUNCTION "public"."fn_enforce_member_booking_rules"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_refusal text;
BEGIN
  IF public.booking_write_is_privileged() THEN
    RETURN NEW;
  END IF;

  IF NEW.status IS DISTINCT FROM 'confirmed' THEN
    RAISE EXCEPTION 'A new booking must start as confirmed.'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.schedule_id IS NULL THEN
    RAISE EXCEPTION 'A booking must be for a scheduled class.'
      USING ERRCODE = 'check_violation';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended('booking-seat:' || NEW.schedule_id::text || ':' || NEW.booking_date::text, 0)
  );

  SELECT c.message INTO v_refusal
  FROM public.member_booking_rule_checks(
         NEW.user_id, NEW.member_id, NEW.schedule_id, NEW.booking_date,
         NEW.user_id IS NOT NULL AND NEW.user_id = auth.uid() AND public.is_active_coach(auth.uid())
       ) c
  WHERE c.status = 'fail' AND c.rule NOT IN ('daily_pass', 'trial_quota')
  ORDER BY c.rule_order
  LIMIT 1;
  IF v_refusal IS NOT NULL THEN
    RAISE EXCEPTION '%', v_refusal
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT cs.class_id INTO NEW.class_id
  FROM public.class_schedule cs
  WHERE cs.id = NEW.schedule_id;

  NEW.class_name_snapshot      := NULL;
  NEW.coach_name_snapshot      := NULL;
  NEW.class_time_snapshot      := NULL;
  NEW.training_format_snapshot := NULL;

  NEW.booked_by     := auth.uid();
  NEW.is_manual     := false;
  NEW.checked_in_at := NULL;

  IF TG_OP = 'INSERT' THEN
    NEW.cancelled_at        := NULL;
    NEW.cancelled_by        := NULL;
    NEW.cancel_reason       := NULL;
    NEW.late_cancel         := false;
    NEW.member_cancel_count := 0;
  END IF;

  RETURN NEW;
END;
$$;

-- 6. A re-book starts like a new booking
-- Runs first of the re-book triggers (trg_rebook_begin sorts before trg_rebook_enforce_*): the time of
-- the latest booking, its booker for staff (the member rules set a member's own), and fresh
-- snapshots for a session that has not started - a started one keeps what it recorded, as everywhere.
CREATE OR REPLACE FUNCTION public.fn_begin_rebooking()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_starts timestamptz;
BEGIN
  NEW.created_at    := now();
  NEW.checked_in_at := NULL;

  IF NEW.schedule_id IS NOT NULL THEN
    SELECT cs.class_id INTO NEW.class_id FROM public.class_schedule cs WHERE cs.id = NEW.schedule_id;

    SELECT w.starts_at INTO v_starts
    FROM public.booking_session_window(NEW.schedule_id, NEW.booking_date, NULL) w;
    IF COALESCE(v_starts, NEW.booking_date::timestamp AT TIME ZONE 'Asia/Jakarta') > now() THEN
      NEW.class_name_snapshot      := NULL;
      NEW.coach_name_snapshot      := NULL;
      NEW.class_time_snapshot      := NULL;
      NEW.training_format_snapshot := NULL;
    END IF;
  END IF;

  IF auth.uid() IS NOT NULL AND public.can_write_admin_table(auth.uid(), 'bookings') THEN
    NEW.booked_by := auth.uid();
    NEW.is_manual := true;
  END IF;

  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.fn_begin_rebooking() IS
  'A cancelled booking turned back to confirmed starts like a new one: booking time now, staff as the booker, fresh snapshots unless the session has started. The INSERT triggers run on the same update after it.';

REVOKE ALL ON FUNCTION public.fn_begin_rebooking() FROM PUBLIC, anon, authenticated;

-- 7. guard_booking_user_update: a member may book their cancelled row again; a member cancel is counted
CREATE OR REPLACE FUNCTION "public"."guard_booking_user_update"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_starts  timestamptz;
  v_refusal text;
BEGIN
  IF public.booking_write_is_privileged() THEN
    IF pg_trigger_depth() = 1
       AND auth.uid() IS NOT NULL
       AND OLD.status = 'confirmed'
       AND NEW.status IN ('attended', 'checked_in') THEN
      SELECT w.starts_at INTO v_starts
      FROM public.booking_session_window(OLD.schedule_id, OLD.booking_date, OLD.class_time_snapshot) w;

      IF now() < COALESCE(v_starts, OLD.booking_date::timestamp AT TIME ZONE 'Asia/Jakarta') THEN
        RAISE EXCEPTION 'Check-in opens when the class starts.'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  -- Which session this is, and whose, is fixed when it is booked.
  NEW.user_id      := OLD.user_id;
  NEW.member_id    := OLD.member_id;
  NEW.schedule_id  := OLD.schedule_id;
  NEW.class_id     := OLD.class_id;
  NEW.booking_date := OLD.booking_date;
  NEW.coach_id     := OLD.coach_id;

  -- Staff-managed fields.
  NEW.late_cancel    := OLD.late_cancel;
  NEW.cancelled_by   := OLD.cancelled_by;
  NEW.cancel_reason  := OLD.cancel_reason;
  NEW.cancelled_at   := OLD.cancelled_at;
  NEW.checked_in_at  := OLD.checked_in_at;
  NEW.is_manual      := OLD.is_manual;
  NEW.booked_by      := OLD.booked_by;
  NEW.member_cancel_count      := OLD.member_cancel_count;
  NEW.coach_name_snapshot      := OLD.coach_name_snapshot;
  NEW.class_name_snapshot      := OLD.class_name_snapshot;
  NEW.class_time_snapshot      := OLD.class_time_snapshot;
  NEW.training_format_snapshot := OLD.training_format_snapshot;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'confirmed' AND NEW.status IN ('cancelled', 'attended') THEN
      IF NEW.status = 'cancelled' THEN
        SELECT w.starts_at INTO v_starts
        FROM public.booking_session_window(OLD.schedule_id, OLD.booking_date, OLD.class_time_snapshot) w;

        IF v_starts IS NOT NULL AND v_starts - now() <= interval '4 hours' THEN
          RAISE EXCEPTION 'Bookings can only be cancelled more than 4 hours before class starts.'
            USING ERRCODE = 'check_violation';
        END IF;
        -- Their own cancel: it replaces the trace of an earlier one and counts toward the limit.
        NEW.cancelled_at        := now();
        NEW.cancelled_by        := auth.uid();
        NEW.cancel_reason       := NULL;
        NEW.late_cancel         := false;
        NEW.member_cancel_count := OLD.member_cancel_count + 1;
      ELSE
        -- The check-in window: the first failing rule, in order (admin_why_cant_check_in reads the same rows).
        SELECT c.message INTO v_refusal
        FROM public.member_check_in_rule_checks(OLD.schedule_id, OLD.booking_date, OLD.class_time_snapshot, now()) c
        WHERE c.status = 'fail'
        ORDER BY c.rule_order
        LIMIT 1;

        IF v_refusal IS NOT NULL THEN
          RAISE EXCEPTION '%', v_refusal USING ERRCODE = 'check_violation';
        END IF;
        NEW.checked_in_at := now();
      END IF;
    ELSIF OLD.status = 'cancelled' AND NEW.status = 'confirmed' THEN
      -- Booking it again: the re-book triggers that follow run the member rules, the cancel
      -- limit and the quotas, and write the booker, the time and fresh snapshots.
      NULL;
    ELSE
      -- Marking absent, reversing a check-in, turning a no-show back: staff only.
      NEW.status := OLD.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 8. The INSERT-only triggers also run on cancelled → confirmed
-- BEFORE triggers fire by name: trg_guard_booking_user_update, then trg_rebook_begin, then the same
-- functions in the same order as on INSERT, then trg_sync_member_id and update_bookings_updated_at.
-- The quota counts read the table, where the row is still cancelled, so they never count the row itself.
DROP TRIGGER IF EXISTS trg_rebook_begin ON public.bookings;
CREATE TRIGGER trg_rebook_begin
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.fn_begin_rebooking();

DROP TRIGGER IF EXISTS trg_rebook_enforce_daily_pass_quota ON public.bookings;
CREATE TRIGGER trg_rebook_enforce_daily_pass_quota
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.fn_enforce_daily_pass_quota();

DROP TRIGGER IF EXISTS trg_rebook_enforce_member_booking_rules ON public.bookings;
CREATE TRIGGER trg_rebook_enforce_member_booking_rules
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.fn_enforce_member_booking_rules();

DROP TRIGGER IF EXISTS trg_rebook_enforce_trial_quota ON public.bookings;
CREATE TRIGGER trg_rebook_enforce_trial_quota
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.fn_enforce_trial_quota();

DROP TRIGGER IF EXISTS trg_rebook_populate_booking_snapshots ON public.bookings;
CREATE TRIGGER trg_rebook_populate_booking_snapshots
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.fn_populate_booking_snapshots();

DROP TRIGGER IF EXISTS trg_rebook_special_class_name_snapshot ON public.bookings;
CREATE TRIGGER trg_rebook_special_class_name_snapshot
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.fn_special_class_name_snapshot();

DROP TRIGGER IF EXISTS trg_rebook_admin_notify_booking_created ON public.bookings;
CREATE TRIGGER trg_rebook_admin_notify_booking_created
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.fn_admin_notify_booking_created();

DROP TRIGGER IF EXISTS trg_rebook_notify_booking_confirmed ON public.bookings;
CREATE TRIGGER trg_rebook_notify_booking_confirmed
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.notify_booking_confirmed();

DROP TRIGGER IF EXISTS trg_rebook_notify_friends_booked ON public.bookings;
CREATE TRIGGER trg_rebook_notify_friends_booked
  AFTER UPDATE OF status ON public.bookings
  FOR EACH ROW WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.fn_notify_friends_booked();

-- 9. A member's own booking and cancel are written into the history by the database
-- Staff writes (admin_book_sessions, admin_set_booking_status, the session-cancel paths) log their own
-- event; this logs only what is not privileged - a member, a coach booking themself, a guardian.
CREATE OR REPLACE FUNCTION public.fn_log_member_booking_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.booking_write_is_privileged() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'confirmed' THEN
      INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
      VALUES (NEW.id, auth.uid(), 'created', NULL, 'confirmed', 'Booked by member');
    END IF;
  ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
    IF OLD.status = 'cancelled' AND NEW.status = 'confirmed' THEN
      -- A re-book is a booking: the history reads Booked → Cancelled → Booked.
      INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
      VALUES (NEW.id, auth.uid(), 'created', 'cancelled', 'confirmed', 'Booked by member');
    ELSIF NEW.status = 'cancelled' THEN
      INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
      VALUES (NEW.id, auth.uid(), 'cancelled', OLD.status, 'cancelled', 'Cancelled by member');
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

COMMENT ON FUNCTION public.fn_log_member_booking_event() IS
  'Writes the booking_events row of a member''s own booking, re-book and cancel (not of staff writes, which log their own), so that history is never best-effort.';

REVOKE ALL ON FUNCTION public.fn_log_member_booking_event() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_log_member_booking_event ON public.bookings;
CREATE TRIGGER trg_log_member_booking_event
  AFTER INSERT OR UPDATE OF status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.fn_log_member_booking_event();

-- 10. The member's one booking path
-- p_member_id: the child a guardian books for; NULL books the signed-in account itself.
CREATE OR REPLACE FUNCTION public.member_book_session(p_schedule_id uuid, p_booking_date date, p_member_id uuid DEFAULT NULL)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid    uuid := auth.uid();
  v_id     uuid;
  v_status text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- One try at a time for this person and session; the row itself is locked below.
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'booking-person:' || COALESCE(p_member_id, v_uid)::text || ':' || p_schedule_id::text || ':' || p_booking_date::text, 0));

  SELECT b.id, b.status INTO v_id, v_status
    FROM public.bookings b
   WHERE b.schedule_id = p_schedule_id
     AND b.booking_date = p_booking_date
     AND CASE WHEN p_member_id IS NULL THEN b.user_id = v_uid ELSE b.member_id = p_member_id END
   FOR UPDATE;

  IF v_id IS NULL THEN
    INSERT INTO public.bookings (user_id, member_id, schedule_id, class_id, booking_date, status, booked_by)
    VALUES (CASE WHEN p_member_id IS NULL THEN v_uid END, p_member_id, p_schedule_id,
            (SELECT cs.class_id FROM public.class_schedule cs WHERE cs.id = p_schedule_id),
            p_booking_date, 'confirmed', v_uid)
    RETURNING id INTO v_id;
  ELSIF v_status = 'cancelled' THEN
    UPDATE public.bookings SET status = 'confirmed' WHERE id = v_id
    RETURNING status INTO v_status;
    IF v_status IS DISTINCT FROM 'confirmed' THEN
      RAISE EXCEPTION 'This booking can no longer be booked again.'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    -- Confirmed, attended or marked absent: only a cancelled booking comes back.
    RAISE EXCEPTION 'You''ve already booked this class.'
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN v_id;
END;
$function$;

COMMENT ON FUNCTION public.member_book_session(uuid, date, uuid) IS
  'A member''s (or a guardian''s, for p_member_id) booking of one session on one date: inserts it, or turns their cancelled booking back to confirmed, or refuses "already booked". SECURITY INVOKER: RLS and the bookings triggers decide.';

REVOKE ALL ON FUNCTION public.member_book_session(uuid, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_book_session(uuid, date, uuid) TO authenticated, service_role;

-- 11. Book Members brings a cancelled booking back
CREATE OR REPLACE FUNCTION "public"."admin_book_sessions"("p_schedule_id" "uuid", "p_start_date" "date", "p_week_count" integer, "p_user_ids" "uuid"[] DEFAULT '{}'::"uuid"[], "p_member_ids" "uuid"[] DEFAULT '{}'::"uuid"[], "p_capacity_override" boolean DEFAULT false) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_class                uuid;
  v_slot_date            date;
  v_capacity             int;
  v_booked_count         int;
  v_date                 date;
  v_week                 int;
  v_kind                 text;
  v_id                   uuid;
  v_booking_id           uuid;
  v_existing_id          uuid;
  v_existing_status      text;
  v_refusal              text;
  v_people               jsonb;
  v_person               jsonb;
  v_total_created        int := 0;
  v_total_skipped        int := 0;
  v_total_not_in_package int := 0;
  v_total_no_package     int := 0;
  v_total_guardian       int := 0;
  v_total_duplicate      int := 0;
  v_total_full           int := 0;
  v_date_created         int;
  v_date_skipped         int;
  v_dates_arr            jsonb := '[]'::jsonb;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'bookings') THEN
    RAISE EXCEPTION 'Not permitted: admin access, or a sub-admin grant covering bookings, is required';
  END IF;

  IF p_week_count IS NULL OR p_week_count < 1 OR p_week_count > 12 THEN
    RAISE EXCEPTION 'week_count must be between 1 and 12';
  END IF;

  -- Accounts first, then child members, each once, in the order given.
  SELECT COALESCE(jsonb_agg(p ORDER BY ord), '[]'::jsonb) INTO v_people
    FROM (
      SELECT DISTINCT ON (kind, id) jsonb_build_object('kind', kind, 'id', id) AS p, ord
        FROM (
          SELECT 'user' AS kind, u.id, u.ord FROM unnest(COALESCE(p_user_ids, '{}'::uuid[])) WITH ORDINALITY AS u(id, ord)
          UNION ALL
          SELECT 'member', m.id, 100000 + m.ord FROM unnest(COALESCE(p_member_ids, '{}'::uuid[])) WITH ORDINALITY AS m(id, ord)
        ) x
       WHERE id IS NOT NULL
       ORDER BY kind, id, ord
    ) y;

  IF jsonb_array_length(v_people) = 0 THEN
    RETURN jsonb_build_object('total_created', 0, 'total_skipped', 0, 'total_not_in_package', 0,
                              'total_no_package', 0, 'total_guardian', 0, 'total_duplicate', 0,
                              'total_full', 0, 'dates', '[]'::jsonb);
  END IF;

  SELECT cs.class_id, cs.specific_date INTO v_class, v_slot_date
    FROM public.class_schedule cs WHERE cs.id = p_schedule_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Schedule slot not found';
  END IF;

  IF v_slot_date IS NOT NULL AND (p_week_count > 1 OR p_start_date <> v_slot_date) THEN
    RAISE EXCEPTION 'This class runs on % only, so it can only be booked for that date.', to_char(v_slot_date, 'Mon DD, YYYY')
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT public.effective_class_capacity(COALESCE(c.max_capacity, c.capacity))
    INTO v_capacity
    FROM public.classes c
   WHERE c.id = v_class;

  FOR v_week IN 0..(p_week_count - 1) LOOP
    v_date := p_start_date + (v_week * 7);
    v_date_created := 0;
    v_date_skipped := 0;

    SELECT COUNT(*) INTO v_booked_count
      FROM public.bookings
     WHERE schedule_id = p_schedule_id
       AND booking_date = v_date
       AND status <> 'cancelled';

    FOR v_person IN SELECT * FROM jsonb_array_elements(v_people) LOOP
      v_kind := v_person->>'kind';
      v_id   := (v_person->>'id')::uuid;

      v_refusal := CASE WHEN v_kind = 'user'
                        THEN public.admin_booking_refusal(v_id, NULL, p_schedule_id, v_date)
                        ELSE public.admin_booking_refusal(NULL, v_id, p_schedule_id, v_date) END;
      IF v_refusal IS NOT NULL THEN
        v_date_skipped  := v_date_skipped  + 1;
        v_total_skipped := v_total_skipped + 1;
        IF v_refusal = 'no_package' THEN
          v_total_no_package := v_total_no_package + 1;
        ELSIF v_refusal = 'guardian_not_verified' THEN
          v_total_guardian := v_total_guardian + 1;
        ELSE
          v_total_not_in_package := v_total_not_in_package + 1;
        END IF;
        CONTINUE;
      END IF;

      -- Their one row for this session, if any: a live one is a duplicate, a cancelled one comes back.
      v_existing_id := NULL;
      v_existing_status := NULL;
      SELECT b.id, b.status INTO v_existing_id, v_existing_status
        FROM public.bookings b
       WHERE b.schedule_id  = p_schedule_id
         AND b.booking_date = v_date
         AND ((v_kind = 'user' AND b.user_id = v_id) OR (v_kind = 'member' AND b.member_id = v_id))
       ORDER BY (b.status <> 'cancelled') DESC
       LIMIT 1
       FOR UPDATE;

      IF v_existing_id IS NOT NULL AND v_existing_status <> 'cancelled' THEN
        v_date_skipped    := v_date_skipped    + 1;
        v_total_skipped   := v_total_skipped   + 1;
        v_total_duplicate := v_total_duplicate + 1;
        CONTINUE;
      END IF;

      IF NOT COALESCE(p_capacity_override, false)
         AND COALESCE(v_capacity, 0) > 0
         AND v_booked_count >= v_capacity
      THEN
        v_date_skipped  := v_date_skipped  + 1;
        v_total_skipped := v_total_skipped + 1;
        v_total_full    := v_total_full    + 1;
        CONTINUE;
      END IF;

      IF v_existing_id IS NOT NULL THEN
        UPDATE public.bookings
           SET status = 'confirmed', class_id = v_class, is_manual = true, booked_by = auth.uid()
         WHERE id = v_existing_id
        RETURNING id INTO v_booking_id;
      ELSIF v_kind = 'user' THEN
        INSERT INTO public.bookings (user_id, class_id, schedule_id, booking_date, status, is_manual, booked_by)
        VALUES (v_id, v_class, p_schedule_id, v_date, 'confirmed', true, auth.uid())
        RETURNING id INTO v_booking_id;
      ELSE
        INSERT INTO public.bookings (member_id, user_id, class_id, schedule_id, booking_date, status, is_manual, booked_by)
        VALUES (v_id, NULL, v_class, p_schedule_id, v_date, 'confirmed', true, auth.uid())
        RETURNING id INTO v_booking_id;
      END IF;

      INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
      VALUES (v_booking_id, auth.uid(), 'created', v_existing_status, 'confirmed',
              CASE WHEN p_week_count > 1 THEN 'Recurring booking by admin' ELSE 'Manually booked by admin' END);

      v_booked_count  := v_booked_count  + 1;
      v_date_created  := v_date_created  + 1;
      v_total_created := v_total_created + 1;
    END LOOP;

    v_dates_arr := v_dates_arr || jsonb_build_array(jsonb_build_object(
      'date', v_date::text, 'created', v_date_created, 'skipped', v_date_skipped));
  END LOOP;

  RETURN jsonb_build_object(
    'total_created',        v_total_created,
    'total_skipped',        v_total_skipped,
    'total_not_in_package', v_total_not_in_package,
    'total_no_package',     v_total_no_package,
    'total_guardian',       v_total_guardian,
    'total_duplicate',      v_total_duplicate,
    'total_full',           v_total_full,
    'dates',                v_dates_arr
  );
END;
$$;
