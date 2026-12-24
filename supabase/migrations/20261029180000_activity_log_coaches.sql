-- Activity Log, Coaches tab: every entry is category 'coaches', written by the database:
-- 1. Coach check-in / check-out: a trigger on coach_session_attendance, which only the four RPCs
--   write (coach_check_in / coach_check_out, admin_coach_check_in / admin_coach_check_out), so
--   each call makes exactly one entry. These are busy kinds: kept 30 days.
-- 2. A coach activated / deactivated and a coach profile changed: a trigger on coaches.
-- 3. Session photos added / published / removed: logged inside add_session_photos,
--   publish_session_photos and remove_session_photo. Those insert or update one row per photo
--   in a loop, so a row trigger would write one entry per photo; the function writes one entry
--   per call (per session for a publish), with the number of photos.
-- 4. History, once: check-ins and check-outs of the last 30 days, and every session photo.
--
-- Coach account created / coach deleted (created_coach_account, deleted_coach) already land on
-- Coaches through activity_log_category.
--
-- By (actor_id) is set by trg_activity_log_defaults from auth.uid: the coach, or the staff member
-- who did it for them. The writers below also pass the actor the record names, which is what a
-- write with no session (history, SQL) keeps.

-- Retention: check-in / check-out join the 30-day list

CREATE OR REPLACE FUNCTION public.activity_log_short_lived_actions()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT ARRAY['login', 'logout', 'coach_checked_in', 'coach_checked_out']::text[];
$$;

-- Shared wording

-- "Mon 5 Oct 2026", the date the log's messages name a session by.
CREATE OR REPLACE FUNCTION public.activity_log_session_date(p_date date)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT to_char(p_date, 'Dy FMDD Mon YYYY');
$$;

-- 1. Check-in / check-out

-- One entry for a check-in ('in') or a check-out ('out') of an attendance row. p_at is when it
-- happened (the entry's time); the actor is who the record names: the staff member who recorded
-- it, else the coach.
CREATE OR REPLACE FUNCTION public.log_coach_attendance_event(
  p_row public.coach_session_attendance,
  p_kind text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_coach    text;
  v_class    text := coalesce(nullif(btrim(p_row.class_name_snapshot), ''), 'a class');
  v_day      text := public.activity_log_session_date(p_row.session_date);
  v_staff    uuid := CASE p_kind WHEN 'in' THEN p_row.recorded_by ELSE p_row.checked_out_by END;
  v_at       timestamptz := CASE p_kind WHEN 'in' THEN p_row.checked_in_at ELSE p_row.checked_out_at END;
  v_clock    text := to_char(v_at AT TIME ZONE 'Asia/Jakarta', 'HH24:MI');
  v_actor    uuid := public.activity_log_account_or_null(coalesce(v_staff, p_row.user_id)::text);
  v_timing   text;
  v_minutes  integer;
  v_message  text;
BEGIN
  SELECT coalesce(nullif(btrim(c.full_name), ''), c.name) INTO v_coach
  FROM public.coaches c WHERE c.id = p_row.coach_id;
  v_coach := coalesce(v_coach, 'Unknown coach');

  IF p_kind = 'in' THEN
    v_timing := CASE p_row.check_in_status WHEN 'on_time' THEN 'On Time' WHEN 'late' THEN 'Late' ELSE p_row.check_in_status END;
    v_message := format('Coach %s checked in to %s on %s at %s · %s', v_coach, v_class, v_day, v_clock, v_timing);
  ELSE
    v_minutes := greatest(0, round(extract(epoch FROM (p_row.checked_out_at - p_row.checked_in_at)) / 60))::integer;
    v_timing := CASE
      WHEN p_row.checked_out_at < p_row.scheduled_end_at THEN 'before the class ended'
      ELSE 'after the class ended'
    END;
    v_message := format('Coach %s checked out of %s on %s at %s, %s · %s on the mat',
                        v_coach, v_class, v_day, v_clock, v_timing,
                        CASE WHEN v_minutes >= 60 THEN format('%s h %s min', v_minutes / 60, v_minutes % 60)
                             ELSE format('%s min', v_minutes) END);
  END IF;
  IF v_staff IS NOT NULL THEN
    v_message := v_message || ' (recorded by staff)';
  END IF;

  INSERT INTO public.activity_logs (user_id, actor_id, actor_recorded, action, entity_type, entity_id, category, created_at, details)
  VALUES (
    public.activity_log_account_or_null(p_row.user_id::text),
    v_actor,
    v_actor IS NOT NULL,
    CASE p_kind WHEN 'in' THEN 'coach_checked_in' ELSE 'coach_checked_out' END,
    'coach_session_attendance',
    p_row.id,
    'coaches',
    coalesce(v_at, now()),
    jsonb_strip_nulls(jsonb_build_object(
      'message', v_message,
      'coach_id', p_row.coach_id,
      'coach_name', v_coach,
      'class_name', p_row.class_name_snapshot,
      'session_date', p_row.session_date,
      'check_in_status', CASE p_kind WHEN 'in' THEN p_row.check_in_status END,
      'minutes_on_mat', v_minutes,
      'recorded_by_staff', v_staff IS NOT NULL
    ))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_coach_attendance_event(public.coach_session_attendance, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_log_coach_attendance()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM public.log_coach_attendance_event(NEW, 'in');
  ELSIF OLD.checked_out_at IS NULL AND NEW.checked_out_at IS NOT NULL THEN
    PERFORM public.log_coach_attendance_event(NEW, 'out');
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_log_coach_attendance() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_log_coach_attendance ON public.coach_session_attendance;
CREATE TRIGGER trg_log_coach_attendance
  AFTER INSERT OR UPDATE OF checked_out_at ON public.coach_session_attendance
  FOR EACH ROW EXECUTE FUNCTION public.fn_log_coach_attendance();

-- 2. Coach activated / deactivated, profile changed

-- A profile value as the log shows it: a photo or its framing as "changed" (never the URL), a
-- list of words as one line, anything else as it is.
CREATE OR REPLACE FUNCTION public.coach_profile_log_value(p_key text, p_value jsonb, p_side text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_key IN ('profile_image', 'photo_url', 'hero_image_url') THEN
      CASE
        WHEN p_value IS NULL OR p_value = 'null'::jsonb OR p_value = '""'::jsonb THEN to_jsonb('None'::text)
        WHEN p_side = 'before' THEN to_jsonb('Previous photo'::text)
        ELSE to_jsonb('Changed'::text)
      END
    WHEN p_key IN ('photo_focus_x', 'photo_focus_y', 'hero_zoom', 'cta_focus_x', 'cta_focus_y', 'cta_zoom', 'lineage_chain') THEN
      to_jsonb(CASE WHEN p_side = 'before' THEN 'Previous'::text ELSE 'Changed'::text END)
    WHEN jsonb_typeof(p_value) = 'array'
         AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(p_value) e WHERE jsonb_typeof(e) IN ('object', 'array')) THEN
      to_jsonb(coalesce((SELECT string_agg(e #>> '{}', ', ') FROM jsonb_array_elements(p_value) e), ''))
    ELSE p_value
  END;
$$;

-- A profile field in words, for the entry's message (the page labels the Before / After rows
-- itself, FIELD_LABELS in logUtils.ts).
CREATE OR REPLACE FUNCTION public.coach_profile_field_label(p_key text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_key
    WHEN 'profile_image' THEN 'Photo'
    WHEN 'photo_url' THEN 'Photo'
    WHEN 'hero_image_url' THEN 'Hero Photo'
    WHEN 'photo_framing' THEN 'Photo Framing'
    WHEN 'belt_rank' THEN 'Belt Rank'
    WHEN 'belt_degree' THEN 'Belt Degree'
    WHEN 'full_bio' THEN 'Full Bio'
    WHEN 'since_year' THEN 'Training Since'
    WHEN 'lineage_chain' THEN 'Lineage'
    WHEN 'slug' THEN 'Page Address'
    ELSE initcap(replace(p_key, '_', ' '))
  END;
$$;

-- The coach profile fields a change is logged for: every column except the ones that are not
-- profile (`order` is the card arrangement, user_id the login link, is_active its own entry).
-- Framing fields fold into one "Photo framing" row.
CREATE OR REPLACE FUNCTION public.fn_log_coach_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_skip   constant text[] := ARRAY['id', 'created_at', 'updated_at', 'order', 'user_id', 'is_active'];
  c_frame  constant text[] := ARRAY['photo_focus_x', 'photo_focus_y', 'hero_zoom', 'cta_focus_x', 'cta_focus_y', 'cta_zoom'];
  v_old    jsonb := to_jsonb(OLD);
  v_new    jsonb := to_jsonb(NEW);
  v_name   text := coalesce(nullif(btrim(NEW.full_name), ''), NEW.name);
  v_before jsonb := '{}'::jsonb;
  v_after  jsonb := '{}'::jsonb;
  v_key    text;
  v_label  text;
  v_framed boolean := false;
BEGIN
  IF coalesce(OLD.is_active, false) IS DISTINCT FROM coalesce(NEW.is_active, false) THEN
    INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, category, details)
    VALUES (
      public.activity_log_account_or_null(NEW.user_id::text),
      CASE WHEN coalesce(NEW.is_active, false) THEN 'coach_activated' ELSE 'coach_deactivated' END,
      'coaches', NEW.id, 'coaches',
      jsonb_build_object(
        'message', CASE
          WHEN coalesce(NEW.is_active, false) THEN
            format('Coach %s was activated%s', v_name, CASE WHEN NEW.user_id IS NOT NULL THEN ' and can sign in again' ELSE '' END)
          ELSE
            format('Coach %s was deactivated%s', v_name, CASE WHEN NEW.user_id IS NOT NULL THEN ' and can no longer sign in' ELSE '' END)
        END,
        'coach_id', NEW.id,
        'coach_name', v_name,
        'before', jsonb_build_object('active', coalesce(OLD.is_active, false)),
        'after', jsonb_build_object('active', coalesce(NEW.is_active, false))
      )
    );
  END IF;

  FOR v_key IN SELECT k FROM jsonb_object_keys(v_new) k ORDER BY k LOOP
    CONTINUE WHEN v_key = ANY (c_skip);
    CONTINUE WHEN (v_old -> v_key) IS NOT DISTINCT FROM (v_new -> v_key);
    IF v_key = ANY (c_frame) THEN
      v_framed := true;
      CONTINUE;
    END IF;
    v_before := v_before || jsonb_build_object(v_key, public.coach_profile_log_value(v_key, v_old -> v_key, 'before'));
    v_after := v_after || jsonb_build_object(v_key, public.coach_profile_log_value(v_key, v_new -> v_key, 'after'));
  END LOOP;
  IF v_framed THEN
    v_before := v_before || jsonb_build_object('photo_framing', 'Previous');
    v_after := v_after || jsonb_build_object('photo_framing', 'Changed');
  END IF;

  IF v_after <> '{}'::jsonb THEN
    SELECT string_agg(DISTINCT public.coach_profile_field_label(k), ', ') INTO v_label FROM jsonb_object_keys(v_after) k;
    INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, category, details)
    VALUES (
      public.activity_log_account_or_null(NEW.user_id::text),
      'coach_profile_updated', 'coaches', NEW.id, 'coaches',
      jsonb_build_object(
        'message', format('Coach profile of %s changed: %s', v_name, v_label),
        'coach_id', NEW.id,
        'coach_name', v_name,
        'before', v_before,
        'after', v_after
      )
    );
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_log_coach_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_log_coach_change ON public.coaches;
CREATE TRIGGER trg_log_coach_change
  AFTER UPDATE ON public.coaches
  FOR EACH ROW EXECUTE FUNCTION public.fn_log_coach_change();

-- 3. Session photos

-- One entry for photos of one session: 'added', 'published' (to the Gallery) or 'removed'.
-- p_about = whose photos (the User column); p_actor / p_at are for history, a live call leaves
-- them to the session (auth.uid(), now()).
CREATE OR REPLACE FUNCTION public.log_session_photo_event(
  p_kind text,
  p_schedule_id uuid,
  p_session_date date,
  p_class text,
  p_count integer,
  p_about uuid,
  p_entity_id uuid DEFAULT NULL,
  p_actor uuid DEFAULT NULL,
  p_at timestamptz DEFAULT now()
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_class  text := coalesce(nullif(btrim(p_class), ''), 'a class');
  v_day    text := public.activity_log_session_date(p_session_date);
  v_photos text := CASE WHEN p_count = 1 THEN '1 photo' ELSE format('%s photos', p_count) END;
  v_actor  uuid := public.activity_log_account_or_null(p_actor::text);
BEGIN
  IF coalesce(p_count, 0) < 1 THEN
    RETURN;
  END IF;

  INSERT INTO public.activity_logs (user_id, actor_id, actor_recorded, action, entity_type, entity_id, category, created_at, details)
  VALUES (
    public.activity_log_account_or_null(p_about::text),
    v_actor,
    -- A live call: the session's person (the defaults trigger). History: the record's, if any.
    auth.uid() IS NOT NULL OR v_actor IS NOT NULL,
    CASE p_kind WHEN 'added' THEN 'session_photos_added'
                WHEN 'published' THEN 'session_photos_published'
                ELSE 'session_photo_removed' END,
    'session_photos',
    coalesce(p_entity_id, p_schedule_id),
    'coaches',
    p_at,
    jsonb_build_object(
      'message', CASE p_kind
        WHEN 'added' THEN format('%s added to %s on %s', v_photos, v_class, v_day)
        WHEN 'published' THEN format('%s of %s on %s added to the Gallery', v_photos, v_class, v_day)
        ELSE format('%s of %s on %s removed', v_photos, v_class, v_day)
      END,
      'class_name', p_class,
      'session_date', p_session_date,
      'photo_count', p_count
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_session_photo_event(text, uuid, date, text, integer, uuid, uuid, uuid, timestamptz) FROM PUBLIC, anon, authenticated;

-- add_session_photos: unchanged from the baseline except the entry at the end.
CREATE OR REPLACE FUNCTION public.add_session_photos(p_schedule_id uuid, p_session_date date, p_paths text[], p_caption text DEFAULT NULL::text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_limit       constant integer  := 30;
  c_opens       constant interval := interval '30 minutes';
  c_coach_days  constant integer  := 7;
  v_uid      uuid := auth.uid();
  v_staff    boolean;
  v_coach_id uuid;
  v_sched    record;
  v_ov       record;
  v_start    timestamptz;
  v_class_id uuid;
  v_class    text;
  v_existing integer;
  v_path     text;
  v_count    integer := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to add session photos.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  v_staff := public.can_write_admin_table(v_uid, 'session_photos');
  IF NOT v_staff THEN
    v_coach_id := public.current_coach_id();
    IF v_coach_id IS NULL OR NOT public.coach_teaches_session(v_coach_id, p_schedule_id, p_session_date) THEN
      RAISE EXCEPTION 'Only the coach teaching this session or staff can add its photos.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;

  SELECT cs.id, cs.class_id, cs.start_time, cs.day_of_week, cs.specific_date
    INTO v_sched FROM public.class_schedule cs WHERE cs.id = p_schedule_id;
  IF v_sched.id IS NULL THEN
    RAISE EXCEPTION 'That class session does not exist.' USING ERRCODE = 'no_data_found';
  END IF;
  IF (v_sched.specific_date IS NOT NULL AND v_sched.specific_date <> p_session_date)
     OR (v_sched.specific_date IS NULL AND EXTRACT(DOW FROM p_session_date)::int <> v_sched.day_of_week) THEN
    RAISE EXCEPTION 'That session does not run on this date.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT so.class_id, so.start_time INTO v_ov
    FROM public.schedule_overrides so
   WHERE so.schedule_id = p_schedule_id AND so.override_date = p_session_date
   LIMIT 1;

  v_start := (p_session_date + COALESCE(v_ov.start_time, v_sched.start_time)) AT TIME ZONE 'Asia/Jakarta';
  IF now() < v_start - c_opens THEN
    RAISE EXCEPTION 'Photos can be added once the session is about to start.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT v_staff AND public.jakarta_today() > p_session_date + c_coach_days THEN
    RAISE EXCEPTION 'Photos can be added up to 7 days after the session.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_paths IS NULL OR cardinality(p_paths) = 0 THEN
    RAISE EXCEPTION 'Choose at least one photo.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT count(*) INTO v_existing FROM public.session_photos
   WHERE schedule_id = p_schedule_id AND session_date = p_session_date AND removed_at IS NULL;
  IF v_existing + cardinality(p_paths) > c_limit THEN
    RAISE EXCEPTION 'A session can hold at most 30 photos.' USING ERRCODE = 'check_violation';
  END IF;

  v_class_id := COALESCE(v_ov.class_id, v_sched.class_id);
  SELECT c.name INTO v_class FROM public.classes c WHERE c.id = v_class_id;

  FOREACH v_path IN ARRAY p_paths LOOP
    IF split_part(v_path, '/', 1) <> v_uid::text THEN
      RAISE EXCEPTION 'That photo does not belong to you.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'session-photos' AND o.name = v_path) THEN
      RAISE EXCEPTION 'A photo did not finish uploading. Try again.' USING ERRCODE = 'check_violation';
    END IF;
    INSERT INTO public.session_photos (schedule_id, session_date, class_id, class_name_snapshot,
                                       storage_path, caption, uploaded_by)
    VALUES (p_schedule_id, p_session_date, v_class_id, v_class,
            v_path, NULLIF(btrim(p_caption), ''), v_uid);
    v_count := v_count + 1;
  END LOOP;

  PERFORM public.log_session_photo_event('added', p_schedule_id, p_session_date, v_class, v_count, v_uid);

  RETURN v_count;
END;
$$;

-- publish_session_photos: unchanged from the baseline except that it collects the photos it
-- published and writes one entry per session at the end.
CREATE OR REPLACE FUNCTION public.publish_session_photos(p_ids uuid[], p_urls text[], p_title text, p_category text DEFAULT 'training'::text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $_$
DECLARE
  v_uid      uuid := auth.uid();
  v_staff    boolean;
  v_coach_id uuid;
  v_category text := COALESCE(NULLIF(btrim(p_category), ''), 'training');
  v_title    text := NULLIF(btrim(p_title), '');
  v_photo    record;
  v_url      text;
  v_object   text;
  v_gallery  uuid;
  v_count    integer := 0;
  v_done     uuid[] := ARRAY[]::uuid[];
  v_session  record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sign in to add photos to the Gallery.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_ids IS NULL OR cardinality(p_ids) = 0 OR cardinality(p_ids) <> cardinality(p_urls) THEN
    RAISE EXCEPTION 'Choose at least one photo.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_category NOT IN ('training', 'academy', 'kids', 'competition', 'event') THEN
    RAISE EXCEPTION 'That Gallery category does not exist.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_title IS NOT NULL AND char_length(v_title) > 120 THEN
    RAISE EXCEPTION 'The title can be at most 120 characters.' USING ERRCODE = 'check_violation';
  END IF;

  v_staff := public.can_write_admin_table(v_uid, 'session_photos')
          OR public.can_write_admin_table(v_uid, 'gallery');
  v_coach_id := public.current_coach_id();

  FOR i IN 1 .. cardinality(p_ids) LOOP
    SELECT * INTO v_photo FROM public.session_photos WHERE id = p_ids[i] FOR UPDATE;
    IF v_photo.id IS NULL OR v_photo.removed_at IS NOT NULL THEN
      RAISE EXCEPTION 'That photo no longer exists.' USING ERRCODE = 'no_data_found';
    END IF;
    IF NOT v_staff AND NOT (
         v_coach_id IS NOT NULL AND (
           v_photo.uploaded_by = v_uid
           OR (v_photo.schedule_id IS NOT NULL
               AND public.coach_teaches_session(v_coach_id, v_photo.schedule_id, v_photo.session_date)))) THEN
      RAISE EXCEPTION 'Only the coach teaching this session or staff can add its photos to the Gallery.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF v_photo.gallery_id IS NOT NULL THEN
      CONTINUE;
    END IF;

    v_url := p_urls[i];
    v_object := substring(v_url FROM '/storage/v1/object/public/gallery-photos/(sessions/[^?#]+)$');
    IF v_object IS NULL OR v_object NOT LIKE 'sessions/' || v_photo.id::text || '-%'
       OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'gallery-photos' AND o.name = v_object) THEN
      RAISE EXCEPTION 'The Gallery copy of a photo is missing. Try again.' USING ERRCODE = 'check_violation';
    END IF;

    INSERT INTO public.gallery (title, category, image_url, is_published, is_active, display_order, uploaded_by)
    VALUES (COALESCE(v_title, v_photo.class_name_snapshot, 'Training session'), v_category, v_url,
            true, true, 1, v_uid)
    RETURNING id INTO v_gallery;

    UPDATE public.session_photos SET gallery_id = v_gallery WHERE id = v_photo.id;
    v_count := v_count + 1;
    v_done := v_done || v_photo.id;
  END LOOP;

  FOR v_session IN
    SELECT sp.schedule_id, sp.session_date, sp.class_name_snapshot, count(*)::integer AS n
    FROM public.session_photos sp
    WHERE sp.id = ANY (v_done)
    GROUP BY sp.schedule_id, sp.session_date, sp.class_name_snapshot
  LOOP
    PERFORM public.log_session_photo_event('published', v_session.schedule_id, v_session.session_date,
                                           v_session.class_name_snapshot, v_session.n, v_uid);
  END LOOP;

  RETURN v_count;
END;
$_$;

-- remove_session_photo: unchanged from the baseline except the entry at the end.
CREATE OR REPLACE FUNCTION public.remove_session_photo(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_photo record;
BEGIN
  SELECT * INTO v_photo FROM public.session_photos WHERE id = p_id FOR UPDATE;
  IF v_photo.id IS NULL OR v_photo.removed_at IS NOT NULL THEN
    RAISE EXCEPTION 'That photo no longer exists.' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT (public.is_admin_account(v_uid)
          OR (v_photo.uploaded_by = v_uid AND public.is_active_coach(v_uid))) THEN
    RAISE EXCEPTION 'Only the coach who added this photo or an admin can remove it.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.session_photos SET removed_at = now(), removed_by = v_uid WHERE id = p_id;

  PERFORM public.log_session_photo_event('removed', v_photo.schedule_id, v_photo.session_date,
                                         v_photo.class_name_snapshot, 1, v_photo.uploaded_by, p_id);
END;
$$;

-- 4. History, once

-- Check-ins and check-outs of the last 30 days (older ones would be purged at once). By = who
-- the record names: the staff member who recorded it, else the coach.
DO $history$
DECLARE
  v_row public.coach_session_attendance;
BEGIN
  FOR v_row IN
    SELECT a.* FROM public.coach_session_attendance a
    WHERE a.checked_in_at >= now() - interval '30 days'
      AND NOT EXISTS (SELECT 1 FROM public.activity_logs l WHERE l.action = 'coach_checked_in' AND l.entity_id = a.id)
  LOOP
    PERFORM public.log_coach_attendance_event(v_row, 'in');
  END LOOP;

  FOR v_row IN
    SELECT a.* FROM public.coach_session_attendance a
    WHERE a.checked_out_at >= now() - interval '30 days'
      AND NOT EXISTS (SELECT 1 FROM public.activity_logs l WHERE l.action = 'coach_checked_out' AND l.entity_id = a.id)
  LOOP
    PERFORM public.log_coach_attendance_event(v_row, 'out');
  END LOOP;
END;
$history$;

-- Every session photo, any age. One add stamps all its photos with the same created_at (one
-- transaction), so a group is one "added" entry as it would have been live; a Gallery copy's
-- gallery row says who published it and when; a removal names its remover.
DO $history$
DECLARE
  v_g record;
BEGIN
  IF EXISTS (SELECT 1 FROM public.activity_logs l WHERE l.entity_type = 'session_photos') THEN
    RETURN;
  END IF;

  FOR v_g IN
    SELECT sp.schedule_id, sp.session_date, sp.class_name_snapshot, sp.uploaded_by, sp.created_at, count(*)::integer AS n
    FROM public.session_photos sp
    GROUP BY sp.schedule_id, sp.session_date, sp.class_name_snapshot, sp.uploaded_by, sp.created_at
  LOOP
    PERFORM public.log_session_photo_event('added', v_g.schedule_id, v_g.session_date, v_g.class_name_snapshot,
                                           v_g.n, v_g.uploaded_by, NULL, v_g.uploaded_by, v_g.created_at);
  END LOOP;

  FOR v_g IN
    SELECT sp.schedule_id, sp.session_date, sp.class_name_snapshot, g.uploaded_by, g.created_at, count(*)::integer AS n
    FROM public.session_photos sp
    JOIN public.gallery g ON g.id = sp.gallery_id
    GROUP BY sp.schedule_id, sp.session_date, sp.class_name_snapshot, g.uploaded_by, g.created_at
  LOOP
    PERFORM public.log_session_photo_event('published', v_g.schedule_id, v_g.session_date, v_g.class_name_snapshot,
                                           v_g.n, v_g.uploaded_by, NULL, v_g.uploaded_by, v_g.created_at);
  END LOOP;

  FOR v_g IN
    SELECT sp.id, sp.schedule_id, sp.session_date, sp.class_name_snapshot, sp.uploaded_by, sp.removed_by, sp.removed_at
    FROM public.session_photos sp
    WHERE sp.removed_at IS NOT NULL
  LOOP
    PERFORM public.log_session_photo_event('removed', v_g.schedule_id, v_g.session_date, v_g.class_name_snapshot,
                                           1, v_g.uploaded_by, v_g.id, v_g.removed_by, v_g.removed_at);
  END LOOP;
END;
$history$;
