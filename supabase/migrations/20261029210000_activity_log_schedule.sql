-- Activity Log, Schedule & Classes tab: category 'schedule', written by the database, kept forever.
-- Covers weekly slots and one-time classes, one date of a weekly class (an Undo of the same person's
-- change within 15 minutes reads *Change Undone*), special classes and Class Takeovers (one entry per
-- save_special_class call, row triggers quiet meanwhile), guest coaches and classes. Rows the past-data
-- freeze writes are not changes and are skipped.
-- The trigger functions are named trg_activity_log_* so each runs before the trigger that cancels the
-- bookings it counts (triggers of one timing fire in name order). They count with the cancel triggers'
-- readers, not the dialogs' count_* functions, which refuse a caller with no session: a cron or SQL
-- write must not fail on its log.

-- Shared wording

-- True while save_special_class() writes: it logs its own one entry.
CREATE OR REPLACE FUNCTION public.schedule_log_quiet()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(current_setting('credence.activity_log_quiet', true), '') = 'on';
$$;

-- "Monday" for a class_schedule.day_of_week (Sunday = 0).
CREATE OR REPLACE FUNCTION public.schedule_log_weekday(p_dow integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT (ARRAY['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'])[p_dow + 1];
$$;

-- "18:30–20:00".
CREATE OR REPLACE FUNCTION public.schedule_log_time(p_start time, p_end time)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT to_char(p_start, 'HH24:MI') || '–' || to_char(p_end, 'HH24:MI');
$$;

-- A class by name; no class = an open session (a special class anyone may book).
CREATE OR REPLACE FUNCTION public.schedule_log_class_name(p_class_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_class_id IS NULL THEN 'Open session'
    ELSE coalesce((SELECT c.name FROM public.classes c WHERE c.id = p_class_id), 'Unknown class')
  END;
$$;

-- The coaches of a session in the order the app shows them, "Budi · Rina".
CREATE OR REPLACE FUNCTION public.schedule_log_coaches(p_coach_id uuid, p_extra uuid[])
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(string_agg(coalesce(nullif(btrim(c.full_name), ''), c.name), ' · ' ORDER BY ids.n), 'No coach')
  FROM unnest(array_prepend(p_coach_id, coalesce(p_extra, '{}'::uuid[]))) WITH ORDINALITY AS ids(id, n)
  JOIN public.coaches c ON c.id = ids.id;
$$;

-- Gi / No-Gi as resolveScheduleClassType() shows it: only on a class whose colour follows the format.
CREATE OR REPLACE FUNCTION public.schedule_log_gi(p_format text, p_class_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_format IN ('gi', 'nogi')
         AND NOT EXISTS (
           SELECT 1 FROM public.classes c
           WHERE c.id = p_class_id
             AND (lower(coalesce(c.category, '')) = 'open'
                  OR regexp_replace(lower(btrim(coalesce(c.class_type, ''))), '[\s-]+', '_', 'g')
                     IN ('open_mat', 'private', 'private_class', 'community', 'community_open_mat', 'special'))
         )
      THEN CASE p_format WHEN 'gi' THEN 'Gi' ELSE 'No-Gi' END
    ELSE 'Not set'
  END;
$$;

-- What a session is, as the Before / After rows show it.
CREATE OR REPLACE FUNCTION public.schedule_log_session(
  p_class_id uuid, p_coach_id uuid, p_extra uuid[], p_start time, p_end time, p_format text
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'class', public.schedule_log_class_name(p_class_id),
    'time', public.schedule_log_time(p_start, p_end),
    'coach', public.schedule_log_coaches(p_coach_id, p_extra),
    'gi_no_gi', public.schedule_log_gi(p_format, p_class_id)
  );
$$;

-- The keys whose value differs: {"before": {...}, "after": {...}}.
CREATE OR REPLACE FUNCTION public.activity_log_changes(p_before jsonb, p_after jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'before', coalesce(jsonb_object_agg(k, coalesce(p_before -> k, 'null'::jsonb)), '{}'::jsonb),
    'after', coalesce(jsonb_object_agg(k, coalesce(p_after -> k, 'null'::jsonb)), '{}'::jsonb)
  )
  FROM (
    SELECT jsonb_object_keys(coalesce(p_before, '{}'::jsonb)) AS k
    UNION
    SELECT jsonb_object_keys(coalesce(p_after, '{}'::jsonb))
  ) keys
  WHERE (p_before -> k) IS DISTINCT FROM (p_after -> k);
$$;

-- A field in words, for the message (the page labels the Before / After rows itself: FIELD_LABELS in
-- logUtils.ts, which falls back on the same capitalisation).
CREATE OR REPLACE FUNCTION public.schedule_log_field_label(p_key text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_key
    WHEN 'gi_no_gi' THEN 'Gi / No-Gi'
    WHEN 'duration_minutes' THEN 'Duration (min)'
    WHEN 'image_url' THEN 'Image'
    WHEN 'header_image_url' THEN 'Header Image'
    ELSE initcap(replace(p_key, '_', ' '))
  END;
$$;

-- "Time, Coach" - the changed fields of a changes object, in the order a person reads a session.
CREATE OR REPLACE FUNCTION public.schedule_log_field_list(p_changes jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT string_agg(public.schedule_log_field_label(k), ', ' ORDER BY
           array_position(ARRAY['status', 'class', 'title', 'label', 'day', 'date', 'time', 'coach', 'guest_coach', 'gi_no_gi'], k), k)
  FROM jsonb_object_keys(coalesce(p_changes -> 'after', '{}'::jsonb)) k;
$$;

-- Shared by every writer below: one entry on the Schedule & Classes tab.
CREATE OR REPLACE FUNCTION public.write_schedule_log(
  p_action text, p_entity_type text, p_entity_id uuid, p_message text, p_details jsonb
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  INSERT INTO public.activity_logs (action, entity_type, entity_id, category, details)
  VALUES (p_action, p_entity_type, p_entity_id, 'schedule',
          jsonb_strip_nulls(jsonb_build_object('message', p_message) || coalesce(p_details, '{}'::jsonb)));
$$;

REVOKE ALL ON FUNCTION public.schedule_log_class_name(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.schedule_log_coaches(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.schedule_log_gi(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.schedule_log_session(uuid, uuid, uuid[], time, time, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.write_schedule_log(text, text, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

-- 1. Weekly slots and one-time classes

-- A slot as the log shows it: a weekly one by its day, a one-time one by its date; status Active /
-- Inactive (weekly) or Running / Cancelled (one date). Both "off" switches count (is_cancelled is the
-- eye in the Schedule Manager, is_active the older switch).
CREATE OR REPLACE FUNCTION public.schedule_log_slot_state(p_slot public.class_schedule)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT public.schedule_log_session(p_slot.class_id, p_slot.coach_id, p_slot.extra_coach_ids,
                                     p_slot.start_time, p_slot.end_time, p_slot.training_format)
      || CASE
           WHEN p_slot.specific_date IS NULL THEN jsonb_build_object(
             'day', public.schedule_log_weekday(p_slot.day_of_week),
             'status', CASE WHEN coalesce(p_slot.is_cancelled, false) OR NOT coalesce(p_slot.is_active, true)
                            THEN 'Inactive' ELSE 'Active' END)
           ELSE jsonb_build_object(
             'date', public.activity_log_session_date(p_slot.specific_date),
             'status', CASE WHEN coalesce(p_slot.is_cancelled, false) OR NOT coalesce(p_slot.is_active, true)
                            THEN 'Cancelled' ELSE 'Running' END)
         END;
$$;

-- "Adults Gi, Monday 18:30" / "Adults Gi on Mon 5 Oct 2026 at 18:30".
CREATE OR REPLACE FUNCTION public.schedule_log_slot_name(p_slot public.class_schedule)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_slot.specific_date IS NULL THEN
      format('%s, %s %s', public.schedule_log_class_name(p_slot.class_id),
             public.schedule_log_weekday(p_slot.day_of_week), to_char(p_slot.start_time, 'HH24:MI'))
    ELSE
      format('%s on %s at %s', public.schedule_log_class_name(p_slot.class_id),
             public.activity_log_session_date(p_slot.specific_date), to_char(p_slot.start_time, 'HH24:MI'))
  END;
$$;

REVOKE ALL ON FUNCTION public.schedule_log_slot_state(public.class_schedule) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.schedule_log_slot_name(public.class_schedule) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_activity_log_slot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_weekly    boolean := NEW.specific_date IS NULL;
  v_special   public.special_classes;
  v_changes   jsonb;
  v_was_off   boolean;
  v_is_off    boolean;
  v_cancelled integer;
  v_action    text;
  v_message   text;
  v_state     jsonb := public.schedule_log_slot_state(NEW);
BEGIN
  IF public.schedule_log_quiet() THEN
    RETURN NULL;
  END IF;

  IF NOT v_weekly THEN
    SELECT * INTO v_special FROM public.special_classes WHERE schedule_id = NEW.id LIMIT 1;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_action := CASE WHEN v_weekly THEN 'schedule_slot_added' ELSE 'one_time_class_added' END;
    v_message := format('%s added: %s–%s · %s%s',
                        CASE WHEN v_weekly THEN 'Weekly class' ELSE 'One-time class' END,
                        public.schedule_log_slot_name(NEW), to_char(NEW.end_time, 'HH24:MI'),
                        v_state ->> 'coach',
                        CASE WHEN v_state ->> 'gi_no_gi' <> 'Not set' THEN ' · ' || (v_state ->> 'gi_no_gi') ELSE '' END);
    PERFORM public.write_schedule_log(v_action, 'class_schedule', NEW.id, v_message, jsonb_build_object(
      'schedule_id', NEW.id, 'session_date', NEW.specific_date,
      'subject', public.schedule_log_class_name(NEW.class_id),
      'before', '{}'::jsonb, 'after', v_state));
    RETURN NULL;
  END IF;

  -- A one-time session that has started is history.
  IF NOT v_weekly AND ((OLD.specific_date + OLD.start_time) AT TIME ZONE 'Asia/Jakarta') <= now() THEN
    RETURN NULL;
  END IF;

  v_changes := public.activity_log_changes(public.schedule_log_slot_state(OLD), v_state);
  IF v_changes -> 'after' = '{}'::jsonb THEN
    RETURN NULL;
  END IF;

  v_was_off := coalesce(OLD.is_cancelled, false) OR NOT coalesce(OLD.is_active, true);
  v_is_off := coalesce(NEW.is_cancelled, false) OR NOT coalesce(NEW.is_active, true);

  IF v_weekly THEN
    v_action := CASE
      WHEN v_is_off AND NOT v_was_off THEN 'schedule_slot_deactivated'
      WHEN v_was_off AND NOT v_is_off THEN 'schedule_slot_activated'
      ELSE 'schedule_slot_updated'
    END;
    v_message := CASE v_action
      WHEN 'schedule_slot_deactivated' THEN format('Weekly class %s deactivated', public.schedule_log_slot_name(OLD))
      WHEN 'schedule_slot_activated' THEN format('Weekly class %s activated', public.schedule_log_slot_name(OLD))
      ELSE CASE
        WHEN (v_changes -> 'after') ?| ARRAY['day', 'time'] THEN
          format('Weekly class %s moved to %s %s', public.schedule_log_slot_name(OLD),
                 v_state ->> 'day', v_state ->> 'time')
        ELSE format('Weekly class %s changed', public.schedule_log_slot_name(OLD))
      END
    END;
  ELSE
    v_action := CASE
      WHEN v_is_off AND NOT v_was_off THEN 'cancelled'
      WHEN v_was_off AND NOT v_is_off THEN 'restored'
      ELSE 'updated'
    END;
    IF v_action = 'cancelled' THEN
      v_cancelled := (SELECT count(*)::integer FROM public.session_cancellable_booking_ids(NEW.id, ARRAY[OLD.specific_date]));
    END IF;
    v_message := format('%s%s',
      CASE WHEN v_special.id IS NOT NULL
           THEN format('%s %s on %s at %s', v_special.label, v_special.title,
                       public.activity_log_session_date(OLD.specific_date), to_char(OLD.start_time, 'HH24:MI'))
           ELSE 'One-time class ' || public.schedule_log_slot_name(OLD) END,
      CASE v_action
        WHEN 'cancelled' THEN format(' cancelled · %s',
          CASE WHEN v_cancelled > 0 THEN public.count_words(v_cancelled, 'booking') || ' cancelled' ELSE 'no bookings to cancel' END)
        WHEN 'restored' THEN ' restored (cancelled bookings stay cancelled)'
        ELSE ' changed'
      END);
    v_action := CASE WHEN v_special.id IS NOT NULL THEN 'special_class_' ELSE 'one_time_class_' END || v_action;
  END IF;

  IF (v_changes -> 'after') - 'status' <> '{}'::jsonb THEN
    v_message := v_message || ': ' || public.schedule_log_field_list(jsonb_build_object('after', (v_changes -> 'after') - 'status'));
  END IF;

  PERFORM public.write_schedule_log(v_action, 'class_schedule', NEW.id, v_message, jsonb_build_object(
    'schedule_id', NEW.id, 'session_date', NEW.specific_date,
    'subject', coalesce(v_special.title, public.schedule_log_class_name(NEW.class_id)),
    'bookings_cancelled', v_cancelled,
    'before', v_changes -> 'before', 'after', v_changes -> 'after'));
  RETURN NULL;
END;
$$;

-- BEFORE DELETE, so the bookings it is about to cancel (trg_cancel_bookings_on_schedule_delete, after
-- this trigger by name) can still be counted, and a special class it carries can still be named.
CREATE OR REPLACE FUNCTION public.fn_activity_log_slot_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_special   public.special_classes;
  v_cancelled integer;
  v_kind      text;
  v_message   text;
BEGIN
  IF public.schedule_log_quiet() THEN
    RETURN OLD;
  END IF;
  -- Deleting a class takes its slots with it: the class's entry counts them.
  IF OLD.class_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.classes c WHERE c.id = OLD.class_id) THEN
    RETURN OLD;
  END IF;

  SELECT * INTO v_special FROM public.special_classes
   WHERE schedule_id = OLD.id AND OLD.specific_date IS NOT NULL LIMIT 1;
  v_cancelled := (SELECT count(*)::integer FROM public.schedule_cancellable_booking_ids(ARRAY[OLD.id]));
  v_kind := CASE
    WHEN OLD.specific_date IS NULL THEN 'schedule_slot_removed'
    WHEN v_special.id IS NOT NULL THEN 'special_class_removed'
    ELSE 'one_time_class_removed'
  END;
  -- The Schedule Manager's words: Delete is permanent (a special class is removed, as in its dialog).
  v_message := format('%s: %s–%s · %s',
    CASE v_kind
      WHEN 'schedule_slot_removed' THEN 'Weekly class deleted'
      WHEN 'special_class_removed' THEN format('%s %s removed', v_special.label, v_special.title)
      ELSE 'One-time class deleted'
    END,
    public.schedule_log_slot_name(OLD), to_char(OLD.end_time, 'HH24:MI'),
    CASE WHEN v_cancelled > 0 THEN public.count_words(v_cancelled, 'upcoming booking') || ' cancelled'
         ELSE 'no upcoming bookings' END);

  PERFORM public.write_schedule_log(v_kind, 'class_schedule', OLD.id, v_message, jsonb_build_object(
    'schedule_id', OLD.id, 'session_date', OLD.specific_date,
    'subject', coalesce(v_special.title, public.schedule_log_class_name(OLD.class_id)),
    'bookings_cancelled', v_cancelled,
    'before', public.schedule_log_slot_state(OLD), 'after', '{}'::jsonb));
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_activity_log_slot() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_activity_log_slot_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_activity_log_slot ON public.class_schedule;
CREATE TRIGGER trg_activity_log_slot
  AFTER INSERT OR UPDATE ON public.class_schedule
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_slot();

DROP TRIGGER IF EXISTS trg_activity_log_slot_delete ON public.class_schedule;
CREATE TRIGGER trg_activity_log_slot_delete
  BEFORE DELETE ON public.class_schedule
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_slot_delete();

-- 2. One date of a weekly class

-- That date's session as the log shows it, status Running / Cancelled.
CREATE OR REPLACE FUNCTION public.schedule_log_override_state(p_row public.schedule_overrides)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT public.schedule_log_session(p_row.class_id, p_row.coach_id, p_row.extra_coach_ids,
                                     p_row.start_time, p_row.end_time, p_row.training_format)
      || jsonb_build_object('status', CASE WHEN coalesce(p_row.is_cancelled, false) OR p_row.override_type = 'cancelled'
                                           THEN 'Cancelled' ELSE 'Running' END);
$$;

-- The weekly session that date falls back on without a change.
CREATE OR REPLACE FUNCTION public.schedule_log_weekly_state(p_slot public.class_schedule)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT public.schedule_log_session(p_slot.class_id, p_slot.coach_id, p_slot.extra_coach_ids,
                                     p_slot.start_time, p_slot.end_time, p_slot.training_format)
      || jsonb_build_object('status', 'Running');
$$;

-- Whether a change undoes the same person's last change of that session within 15 minutes: the last
-- entry was a change, and this one turns its After back into its Before.
CREATE OR REPLACE FUNCTION public.schedule_log_is_undo(p_schedule_id uuid, p_date date, p_changes jsonb)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce((
    SELECT l.action IN ('session_updated', 'session_change_undone')
       AND l.actor_id IS NOT DISTINCT FROM auth.uid()
       AND l.created_at > now() - interval '15 minutes'
       AND l.details -> 'before' = p_changes -> 'after'
       AND l.details -> 'after' = p_changes -> 'before'
    FROM public.activity_logs l
    WHERE l.category = 'schedule'
      AND l.entity_type = 'schedule_overrides'
      AND l.details ->> 'schedule_id' = p_schedule_id::text
      AND l.details ->> 'session_date' = p_date::text
    ORDER BY l.created_at DESC, l.id DESC
    LIMIT 1
  ), false);
$$;

REVOKE ALL ON FUNCTION public.schedule_log_override_state(public.schedule_overrides) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.schedule_log_weekly_state(public.class_schedule) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.schedule_log_is_undo(uuid, date, jsonb) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_activity_log_override()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row       public.schedule_overrides := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  v_slot      public.class_schedule;
  v_start     time;
  v_class     uuid;
  v_before    jsonb;
  v_after     jsonb;
  v_changes   jsonb;
  v_was_off   boolean;
  v_is_off    boolean;
  v_cancelled integer;
  v_action    text;
  v_when      text;
  v_message   text;
BEGIN
  IF public.schedule_log_quiet() THEN
    RETURN NULL;
  END IF;

  IF v_row.schedule_id IS NOT NULL THEN
    SELECT * INTO v_slot FROM public.class_schedule WHERE id = v_row.schedule_id;
    -- The slot or the class is being deleted: their own entry says so.
    IF v_slot.id IS NULL OR NOT EXISTS (SELECT 1 FROM public.classes c WHERE c.id = v_row.class_id) THEN
      RETURN NULL;
    END IF;
  END IF;

  -- The session as it stood before this write; a started (or past) one is history. That is also
  -- every row the past-data freeze writes (fn_freeze_coach_snapshot_on_schedule_change).
  v_start := CASE WHEN TG_OP = 'INSERT' THEN coalesce(v_slot.start_time, NEW.start_time) ELSE OLD.start_time END;
  v_class := CASE WHEN TG_OP = 'INSERT' THEN coalesce(v_slot.class_id, NEW.class_id) ELSE OLD.class_id END;
  IF ((v_row.override_date + v_start) AT TIME ZONE 'Asia/Jakarta') <= now() THEN
    RETURN NULL;
  END IF;
  v_when := format('%s on %s at %s', public.schedule_log_class_name(v_class),
                   public.activity_log_session_date(v_row.override_date), to_char(v_start, 'HH24:MI'));

  -- A one-date class of the old kind (an 'added' override, no weekly slot).
  IF v_row.schedule_id IS NULL THEN
    v_before := CASE WHEN TG_OP = 'INSERT' THEN '{}'::jsonb
                     ELSE public.schedule_log_override_state(OLD) || jsonb_build_object('date', public.activity_log_session_date(OLD.override_date)) END;
    v_after := CASE WHEN TG_OP = 'DELETE' THEN '{}'::jsonb
                    ELSE public.schedule_log_override_state(NEW) || jsonb_build_object('date', public.activity_log_session_date(NEW.override_date)) END;
    v_changes := public.activity_log_changes(v_before, v_after);
    IF TG_OP = 'UPDATE' AND v_changes -> 'after' = '{}'::jsonb THEN
      RETURN NULL;
    END IF;
    v_action := 'one_time_class_' || CASE TG_OP WHEN 'INSERT' THEN 'added' WHEN 'DELETE' THEN 'removed'
      ELSE CASE
        WHEN v_after ->> 'status' = 'Cancelled' AND v_before ->> 'status' = 'Running' THEN 'cancelled'
        WHEN v_after ->> 'status' = 'Running' AND v_before ->> 'status' = 'Cancelled' THEN 'restored'
        ELSE 'updated'
      END
    END;
    v_message := format('One-time class %s %s', v_when, CASE TG_OP WHEN 'INSERT' THEN 'added' WHEN 'DELETE' THEN 'deleted'
                        ELSE replace(v_action, 'one_time_class_', '') || ': ' || public.schedule_log_field_list(v_changes) END);
    PERFORM public.write_schedule_log(v_action, 'schedule_overrides', v_row.id, v_message, jsonb_build_object(
      'session_date', v_row.override_date, 'subject', public.schedule_log_class_name(v_class),
      'before', v_changes -> 'before', 'after', v_changes -> 'after'));
    RETURN NULL;
  END IF;

  v_before := CASE WHEN TG_OP = 'INSERT' THEN public.schedule_log_weekly_state(v_slot) ELSE public.schedule_log_override_state(OLD) END;
  v_after := CASE WHEN TG_OP = 'DELETE' THEN public.schedule_log_weekly_state(v_slot) ELSE public.schedule_log_override_state(NEW) END;
  v_changes := public.activity_log_changes(v_before, v_after);
  v_was_off := v_before ->> 'status' = 'Cancelled';
  v_is_off := v_after ->> 'status' = 'Cancelled';

  IF v_is_off AND NOT v_was_off THEN
    v_action := 'session_cancelled';
    v_cancelled := (SELECT count(*)::integer FROM public.session_cancellable_booking_ids(v_row.schedule_id, ARRAY[v_row.override_date]));
    v_message := format('%s cancelled for this date · %s', v_when,
      CASE WHEN v_cancelled > 0 THEN public.count_words(v_cancelled, 'booking') || ' cancelled' ELSE 'no bookings to cancel' END);
  ELSIF v_was_off AND NOT v_is_off THEN
    v_action := 'session_restored';
    v_message := format('%s restored for this date (cancelled bookings stay cancelled)', v_when);
  ELSIF v_is_off THEN
    RETURN NULL;  -- cancelled before and after (a REPLACE of a session already cancelled)
  ELSIF TG_OP = 'DELETE' THEN
    v_action := CASE WHEN public.schedule_log_is_undo(v_row.schedule_id, v_row.override_date, v_changes)
                     THEN 'session_change_undone' ELSE 'session_reset' END;
    v_message := CASE v_action
      WHEN 'session_change_undone' THEN format('Undone: %s is back to the weekly schedule', v_when)
      ELSE format('%s reset to the weekly schedule', v_when)
    END;
  ELSE
    IF v_changes -> 'after' = '{}'::jsonb THEN
      RETURN NULL;
    END IF;
    v_action := CASE WHEN public.schedule_log_is_undo(v_row.schedule_id, v_row.override_date, v_changes)
                     THEN 'session_change_undone' ELSE 'session_updated' END;
    v_message := CASE v_action
      WHEN 'session_change_undone' THEN format('Undone: %s is back as it was', v_when)
      ELSE format('%s changed for this date only', v_when)
    END;
  END IF;

  IF (v_changes -> 'after') - 'status' <> '{}'::jsonb THEN
    v_message := v_message || ': ' || public.schedule_log_field_list(jsonb_build_object('after', (v_changes -> 'after') - 'status'));
  END IF;

  PERFORM public.write_schedule_log(v_action, 'schedule_overrides', v_row.id, v_message, jsonb_build_object(
    'schedule_id', v_row.schedule_id, 'session_date', v_row.override_date,
    'subject', public.schedule_log_class_name(v_class),
    'bookings_cancelled', v_cancelled,
    'before', v_changes -> 'before', 'after', v_changes -> 'after'));
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_activity_log_override() FROM PUBLIC, anon, authenticated;

-- AFTER, named to run before trg_cancel_bookings_on_override_cancel(_upd), which cancels the bookings
-- the entry counts.
DROP TRIGGER IF EXISTS trg_activity_log_override ON public.schedule_overrides;
CREATE TRIGGER trg_activity_log_override
  AFTER INSERT OR UPDATE OR DELETE ON public.schedule_overrides
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_override();

-- 3. Special classes and Class Takeovers

-- A special class as the log shows it. A takeover's time and coach belong to its weekly session (that
-- date's change has its own entry), so only a special class with its own session shows them.
CREATE OR REPLACE FUNCTION public.schedule_log_special_state(p_special public.special_classes, p_slot public.class_schedule)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
      'label', p_special.label,
      'title', p_special.title,
      'date', public.activity_log_session_date(p_special.session_date),
      'guest_coach', coalesce(p_special.coach_display, 'None'),
      'description', coalesce(p_special.description, ''),
      'highlights', array_to_string(coalesce(p_special.highlights, '{}'), ', '),
      'price_label', coalesce(p_special.price_label, ''),
      'price_note', coalesce(p_special.price_note, ''),
      'poster', coalesce(p_special.poster_url, '')
    )
    || CASE WHEN p_slot.specific_date IS NOT NULL THEN jsonb_build_object(
         'time', public.schedule_log_time(p_slot.start_time, p_slot.end_time),
         'coach', public.schedule_log_coaches(p_slot.coach_id, p_slot.extra_coach_ids),
         'who_can_book', CASE WHEN p_slot.class_id IS NULL THEN 'Everyone'
                              ELSE 'Same rules as ' || public.schedule_log_class_name(p_slot.class_id) END,
         'gi_no_gi', public.schedule_log_gi(p_slot.training_format, p_slot.class_id))
       ELSE jsonb_build_object('class', public.schedule_log_class_name(p_slot.class_id))
       END;
$$;

-- One entry for a special class created or changed. A poster reads "Changed", never its address.
CREATE OR REPLACE FUNCTION public.log_special_class_change(
  p_before public.special_classes, p_before_slot public.class_schedule,
  p_after public.special_classes, p_after_slot public.class_schedule
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_before  jsonb := CASE WHEN p_before.id IS NULL THEN '{}'::jsonb ELSE public.schedule_log_special_state(p_before, p_before_slot) END;
  v_after   jsonb := public.schedule_log_special_state(p_after, p_after_slot);
  v_changes jsonb;
  v_start   text := to_char(p_after_slot.start_time, 'HH24:MI');
  v_message text;
BEGIN
  IF p_after.id IS NULL THEN
    RETURN;
  END IF;
  v_changes := public.activity_log_changes(v_before, v_after);
  IF v_changes -> 'after' = '{}'::jsonb THEN
    RETURN;
  END IF;
  IF p_before.id IS NULL THEN
    -- Nothing to compare a new one with: its After shows what it is, without the empty fields.
    v_changes := jsonb_build_object('before', '{}'::jsonb, 'after', (
      SELECT coalesce(jsonb_object_agg(key, value), '{}'::jsonb) FROM jsonb_each(v_changes -> 'after')
      WHERE value <> '""'::jsonb));
  END IF;
  IF v_changes -> 'after' ? 'poster' THEN
    v_changes := jsonb_set(v_changes, '{after,poster}', to_jsonb(CASE WHEN v_after ->> 'poster' = '' THEN 'None'::text ELSE 'Changed'::text END));
    IF p_before.id IS NOT NULL THEN
      v_changes := jsonb_set(v_changes, '{before,poster}',
        to_jsonb(CASE WHEN coalesce(v_before ->> 'poster', '') = '' THEN 'None'::text ELSE 'Previous poster'::text END));
    END IF;
  END IF;

  v_message := CASE
    WHEN p_before.id IS NULL THEN
      format('%s added: %s on %s at %s%s', p_after.label, p_after.title,
             public.activity_log_session_date(p_after.session_date), v_start,
             CASE WHEN p_after.coach_display IS NOT NULL THEN ' · guest coach ' || p_after.coach_display
                  WHEN p_after_slot.specific_date IS NOT NULL THEN ' · ' || public.schedule_log_coaches(p_after_slot.coach_id, p_after_slot.extra_coach_ids)
                  ELSE '' END)
    ELSE
      format('%s %s on %s changed: %s', p_after.label, p_after.title,
             public.activity_log_session_date(p_before.session_date), public.schedule_log_field_list(v_changes))
  END;

  PERFORM public.write_schedule_log(
    CASE WHEN p_before.id IS NULL THEN 'special_class_created' ELSE 'special_class_updated' END,
    'special_classes', p_after.id, v_message, jsonb_build_object(
      'schedule_id', p_after.schedule_id, 'session_date', p_after.session_date,
      'special_class_id', p_after.id, 'subject', p_after.title,
      'before', v_changes -> 'before', 'after', v_changes -> 'after'));
END;
$$;

REVOKE ALL ON FUNCTION public.schedule_log_special_state(public.special_classes, public.class_schedule) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.log_special_class_change(public.special_classes, public.class_schedule, public.special_classes, public.class_schedule) FROM PUBLIC, anon, authenticated;

-- The rows themselves: a removal (a takeover; a special class with its own session is removed with
-- its slot, whose entry names it), and a write outside save_special_class (SQL). A guest coach rename
-- reaching an upcoming special class is part of the rename's entry.
CREATE OR REPLACE FUNCTION public.fn_activity_log_special()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_slot public.class_schedule;
  v_none public.special_classes;
BEGIN
  IF public.schedule_log_quiet() THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    SELECT * INTO v_slot FROM public.class_schedule WHERE id = OLD.schedule_id;
    IF v_slot.id IS NULL THEN
      RETURN NULL;
    END IF;
    PERFORM public.write_schedule_log('special_class_removed', 'special_classes', OLD.id,
      format('%s removed: %s on %s%s%s', OLD.label, OLD.title, public.activity_log_session_date(OLD.session_date),
             CASE WHEN OLD.coach_display IS NOT NULL THEN ' · guest coach ' || OLD.coach_display ELSE '' END,
             -- Only trg_prune_special_classes_on_slot_move removes one from inside another write.
             CASE WHEN pg_trigger_depth() > 1 THEN ' (its weekly class moved to another day)' ELSE '' END),
      jsonb_build_object(
        'schedule_id', OLD.schedule_id, 'session_date', OLD.session_date,
        'special_class_id', OLD.id, 'subject', OLD.title,
        'before', public.schedule_log_special_state(OLD, v_slot) - 'poster', 'after', '{}'::jsonb));
    RETURN NULL;
  END IF;

  IF pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_slot FROM public.class_schedule WHERE id = NEW.schedule_id;
  IF TG_OP = 'INSERT' THEN
    PERFORM public.log_special_class_change(v_none, v_slot, NEW, v_slot);
  ELSE
    PERFORM public.log_special_class_change(OLD, v_slot, NEW, v_slot);
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_activity_log_special() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_activity_log_special ON public.special_classes;
CREATE TRIGGER trg_activity_log_special
  AFTER INSERT OR UPDATE OR DELETE ON public.special_classes
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_special();

-- save_special_class: the body of 20261027125435 (baseline) unchanged, plus the entry. It writes the
-- slot and the special_classes row with the row triggers quiet, then logs one entry for the call.
CREATE OR REPLACE FUNCTION public.save_special_class(p_id uuid, p_schedule_id uuid, p_session_date date, p_session jsonb DEFAULT '{}'::jsonb, p_details jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_today       date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_existing    record;
  v_slot        record;
  v_schedule_id uuid;
  v_class_id    uuid;
  v_start       time;
  v_end         time;
  v_coach_ids   uuid[];
  v_room        text;
  v_format      text;
  v_booked      int;
  v_id          uuid;
  v_label       text := nullif(btrim(coalesce(p_details->>'label', '')), '');
  v_title       text := nullif(btrim(coalesce(p_details->>'title', '')), '');
  v_highlights  text[];
  -- the special class and its slot before and after, for the call's one log entry.
  v_log_before      public.special_classes;
  v_log_before_slot public.class_schedule;
  v_log_after       public.special_classes;
  v_log_after_slot  public.class_schedule;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'special_classes') THEN
    RAISE EXCEPTION 'You do not have permission to manage special classes.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_title IS NULL THEN
    RAISE EXCEPTION 'A special class needs a title.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_session_date IS NULL THEN
    RAISE EXCEPTION 'A special class needs a date.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT coalesce(array_agg(btrim(value)) FILTER (WHERE btrim(value) <> ''), '{}')
    INTO v_highlights
    FROM jsonb_array_elements_text(coalesce(p_details->'highlights', '[]'::jsonb)) AS value;

  IF p_id IS NOT NULL THEN
    SELECT * INTO v_log_before FROM public.special_classes WHERE id = p_id;
  ELSIF p_schedule_id IS NOT NULL THEN
    SELECT * INTO v_log_before FROM public.special_classes
     WHERE schedule_id = p_schedule_id AND session_date = p_session_date;
  END IF;
  SELECT * INTO v_log_before_slot FROM public.class_schedule WHERE id = coalesce(v_log_before.schedule_id, p_schedule_id);
  PERFORM set_config('credence.activity_log_quiet', 'on', true);

  IF p_id IS NOT NULL THEN
    SELECT sc.*, cs.specific_date, cs.class_id AS slot_class_id
      INTO v_existing
      FROM public.special_classes sc
      JOIN public.class_schedule cs ON cs.id = sc.schedule_id
     WHERE sc.id = p_id;
    IF v_existing IS NULL THEN
      RAISE EXCEPTION 'That special class no longer exists.' USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  IF p_schedule_id IS NULL THEN
    v_class_id := nullif(p_session->>'class_id', '')::uuid;
    v_start    := nullif(p_session->>'start_time', '')::time;
    v_end      := nullif(p_session->>'end_time', '')::time;
    v_room     := nullif(btrim(coalesce(p_session->>'room', '')), '');
    v_format   := nullif(btrim(coalesce(p_session->>'training_format', '')), '');

    SELECT coalesce(array_agg(value::uuid), '{}')
      INTO v_coach_ids
      FROM jsonb_array_elements_text(coalesce(p_session->'coach_ids', '[]'::jsonb)) AS value
     WHERE btrim(value) <> '';

    -- No class = open to every account. A class = members book under its rules.
    IF v_class_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.classes WHERE id = v_class_id AND coalesce(is_active, true)) THEN
      RAISE EXCEPTION 'That class is not available.' USING ERRCODE = 'check_violation';
    END IF;
    IF v_start IS NULL OR v_end IS NULL THEN
      RAISE EXCEPTION 'A session needs a start and an end time.' USING ERRCODE = 'check_violation';
    END IF;
    IF v_end <= v_start THEN
      RAISE EXCEPTION 'The end time must be later than the start time.' USING ERRCODE = 'check_violation';
    END IF;
    IF p_id IS NULL AND p_session_date < v_today THEN
      RAISE EXCEPTION 'A special class cannot be set on a past date.' USING ERRCODE = 'check_violation';
    END IF;

    IF p_id IS NOT NULL THEN
      IF v_existing.specific_date IS NULL THEN
        RAISE EXCEPTION 'That special class takes over a weekly class, so it has no session of its own to edit.'
          USING ERRCODE = 'check_violation';
      END IF;

      SELECT count(*) INTO v_booked
        FROM public.bookings
       WHERE schedule_id = v_existing.schedule_id
         AND booking_date = v_existing.session_date
         AND coalesce(status, '') <> 'cancelled';

      IF v_booked > 0 AND (p_session_date <> v_existing.session_date
                           OR v_class_id IS DISTINCT FROM v_existing.slot_class_id) THEN
        RAISE EXCEPTION 'This session already has % booking(s), so its date and class can no longer change. Remove it instead.', v_booked
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    IF EXISTS (
      SELECT 1
        FROM public.special_classes sc
        JOIN public.class_schedule cs ON cs.id = sc.schedule_id
       WHERE sc.session_date = p_session_date
         AND cs.start_time = v_start
         AND (p_id IS NULL OR sc.id <> p_id)
    ) THEN
      RAISE EXCEPTION 'Another special class already starts at % on that date.', to_char(v_start, 'HH24:MI')
        USING ERRCODE = 'unique_violation';
    END IF;

    IF p_id IS NULL THEN
      INSERT INTO public.class_schedule
        (class_id, coach_id, extra_coach_ids, day_of_week, specific_date,
         start_time, end_time, room, training_format, is_recurring, is_active, is_cancelled)
      VALUES
        (v_class_id,
         nullif(v_coach_ids[1], NULL),
         coalesce(v_coach_ids[2:], '{}'),
         extract(DOW FROM p_session_date)::int,
         p_session_date,
         v_start, v_end, v_room, v_format, false, true, false)
      RETURNING id INTO v_schedule_id;
    ELSE
      v_schedule_id := v_existing.schedule_id;
      UPDATE public.class_schedule
         SET class_id        = v_class_id,
             coach_id        = nullif(v_coach_ids[1], NULL),
             extra_coach_ids = coalesce(v_coach_ids[2:], '{}'),
             day_of_week     = extract(DOW FROM p_session_date)::int,
             specific_date   = p_session_date,
             start_time      = v_start,
             end_time        = v_end,
             room            = v_room,
             training_format = v_format,
             updated_at      = now()
       WHERE id = v_schedule_id;
    END IF;

  ELSE
    SELECT * INTO v_slot FROM public.class_schedule WHERE id = p_schedule_id;
    IF v_slot IS NULL THEN
      RAISE EXCEPTION 'That class session does not exist.' USING ERRCODE = 'no_data_found';
    END IF;
    IF v_slot.specific_date IS NOT NULL THEN
      RAISE EXCEPTION 'That session already belongs to a special class of its own.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF coalesce(v_slot.is_cancelled, false) OR NOT coalesce(v_slot.is_active, true) THEN
      RAISE EXCEPTION 'That class is switched off, so it cannot carry a special class.'
        USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.schedule_overrides
       WHERE schedule_id = p_schedule_id
         AND override_date = p_session_date
         AND coalesce(is_cancelled, false)
    ) THEN
      RAISE EXCEPTION 'That session is cancelled for this date, so it cannot carry a special class.'
        USING ERRCODE = 'check_violation';
    END IF;

    v_schedule_id := p_schedule_id;

    IF p_id IS NULL THEN
      SELECT id INTO p_id
        FROM public.special_classes
       WHERE schedule_id = p_schedule_id AND session_date = p_session_date;
    END IF;
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.special_classes
      (schedule_id, session_date, label, title, coach_display, description,
       highlights, price_label, price_note, poster_url)
    VALUES
      (v_schedule_id, p_session_date,
       coalesce(v_label, 'Special Class'), v_title,
       nullif(btrim(coalesce(p_details->>'coach_display', '')), ''),
       nullif(btrim(coalesce(p_details->>'description', '')), ''),
       v_highlights,
       nullif(btrim(coalesce(p_details->>'price_label', '')), ''),
       nullif(btrim(coalesce(p_details->>'price_note', '')), ''),
       nullif(btrim(coalesce(p_details->>'poster_url', '')), ''))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.special_classes
       SET schedule_id   = v_schedule_id,
           session_date  = p_session_date,
           label         = coalesce(v_label, 'Special Class'),
           title         = v_title,
           coach_display = nullif(btrim(coalesce(p_details->>'coach_display', '')), ''),
           description   = nullif(btrim(coalesce(p_details->>'description', '')), ''),
           highlights    = v_highlights,
           price_label   = nullif(btrim(coalesce(p_details->>'price_label', '')), ''),
           price_note    = nullif(btrim(coalesce(p_details->>'price_note', '')), ''),
           poster_url    = nullif(btrim(coalesce(p_details->>'poster_url', '')), '')
     WHERE id = p_id
    RETURNING id INTO v_id;
  END IF;

  PERFORM set_config('credence.activity_log_quiet', '', true);
  SELECT * INTO v_log_after FROM public.special_classes WHERE id = v_id;
  SELECT * INTO v_log_after_slot FROM public.class_schedule WHERE id = v_log_after.schedule_id;
  PERFORM public.log_special_class_change(v_log_before, v_log_before_slot, v_log_after, v_log_after_slot);

  RETURN v_id;
END;
$function$;

-- 4. Guest coaches

CREATE OR REPLACE FUNCTION public.fn_activity_log_guest_coach()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_following integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_schedule_log('guest_coach_added', 'guest_coaches', NEW.id,
      format('Guest coach %s added to the list', NEW.name),
      jsonb_build_object('subject', NEW.name, 'before', '{}'::jsonb, 'after', jsonb_build_object('name', NEW.name)));
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.name IS NOT DISTINCT FROM NEW.name THEN
      RETURN NULL;
    END IF;
    -- Before trg_guest_coach_renamed (name order): the upcoming special classes still carry the old name.
    SELECT count(*) INTO v_following FROM public.upcoming_guest_specials(OLD.name);
    PERFORM public.write_schedule_log('guest_coach_renamed', 'guest_coaches', NEW.id,
      format('Guest coach %s renamed to %s%s', OLD.name, NEW.name,
             CASE WHEN v_following > 0 THEN format(' · %s %s', public.count_words(v_following, 'upcoming special class'),
                                                   CASE WHEN v_following = 1 THEN 'follows' ELSE 'follow' END)
                  ELSE '' END),
      jsonb_build_object('subject', NEW.name, 'special_classes_following', v_following,
                         'before', jsonb_build_object('name', OLD.name), 'after', jsonb_build_object('name', NEW.name)));
  ELSE
    PERFORM public.write_schedule_log('guest_coach_removed', 'guest_coaches', OLD.id,
      format('Guest coach %s removed from the list', OLD.name),
      jsonb_build_object('subject', OLD.name, 'before', jsonb_build_object('name', OLD.name), 'after', '{}'::jsonb));
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_activity_log_guest_coach() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_activity_log_guest_coach ON public.guest_coaches;
CREATE TRIGGER trg_activity_log_guest_coach
  AFTER INSERT OR UPDATE OR DELETE ON public.guest_coaches
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_guest_coach();

-- 5. Classes

-- A class field as the log shows it: an image as "Changed" (never its address), a list as one line.
CREATE OR REPLACE FUNCTION public.class_log_value(p_key text, p_value jsonb, p_side text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_key IN ('image_url', 'header_image_url') THEN
      CASE
        WHEN p_value IS NULL OR p_value = 'null'::jsonb OR p_value = '""'::jsonb THEN to_jsonb('None'::text)
        WHEN p_side = 'before' THEN to_jsonb('Previous image'::text)
        ELSE to_jsonb('Changed'::text)
      END
    WHEN jsonb_typeof(p_value) = 'array' THEN
      to_jsonb(coalesce((
        SELECT string_agg(CASE jsonb_typeof(e)
                            WHEN 'object' THEN coalesce(e ->> 'title', e ->> 'name', e ->> 'text', e #>> '{}')
                            ELSE e #>> '{}' END, ', ')
        FROM jsonb_array_elements(p_value) e), ''))
    ELSE p_value
  END;
$$;

CREATE OR REPLACE FUNCTION public.fn_activity_log_class()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  -- Not class details: the card order (a reorder would log every class), class_type (derived from
  -- category by classTypeForCategory()), and is_active (its own entry).
  c_skip    constant text[] := ARRAY['id', 'created_at', 'updated_at', 'order', 'class_type', 'is_active'];
  v_old     jsonb;
  v_new     jsonb;
  v_before  jsonb := '{}'::jsonb;
  v_after   jsonb := '{}'::jsonb;
  v_key     text;
  v_slots   uuid[];
  v_n       integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_schedule_log('class_added', 'classes', NEW.id,
      format('Class %s added (%s · %s)', NEW.name, initcap(coalesce(NEW.category, 'adults')),
             initcap(replace(coalesce(NEW.skill_level, 'all-levels'), '-', ' '))),
      jsonb_build_object('class_id', NEW.id, 'subject', NEW.name, 'before', '{}'::jsonb,
        'after', jsonb_build_object('name', NEW.name, 'category', NEW.category, 'skill_level', NEW.skill_level,
                                    'max_capacity', NEW.max_capacity, 'active', coalesce(NEW.is_active, true))));
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    SELECT array_agg(id) INTO v_slots FROM public.class_schedule WHERE class_id = OLD.id;
    v_n := CASE WHEN v_slots IS NULL THEN 0 ELSE (SELECT count(*)::integer FROM public.schedule_cancellable_booking_ids(v_slots)) END;
    PERFORM public.write_schedule_log('class_deleted', 'classes', OLD.id,
      format('Class %s deleted · %s removed · %s', OLD.name,
             public.count_words(coalesce(cardinality(v_slots), 0), 'schedule slot'),
             CASE WHEN v_n > 0 THEN public.count_words(v_n, 'upcoming booking') || ' cancelled' ELSE 'no upcoming bookings' END),
      jsonb_build_object('class_id', OLD.id, 'subject', OLD.name,
        'slots_removed', coalesce(cardinality(v_slots), 0), 'bookings_cancelled', v_n,
        'before', jsonb_build_object('name', OLD.name, 'category', OLD.category, 'skill_level', OLD.skill_level),
        'after', '{}'::jsonb));
    RETURN OLD;
  END IF;

  IF coalesce(OLD.is_active, true) IS DISTINCT FROM coalesce(NEW.is_active, true) THEN
    PERFORM public.write_schedule_log(
      CASE WHEN coalesce(NEW.is_active, true) THEN 'class_activated' ELSE 'class_deactivated' END,
      'classes', NEW.id,
      format('Class %s %s', NEW.name, CASE WHEN coalesce(NEW.is_active, true) THEN 'activated' ELSE 'deactivated' END),
      jsonb_build_object('class_id', NEW.id, 'subject', NEW.name,
        'before', jsonb_build_object('active', coalesce(OLD.is_active, true)),
        'after', jsonb_build_object('active', coalesce(NEW.is_active, true))));
  END IF;

  v_old := to_jsonb(OLD);
  v_new := to_jsonb(NEW);
  FOR v_key IN SELECT k FROM jsonb_object_keys(v_new) k ORDER BY k LOOP
    CONTINUE WHEN v_key = ANY (c_skip);
    CONTINUE WHEN (v_old -> v_key) IS NOT DISTINCT FROM (v_new -> v_key);
    v_before := v_before || jsonb_build_object(v_key, public.class_log_value(v_key, v_old -> v_key, 'before'));
    v_after := v_after || jsonb_build_object(v_key, public.class_log_value(v_key, v_new -> v_key, 'after'));
  END LOOP;
  IF v_after <> '{}'::jsonb THEN
    PERFORM public.write_schedule_log('class_updated', 'classes', NEW.id,
      format('Class %s changed: %s', OLD.name, public.schedule_log_field_list(jsonb_build_object('after', v_after))),
      jsonb_build_object('class_id', NEW.id, 'subject', NEW.name, 'before', v_before, 'after', v_after));
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_activity_log_class() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_activity_log_class ON public.classes;
CREATE TRIGGER trg_activity_log_class
  AFTER INSERT OR UPDATE ON public.classes
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_class();

-- BEFORE DELETE: the slots the delete takes with it are still there to count.
DROP TRIGGER IF EXISTS trg_activity_log_class_delete ON public.classes;
CREATE TRIGGER trg_activity_log_class_delete
  BEFORE DELETE ON public.classes
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_class();
