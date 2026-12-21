-- This Week change notices are held for 5 minutes, so trying a session at 7:00 PM and putting it back
-- at 6:00 PM does not send booked members two notices about a change that did not happen:
--  * a plain change of one date (time or coach) records the session and date in
--    schedule_change_notice_queue with what members were last told (trg_hold_override_change_notice,
--    BEFORE, so the table still holds the old values). A later change keeps that row as it is;
--  * the pg_cron job send-held-schedule-notices (every minute) compares each due row with the session
--    now: different → the Schedule Changed notice, equal → nothing. The row is deleted either way;
--  * a session starting within 5 minutes (before or after the change) is told at once;
--  * cancellations, restores and slot deletes stay immediate: they change the bookings. A cancellation
--    drops the held row.
-- "The session now" reads the time through booking_snapshot_values, so the notice and the booking
-- agree. A special class's guest coach is left out on purpose: a Class Takeover has its own
-- announcement, and counting it here would send a second notice. Gi / No-Gi sends no member notice.

-- 1. The queue
CREATE TABLE public.schedule_change_notice_queue (
  schedule_id  uuid        NOT NULL REFERENCES public.class_schedule(id) ON DELETE CASCADE,
  session_date date        NOT NULL,
  told_time    text,
  told_coaches text,
  send_after   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (schedule_id, session_date)
);

COMMENT ON TABLE public.schedule_change_notice_queue IS
  'This Week change notices held for 5 minutes. One row per session and date: what booked members were last told (told_time as booking_snapshot_values formats it, told_coaches), sent or dropped by send_due_session_notices. Internal: no policies, written only by triggers and the cron job.';

ALTER TABLE public.schedule_change_notice_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.schedule_change_notice_queue FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.schedule_change_notice_queue TO service_role;

-- 2. What a change notice compares
CREATE OR REPLACE FUNCTION public.session_notice_state(p_schedule_id uuid, p_date date)
RETURNS TABLE(class_time text, coach_names text)
LANGUAGE plpgsql
STABLE
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_coach uuid;
  v_extra uuid[];
BEGIN
  SELECT v.snap_class_time INTO class_time
    FROM public.booking_snapshot_values(p_schedule_id, p_date, NULL) v;

  -- That date's coaches (a live change), else the slot's.
  SELECT so.coach_id, so.extra_coach_ids
    INTO v_coach, v_extra
    FROM public.schedule_overrides so
   WHERE so.schedule_id = p_schedule_id
     AND so.override_date = p_date
     AND NOT COALESCE(so.is_cancelled, false)
     AND COALESCE(so.override_type, '') <> 'cancelled'
     AND (so.coach_id IS NOT NULL OR COALESCE(array_length(so.extra_coach_ids, 1), 0) > 0)
   LIMIT 1;

  IF NOT FOUND THEN
    SELECT cs.coach_id, cs.extra_coach_ids
      INTO v_coach, v_extra
      FROM public.class_schedule cs WHERE cs.id = p_schedule_id;
  END IF;

  -- The notice's order: the main coach, then the others as listed.
  SELECT string_agg(c.full_name, ' · ' ORDER BY
           CASE WHEN c.id = v_coach THEN 0 ELSE 1 END,
           array_position(v_extra, c.id))
    INTO coach_names
    FROM public.coaches c
   WHERE c.id = v_coach
      OR (v_extra IS NOT NULL AND c.id = ANY (v_extra));

  RETURN NEXT;
END;
$function$;

COMMENT ON FUNCTION public.session_notice_state(uuid, date) IS
  'what a change notice compares for one session and date — the time a booking records (booking_snapshot_values) and that date''s coaches, else the slot''s (a guest takeover is announced separately). Internal.';

REVOKE ALL ON FUNCTION public.session_notice_state(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.session_notice_state(uuid, date) TO service_role;

-- 3. Send one held notice
-- Takes the row off the queue and sends the existing notice when the session differs from what members
-- were last told. Returns how many notices it wrote.
CREATE OR REPLACE FUNCTION public.send_held_session_notice(p_schedule_id uuid, p_date date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_told_time    text;
  v_told_coaches text;
  v_now          record;
  v_class_name   text;
  v_date_str     text;
  v_title        text := 'Schedule Changed';
  v_message      text;
  v_count        integer;
BEGIN
  DELETE FROM public.schedule_change_notice_queue q
   WHERE q.schedule_id = p_schedule_id AND q.session_date = p_date
  RETURNING q.told_time, q.told_coaches INTO v_told_time, v_told_coaches;
  IF NOT FOUND OR p_date < public.jakarta_today() THEN
    RETURN 0;
  END IF;

  -- Cancelled meanwhile: that notice went out at once.
  IF EXISTS (SELECT 1 FROM public.schedule_overrides so
              WHERE so.schedule_id = p_schedule_id AND so.override_date = p_date
                AND (COALESCE(so.is_cancelled, false) OR so.override_type = 'cancelled')) THEN
    RETURN 0;
  END IF;

  SELECT * INTO v_now FROM public.session_notice_state(p_schedule_id, p_date);

  SELECT c.name INTO v_class_name
    FROM public.classes c
   WHERE c.id = COALESCE(
           (SELECT so.class_id FROM public.schedule_overrides so
             WHERE so.schedule_id = p_schedule_id AND so.override_date = p_date AND so.class_id IS NOT NULL
             LIMIT 1),
           (SELECT cs.class_id FROM public.class_schedule cs WHERE cs.id = p_schedule_id));
  v_date_str := to_char(p_date, 'FMDay, DD Mon YYYY');

  -- The wording of fn_notify_on_override_change; a new time wins over a new coach.
  IF v_now.class_time IS DISTINCT FROM v_told_time THEN
    v_message := 'Your ' || COALESCE(v_class_name, 'class')
               || ' class on ' || v_date_str || ' has a new time: '
               || replace(v_now.class_time, ' - ', ' – ') || '.';
  ELSIF v_now.coach_names IS DISTINCT FROM v_told_coaches THEN
    v_message := 'Your ' || COALESCE(v_class_name, 'class')
               || ' class on ' || v_date_str || ' has a new coach: '
               || COALESCE(v_now.coach_names, 'a new coach') || '.';
  ELSE
    RETURN 0; -- back to what members were last told
  END IF;

  INSERT INTO public.notifications (user_id, title, message, item_kind, item_id, item_date)
  SELECT DISTINCT recip.account_id, v_title, v_message, 'session', p_schedule_id, p_date
  FROM public.bookings b
  CROSS JOIN LATERAL (
    SELECT b.user_id AS account_id WHERE b.user_id IS NOT NULL
    UNION
    SELECT r.account_id FROM public.member_recipient_accounts(b.member_id) r
  ) recip
  WHERE b.schedule_id = p_schedule_id
    AND b.booking_date = p_date
    AND b.status NOT IN ('cancelled')
    AND recip.account_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.notifications n
      WHERE n.user_id = recip.account_id
        AND n.title = v_title
        AND n.message = v_message
        AND n.created_at > NOW() - INTERVAL '5 minutes'
    );
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

COMMENT ON FUNCTION public.send_held_session_notice(uuid, date) IS
  'takes one session and date off schedule_change_notice_queue and sends the Schedule Changed notice to its live bookings when the time or coaches differ from what they were last told. Internal: triggers and the cron job.';

REVOKE ALL ON FUNCTION public.send_held_session_notice(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_held_session_notice(uuid, date) TO service_role;

-- 4. The job: every row whose 5 minutes are up, or whose session now starts within 5 minutes
CREATE OR REPLACE FUNCTION public.send_due_session_notices()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  r       record;
  v_total integer := 0;
BEGIN
  FOR r IN
    SELECT q.schedule_id, q.session_date
      FROM public.schedule_change_notice_queue q
     WHERE q.send_after <= now()
        OR q.session_date < public.jakarta_today()
        OR (SELECT w.starts_at FROM public.booking_session_window(q.schedule_id, q.session_date, NULL) w)
             <= now() + interval '5 minutes'
     ORDER BY q.send_after
  LOOP
    BEGIN
      v_total := v_total + public.send_held_session_notice(r.schedule_id, r.session_date);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'send_due_session_notices: % / %: % (%)', r.schedule_id, r.session_date, SQLERRM, SQLSTATE;
      -- Drop the row, or it would fail again every minute.
      DELETE FROM public.schedule_change_notice_queue
       WHERE schedule_id = r.schedule_id AND session_date = r.session_date;
    END;
  END LOOP;
  RETURN v_total;
END;
$function$;

COMMENT ON FUNCTION public.send_due_session_notices() IS
  'pg_cron job send-held-schedule-notices (every minute). Sends each held This Week change notice whose 5 minutes are up or whose session starts within 5 minutes. Returns how many notices it wrote.';

REVOKE ALL ON FUNCTION public.send_due_session_notices() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_due_session_notices() TO service_role;

SELECT cron.schedule('send-held-schedule-notices', '* * * * *', 'SELECT public.send_due_session_notices()');

-- 5. Hold: before a plain change, note what members were last told
-- BEFORE, so session_notice_state() still reads the session as it was. A cancellation, a restore and a
-- past date are not held (fn_notify_on_override_change handles them). The row is noted for any
-- other write - one that changes nothing members are told is dropped by the job without a notice.
CREATE OR REPLACE FUNCTION public.fn_hold_override_change_notice()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_told record;
BEGIN
  IF NEW.schedule_id IS NULL
     OR NEW.override_date < public.jakarta_today()
     OR COALESCE(NEW.is_cancelled, false)
     OR (TG_OP = 'UPDATE' AND COALESCE(OLD.is_cancelled, false))
     OR (TG_OP = 'UPDATE' AND (OLD.schedule_id IS DISTINCT FROM NEW.schedule_id
                               OR OLD.override_date IS DISTINCT FROM NEW.override_date)) THEN
    RETURN NEW;
  END IF;

  -- Already held: members were last told what that row says.
  IF EXISTS (SELECT 1 FROM public.schedule_change_notice_queue q
              WHERE q.schedule_id = NEW.schedule_id AND q.session_date = NEW.override_date) THEN
    RETURN NEW;
  END IF;

  SELECT * INTO v_told FROM public.session_notice_state(NEW.schedule_id, NEW.override_date);

  INSERT INTO public.schedule_change_notice_queue (schedule_id, session_date, told_time, told_coaches, send_after)
  VALUES (NEW.schedule_id, NEW.override_date, v_told.class_time, v_told.coach_names, now() + interval '5 minutes')
  ON CONFLICT (schedule_id, session_date) DO NOTHING;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_hold_override_change_notice() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_hold_override_change_notice() TO service_role;

CREATE TRIGGER trg_hold_override_change_notice
  BEFORE INSERT OR UPDATE ON public.schedule_overrides
  FOR EACH ROW EXECUTE FUNCTION public.fn_hold_override_change_notice();

-- 6. The notice trigger: cancel / restore at once, a plain change only when the session is close
-- As in 20261028113341, except that cancel and restore drop the held row, and a time / coach change is
-- held instead of inserted.
CREATE OR REPLACE FUNCTION "public"."fn_notify_on_override_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_class_name      text;
  v_title           text;
  v_message         text;
  v_date_str        text;
  v_prev_coach      uuid;
  v_prev_extra      uuid[];
  v_prev_start      time;
  v_prev_end        time;
  v_prev_class      uuid;
  v_prev_cancelled  boolean;
  v_coach_changed   boolean;
  v_time_changed    boolean;
  v_class_changed   boolean;
BEGIN
  IF NEW.override_date < public.jakarta_today() OR NEW.schedule_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    v_prev_coach     := OLD.coach_id;
    v_prev_extra     := OLD.extra_coach_ids;
    v_prev_start     := OLD.start_time;
    v_prev_end       := OLD.end_time;
    v_prev_class     := OLD.class_id;
    v_prev_cancelled := COALESCE(OLD.is_cancelled, false);
  ELSE
    SELECT cs.coach_id, cs.extra_coach_ids, cs.start_time, cs.end_time, cs.class_id
      INTO v_prev_coach, v_prev_extra, v_prev_start, v_prev_end, v_prev_class
      FROM class_schedule cs
     WHERE cs.id = NEW.schedule_id;
    v_prev_cancelled := false;
  END IF;

  SELECT name INTO v_class_name FROM classes WHERE id = COALESCE(NEW.class_id, v_prev_class);
  v_date_str := to_char(NEW.override_date::date, 'FMDay, DD Mon YYYY');

  v_coach_changed := (v_prev_coach IS DISTINCT FROM NEW.coach_id)
                  OR (COALESCE(v_prev_extra, '{}') IS DISTINCT FROM COALESCE(NEW.extra_coach_ids, '{}'));
  v_time_changed  := (v_prev_start IS DISTINCT FROM NEW.start_time)
                  OR (v_prev_end   IS DISTINCT FROM NEW.end_time);
  v_class_changed := NEW.class_id IS NOT NULL AND v_prev_class IS DISTINCT FROM NEW.class_id;

  IF COALESCE(NEW.is_cancelled, false) THEN
    -- A held change is overtaken by the cancellation.
    DELETE FROM schedule_change_notice_queue
     WHERE schedule_id = NEW.schedule_id AND session_date = NEW.override_date;
    IF v_prev_cancelled THEN
      RETURN NEW;
    END IF;
    v_title   := 'Class Cancelled';
    v_message := 'Your ' || COALESCE(v_class_name, 'class')
               || ' class on ' || v_date_str || ' has been cancelled.';

  ELSIF v_prev_cancelled THEN
    v_title   := 'Class Restored';
    v_message := 'Your ' || COALESCE(v_class_name, 'class')
               || ' class on ' || v_date_str || ' has been restored.';

  ELSIF v_time_changed OR v_class_changed OR v_coach_changed THEN
    -- Held (trg_hold_override_change_notice) and sent by send-held-schedule-notices, unless the session
    -- starts within 5 minutes, before or after this change: then it goes now.
    IF (NEW.override_date + LEAST(COALESCE(v_prev_start, NEW.start_time), COALESCE(NEW.start_time, v_prev_start)))
         AT TIME ZONE 'Asia/Jakarta' <= now() + interval '5 minutes' THEN
      PERFORM public.send_held_session_notice(NEW.schedule_id, NEW.override_date);
    END IF;
    RETURN NEW;

  ELSE
    RETURN NEW;
  END IF;

  -- The notice names its session and date (item_*), so an outcome or the date passing can read it.
  INSERT INTO notifications (user_id, title, message, item_kind, item_id, item_date)
  SELECT DISTINCT recip.account_id, v_title, v_message, 'session', NEW.schedule_id, NEW.override_date
  FROM bookings b
  CROSS JOIN LATERAL (
    SELECT b.user_id AS account_id WHERE b.user_id IS NOT NULL
    UNION
    SELECT r.account_id FROM public.member_recipient_accounts(b.member_id) r
  ) recip
  WHERE b.schedule_id = NEW.schedule_id
    AND b.booking_date = NEW.override_date
    AND b.status NOT IN ('cancelled')
    AND recip.account_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM notifications n
      WHERE n.user_id = recip.account_id
        AND n.title = v_title
        AND n.message = v_message
        AND n.created_at > NOW() - INTERVAL '5 minutes'
    );

  RETURN NEW;
END;
$$;
