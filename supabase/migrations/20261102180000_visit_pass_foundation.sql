-- Visit Pass: one structure for every package (membership_plans). booking_limit = the credits (1–20,
-- NULL = counted by time); validity = duration_days OR duration_months (both NULL = unlimited);
-- sale_channel public | admin_only. Daily Pass and Free Trial become visit passes; a free trial is a
-- visit pass with price 0. A visit pass is always its own membership row and never starts in the past.
-- bookings.membership_id = the package that paid: a running time-based package that opens the class
-- costs no credit, else the visit pass with credits left that ends soonest (booking_package_choice, read
-- by the booking trigger, the member's rule checks and the admin's refusal alike). bookings_remaining =
-- booking_limit - bookings on the membership that are not cancelled or were cancelled late.
--
-- Data: bookings an active Daily Pass / Trial paid for are linked and recounted; nothing else is
-- rewritten. Safe to run twice, except the data move, which is guarded by the plan_type it moves from.

-- 1. One package structure

ALTER TABLE public.membership_plans DROP CONSTRAINT IF EXISTS membership_plans_plan_type_check;
ALTER TABLE public.membership_plans DROP CONSTRAINT IF EXISTS membership_plans_booking_limit_check;

ALTER TABLE public.membership_plans
  ADD COLUMN IF NOT EXISTS sale_channel text NOT NULL DEFAULT 'public';

-- A zero is "no validity of this kind", not "valid for 0 days".
UPDATE public.membership_plans
   SET duration_months = NULLIF(duration_months, 0),
       duration_days   = NULLIF(duration_days, 0);

-- Daily Pass: one credit, valid for the day after it starts (what invoice_apply_membership gave it: start + 1).
UPDATE public.membership_plans
   SET plan_type = 'visit_pass', booking_limit = 1, duration_days = 1, duration_months = NULL,
       sale_channel = 'public'
 WHERE plan_type = 'daily_pass';

-- Free Trial: a free, admin-only visit pass with the credits it had; its validity stays as it was.
UPDATE public.membership_plans
   SET plan_type = 'visit_pass', booking_limit = COALESCE(booking_limit, 3), price = 0,
       sale_channel = 'admin_only'
 WHERE plan_type = 'trial';

-- Monthly packages keep calendar months (the day count they also carried was never read).
UPDATE public.membership_plans
   SET duration_days = NULL
 WHERE plan_type = 'monthly' AND duration_months IS NOT NULL;

ALTER TABLE public.membership_plans
  DROP CONSTRAINT IF EXISTS membership_plans_sale_channel_check,
  DROP CONSTRAINT IF EXISTS membership_plans_credits_match_type,
  DROP CONSTRAINT IF EXISTS membership_plans_one_validity_unit,
  DROP CONSTRAINT IF EXISTS membership_plans_validity_positive;

ALTER TABLE public.membership_plans
  ADD CONSTRAINT membership_plans_plan_type_check
    CHECK (plan_type = ANY (ARRAY['monthly'::text, 'visit_pass'::text])),
  ADD CONSTRAINT membership_plans_booking_limit_check
    CHECK (booking_limit IS NULL OR (booking_limit >= 1 AND booking_limit <= 20)),
  ADD CONSTRAINT membership_plans_credits_match_type
    CHECK ((plan_type = 'visit_pass') = (booking_limit IS NOT NULL)),
  ADD CONSTRAINT membership_plans_one_validity_unit
    CHECK (duration_days IS NULL OR duration_months IS NULL),
  ADD CONSTRAINT membership_plans_validity_positive
    CHECK ((duration_days IS NULL OR duration_days > 0) AND (duration_months IS NULL OR duration_months > 0)),
  ADD CONSTRAINT membership_plans_sale_channel_check
    CHECK (sale_channel = ANY (ARRAY['public'::text, 'admin_only'::text]));

COMMENT ON COLUMN public.membership_plans.booking_limit IS
  'the credits of a visit pass (1–20); NULL = counted by time (monthly). 1 credit = 1 session.';
COMMENT ON COLUMN public.membership_plans.duration_days IS
  'validity in days from the start (visit passes). Never together with duration_months; both NULL = unlimited.';
COMMENT ON COLUMN public.membership_plans.duration_months IS
  'Validity in calendar months from the start (monthly packages). Never together with duration_days; both NULL = unlimited.';
COMMENT ON COLUMN public.membership_plans.sale_channel IS
  'public = sold on Pricing / the member portal; admin_only = granted or recorded by an admin (Free Trial).';

-- 2. bookings.membership_id

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS membership_id uuid REFERENCES public.user_memberships(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_membership_id ON public.bookings (membership_id) WHERE membership_id IS NOT NULL;

COMMENT ON COLUMN public.bookings.membership_id IS
  'the package that paid for this booking (a time-based one costs no credit); NULL for a coach, an open session, or a booking made before the Visit Pass. Set only by fn_pick_booking_package.';

-- 3. Helpers

-- A free trial is a visit pass with price 0. The TypeScript twin is isFreeTrial.
CREATE OR REPLACE FUNCTION public.is_free_trial_plan(p_plan_type text, p_price numeric)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT p_plan_type = 'visit_pass' AND COALESCE(p_price, 0) = 0;
$function$;

-- The last day a package started on p_start is valid: start + days, start + months, or NULL (unlimited).
CREATE OR REPLACE FUNCTION public.plan_end_date(p_plan_id uuid, p_start date)
RETURNS date
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
           WHEN mp.duration_days   IS NOT NULL THEN p_start + mp.duration_days
           WHEN mp.duration_months IS NOT NULL THEN (p_start + make_interval(months => mp.duration_months))::date
         END
    FROM public.membership_plans mp
   WHERE mp.id = p_plan_id;
$function$;

-- Does this package's class list open the class? (An empty list opens every class.)
CREATE OR REPLACE FUNCTION public.plan_opens_class(p_plan_id uuid, p_class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT COALESCE(
           jsonb_array_length(COALESCE(mp.class_access, '[]'::jsonb)) = 0
           OR COALESCE(mp.class_access, '[]'::jsonb) ? p_class_id::text,
           false)
    FROM public.membership_plans mp
   WHERE mp.id = p_plan_id;
$function$;

-- The pass_ends refusal's sentence. The date reads "2 Dec"; the browser repeats it (visitPassEndsMessage).
CREATE OR REPLACE FUNCTION public.visit_pass_ends_message(p_end date)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $function$
  SELECT 'Your Visit Pass ends on ' || to_char(p_end, 'FMDD Mon') || '. Choose a class on or before that date.';
$function$;

-- The credits a membership has used: bookings on it that are not cancelled, or were cancelled late.
-- late_cancel is read only with status = 'cancelled'. p_exclude_booking leaves one row out (the row being re-booked).
CREATE OR REPLACE FUNCTION public.membership_credits_used(p_membership_id uuid, p_exclude_booking uuid DEFAULT NULL)
RETURNS integer
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT count(*)::integer
    FROM public.bookings b
   WHERE b.membership_id = p_membership_id
     AND (p_exclude_booking IS NULL OR b.id <> p_exclude_booking)
     AND (b.status IS DISTINCT FROM 'cancelled' OR COALESCE(b.late_cancel, false));
$function$;

-- bookings_remaining = booking_limit - credits used (visit passes only; a time-based package keeps NULL).
CREATE OR REPLACE FUNCTION public.membership_recount(p_membership_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_limit integer;
  v_new   integer;
BEGIN
  SELECT mp.booking_limit INTO v_limit
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
   WHERE um.id = p_membership_id;
  IF v_limit IS NULL THEN
    RETURN;
  END IF;

  v_new := GREATEST(v_limit - public.membership_credits_used(p_membership_id), 0);
  UPDATE public.user_memberships
     SET bookings_remaining = v_new
   WHERE id = p_membership_id
     AND bookings_remaining IS DISTINCT FROM v_new;
END;
$function$;

-- A person's one booking row for a session, cancelled or not.
CREATE OR REPLACE FUNCTION public.booking_session_row(p_user_id uuid, p_member_id uuid, p_schedule_id uuid, p_booking_date date)
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT b.id
    FROM public.bookings b
   WHERE b.schedule_id = p_schedule_id
     AND b.booking_date = p_booking_date
     AND ( (p_user_id   IS NOT NULL AND b.user_id   = p_user_id)
        OR (p_member_id IS NOT NULL AND b.member_id = p_member_id) )
   LIMIT 1;
$function$;

-- Which package pays for a booking. The one place the rule lives; the booking trigger, the member's
-- rule checks and the admin's refusal all ask it.
--  pay_membership_id: the package that pays (NULL for a coach, an open session, or when refused)
--  refusal: NULL, or one of
--      no_package     - no package of theirs is running
--      not_in_package - packages run, but none opens this class
--      no_visits      - a visit pass opens the class, but every one is out of visits
--      pass_ends      - visit passes with visits left end before this date (pass_ends_on = the latest end)
-- A running time-based package that opens the class costs no credit; otherwise the visit pass with visits
-- left, the class in its list, the session date <= end_date, the soonest end date first (no end date last).
-- A package counts as running when it is active, started by the session date and not ended today.
CREATE OR REPLACE FUNCTION public.booking_package_choice(
  p_user_id uuid, p_member_id uuid, p_class_id uuid, p_booking_date date, p_exclude_booking uuid DEFAULT NULL)
RETURNS TABLE(pay_membership_id uuid, refusal text, pass_ends_on date)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_today       date := public.jakarta_today();
  r             record;
  v_timed       uuid;
  v_timed_any   boolean;
  v_passes      integer := 0;
  v_opening     integer := 0;
  v_with_visits integer := 0;
  v_latest_end  date;
BEGIN
  IF p_class_id IS NULL OR (p_user_id IS NOT NULL AND public.is_active_coach(p_user_id)) THEN
    RETURN QUERY SELECT NULL::uuid, NULL::text, NULL::date;
    RETURN;
  END IF;

  -- A running time-based package that opens the class: no credit.
  SELECT um.id INTO v_timed
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
   WHERE ( (p_user_id   IS NOT NULL AND um.user_id   = p_user_id)
        OR (p_member_id IS NOT NULL AND um.member_id = p_member_id) )
     AND um.status = 'active'
     AND (um.start_date IS NULL OR um.start_date <= p_booking_date)
     AND (um.end_date IS NULL OR um.end_date >= v_today)
     AND mp.booking_limit IS NULL
     AND public.plan_opens_class(mp.id, p_class_id)
   ORDER BY um.end_date NULLS LAST, um.start_date NULLS FIRST, um.created_at
   LIMIT 1;
  IF v_timed IS NOT NULL THEN
    RETURN QUERY SELECT v_timed, NULL::text, NULL::date;
    RETURN;
  END IF;

  -- The visit passes, the one that ends soonest first.
  FOR r IN
    SELECT um.id, um.end_date, mp.booking_limit AS lim, public.plan_opens_class(mp.id, p_class_id) AS opens
      FROM public.user_memberships um
      JOIN public.membership_plans mp ON mp.id = um.plan_id
     WHERE ( (p_user_id   IS NOT NULL AND um.user_id   = p_user_id)
          OR (p_member_id IS NOT NULL AND um.member_id = p_member_id) )
       AND um.status = 'active'
       AND (um.start_date IS NULL OR um.start_date <= p_booking_date)
       AND (um.end_date IS NULL OR um.end_date >= v_today)
       AND mp.booking_limit IS NOT NULL
     ORDER BY um.end_date NULLS LAST, um.start_date NULLS FIRST, um.created_at
  LOOP
    v_passes := v_passes + 1;
    CONTINUE WHEN NOT COALESCE(r.opens, false);
    v_opening := v_opening + 1;
    IF r.lim - public.membership_credits_used(r.id, p_exclude_booking) > 0 THEN
      v_with_visits := v_with_visits + 1;
      IF r.end_date IS NULL OR p_booking_date <= r.end_date THEN
        RETURN QUERY SELECT r.id, NULL::text, NULL::date;
        RETURN;
      END IF;
      v_latest_end := GREATEST(v_latest_end, r.end_date);
    END IF;
  END LOOP;

  IF v_passes = 0 THEN
    SELECT EXISTS (
             SELECT 1
               FROM public.user_memberships um
               JOIN public.membership_plans mp ON mp.id = um.plan_id
              WHERE ( (p_user_id   IS NOT NULL AND um.user_id   = p_user_id)
                   OR (p_member_id IS NOT NULL AND um.member_id = p_member_id) )
                AND um.status = 'active'
                AND (um.start_date IS NULL OR um.start_date <= p_booking_date)
                AND (um.end_date IS NULL OR um.end_date >= v_today)
                AND mp.booking_limit IS NULL)
      INTO v_timed_any;
    RETURN QUERY SELECT NULL::uuid, CASE WHEN v_timed_any THEN 'not_in_package' ELSE 'no_package' END, NULL::date;
  ELSIF v_opening = 0 THEN
    RETURN QUERY SELECT NULL::uuid, 'not_in_package'::text, NULL::date;
  ELSIF v_with_visits > 0 THEN
    RETURN QUERY SELECT NULL::uuid, 'pass_ends'::text, v_latest_end;
  ELSE
    RETURN QUERY SELECT NULL::uuid, 'no_visits'::text, NULL::date;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.booking_package_choice(uuid, uuid, uuid, date, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.membership_credits_used(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.membership_recount(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.booking_session_row(uuid, uuid, uuid, date) FROM PUBLIC, anon, authenticated;

-- 4. Link what the old quota rules counted, then recount

WITH legacy AS (
  SELECT b.id AS booking_id, um.id AS membership_id,
         row_number() OVER (
           PARTITION BY b.id
           ORDER BY um.end_date NULLS LAST, um.start_date DESC NULLS LAST, um.created_at DESC) AS rn
    FROM public.bookings b
    JOIN public.user_memberships um
      ON ( (b.member_id IS NOT NULL AND um.member_id = b.member_id)
        OR (b.user_id   IS NOT NULL AND um.user_id   = b.user_id) )
    JOIN public.membership_plans mp ON mp.id = um.plan_id AND mp.booking_limit IS NOT NULL
   WHERE um.status = 'active'
     AND b.status IS DISTINCT FROM 'cancelled'
     AND b.membership_id IS NULL
     AND NOT public.is_open_session(b.schedule_id)
     AND (um.start_date IS NULL OR b.booking_date >= um.start_date)
     -- the old Trial counted only inside its dates; the old Daily Pass counted everything after its start
     AND (mp.price > 0 OR um.end_date IS NULL OR b.booking_date <= um.end_date)
)
UPDATE public.bookings b
   SET membership_id = l.membership_id
  FROM legacy l
 WHERE l.rn = 1 AND b.id = l.booking_id;

DO $recount$
DECLARE
  r         record;
  v_changed integer := 0;
  v_after   integer;
BEGIN
  FOR r IN
    SELECT um.id, um.bookings_remaining AS before
      FROM public.user_memberships um
      JOIN public.membership_plans mp ON mp.id = um.plan_id
     WHERE mp.booking_limit IS NOT NULL AND um.status = 'active'
  LOOP
    PERFORM public.membership_recount(r.id);
    SELECT um.bookings_remaining INTO v_after FROM public.user_memberships um WHERE um.id = r.id;
    IF v_after IS DISTINCT FROM r.before THEN
      v_changed := v_changed + 1;
    END IF;
  END LOOP;
  RAISE NOTICE '% active visit-pass membership(s) had their remaining visits recounted to a different number', v_changed;
END;
$recount$;

-- 5. The booking triggers

DROP TRIGGER IF EXISTS trg_enforce_daily_pass_quota ON public.bookings;
DROP TRIGGER IF EXISTS trg_rebook_enforce_daily_pass_quota ON public.bookings;
DROP TRIGGER IF EXISTS trg_enforce_trial_quota ON public.bookings;
DROP TRIGGER IF EXISTS trg_rebook_enforce_trial_quota ON public.bookings;
DROP TRIGGER IF EXISTS trg_sync_daily_pass_remaining ON public.bookings;
DROP TRIGGER IF EXISTS trg_sync_trial_remaining ON public.bookings;

-- Picks the package that pays (and refuses when none can), on INSERT and on cancelled -> confirmed.
-- Named so it fires after trg_enforce_member_booking_rules, which has already run the member's rules.
CREATE OR REPLACE FUNCTION public.fn_pick_booking_package()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_class  uuid;
  v_choice record;
BEGIN
  -- Only this trigger says which package paid; whatever the writer sent is ignored.
  IF TG_OP = 'INSERT' THEN
    NEW.membership_id := NULL;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM 'cancelled' OR NEW.schedule_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT cs.class_id INTO v_class FROM public.class_schedule cs WHERE cs.id = NEW.schedule_id;

  -- Two bookings for the last visit at once: the second waits for the first to finish.
  PERFORM 1
     FROM public.user_memberships um
     JOIN public.membership_plans mp ON mp.id = um.plan_id
    WHERE ( (NEW.user_id   IS NOT NULL AND um.user_id   = NEW.user_id)
         OR (NEW.member_id IS NOT NULL AND um.member_id = NEW.member_id) )
      AND um.status = 'active'
      AND mp.booking_limit IS NOT NULL
      FOR UPDATE OF um;

  SELECT * INTO v_choice
    FROM public.booking_package_choice(
           NEW.user_id, NEW.member_id, v_class, NEW.booking_date,
           CASE WHEN TG_OP = 'UPDATE' THEN NEW.id END);

  IF v_choice.refusal = 'no_visits' THEN
    RAISE EXCEPTION 'Your Visit Pass has no visits left.'
      USING ERRCODE = 'check_violation';
  ELSIF v_choice.refusal = 'pass_ends' THEN
    RAISE EXCEPTION '%', public.visit_pass_ends_message(v_choice.pass_ends_on)
      USING ERRCODE = 'check_violation';
  END IF;

  NEW.membership_id := v_choice.pay_membership_id;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE TRIGGER trg_pick_booking_package
  BEFORE INSERT ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.fn_pick_booking_package();

CREATE OR REPLACE TRIGGER trg_rebook_pick_booking_package
  BEFORE UPDATE OF status ON public.bookings
  FOR EACH ROW
  WHEN (OLD.status = 'cancelled' AND NEW.status = 'confirmed')
  EXECUTE FUNCTION public.fn_pick_booking_package();

-- Recounts the visits left on the package(s) a booking touched.
CREATE OR REPLACE FUNCTION public.fn_sync_pass_credits()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.membership_id IS NOT NULL THEN
    PERFORM public.membership_recount(OLD.membership_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.membership_id IS NOT NULL
     AND (TG_OP = 'INSERT' OR NEW.membership_id IS DISTINCT FROM OLD.membership_id) THEN
    PERFORM public.membership_recount(NEW.membership_id);
  END IF;
  RETURN NULL;
END;
$function$;

CREATE OR REPLACE TRIGGER trg_sync_pass_credits
  AFTER INSERT OR DELETE OR UPDATE OF status, late_cancel, membership_id ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.fn_sync_pass_credits();

DROP FUNCTION IF EXISTS public.fn_enforce_daily_pass_quota();
DROP FUNCTION IF EXISTS public.fn_enforce_trial_quota();
DROP FUNCTION IF EXISTS public.fn_sync_daily_pass_remaining();
DROP FUNCTION IF EXISTS public.fn_sync_trial_remaining();
DROP FUNCTION IF EXISTS public.booking_daily_pass_used(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.booking_trial_used_up(uuid, uuid, uuid, date);

-- "Pass used up" notice: the membership the booking paid for has no visits left.
CREATE OR REPLACE FUNCTION public.fn_notify_pass_used_up()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_limit integer;
BEGIN
  IF NEW.status IS NOT DISTINCT FROM 'cancelled' OR NEW.membership_id IS NULL THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
      RETURN NULL;
    END IF;
  END IF;

  BEGIN
    SELECT mp.booking_limit INTO v_limit
      FROM public.user_memberships um
      JOIN public.membership_plans mp ON mp.id = um.plan_id
     WHERE um.id = NEW.membership_id AND um.status = 'active';

    IF v_limit IS NOT NULL AND public.membership_credits_used(NEW.membership_id) >= v_limit THEN
      PERFORM public.notify_membership_ended(NEW.membership_id, 'pass_used_up');
    END IF;
  EXCEPTION WHEN OTHERS THEN
    -- A notice must never block or undo a booking.
    RAISE WARNING 'pass_used_up notice failed for booking %: %', NEW.id, SQLERRM;
  END;

  RETURN NULL;
END;
$function$;

-- A member cannot move a booking onto another package (staff-managed, like late_cancel).
CREATE OR REPLACE FUNCTION public.guard_booking_user_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
  NEW.membership_id  := OLD.membership_id;
  NEW.cancelled_by   := OLD.cancelled_by;
  NEW.cancel_reason  := OLD.cancel_reason;
  NEW.cancel_kind    := OLD.cancel_kind;
  NEW.cancel_note    := OLD.cancel_note;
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
        NEW.cancel_kind         := NULL;
        NEW.cancel_note         := NULL;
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
      -- limit and the package choice, and write the booker, the time and fresh snapshots.
      NULL;
    ELSE
      -- Marking absent, reversing a check-in, turning a no-show back: staff only.
      NEW.status := OLD.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- 6. The rule checks read the same choice

-- The member's rules raised in order, the visit-pass sentences included.
CREATE OR REPLACE FUNCTION public.fn_enforce_member_booking_rules()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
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
  WHERE c.status = 'fail'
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
    NEW.cancel_kind         := NULL;
    NEW.cancel_note         := NULL;
    NEW.late_cancel         := false;
    NEW.member_cancel_count := 0;
  END IF;

  RETURN NEW;
END;
$function$;

-- Rules 3–5 read the running packages (a visit pass with no visits left still runs: rule 8 says so);
-- rules 8 and 9 are the two visit-pass refusals.
CREATE OR REPLACE FUNCTION public.member_booking_rule_checks(p_user_id uuid, p_member_id uuid, p_schedule_id uuid, p_booking_date date, p_coach_self boolean)
RETURNS TABLE(rule text, rule_order integer, status text, message text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_slot_found  boolean;
  v_class_id    uuid;
  v_dow         integer;
  v_specific    date;
  v_slot_off    boolean;
  v_class_kids  boolean;
  v_class_open  boolean;
  v_today       date := public.jakarta_today();
  v_usable      integer;
  v_audience_ok integer;
  v_covers      integer;
  v_capacity    integer;
  v_taken       integer;
  v_starts      timestamptz;
  v_package     boolean;
  v_cancels     integer;
  v_fit         text;
  v_belt        boolean;
  v_refusal     text;
  v_pass_end    date;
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
    -- Kids-ness is the Class Manager category when it says so; the old class_type / name guess only
    -- stands in for a class with no known category.
    SELECT CASE WHEN lower(btrim(COALESCE(c.category, ''))) IN ('kids', 'adults', 'open')
                THEN lower(btrim(c.category)) = 'kids'
                ELSE (lower(COALESCE(c.class_type, '')) LIKE '%kids%' OR lower(COALESCE(c.name, '')) LIKE '%kids%') END,
           lower(btrim(COALESCE(c.category, ''))) = 'open'
      INTO v_class_kids, v_class_open
    FROM public.classes c
    WHERE c.id = v_class_id;
    v_class_kids := COALESCE(v_class_kids, false);
    v_class_open := COALESCE(v_class_open, false);

    SELECT count(*),
           count(*) FILTER (WHERE a.audience_ok),
           count(*) FILTER (WHERE a.audience_ok AND a.access_ok)
      INTO v_usable, v_audience_ok, v_covers
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
    CROSS JOIN LATERAL (
      SELECT
        (v_class_open
          OR mp.target_audience IS NULL
          OR (lower(trim(mp.target_audience)) IN ('kids', 'kid')) = v_class_kids) AS audience_ok,
        (jsonb_array_length(COALESCE(mp.class_access, '[]'::jsonb)) = 0
          OR COALESCE(mp.class_access, '[]'::jsonb) ? v_class_id::text) AS access_ok
    ) a
    WHERE ( (p_user_id   IS NOT NULL AND um.user_id   = p_user_id)
         OR (p_member_id IS NOT NULL AND um.member_id = p_member_id) )
      AND um.status = 'active'
      AND (um.start_date IS NULL OR um.start_date <= p_booking_date)
      AND (um.end_date IS NULL OR um.end_date >= v_today);

    IF v_usable > 0 AND v_covers > 0 THEN
      SELECT c.refusal, c.pass_ends_on INTO v_refusal, v_pass_end
        FROM public.booking_package_choice(
               p_user_id, p_member_id, v_class_id, p_booking_date,
               public.booking_session_row(p_user_id, p_member_id, p_schedule_id, p_booking_date)) c;
    END IF;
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

  rule := 'visits_left'; rule_order := 8;
  message := 'Your Visit Pass has no visits left.';
  status := CASE WHEN v_slot_found IS NULL THEN 'skip'
                 WHEN v_refusal = 'no_visits' THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'pass_ends'; rule_order := 9;
  message := CASE WHEN v_refusal = 'pass_ends' THEN public.visit_pass_ends_message(v_pass_end)
                  ELSE 'Your Visit Pass ends before this class.' END;
  status := CASE WHEN v_slot_found IS NULL THEN 'skip'
                 WHEN v_refusal = 'pass_ends' THEN 'fail' ELSE 'pass' END;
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

  -- Who can join: the class's age and gender settings, for everyone who books it - a
  -- member, a guardian for a child, a coach booking themself. An open session (no class) has none.
  v_fit := CASE WHEN v_class_id IS NULL THEN NULL
                ELSE public.booking_class_fit_problem(p_user_id, p_member_id, v_class_id, p_booking_date) END;
  rule := 'class_fit'; rule_order := 13;
  message := COALESCE(v_fit, 'This class is not open to them.');
  status := CASE WHEN v_slot_found IS NULL THEN 'skip' WHEN v_fit IS NOT NULL THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  -- The belt grace: once the person attended the grace of classes, a new booking
  -- needs their belt and experience. Bookings already made stay; a coach booking themself has none.
  v_belt := v_slot_found IS NOT NULL AND NOT COALESCE(p_coach_self, false)
            AND EXISTS (SELECT 1 FROM public.training_gaps(public.booking_person(p_user_id, p_member_id)) g
                         WHERE g.item = 'belt' AND g.blocking);
  rule := 'belt_needed'; rule_order := 14;
  message := 'Add your belt and experience to book more classes.';
  status := CASE WHEN v_slot_found IS NULL OR COALESCE(p_coach_self, false) THEN 'skip' WHEN v_belt THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;
END;
$function$;

-- Staff booking: the same choice, as a code the admin dialog knows.
CREATE OR REPLACE FUNCTION public.admin_booking_refusal(p_user_id uuid, p_member_id uuid, p_schedule_id uuid, p_booking_date date)
RETURNS text
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_date        date := COALESCE(p_booking_date, public.jakarta_today());
  v_user        uuid := p_user_id;
  v_member      uuid := p_member_id;
  v_account     uuid;
  v_member_dob  date;
  v_dob         date;
  v_class       uuid;
  v_category    text;
  v_kids_class  boolean;
  v_misfit      boolean := false;
  v_choice      record;
BEGIN
  -- 1. A child member needs a verified guardian before anything else.
  IF v_member IS NOT NULL THEN
    SELECT m.account_id, m.date_of_birth INTO v_account, v_member_dob
      FROM public.members m WHERE m.id = v_member;
    IF public.child_lacks_verified_guardian(v_member) THEN
      RETURN 'guardian_not_verified';
    END IF;
    v_user := COALESCE(v_user, v_account);
  ELSIF v_user IS NOT NULL THEN
    SELECT m.id INTO v_member FROM public.members m WHERE m.account_id = v_user LIMIT 1;
  END IF;

  IF v_user IS NOT NULL THEN
    SELECT u.date_of_birth INTO v_dob FROM public.users u WHERE u.id = v_user;
  END IF;
  v_dob := COALESCE(v_dob, v_member_dob);

  SELECT cs.class_id, lower(btrim(c.category))
    INTO v_class, v_category
    FROM public.class_schedule cs
    LEFT JOIN public.classes c ON c.id = cs.class_id
   WHERE cs.id = p_schedule_id;

  -- An open session (no class) has no package or class rule.
  IF v_class IS NULL THEN
    RETURN NULL;
  END IF;

  -- 2. Who can join: the class's age and gender settings, never the class name.
  IF v_category IN ('kids', 'adults', 'open') THEN
    v_kids_class := v_category = 'kids';
  END IF;
  v_misfit := public.booking_class_fit_problem(v_user, v_member, v_class, v_date) IS NOT NULL;

  -- 3. An active coach trains without a package; the class rule still holds.
  IF public.is_active_coach(v_user) THEN
    RETURN CASE WHEN v_misfit THEN 'class_not_for_them' END;
  END IF;

  -- 4. The package: the choice the booking trigger makes.
  SELECT * INTO v_choice
    FROM public.booking_package_choice(
           v_user, v_member, v_class, v_date,
           public.booking_session_row(v_user, v_member, p_schedule_id, v_date));

  IF v_choice.refusal = 'no_package' THEN
    RETURN 'no_package';
  END IF;
  IF v_choice.refusal = 'not_in_package' THEN
    RETURN 'not_in_package';
  END IF;
  IF v_choice.refusal = 'no_visits' THEN
    RETURN 'no_visits';
  END IF;
  IF v_choice.refusal = 'pass_ends' THEN
    RETURN 'pass_ends';
  END IF;

  -- Birth date unknown: the package's audience stands in for the age.
  IF v_dob IS NULL AND v_kids_class IS NOT NULL AND v_choice.pay_membership_id IS NOT NULL
     AND EXISTS (
           SELECT 1
             FROM public.user_memberships um
             JOIN public.membership_plans mp ON mp.id = um.plan_id
            WHERE um.id = v_choice.pay_membership_id
              AND mp.target_audience IS NOT NULL
              AND (lower(btrim(mp.target_audience)) IN ('kids', 'kid', 'children')) <> v_kids_class) THEN
    RETURN 'not_in_package';
  END IF;

  IF v_misfit THEN
    RETURN 'class_not_for_them';
  END IF;
  RETURN NULL;
END;
$function$;

-- Does a running package exist that does not open this class? (Used by the staff pickers.)
CREATE OR REPLACE FUNCTION public.booking_package_excludes_class(p_user_id uuid, p_member_id uuid, p_class_id uuid, p_booking_date date)
RETURNS boolean
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_today  date := public.jakarta_today();
  v_usable integer;
  v_covers integer;
BEGIN
  IF p_class_id IS NULL THEN
    RETURN false;
  END IF;

  IF p_user_id IS NOT NULL AND public.is_active_coach(p_user_id) THEN
    RETURN false;
  END IF;

  SELECT count(*),
         count(*) FILTER (WHERE public.plan_opens_class(mp.id, p_class_id))
    INTO v_usable, v_covers
  FROM public.user_memberships um
  JOIN public.membership_plans mp ON mp.id = um.plan_id
  WHERE ( (p_user_id   IS NOT NULL AND um.user_id   = p_user_id)
       OR (p_member_id IS NOT NULL AND um.member_id = p_member_id) )
    AND um.status = 'active'
    AND (um.start_date IS NULL OR um.start_date <= COALESCE(p_booking_date, v_today))
    AND (um.end_date IS NULL OR um.end_date >= v_today)
    AND (mp.booking_limit IS NULL OR mp.booking_limit - public.membership_credits_used(um.id) > 0);

  RETURN v_usable > 0 AND v_covers = 0;
END;
$function$;

-- 7. Activating a package

-- The membership an approved or recorded invoice creates. A time-based package keeps its rule (extend a running
-- one from its end, queue behind it); a visit pass is always a new row that starts today or later, holds the
-- plan's credits and ends after the plan's validity. is_daily = "is a visit pass" (the registration type).
CREATE OR REPLACE FUNCTION public.invoice_apply_membership(p_invoice_id uuid, p_actor uuid)
RETURNS TABLE(membership_id uuid, end_date date, is_daily boolean, created boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_inv       public.payment_invoices%ROWTYPE;
  v_plan      public.membership_plans%ROWTYPE;
  v_today     date := public.jakarta_today();
  v_category  text;
  v_chain_end date;
  v_start     date;
  v_end       date;
  v_id        uuid;
BEGIN
  SELECT * INTO v_inv FROM public.payment_invoices WHERE id = p_invoice_id;
  SELECT * INTO v_plan FROM public.membership_plans WHERE id = v_inv.membership_plan_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This invoice has no membership package.';
  END IF;
  IF v_plan.target_audience IS NULL THEN
    RAISE EXCEPTION 'Selected package is missing a target audience (adults/kids). Please update the package settings.';
  END IF;

  v_category := CASE WHEN lower(trim(v_plan.target_audience)) IN ('kids', 'kid', 'children') THEN 'kids' ELSE 'adults' END;

  IF v_plan.booking_limit IS NULL THEN
    SELECT max(um.end_date) INTO v_chain_end
      FROM public.user_memberships um
      LEFT JOIN public.membership_plans mp ON mp.id = um.plan_id
     WHERE um.status = 'active'
       AND mp.booking_limit IS NULL
       AND um.end_date IS NOT NULL
       AND um.end_date >= v_today
       AND CASE WHEN v_inv.beneficiary_member_id IS NOT NULL
                THEN um.member_id = v_inv.beneficiary_member_id
                ELSE um.user_id = v_inv.user_id END;

    v_start := GREATEST(COALESCE(v_inv.start_date, v_today), v_chain_end + 1);
    v_end   := public.plan_end_date(v_plan.id, v_start);

    IF v_start IS DISTINCT FROM v_inv.start_date THEN
      UPDATE public.payment_invoices SET start_date = v_start WHERE id = v_inv.id;
    END IF;

    INSERT INTO public.user_memberships (
      user_id, member_id, plan_id, category, start_date, end_date, status,
      bookings_remaining, activated_by, activated_at
    ) VALUES (
      CASE WHEN v_inv.beneficiary_member_id IS NULL THEN v_inv.user_id END,
      v_inv.beneficiary_member_id,
      v_plan.id, v_category, v_start, v_end, 'active',
      NULL, p_actor, now()
    )
    RETURNING id INTO v_id;

    RETURN QUERY SELECT v_id, v_end, false, true;
    RETURN;
  END IF;

  -- A visit pass: validity starts when the payment is approved, never in the past.
  v_start := GREATEST(COALESCE(v_inv.start_date, v_today), v_today);
  v_end   := public.plan_end_date(v_plan.id, v_start);

  IF v_start IS DISTINCT FROM v_inv.start_date THEN
    UPDATE public.payment_invoices SET start_date = v_start WHERE id = v_inv.id;
  END IF;

  INSERT INTO public.user_memberships (
    user_id, member_id, plan_id, category, start_date, end_date, status,
    bookings_remaining, activated_by, activated_at
  ) VALUES (
    CASE WHEN v_inv.beneficiary_member_id IS NULL THEN v_inv.user_id END,
    v_inv.beneficiary_member_id,
    v_plan.id, v_category, v_start, v_end, 'active',
    v_plan.booking_limit, p_actor, now()
  )
  RETURNING id INTO v_id;

  RETURN QUERY SELECT v_id, v_end, true, true;
END;
$function$;

-- Grant (a child's package from the member page): any package, credits and validity from the plan.
CREATE OR REPLACE FUNCTION public.admin_grant_member_membership(p_member_id uuid, p_plan_id uuid, p_start_date date DEFAULT public.jakarta_today())
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_id        uuid;
  v_limit     integer;
  v_problem   text;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'user_memberships') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to grant memberships';
  END IF;

  IF public.child_lacks_verified_guardian(p_member_id) THEN
    RAISE EXCEPTION 'Verify the guardian link first.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT booking_limit INTO v_limit
    FROM public.membership_plans WHERE id = p_plan_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan not found'; END IF;

  v_problem := public.plan_audience_problem(NULL, p_member_id, p_plan_id);
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem; END IF;

  INSERT INTO public.user_memberships (member_id, user_id, plan_id, status, start_date, end_date, bookings_remaining)
  VALUES (p_member_id, NULL, p_plan_id, 'active', p_start_date, public.plan_end_date(p_plan_id, p_start_date), v_limit)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

-- Desk payment: any package, a free trial included.
CREATE OR REPLACE FUNCTION public.admin_record_payment(p_user_id uuid, p_beneficiary_member_id uuid, p_plan_id uuid, p_amount numeric, p_start_date date, p_payment_method text, p_paid_at date, p_proof_url text, p_notes text DEFAULT NULL::text, p_invoice_id uuid DEFAULT NULL::uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   uuid := auth.uid();
  v_inv     public.payment_invoices%ROWTYPE;
  v_plan    public.membership_plans%ROWTYPE;
  v_child   uuid;
  v_result  record;
  v_pay_id  uuid;
  v_amount  numeric;
  v_vars    jsonb;
BEGIN
  IF NOT (public.can_write_admin_table(v_actor, 'payment_history')
          AND public.can_write_admin_table(v_actor, 'payment_invoices')) THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering payments and invoices.';
  END IF;
  IF p_payment_method IS NULL OR p_payment_method NOT IN ('bank_transfer', 'cash', 'other') THEN
    RAISE EXCEPTION 'Select a payment method.';
  END IF;
  IF p_proof_url IS NULL OR trim(p_proof_url) = '' THEN
    RAISE EXCEPTION 'Payment proof is required before recording payment.';
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    SELECT * INTO v_inv FROM public.payment_invoices WHERE id = p_invoice_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invoice not found.';
    END IF;
    IF v_inv.status NOT IN ('unpaid', 'denied') THEN
      RAISE EXCEPTION 'Only an unpaid or denied invoice can be paid at the desk.';
    END IF;
  ELSE
    v_child := public.invoice_validate_target(p_user_id, p_beneficiary_member_id);
    SELECT * INTO v_plan FROM public.membership_plans WHERE id = p_plan_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected package not found.';
    END IF;
    v_amount := COALESCE(p_amount, v_plan.price);
    IF v_amount IS NULL OR v_amount < 0 THEN
      RAISE EXCEPTION 'Enter an amount of 0 or more.';
    END IF;

    BEGIN
      INSERT INTO public.payment_invoices (
        invoice_number, user_id, beneficiary_member_id, membership_plan_id,
        plan_name_snapshot, plan_type_snapshot, duration_months_snapshot,
        amount, start_date, notes, status, source, created_by
      ) VALUES (
        'INV-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '-'
               || lpad(nextval('public.payment_invoice_number_seq')::text, 4, '0'),
        p_user_id, v_child, v_plan.id,
        v_plan.name, v_plan.plan_type, v_plan.duration_months,
        v_amount, COALESCE(p_start_date, p_paid_at, (now() AT TIME ZONE 'Asia/Jakarta')::date),
        NULLIF(trim(p_notes), ''), 'waiting_verification', 'admin', v_actor
      )
      RETURNING * INTO v_inv;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'This member already has an open invoice for this package. Record the payment on that invoice.';
    END;
  END IF;

  SELECT * INTO v_result FROM public.invoice_apply_membership(v_inv.id, v_actor);

  PERFORM set_config('credence.invoice_rpc', 'on', true);
  INSERT INTO public.payment_history (
    user_id, beneficiary_member_id, membership_plan_id, invoice_id, membership_id,
    amount, payment_method, payment_proof_url, status, notes,
    paid_at, payment_date, processed_by, processed_at
  ) VALUES (
    v_inv.user_id, v_inv.beneficiary_member_id, v_inv.membership_plan_id, v_inv.id, v_result.membership_id,
    v_inv.amount, p_payment_method, p_proof_url, 'completed', NULLIF(trim(p_notes), ''),
    COALESCE(p_paid_at, (now() AT TIME ZONE 'Asia/Jakarta')::date),
    COALESCE(p_paid_at, (now() AT TIME ZONE 'Asia/Jakarta')::date),
    v_actor, now()
  )
  RETURNING id INTO v_pay_id;
  PERFORM set_config('credence.invoice_rpc', 'off', true);

  UPDATE public.payment_invoices
     SET status = 'paid', paid_at = now(), membership_id = v_result.membership_id
   WHERE id = v_inv.id;

  PERFORM public.invoice_record_registration(v_inv.id, v_pay_id, v_result.is_daily);

  -- A new membership row already announces itself (trg_notify_membership_activated);
  -- an extended one does not, so say it here.
  IF NOT v_result.created THEN
    v_vars := jsonb_build_object(
      'plan', COALESCE(v_inv.plan_name_snapshot, 'membership'),
      'end_date', to_char(v_result.end_date, 'Mon DD, YYYY'));
    PERFORM public.invoice_notify_member(v_inv.user_id, 'membership_activated', v_vars,
                                         '/user/membership/invoices/' || v_inv.id, false);
  END IF;


  RETURN jsonb_build_object(
    'invoice_id', v_inv.id,
    'plan_name', v_inv.plan_name_snapshot,
    'end_date', v_result.end_date
  );
END;
$function$;

-- An invoice: any package sold to the public. An admin-only one (Free Trial) is granted, not invoiced.
CREATE OR REPLACE FUNCTION public.create_payment_invoice(p_user_id uuid, p_beneficiary_member_id uuid, p_plan_id uuid, p_amount numeric, p_start_date date, p_notes text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   uuid := auth.uid();
  v_child   uuid;
  v_plan    public.membership_plans%ROWTYPE;
  v_id      uuid;
  v_number  text;
  v_amount  numeric;
  v_problem text;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;

  v_child := public.invoice_validate_target(p_user_id, p_beneficiary_member_id);

  SELECT * INTO v_plan FROM public.membership_plans WHERE id = p_plan_id;
  IF NOT FOUND OR NOT COALESCE(v_plan.is_active, false) THEN
    RAISE EXCEPTION 'Select an active package.';
  END IF;
  IF v_plan.sale_channel <> 'public' THEN
    RAISE EXCEPTION 'A free trial is granted from the member page, not invoiced.';
  END IF;
  v_problem := public.plan_audience_problem(p_user_id, v_child, v_plan.id);
  IF v_problem IS NOT NULL THEN
    RAISE EXCEPTION '%', v_problem;
  END IF;

  v_amount := COALESCE(p_amount, v_plan.price);
  IF v_amount IS NULL OR v_amount < 0 THEN
    RAISE EXCEPTION 'Enter an amount of 0 or more.';
  END IF;

  v_number := 'INV-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '-'
              || lpad(nextval('public.payment_invoice_number_seq')::text, 4, '0');

  BEGIN
    INSERT INTO public.payment_invoices (
      invoice_number, user_id, beneficiary_member_id, membership_plan_id,
      plan_name_snapshot, plan_type_snapshot, duration_months_snapshot,
      amount, start_date, notes, status, source, created_by
    ) VALUES (
      v_number, p_user_id, v_child, v_plan.id,
      v_plan.name, v_plan.plan_type, v_plan.duration_months,
      v_amount, COALESCE(p_start_date, (now() AT TIME ZONE 'Asia/Jakarta')::date),
      NULLIF(trim(p_notes), ''), 'unpaid', 'admin', v_actor
    )
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'This member already has an open invoice for this package.';
  END;

  PERFORM public.invoice_notify_member(
    p_user_id, 'invoice_created',
    jsonb_build_object(
      'invoice_number', v_number,
      'plan', v_plan.name,
      'amount', to_char(v_amount, 'FM999,999,999'),
      'for_member', public.invoice_for_member_suffix(v_child)
    ),
    '/user/membership/invoices/' || v_id
  );


  RETURN v_id;
END;
$function$;

-- A member's package request: not an admin-only package.
CREATE OR REPLACE FUNCTION public.insert_package_request(p_user_id uuid, p_child uuid, p_plan_id uuid, p_program text, p_note text, p_source text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_plan public.membership_plans%ROWTYPE;
  v_program text := public.profile_program(p_program);
  v_problem text;
  v_id uuid;
  v_name text;
  v_what text;
BEGIN
  IF p_plan_id IS NULL AND v_program IS NULL THEN
    RAISE EXCEPTION 'Choose a package.';
  END IF;
  IF p_plan_id IS NOT NULL THEN
    SELECT * INTO v_plan FROM public.membership_plans WHERE id = p_plan_id;
    IF NOT FOUND OR NOT COALESCE(v_plan.is_active, false) THEN
      RAISE EXCEPTION 'Select an active package.';
    END IF;
    IF v_plan.sale_channel <> 'public' THEN
      RAISE EXCEPTION 'A free trial is granted from the member page, not invoiced.';
    END IF;
    v_problem := public.plan_audience_problem(p_user_id, p_child, p_plan_id);
    IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem; END IF;
  END IF;

  BEGIN
    INSERT INTO public.package_requests (user_id, beneficiary_member_id, membership_plan_id, program_interest, note, source)
    VALUES (p_user_id, p_child, p_plan_id, v_program, public.profile_text(p_note, 500), p_source)
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'You already asked for this package — the academy will confirm it.';
  END;

  SELECT COALESCE(u.full_name, u.email, 'A member') INTO v_name FROM public.users u WHERE u.id = p_user_id;
  v_what := COALESCE('the ' || v_plan.name || ' package', CASE WHEN v_program = 'private' THEN 'a Private Class' ELSE 'a package' END)
         || COALESCE(' for ' || (SELECT m.full_name FROM public.members m WHERE m.id = p_child), '');
  INSERT INTO public.notifications (user_id, title, message, link_to)
  SELECT r.user_id, 'New Package Request',
         v_name || ' asked for ' || v_what || '. Create the invoice or follow up.',
         '/admin/memberships/payments?tab=invoices&requests=pending'
    FROM (
      SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
      UNION
      SELECT ama.user_id FROM public.admin_managed_accounts ama
       WHERE ama.is_active = true AND ama.permissions ? '/admin/memberships/payments'
    ) r;

  RETURN v_id;
END;
$function$;

-- 8. Reading status, successors, coach rosters

CREATE OR REPLACE FUNCTION public.account_membership_status(p_account_id uuid)
RETURNS text
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.user_memberships um
      LEFT JOIN public.membership_plans mp ON mp.id = um.plan_id
       WHERE um.user_id = p_account_id
         AND um.status = 'active'
         AND (um.start_date IS NULL OR um.start_date <= public.jakarta_today())
         AND (um.end_date IS NULL OR um.end_date >= public.jakarta_today())
         AND NOT (mp.booking_limit IS NOT NULL AND COALESCE(um.bookings_remaining, 0) <= 0)
    ) THEN 'active'
    WHEN EXISTS (SELECT 1 FROM public.user_memberships um WHERE um.user_id = p_account_id AND um.status = 'pending')
      THEN 'pending'
    WHEN EXISTS (SELECT 1 FROM public.user_memberships um WHERE um.user_id = p_account_id)
      THEN 'expired_membership'
    ELSE 'no_membership'
  END;
$function$;

-- A renewal is another time-based package; a visit pass is never one.
CREATE OR REPLACE FUNCTION public.membership_has_successor(p_membership_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
      FROM public.user_memberships m
      JOIN public.user_memberships o ON o.id <> m.id
      LEFT JOIN public.membership_plans op ON op.id = o.plan_id
     WHERE m.id = p_membership_id
       AND o.status = 'active'
       AND ( (m.member_id IS NOT NULL AND o.member_id = m.member_id)
          OR (m.member_id IS NULL AND m.user_id IS NOT NULL AND o.user_id = m.user_id) )
       AND (o.end_date IS NULL OR o.end_date >= public.jakarta_today())
       AND op.booking_limit IS NULL
  );
$function$;

-- pass_type for the coach's roster: 'trial' (a free visit pass), 'visit_pass', or NULL.
CREATE OR REPLACE FUNCTION public.coach_session_roster(p_schedule_id uuid, p_date date)
RETURNS TABLE(member_name text, belt_rank text, belt_stripes integer, is_child boolean, pass_type text)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT (public.is_active_coach(auth.uid()) OR public.is_admin_account(auth.uid())) THEN
    RAISE EXCEPTION 'Not permitted';
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(u.full_name, m.full_name, 'Member')                       AS member_name,
    CASE WHEN m.member_type = 'child' THEN m.belt_rank ELSE COALESCE(u.belt_rank, m.belt_rank) END AS belt_rank,
    CASE WHEN m.member_type = 'child' THEN m.belt_stripes ELSE COALESCE(u.belt_stripes, m.belt_stripes) END AS belt_stripes,
    COALESCE(m.member_type = 'child', false)                           AS is_child,
    (
      SELECT CASE WHEN public.is_free_trial_plan(mp.plan_type, mp.price) THEN 'trial' ELSE mp.plan_type END
        FROM public.user_memberships um
        JOIN public.membership_plans mp ON mp.id = um.plan_id
       WHERE um.status = 'active'
         AND ((b.member_id IS NOT NULL AND um.member_id = b.member_id) OR (b.user_id IS NOT NULL AND um.user_id = b.user_id))
         AND mp.booking_limit IS NOT NULL
       ORDER BY um.created_at DESC
       LIMIT 1
    )                                                                   AS pass_type
  FROM public.bookings b
  LEFT JOIN public.members m ON m.id = b.member_id
  LEFT JOIN public.users u ON u.id = b.user_id
  WHERE b.schedule_id = p_schedule_id
    AND b.booking_date = p_date
    AND b.status IN ('confirmed', 'attended', 'checked_in')
  ORDER BY 1;
END;
$function$;

CREATE OR REPLACE FUNCTION public.coach_session_participants(p_schedule_id uuid, p_date date)
RETURNS TABLE(member_name text, belt_rank text, belt_stripes integer, is_child boolean, pass_type text, member_id uuid, medical_notes text, support_notes text, media_opt_out boolean)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_health boolean;
BEGIN
  IF NOT (public.is_active_coach(auth.uid()) OR public.is_admin_account(auth.uid())) THEN
    RAISE EXCEPTION 'Not permitted';
  END IF;
  v_health := public.is_admin_account(auth.uid())
           OR public.coach_teaches_session(public.current_coach_id(), p_schedule_id, p_date);

  RETURN QUERY
  SELECT
    COALESCE(u.full_name, m.full_name, 'Member')                       AS member_name,
    CASE WHEN m.member_type = 'child' THEN m.belt_rank ELSE COALESCE(u.belt_rank, m.belt_rank) END AS belt_rank,
    CASE WHEN m.member_type = 'child' THEN m.belt_stripes ELSE COALESCE(u.belt_stripes, m.belt_stripes) END AS belt_stripes,
    COALESCE(m.member_type = 'child', false)                           AS is_child,
    (
      SELECT CASE WHEN public.is_free_trial_plan(mp.plan_type, mp.price) THEN 'trial' ELSE mp.plan_type END
        FROM public.user_memberships um
        JOIN public.membership_plans mp ON mp.id = um.plan_id
       WHERE um.status = 'active'
         AND ((b.member_id IS NOT NULL AND um.member_id = b.member_id) OR (b.user_id IS NOT NULL AND um.user_id = b.user_id))
         AND mp.booking_limit IS NOT NULL
       ORDER BY um.created_at DESC
       LIMIT 1
    )                                                                   AS pass_type,
    m.id                                                                AS member_id,
    CASE WHEN v_health THEN m.medical_notes END                         AS medical_notes,
    CASE WHEN v_health THEN m.support_notes END                         AS support_notes,
    CASE WHEN m.id IS NULL THEN false ELSE public.member_media_opt_out(m.id) END AS media_opt_out
  FROM public.bookings b
  LEFT JOIN public.members m ON m.id = b.member_id
  LEFT JOIN public.users u ON u.id = b.user_id
  WHERE b.schedule_id = p_schedule_id
    AND b.booking_date = p_date
    AND b.status IN ('confirmed', 'attended', 'checked_in')
  ORDER BY 1;
END;
$function$;

-- 8b. An invoice remembers the visits and days its package had

ALTER TABLE public.payment_invoices
  ADD COLUMN IF NOT EXISTS booking_limit_snapshot integer,
  ADD COLUMN IF NOT EXISTS duration_days_snapshot integer;

COMMENT ON COLUMN public.payment_invoices.booking_limit_snapshot IS
  'the visits of the package when the invoice was issued (NULL for a package counted by time, and for an invoice issued before the Visit Pass).';
COMMENT ON COLUMN public.payment_invoices.duration_days_snapshot IS
  'the validity in days of the package when the invoice was issued (NULL when it was months or unlimited).';

CREATE OR REPLACE FUNCTION public.fn_fill_invoice_snapshots()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user record;
BEGIN
  SELECT full_name, email, phone INTO v_user FROM public.users WHERE id = NEW.user_id;
  NEW.billed_name_snapshot  := COALESCE(NEW.billed_name_snapshot, v_user.full_name);
  NEW.billed_email_snapshot := COALESCE(NEW.billed_email_snapshot, v_user.email);
  NEW.billed_phone_snapshot := COALESCE(NEW.billed_phone_snapshot, v_user.phone);

  IF NEW.beneficiary_member_id IS NOT NULL AND NEW.child_name_snapshot IS NULL THEN
    SELECT full_name INTO NEW.child_name_snapshot FROM public.members WHERE id = NEW.beneficiary_member_id;
  END IF;

  IF NEW.membership_plan_id IS NOT NULL THEN
    IF NEW.plan_audience_snapshot IS NULL THEN
      SELECT target_audience INTO NEW.plan_audience_snapshot
      FROM public.membership_plans WHERE id = NEW.membership_plan_id;
    END IF;
    IF TG_OP = 'INSERT' THEN
      SELECT mp.booking_limit, mp.duration_days
        INTO NEW.booking_limit_snapshot, NEW.duration_days_snapshot
        FROM public.membership_plans mp WHERE mp.id = NEW.membership_plan_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- 9. The cancellation allowance goes

ALTER TABLE public.user_memberships DROP COLUMN IF EXISTS cancellations_remaining;
