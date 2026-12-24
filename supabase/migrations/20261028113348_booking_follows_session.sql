-- A booking records the session's coach, time and Gi/No-Gi when it is made (coach_name_snapshot,
-- class_time_snapshot, training_format_snapshot). Those values follow a change to the session until it
-- starts:
--  * booking_snapshot_values is the one answer to "what does a booking of this session on this
--    date record?" - special class guest coach → that date's change → weekly slot;
--  * refresh_unstarted_booking_snapshots writes those values onto the live bookings of one session on
--    one date whose session, as it was scheduled before the change, has not started (Asia/Jakarta).
--    A started or past session is never touched;
--  * three AFTER triggers call it (schedule_overrides, class_schedule, special_classes), and every
--    upcoming session is brought up to date once at the end of this migration.
--
-- The member notifications read the slot and the date's change, never these columns, and the
-- triggers here sort after them.
-- Rewriting the snapshot columns runs at trigger depth > 1, so guard_booking_user_update treats it as
-- privileged; no bookings trigger reacts to these columns (the quota / notice triggers watch status).

-- 1. The values a booking of this session on this date records
CREATE OR REPLACE FUNCTION public.booking_snapshot_values(p_schedule_id uuid, p_booking_date date, p_class_id uuid)
 RETURNS TABLE(snap_class_time text, snap_coach_name text, snap_training_format text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_ov_coach_id  uuid;
  v_ov_extra_ids uuid[];
  v_cs_coach_id  uuid;
  v_cs_extra_ids uuid[];
BEGIN
  IF p_schedule_id IS NULL THEN
    RETURN;
  END IF;

  -- That date's change (one row per slot and date: schedule_overrides_schedule_date_key).
  SELECT so.coach_id, so.extra_coach_ids
    INTO v_ov_coach_id, v_ov_extra_ids
    FROM public.schedule_overrides so
   WHERE so.schedule_id = p_schedule_id
     AND so.override_date = p_booking_date
     AND NOT COALESCE(so.is_cancelled, false)
     AND COALESCE(so.override_type, '') <> 'cancelled'
   LIMIT 1;

  -- Time: that date's change, else the slot.
  SELECT to_char(so.start_time::time, 'HH24:MI') || ' - ' || to_char(so.end_time::time, 'HH24:MI')
    INTO snap_class_time
    FROM public.schedule_overrides so
   WHERE so.schedule_id = p_schedule_id
     AND so.override_date = p_booking_date
     AND so.start_time IS NOT NULL AND so.end_time IS NOT NULL
     AND NOT COALESCE(so.is_cancelled, false)
     AND COALESCE(so.override_type, '') <> 'cancelled'
   LIMIT 1;

  IF snap_class_time IS NULL THEN
    SELECT to_char(cs.start_time::time, 'HH24:MI') || ' - ' || to_char(cs.end_time::time, 'HH24:MI')
      INTO snap_class_time
      FROM public.class_schedule cs
     WHERE cs.id = p_schedule_id
       AND cs.start_time IS NOT NULL AND cs.end_time IS NOT NULL;
  END IF;

  -- Coach: a special class's guest coach, else that date's coaches, else the slot's.
  SELECT nullif(btrim(sc.coach_display), '')
    INTO snap_coach_name
    FROM public.special_classes sc
   WHERE sc.schedule_id = p_schedule_id
     AND sc.session_date = p_booking_date
   LIMIT 1;

  IF snap_coach_name IS NULL
     AND (v_ov_coach_id IS NOT NULL
          OR (v_ov_extra_ids IS NOT NULL AND array_length(v_ov_extra_ids, 1) > 0)) THEN
    SELECT string_agg(c_name, ' · ' ORDER BY sort_order)
      INTO snap_coach_name
      FROM (
        SELECT co.full_name AS c_name, 0 AS sort_order
          FROM public.coaches co WHERE co.id = v_ov_coach_id AND v_ov_coach_id IS NOT NULL
        UNION ALL
        SELECT co2.full_name, gs.idx::int
          FROM LATERAL unnest(COALESCE(v_ov_extra_ids, '{}')) WITH ORDINALITY AS gs(eid, idx)
          JOIN public.coaches co2 ON co2.id = gs.eid
      ) sub;
  END IF;

  IF snap_coach_name IS NULL THEN
    SELECT cs.coach_id, cs.extra_coach_ids
      INTO v_cs_coach_id, v_cs_extra_ids
      FROM public.class_schedule cs WHERE cs.id = p_schedule_id;

    SELECT string_agg(c_name, ' · ' ORDER BY sort_order)
      INTO snap_coach_name
      FROM (
        SELECT co.full_name AS c_name, 0 AS sort_order
          FROM public.coaches co WHERE co.id = v_cs_coach_id AND v_cs_coach_id IS NOT NULL
        UNION ALL
        SELECT co2.full_name, gs.idx::int
          FROM LATERAL unnest(COALESCE(v_cs_extra_ids, '{}')) WITH ORDINALITY AS gs(eid, idx)
          JOIN public.coaches co2 ON co2.id = gs.eid
      ) sub;
  END IF;

  -- Gi / No-Gi: that date's change, else the slot, else the class.
  SELECT so.training_format
    INTO snap_training_format
    FROM public.schedule_overrides so
   WHERE so.schedule_id = p_schedule_id
     AND so.override_date = p_booking_date
     AND so.training_format IS NOT NULL
     AND NOT COALESCE(so.is_cancelled, false)
     AND COALESCE(so.override_type, '') <> 'cancelled'
   LIMIT 1;

  IF snap_training_format IS NULL THEN
    SELECT cs.training_format INTO snap_training_format
      FROM public.class_schedule cs WHERE cs.id = p_schedule_id;
  END IF;

  IF snap_training_format IS NULL THEN
    SELECT public.fn_training_format_from_class_type(c.class_type) INTO snap_training_format
      FROM public.classes c WHERE c.id = p_class_id;
  END IF;

  RETURN NEXT;
END;
$function$;

COMMENT ON FUNCTION public.booking_snapshot_values(uuid, date, uuid) IS
  'Coach, time and Gi/No-Gi a booking of this session on this date records: special class guest coach, else that date''s change, else the slot. Internal: used by fn_populate_booking_snapshots and refresh_unstarted_booking_snapshots.';

REVOKE ALL ON FUNCTION public.booking_snapshot_values(uuid, date, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.booking_snapshot_values(uuid, date, uuid) TO service_role;

-- 2. The insert trigger reads the same answer (behaviour unchanged)
CREATE OR REPLACE FUNCTION public.fn_populate_booking_snapshots()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v record;
BEGIN
  IF NEW.class_name_snapshot IS NULL THEN
    SELECT name INTO NEW.class_name_snapshot FROM classes WHERE id = NEW.class_id;
  END IF;

  IF NEW.schedule_id IS NOT NULL THEN
    SELECT * INTO v FROM public.booking_snapshot_values(NEW.schedule_id, NEW.booking_date, NEW.class_id);

    IF NEW.class_time_snapshot IS NULL THEN
      NEW.class_time_snapshot := v.snap_class_time;
    END IF;
    IF NEW.coach_name_snapshot IS NULL THEN
      NEW.coach_name_snapshot := v.snap_coach_name;
    END IF;
    IF NEW.training_format_snapshot IS NULL THEN
      NEW.training_format_snapshot := v.snap_training_format;
    END IF;

  ELSE
    IF NEW.class_time_snapshot IS NULL THEN
      SELECT time_slot INTO NEW.class_time_snapshot FROM classes WHERE id = NEW.class_id;
    END IF;
    IF NEW.coach_name_snapshot IS NULL THEN
      SELECT instructor_name INTO NEW.coach_name_snapshot FROM classes WHERE id = NEW.class_id;
    END IF;
    IF NEW.training_format_snapshot IS NULL THEN
      SELECT fn_training_format_from_class_type(c.class_type) INTO NEW.training_format_snapshot
      FROM classes c WHERE c.id = NEW.class_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- 3. Rewrite the bookings of one session on one date, unless it has started
-- p_previous_start: the session's start time as it was BEFORE the change being applied (the caller knows
-- it; after the change the tables already hold the new one). NULL = unknown: each booking's own recorded
-- time stands in. The session counts as started from date + start in Asia/Jakarta, as in the freeze.
CREATE OR REPLACE FUNCTION public.refresh_unstarted_booking_snapshots(p_schedule_id uuid, p_booking_date date, p_previous_start time)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_count integer := 0;
BEGIN
  IF p_schedule_id IS NULL OR p_booking_date IS NULL OR p_booking_date < public.jakarta_today() THEN
    RETURN 0;  -- a past date has started by definition
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.class_schedule cs WHERE cs.id = p_schedule_id) THEN
    RETURN 0;  -- the slot is being deleted: its bookings keep what they recorded
  END IF;

  WITH fresh AS (
    SELECT b.id, v.snap_class_time, v.snap_coach_name, v.snap_training_format
      FROM public.bookings b
     CROSS JOIN LATERAL public.booking_snapshot_values(b.schedule_id, b.booking_date, b.class_id) v
     WHERE b.schedule_id = p_schedule_id
       AND b.booking_date = p_booking_date
       AND b.status IS DISTINCT FROM 'cancelled'
       AND COALESCE(
             (p_booking_date + p_previous_start) AT TIME ZONE 'Asia/Jakarta',
             (SELECT w.starts_at FROM public.booking_session_window(NULL, b.booking_date, b.class_time_snapshot) w)
           ) > now()
  )
  UPDATE public.bookings b
     SET coach_name_snapshot      = f.snap_coach_name,
         class_time_snapshot      = COALESCE(f.snap_class_time, b.class_time_snapshot),
         training_format_snapshot = COALESCE(f.snap_training_format, b.training_format_snapshot)
    FROM fresh f
   WHERE b.id = f.id
     AND (b.coach_name_snapshot IS DISTINCT FROM f.snap_coach_name
          OR b.class_time_snapshot IS DISTINCT FROM COALESCE(f.snap_class_time, b.class_time_snapshot)
          OR b.training_format_snapshot IS DISTINCT FROM COALESCE(f.snap_training_format, b.training_format_snapshot));

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

COMMENT ON FUNCTION public.refresh_unstarted_booking_snapshots(uuid, date, time) IS
  'Rewrites the coach / time / Gi-No-Gi recorded on the live bookings of one session on one date, unless that session (by its start before the change) has started. Internal: called by the schedule change triggers.';

REVOKE ALL ON FUNCTION public.refresh_unstarted_booking_snapshots(uuid, date, time) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_unstarted_booking_snapshots(uuid, date, time) TO service_role;

-- 4a. A date change: This Week edit, Reset this date, a coach / time change for one date
CREATE OR REPLACE FUNCTION public.fn_refresh_booking_snapshots_on_override()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_old_live boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.schedule_id     IS NOT DISTINCT FROM NEW.schedule_id
       AND OLD.override_date   IS NOT DISTINCT FROM NEW.override_date
       AND OLD.coach_id        IS NOT DISTINCT FROM NEW.coach_id
       AND OLD.extra_coach_ids IS NOT DISTINCT FROM NEW.extra_coach_ids
       AND OLD.start_time      IS NOT DISTINCT FROM NEW.start_time
       AND OLD.end_time        IS NOT DISTINCT FROM NEW.end_time
       AND OLD.training_format IS NOT DISTINCT FROM NEW.training_format
       AND OLD.is_cancelled    IS NOT DISTINCT FROM NEW.is_cancelled
       AND OLD.override_type   IS NOT DISTINCT FROM NEW.override_type THEN
      RETURN NULL;
    END IF;
  END IF;

  -- The date this row was on (update, delete): before the change it ran at this row's time, or at
  -- the slot's when the row was a cancellation.
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    v_old_live := NOT COALESCE(OLD.is_cancelled, false)
                  AND COALESCE(OLD.override_type, '') <> 'cancelled'
                  AND OLD.start_time IS NOT NULL;
    PERFORM public.refresh_unstarted_booking_snapshots(
      OLD.schedule_id, OLD.override_date,
      CASE WHEN v_old_live THEN OLD.start_time
           ELSE (SELECT cs.start_time FROM public.class_schedule cs WHERE cs.id = OLD.schedule_id) END);
  END IF;

  -- The date this row is on now, when it is a new date for the row: it had no change row before
  -- (one per slot and date), so it ran at the slot's time.
  IF TG_OP = 'INSERT' THEN
    PERFORM public.refresh_unstarted_booking_snapshots(
      NEW.schedule_id, NEW.override_date,
      (SELECT cs.start_time FROM public.class_schedule cs WHERE cs.id = NEW.schedule_id));
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.schedule_id IS DISTINCT FROM NEW.schedule_id OR OLD.override_date IS DISTINCT FROM NEW.override_date THEN
      PERFORM public.refresh_unstarted_booking_snapshots(
        NEW.schedule_id, NEW.override_date,
        (SELECT cs.start_time FROM public.class_schedule cs WHERE cs.id = NEW.schedule_id));
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_refresh_booking_snapshots_on_override() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_refresh_booking_snapshots_on_override() TO service_role;

CREATE OR REPLACE TRIGGER trg_refresh_booking_snapshots_on_override
  AFTER INSERT OR UPDATE OR DELETE ON public.schedule_overrides
  FOR EACH ROW EXECUTE FUNCTION public.fn_refresh_booking_snapshots_on_override();

-- 4b. A slot's coach, time or Gi/No-Gi (weekly slot, one-time class, a special class's own session)
CREATE OR REPLACE FUNCTION public.fn_refresh_booking_snapshots_on_slot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  r record;
BEGIN
  -- Each upcoming date with a live booking. Before the change it ran at that date's own time when the
  -- date was changed, else at the slot's old time.
  FOR r IN
    SELECT DISTINCT b.booking_date,
           COALESCE(
             (SELECT so.start_time
                FROM public.schedule_overrides so
               WHERE so.schedule_id = NEW.id
                 AND so.override_date = b.booking_date
                 AND so.start_time IS NOT NULL
                 AND NOT COALESCE(so.is_cancelled, false)
                 AND COALESCE(so.override_type, '') <> 'cancelled'
               LIMIT 1),
             OLD.start_time) AS previous_start
      FROM public.bookings b
     WHERE b.schedule_id = NEW.id
       AND b.booking_date >= public.jakarta_today()
       AND b.status IS DISTINCT FROM 'cancelled'
  LOOP
    PERFORM public.refresh_unstarted_booking_snapshots(NEW.id, r.booking_date, r.previous_start);
  END LOOP;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_refresh_booking_snapshots_on_slot() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_refresh_booking_snapshots_on_slot() TO service_role;

CREATE OR REPLACE TRIGGER trg_refresh_booking_snapshots_on_slot
  AFTER UPDATE OF coach_id, extra_coach_ids, start_time, end_time, training_format ON public.class_schedule
  FOR EACH ROW
  WHEN (OLD.coach_id IS DISTINCT FROM NEW.coach_id
        OR OLD.extra_coach_ids IS DISTINCT FROM NEW.extra_coach_ids
        OR OLD.start_time IS DISTINCT FROM NEW.start_time
        OR OLD.end_time IS DISTINCT FROM NEW.end_time
        OR OLD.training_format IS DISTINCT FROM NEW.training_format)
  EXECUTE FUNCTION public.fn_refresh_booking_snapshots_on_slot();

-- 4c. A special class's guest coach (added, changed, removed)
CREATE OR REPLACE FUNCTION public.fn_refresh_booking_snapshots_on_special()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.schedule_id IS NOT DISTINCT FROM NEW.schedule_id
       AND OLD.session_date IS NOT DISTINCT FROM NEW.session_date
       AND OLD.coach_display IS NOT DISTINCT FROM NEW.coach_display THEN
      RETURN NULL;
    END IF;
  END IF;

  -- A special class changes who teaches, never when: the session's start is the one it has now.
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM public.refresh_unstarted_booking_snapshots(
      OLD.schedule_id, OLD.session_date,
      (SELECT (w.starts_at AT TIME ZONE 'Asia/Jakarta')::time
         FROM public.booking_session_window(OLD.schedule_id, OLD.session_date, NULL) w));
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM public.refresh_unstarted_booking_snapshots(
      NEW.schedule_id, NEW.session_date,
      (SELECT (w.starts_at AT TIME ZONE 'Asia/Jakarta')::time
         FROM public.booking_session_window(NEW.schedule_id, NEW.session_date, NULL) w));
  END IF;

  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_refresh_booking_snapshots_on_special() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_refresh_booking_snapshots_on_special() TO service_role;

CREATE OR REPLACE TRIGGER trg_refresh_booking_snapshots_on_special
  AFTER INSERT OR UPDATE OR DELETE ON public.special_classes
  FOR EACH ROW EXECUTE FUNCTION public.fn_refresh_booking_snapshots_on_special();

-- 5. Catch up once: an upcoming booking made before a change that is already saved records that change
--   now. Each session's start is the one it has now (nothing changes it during this statement), so a
--   session that has started stays as it is. Past bookings are not touched.
SELECT public.refresh_unstarted_booking_snapshots(
         s.schedule_id, s.booking_date,
         (SELECT (w.starts_at AT TIME ZONE 'Asia/Jakarta')::time
            FROM public.booking_session_window(s.schedule_id, s.booking_date, NULL) w))
  FROM (SELECT DISTINCT b.schedule_id, b.booking_date
          FROM public.bookings b
         WHERE b.schedule_id IS NOT NULL
           AND b.booking_date >= public.jakarta_today()
           AND b.status IS DISTINCT FROM 'cancelled') s;
