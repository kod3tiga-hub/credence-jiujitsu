-- fn_freeze_coach_snapshot_on_schedule_change runs when an admin changes a weekly slot's coach, time or
-- Gi/No-Gi. It writes the OLD values onto past bookings and a 'modified' schedule_overrides row onto
-- every past date of the slot, so history keeps showing who taught and when.
--  * A session is frozen only once it has started (its date + start time in Asia/Jakarta <= now), so a
--    session later today follows the change. A booking for today reads its session's start through
--    booking_session_window. A date with no row yet uses OLD.start_time;
--  * the back-fill starts at the site setting system_go_live_date (the day the app went into use):
--    rows for dates before it would only make the coaches they name look undeletable. With no valid
--    setting it goes two years back.

CREATE OR REPLACE FUNCTION public.past_data_freeze_from()
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  SELECT COALESCE(
    (SELECT s.setting_value::date
       FROM public.site_settings s
      WHERE s.setting_key = 'system_go_live_date'
        AND s.setting_value ~ '^\d{4}-\d{2}-\d{2}$'),
    (public.jakarta_today() - INTERVAL '2 years')::date
  )
$function$;

COMMENT ON FUNCTION public.past_data_freeze_from() IS
  'First date the past-data freeze writes: system_go_live_date, else two years back.';

REVOKE ALL ON FUNCTION public.past_data_freeze_from() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.past_data_freeze_from() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_freeze_coach_snapshot_on_schedule_change()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  coach_changed  BOOLEAN;
  time_changed   BOOLEAN;
  format_changed BOOLEAN;
  v_old_time     TEXT;
BEGIN
  coach_changed  := (OLD.coach_id IS DISTINCT FROM NEW.coach_id)
                 OR (OLD.extra_coach_ids IS DISTINCT FROM NEW.extra_coach_ids);
  time_changed   := (OLD.start_time IS DISTINCT FROM NEW.start_time)
                 OR (OLD.end_time   IS DISTINCT FROM NEW.end_time);
  format_changed := (OLD.training_format IS DISTINCT FROM NEW.training_format);

  IF NOT coach_changed AND NOT time_changed AND NOT format_changed THEN
    RETURN NEW;
  END IF;

  -- Only freeze past data for recurring templates.
  IF OLD.specific_date IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Part 1: Freeze OLD coach name into bookings of started sessions where coach_name_snapshot is NULL.
  IF coach_changed THEN
    UPDATE bookings b
    SET coach_name_snapshot = (
      SELECT string_agg(c_name, ' · ' ORDER BY sort_order)
      FROM (
        SELECT co.full_name AS c_name, 0 AS sort_order
        FROM coaches co WHERE co.id = OLD.coach_id AND OLD.coach_id IS NOT NULL
        UNION ALL
        SELECT co2.full_name, gs2.idx::int
        FROM LATERAL unnest(OLD.extra_coach_ids) WITH ORDINALITY AS gs2(eid, idx)
        JOIN coaches co2 ON co2.id = gs2.eid
      ) sub
    )
    WHERE b.schedule_id = OLD.id
      AND (b.booking_date < public.jakarta_today()
           OR (b.booking_date = public.jakarta_today()
               AND (SELECT w.starts_at FROM public.booking_session_window(OLD.id, b.booking_date, b.class_time_snapshot) w) <= now()))
      AND b.coach_name_snapshot IS NULL;
  END IF;

  -- Part 2: Freeze OLD time into bookings of started sessions where class_time_snapshot is NULL.
  IF time_changed AND OLD.start_time IS NOT NULL AND OLD.end_time IS NOT NULL THEN
    v_old_time := to_char(OLD.start_time::time, 'HH24:MI') || ' - ' || to_char(OLD.end_time::time, 'HH24:MI');
    UPDATE bookings b
    SET class_time_snapshot = v_old_time
    WHERE b.schedule_id = OLD.id
      AND (b.booking_date < public.jakarta_today()
           OR (b.booking_date = public.jakarta_today()
               AND (SELECT w.starts_at FROM public.booking_session_window(OLD.id, b.booking_date, b.class_time_snapshot) w) <= now()))
      AND b.class_time_snapshot IS NULL;
  END IF;

  -- Part 2b: Freeze OLD training_format into bookings of started sessions where snapshot is NULL.
  IF format_changed THEN
    UPDATE bookings b
    SET training_format_snapshot = OLD.training_format
    WHERE b.schedule_id = OLD.id
      AND (b.booking_date < public.jakarta_today()
           OR (b.booking_date = public.jakarta_today()
               AND (SELECT w.starts_at FROM public.booking_session_window(OLD.id, b.booking_date, b.class_time_snapshot) w) <= now()))
      AND b.training_format_snapshot IS NULL;
  END IF;

  -- Part 3: Insert schedule_overrides freeze records for every started day-of-week occurrence since
  --        past_data_freeze_from() that doesn't already have an override (covers By Class cards with
  --        zero bookings). A session later today is not frozen: it follows the change.
  INSERT INTO schedule_overrides (
    schedule_id, class_id, coach_id, extra_coach_ids,
    override_date, override_type, start_time, end_time, is_cancelled, training_format
  )
  SELECT
    OLD.id, OLD.class_id, OLD.coach_id, OLD.extra_coach_ids,
    gs.d::date, 'modified', OLD.start_time, OLD.end_time, false, OLD.training_format
  FROM generate_series(
    public.past_data_freeze_from(),
    public.jakarta_today(),
    INTERVAL '1 day'
  ) AS gs(d)
  WHERE EXTRACT(DOW FROM gs.d)::int = OLD.day_of_week
    AND ((gs.d::date + OLD.start_time) AT TIME ZONE 'Asia/Jakarta') <= now()
    AND NOT EXISTS (
      SELECT 1 FROM schedule_overrides so
      WHERE so.schedule_id = OLD.id AND so.override_date = gs.d::date
    );

  RETURN NEW;
END;
$function$;
