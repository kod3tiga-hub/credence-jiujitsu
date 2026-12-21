-- Baseline: the whole schema in one file - `supabase db dump` plus the objects the dump leaves out
-- (auth trigger, storage buckets and policies, cron jobs). New changes go in later migrations.




SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";






CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE TYPE "public"."app_role" AS ENUM (
    'admin',
    'moderator',
    'user',
    'coach'
);


ALTER TYPE "public"."app_role" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."accept_membership_terms"() RETURNS timestamp with time zone
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE v_member uuid;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  v_member := public.my_self_member_id();
  IF v_member IS NULL THEN RAISE EXCEPTION 'No member profile for this account'; END IF;
  RETURN public.record_membership_agreement(v_member, auth.uid(), public.current_terms_version(), 'member_portal');
END;
$$;


ALTER FUNCTION "public"."accept_membership_terms"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."account_membership_status"("p_account_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT CASE
    WHEN EXISTS (
      SELECT 1 FROM public.user_memberships um
      LEFT JOIN public.membership_plans mp ON mp.id = um.plan_id
       WHERE um.user_id = p_account_id
         AND um.status = 'active'
         AND (um.start_date IS NULL OR um.start_date <= public.jakarta_today())
         AND (um.end_date IS NULL OR um.end_date >= public.jakarta_today())
         AND NOT (COALESCE(mp.plan_type, '') IN ('daily_pass', 'trial') AND COALESCE(um.bookings_remaining, 0) <= 0)
    ) THEN 'active'
    WHEN EXISTS (SELECT 1 FROM public.user_memberships um WHERE um.user_id = p_account_id AND um.status = 'pending')
      THEN 'pending'
    WHEN EXISTS (SELECT 1 FROM public.user_memberships um WHERE um.user_id = p_account_id)
      THEN 'expired_membership'
    ELSE 'no_membership'
  END;
$$;


ALTER FUNCTION "public"."account_membership_status"("p_account_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."add_child_as_guardian"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text" DEFAULT NULL::"text", "p_relationship_type" "text" DEFAULT 'parent'::"text", "p_consent_types" "text"[] DEFAULT ARRAY['training'::"text"], "p_policy_version" "text" DEFAULT '2026-06-09'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid     uuid := auth.uid();
  v_member  uuid;
  v_is_child boolean;
  v_consent text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'You must be signed in';
  END IF;
  IF COALESCE(btrim(p_full_name), '') = '' THEN
    RAISE EXCEPTION 'Full name is required';
  END IF;

  v_is_child := p_date_of_birth IS NOT NULL
    AND date_part('year', age(public.jakarta_today(), p_date_of_birth)) < 18;

  INSERT INTO public.members (member_type, full_name, date_of_birth, gender, is_public, is_active)
  VALUES (
    CASE WHEN v_is_child THEN 'child' ELSE 'adult' END,
    btrim(p_full_name), p_date_of_birth, p_gender,
    NOT v_is_child, true
  )
  RETURNING id INTO v_member;

  INSERT INTO public.guardian_relationships
    (guardian_account_id, member_id, relationship_type, is_primary, verification_status, added_by)
  VALUES (v_uid, v_member, p_relationship_type, true, 'pending', 'guardian');

  IF p_consent_types IS NOT NULL THEN
    FOREACH v_consent IN ARRAY p_consent_types LOOP
      INSERT INTO public.consent_records
        (member_id, granted_by_account_id, consent_type, policy_version, verification_method)
      VALUES (v_member, v_uid, v_consent, p_policy_version, 'guardian_self_service');
    END LOOP;
  END IF;

  RETURN v_member;
END;
$$;


ALTER FUNCTION "public"."add_child_as_guardian"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_relationship_type" "text", "p_consent_types" "text"[], "p_policy_version" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."add_session_photos"("p_schedule_id" "uuid", "p_session_date" "date", "p_paths" "text"[], "p_caption" "text" DEFAULT NULL::"text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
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

  RETURN v_count;
END;
$$;


ALTER FUNCTION "public"."add_session_photos"("p_schedule_id" "uuid", "p_session_date" "date", "p_paths" "text"[], "p_caption" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_add_child"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text" DEFAULT NULL::"text", "p_guardian_account_id" "uuid" DEFAULT NULL::"uuid", "p_relationship_type" "text" DEFAULT NULL::"text", "p_consent_types" "text"[] DEFAULT ARRAY['training'::"text"], "p_policy_version" "text" DEFAULT '2026-06-09'::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_member_id uuid;
  v_is_child  boolean;
  v_consent   text;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'members') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to add children';
  END IF;
  IF COALESCE(btrim(p_full_name), '') = '' THEN
    RAISE EXCEPTION 'Full name is required';
  END IF;

  v_is_child := p_date_of_birth IS NOT NULL
    AND date_part('year', age(public.jakarta_today(), p_date_of_birth)) < 18;

  INSERT INTO public.members (member_type, full_name, date_of_birth, gender, is_public, is_active)
  VALUES (
    CASE WHEN v_is_child THEN 'child' ELSE 'adult' END,
    btrim(p_full_name), p_date_of_birth, p_gender,
    NOT v_is_child,   -- children are private by default
    true
  )
  RETURNING id INTO v_member_id;

  IF p_guardian_account_id IS NOT NULL THEN
    INSERT INTO public.guardian_relationships
      (guardian_account_id, member_id, relationship_type, is_primary, verification_status,
       verified_at, decided_at, reviewed_by, added_by)
    VALUES (p_guardian_account_id, v_member_id, p_relationship_type, true, 'verified',
       now(), now(), auth.uid(), 'staff');

    IF p_consent_types IS NOT NULL THEN
      FOREACH v_consent IN ARRAY p_consent_types LOOP
        INSERT INTO public.consent_records
          (member_id, granted_by_account_id, consent_type, policy_version, verification_method)
        VALUES (v_member_id, p_guardian_account_id, v_consent, p_policy_version, 'admin_entry');
      END LOOP;
    END IF;
  END IF;

  RETURN v_member_id;
END;
$$;


ALTER FUNCTION "public"."admin_add_child"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_guardian_account_id" "uuid", "p_relationship_type" "text", "p_consent_types" "text"[], "p_policy_version" "text") OWNER TO "postgres";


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

      IF EXISTS (
        SELECT 1 FROM public.bookings b
         WHERE b.schedule_id  = p_schedule_id
           AND b.booking_date = v_date
           AND b.status <> 'cancelled'
           AND ((v_kind = 'user' AND b.user_id = v_id) OR (v_kind = 'member' AND b.member_id = v_id))
      ) THEN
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

      IF v_kind = 'user' THEN
        INSERT INTO public.bookings (user_id, class_id, schedule_id, booking_date, status, is_manual, booked_by)
        VALUES (v_id, v_class, p_schedule_id, v_date, 'confirmed', true, auth.uid())
        RETURNING id INTO v_booking_id;
      ELSE
        INSERT INTO public.bookings (member_id, user_id, class_id, schedule_id, booking_date, status, is_manual, booked_by)
        VALUES (v_id, NULL, v_class, p_schedule_id, v_date, 'confirmed', true, auth.uid())
        RETURNING id INTO v_booking_id;
      END IF;

      INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
      VALUES (v_booking_id, auth.uid(), 'created', NULL, 'confirmed',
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


ALTER FUNCTION "public"."admin_book_sessions"("p_schedule_id" "uuid", "p_start_date" "date", "p_week_count" integer, "p_user_ids" "uuid"[], "p_member_ids" "uuid"[], "p_capacity_override" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_booking_refusal"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_today       date := public.jakarta_today();
  v_date        date := COALESCE(p_booking_date, public.jakarta_today());
  v_user        uuid := p_user_id;
  v_member      uuid := p_member_id;
  v_account     uuid;
  v_member_dob  date;
  v_dob         date;
  v_class       uuid;
  v_category    text;
  v_kids_class  boolean;
  v_age_fails   boolean := false;
  v_usable      integer;
  v_covers      integer;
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

  -- An open session (no class) has no package or age rule.
  IF v_class IS NULL THEN
    RETURN NULL;
  END IF;

  -- 2. The age rule: from the category, never the class name (booking_age_misfits_class).
  IF v_category IN ('kids', 'adults', 'open') THEN
    v_kids_class := v_category = 'kids';
  END IF;
  v_age_fails := public.booking_age_misfits_class(v_dob, v_class, v_date);

  -- 3. An active coach trains without a package; the age rule still holds.
  IF public.is_active_coach(v_user) THEN
    RETURN CASE WHEN v_age_fails THEN 'not_in_package' END;
  END IF;

  -- 4. The package: the usable test of booking_package_excludes_class.
  SELECT count(*),
         count(*) FILTER (
           WHERE (jsonb_array_length(COALESCE(mp.class_access, '[]'::jsonb)) = 0
                  OR COALESCE(mp.class_access, '[]'::jsonb) ? v_class::text)
             -- birth date unknown: the package's audience stands in for the age
             AND (v_dob IS NOT NULL
                  OR v_kids_class IS NULL
                  OR mp.target_audience IS NULL
                  OR (lower(btrim(mp.target_audience)) IN ('kids', 'kid', 'children')) = v_kids_class)
         )
    INTO v_usable, v_covers
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
   WHERE ( (v_user   IS NOT NULL AND um.user_id   = v_user)
        OR (v_member IS NOT NULL AND um.member_id = v_member) )
     AND um.status = 'active'
     AND (um.start_date IS NULL OR um.start_date <= v_date)
     AND CASE
           WHEN mp.plan_type IN ('daily_pass', 'trial')
             THEN COALESCE(um.bookings_remaining, 0) > 0
                  AND (um.end_date IS NULL OR um.end_date >= v_today)
           ELSE um.end_date IS NOT NULL AND um.end_date >= v_today
         END;

  IF v_usable = 0 THEN
    RETURN 'no_package';
  END IF;
  IF v_covers = 0 OR v_age_fails THEN
    RETURN 'not_in_package';
  END IF;
  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."admin_booking_refusal"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_coach_check_in"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  c_open_before   constant interval := interval '30 minutes';
  c_on_time_grace constant interval := interval '10 minutes';
  v_uid    uuid := auth.uid();
  v_coach  record;
  v_win    record;
  v_now    timestamptz := now();
  v_status text;
  v_id     uuid;
BEGIN
  IF NOT public.can_write_admin_table(v_uid, 'coach_session_attendance') THEN
    RAISE EXCEPTION 'You do not have permission to check a coach in.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT c.id, c.user_id, c.is_active INTO v_coach FROM public.coaches c WHERE c.id = p_coach_id;
  IF v_coach.id IS NULL THEN
    RAISE EXCEPTION 'That coach does not exist.' USING ERRCODE = 'no_data_found';
  END IF;
  IF NOT COALESCE(v_coach.is_active, false) THEN
    RAISE EXCEPTION 'That coach is not active.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_win FROM public.coach_session_window(p_coach_id, p_schedule_id, p_session_date, false);

  IF v_now < v_win.start_at - c_open_before THEN
    RAISE EXCEPTION 'Check-in opens 30 minutes before the session starts.' USING ERRCODE = 'check_violation';
  END IF;

  v_status := CASE WHEN v_now <= v_win.start_at + c_on_time_grace THEN 'on_time' ELSE 'late' END;

  INSERT INTO public.coach_session_attendance (
    coach_id, user_id, schedule_id, session_date,
    scheduled_start_at, scheduled_end_at, checked_in_at, check_in_status, photo_path,
    class_id, class_name_snapshot, recorded_by
  ) VALUES (
    p_coach_id, v_coach.user_id, p_schedule_id, p_session_date,
    v_win.start_at, v_win.end_at, v_now, v_status, NULL,
    v_win.class_id, v_win.class_name, v_uid
  )
  ON CONFLICT (coach_id, schedule_id, session_date) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'That coach is already checked in for this session.' USING ERRCODE = 'unique_violation';
  END IF;

  RETURN jsonb_build_object('id', v_id, 'check_in_status', v_status, 'checked_in_at', v_now);
END;
$$;


ALTER FUNCTION "public"."admin_coach_check_in"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_coach_check_out"("p_attendance_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_row record;
  v_now timestamptz := now();
BEGIN
  IF NOT public.can_write_admin_table(v_uid, 'coach_session_attendance') THEN
    RAISE EXCEPTION 'You do not have permission to check a coach out.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_row FROM public.coach_session_attendance WHERE id = p_attendance_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'That check-in does not exist.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_row.checked_out_at IS NOT NULL THEN
    RAISE EXCEPTION 'That coach is already checked out of this session.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.coach_session_attendance
     SET checked_out_at = v_now, checked_out_by = v_uid
   WHERE id = p_attendance_id;

  RETURN jsonb_build_object('id', p_attendance_id, 'checked_out_at', v_now);
END;
$$;


ALTER FUNCTION "public"."admin_coach_check_out"("p_attendance_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_convert_child_to_account"("p_member_id" "uuid", "p_account_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'members') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to convert a child to an account';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.members WHERE id = p_member_id) THEN
    RAISE EXCEPTION 'Member not found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_account_id) THEN
    RAISE EXCEPTION 'Target account not found';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.account_id = p_account_id AND m.id <> p_member_id
      AND (EXISTS (SELECT 1 FROM public.bookings b WHERE b.member_id = m.id)
        OR EXISTS (SELECT 1 FROM public.user_memberships um WHERE um.member_id = m.id))
  ) THEN
    RAISE EXCEPTION 'That account already has training history — pick the teen''s new (empty) account.';
  END IF;

  DELETE FROM public.members m
  WHERE m.account_id = p_account_id
    AND m.id <> p_member_id
    AND NOT EXISTS (SELECT 1 FROM public.bookings b WHERE b.member_id = m.id)
    AND NOT EXISTS (SELECT 1 FROM public.user_memberships um WHERE um.member_id = m.id);

  UPDATE public.members
  SET account_id = p_account_id,
      member_type = 'adult',
      is_public = true,
      updated_at = now()
  WHERE id = p_member_id;

  DELETE FROM public.guardian_relationships WHERE member_id = p_member_id;
END;
$$;


ALTER FUNCTION "public"."admin_convert_child_to_account"("p_member_id" "uuid", "p_account_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_decide_guardian_link"("p_relationship_id" "uuid", "p_status" "text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_reason text := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_member uuid;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'guardian_relationships') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to change guardian verification';
  END IF;
  IF p_status NOT IN ('verified', 'rejected', 'pending') THEN
    RAISE EXCEPTION 'Invalid verification status: %', p_status;
  END IF;
  IF p_status = 'rejected' AND (v_reason IS NULL OR char_length(v_reason) NOT BETWEEN 5 AND 300) THEN
    RAISE EXCEPTION 'Give a reason of 5 to 300 characters to reject a guardian link';
  END IF;

  UPDATE public.guardian_relationships
     SET verification_status = p_status,
         verified_at      = CASE WHEN p_status = 'verified' THEN now() ELSE NULL END,
         decided_at       = CASE WHEN p_status = 'pending' THEN NULL ELSE now() END,
         rejection_reason = CASE WHEN p_status = 'rejected' THEN v_reason ELSE NULL END,
         reviewed_by      = auth.uid()
   WHERE id = p_relationship_id
  RETURNING member_id INTO v_member;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Guardian link not found';
  END IF;

  -- a child left with no verified guardian loses the sessions it has not started. The
  -- package stays (it was paid) but cannot book until a guardian is verified again.
  IF p_status = 'rejected' AND public.child_lacks_verified_guardian(v_member) THEN
    PERFORM set_config('credence.booking_cancel_source', 'guardian_rejected', true);

    WITH changed AS (
      UPDATE public.bookings b
         SET status        = 'cancelled',
             cancelled_at  = now(),
             cancelled_by  = auth.uid(),
             cancel_reason = 'Guardian not verified',
             late_cancel   = false
       WHERE b.id IN (SELECT public.member_unstarted_booking_ids(v_member))
      RETURNING b.id
    )
    INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
    SELECT c.id, auth.uid(), 'cancelled', 'confirmed', 'cancelled', 'Guardian not verified'
      FROM changed c;

    PERFORM set_config('credence.booking_cancel_source', '', true);
  END IF;
END; $$;


ALTER FUNCTION "public"."admin_decide_guardian_link"("p_relationship_id" "uuid", "p_status" "text", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_delete_coach"("p_coach_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_caller   uuid := (SELECT auth.uid());
  v_coach    record;
  v_email    text;
  v_blockers jsonb;
BEGIN
  IF NOT public.is_admin_account(v_caller) THEN
    RAISE EXCEPTION 'Only an admin can delete a coach' USING ERRCODE = '42501';
  END IF;

  SELECT c.id, c.user_id, COALESCE(c.full_name, c.name) AS full_name
    INTO v_coach
    FROM public.coaches c
   WHERE c.id = p_coach_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coach not found' USING ERRCODE = 'P0002';
  END IF;

  v_blockers := public.coach_history_counts(v_coach.id, v_coach.user_id);
  IF (v_blockers->>'blocked')::boolean THEN
    RAISE EXCEPTION 'This coach has a teaching or training record and cannot be deleted. Deactivate the coach instead.'
      USING ERRCODE = 'P0001', DETAIL = v_blockers::text;
  END IF;

  IF v_coach.user_id IS NOT NULL THEN
    SELECT au.email INTO v_email FROM auth.users au WHERE au.id = v_coach.user_id;
    -- The self-member row keys on the login with ON DELETE SET NULL - remove it first, or
    -- it survives as a member with no account.
    DELETE FROM public.members m
     WHERE m.account_id = v_coach.user_id OR m.legacy_user_id = v_coach.user_id;
    -- Cascades public.users, user_roles, and the account's notifications; public.users
    -- sets coaches.user_id to NULL, which trg_sync_coach_role follows.
    DELETE FROM auth.users au WHERE au.id = v_coach.user_id;
  END IF;

  DELETE FROM public.coaches c WHERE c.id = v_coach.id;

  INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, details)
  VALUES (
    v_caller, 'deleted_coach', 'coaches', v_coach.id,
    jsonb_build_object(
      'message', CASE
        WHEN v_email IS NOT NULL THEN format('Admin deleted the coach %s and its login (%s)', v_coach.full_name, v_email)
        ELSE format('Admin deleted the coach %s', v_coach.full_name)
      END,
      'login_deleted', v_coach.user_id IS NOT NULL,
      'happened_at', now()
    )
  );

  RETURN jsonb_build_object('deleted', true, 'login_deleted', v_coach.user_id IS NOT NULL);
END;
$$;


ALTER FUNCTION "public"."admin_delete_coach"("p_coach_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."jakarta_today"() RETURNS "date"
    LANGUAGE "sql" STABLE
    SET "search_path" TO ''
    AS $$
  SELECT (now() AT TIME ZONE 'Asia/Jakarta')::date
$$;


ALTER FUNCTION "public"."jakarta_today"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."jakarta_today"() IS 'Today in Asia/Jakarta (WIB). Use instead of CURRENT_DATE, which is UTC and lags 7 hours.';



CREATE OR REPLACE FUNCTION "public"."admin_grant_member_membership"("p_member_id" "uuid", "p_plan_id" "uuid", "p_start_date" "date" DEFAULT "public"."jakarta_today"()) RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_id        uuid;
  v_type      text;
  v_months    integer;
  v_limit     integer;
  v_end       date;
  v_remaining integer;
  v_problem   text;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'user_memberships') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to grant memberships';
  END IF;

  IF public.child_lacks_verified_guardian(p_member_id) THEN
    RAISE EXCEPTION 'Verify the guardian link first.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT plan_type, COALESCE(duration_months, 0), booking_limit
    INTO v_type, v_months, v_limit
    FROM public.membership_plans WHERE id = p_plan_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan not found'; END IF;

  v_problem := public.plan_audience_problem(NULL, p_member_id, p_plan_id);
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem; END IF;

  IF v_type = 'trial' THEN
    -- Count-based: end_date only set when the plan also configures a duration.
    v_end := CASE WHEN v_months > 0
                  THEN (p_start_date + (v_months || ' months')::interval)::date
                  ELSE NULL END;
    v_remaining := COALESCE(v_limit, 3);
  ELSE
    v_end := CASE WHEN v_months > 0
                  THEN (p_start_date + (v_months || ' months')::interval)::date
                  ELSE p_start_date END;
    v_remaining := CASE WHEN v_type = 'daily_pass' THEN 1 ELSE NULL END;
  END IF;

  INSERT INTO public.user_memberships (member_id, user_id, plan_id, status, start_date, end_date, bookings_remaining)
  VALUES (p_member_id, NULL, p_plan_id, 'active', p_start_date, v_end, v_remaining)
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;


ALTER FUNCTION "public"."admin_grant_member_membership"("p_member_id" "uuid", "p_plan_id" "uuid", "p_start_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_member_attention"() RETURNS TABLE("kind" "text", "item_id" "uuid", "member_id" "uuid", "account_ids" "uuid"[], "created_at" timestamp with time zone, "summary" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF NOT (
    public.is_admin_account(v_uid)
    OR (public.has_role(v_uid, 'moderator'::public.app_role) AND EXISTS (
      SELECT 1 FROM public.admin_managed_accounts a
       WHERE a.user_id = v_uid AND a.is_active
         AND jsonb_typeof(a.permissions) = 'array'
         AND a.permissions ? '/admin/members'))
  ) THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or the Members grant, to see what needs attention';
  END IF;

  RETURN QUERY
  WITH excluded AS (
    SELECT s AS id FROM public.get_staff_account_ids() s
    UNION
    SELECT c FROM public.get_coach_account_ids() c
  ),
  items AS (
    SELECT 'guardian_link'::text AS kind, gr.id AS item_id, gr.member_id AS member_id,
           gr.guardian_account_id AS account_id, gr.created_at AS created_at,
           'Guardian link for ' || COALESCE(m.full_name, 'a child') || ' waiting for verification' AS summary
      FROM public.guardian_relationships gr
      JOIN public.members m ON m.id = gr.member_id
     WHERE gr.verification_status = 'pending'
    UNION ALL
    SELECT 'package_request', pr.id,
           COALESCE(pr.beneficiary_member_id,
                    (SELECT sm.id FROM public.members sm WHERE sm.account_id = pr.user_id ORDER BY sm.created_at LIMIT 1)),
           pr.user_id, pr.created_at,
           'Package request for '
             || COALESCE(bm.full_name, u.full_name, u.email, 'a member')
             || COALESCE(': ' || mp.name, ': ' || pr.program_interest, '')
             || ' waiting for review'
      FROM public.package_requests pr
      LEFT JOIN public.members bm ON bm.id = pr.beneficiary_member_id
      LEFT JOIN public.users u ON u.id = pr.user_id
      LEFT JOIN public.membership_plans mp ON mp.id = pr.membership_plan_id
     WHERE pr.status = 'pending'
    UNION ALL
    SELECT 'payment', pi.id,
           COALESCE(pi.beneficiary_member_id,
                    (SELECT sm.id FROM public.members sm WHERE sm.account_id = pi.user_id ORDER BY sm.created_at LIMIT 1)),
           pi.user_id, COALESCE(pi.updated_at, pi.created_at),
           'Payment for invoice ' || pi.invoice_number || ' waiting for verification'
      FROM public.payment_invoices pi
     WHERE pi.status = 'waiting_verification'
  )
  SELECT i.kind,
         i.item_id,
         -- an account's own member is left out with its excluded account; a child stays
         CASE WHEN i.account_id IN (SELECT id FROM excluded)
                   AND EXISTS (SELECT 1 FROM public.members x WHERE x.id = i.member_id AND x.account_id = i.account_id)
              THEN NULL ELSE i.member_id END,
         CASE WHEN i.account_id IS NULL OR i.account_id IN (SELECT id FROM excluded)
              THEN ARRAY[]::uuid[] ELSE ARRAY[i.account_id] END,
         i.created_at,
         i.summary
    FROM items i
   WHERE NOT (
     (i.account_id IS NULL OR i.account_id IN (SELECT id FROM excluded))
     AND (i.member_id IS NULL
          OR EXISTS (SELECT 1 FROM public.members x WHERE x.id = i.member_id AND x.account_id IN (SELECT id FROM excluded)))
   )
   ORDER BY i.created_at;
END; $$;


ALTER FUNCTION "public"."admin_member_attention"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_minor_accounts"() RETURNS TABLE("id" "uuid", "full_name" "text", "email" "text", "date_of_birth" "date", "age" integer, "has_guardian" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    u.id, u.full_name, u.email, u.date_of_birth,
    date_part('year', age(public.jakarta_today(), u.date_of_birth))::int AS age,
    EXISTS (
      SELECT 1 FROM public.guardian_relationships g
      JOIN public.members m ON m.id = g.member_id
      WHERE m.legacy_user_id = u.id AND g.verification_status = 'verified'
    ) AS has_guardian
  FROM public.users u
  WHERE public.can_write_admin_table(auth.uid(), 'members')
    AND u.date_of_birth IS NOT NULL
    AND date_part('year', age(public.jakarta_today(), u.date_of_birth)) < 18
  ORDER BY u.date_of_birth DESC;
$$;


ALTER FUNCTION "public"."admin_minor_accounts"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_promote_account_belt"("p_user_id" "uuid", "p_from_belt" "text", "p_from_stripes" integer, "p_belt_rank" "text", "p_belt_stripes" integer, "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'belt_promotions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to set belts'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_belt_stripes < 0 OR p_belt_stripes > 4 THEN
    RAISE EXCEPTION 'Stripes must be between 0 and 4' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.users
     SET belt_rank      = p_belt_rank,
         belt_stripes   = p_belt_stripes,
         declared_belt  = coalesce(nullif(declared_belt, ''), p_belt_rank),
         first_time_bjj = false
   WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'no_data_found';
  END IF;

  INSERT INTO public.belt_promotions
    (user_id, from_belt, to_belt, from_stripes, to_stripes, promotion_date, promoted_by, instructor_notes)
  VALUES
    (p_user_id, coalesce(nullif(p_from_belt, ''), 'no_belt'), p_belt_rank, coalesce(p_from_stripes, 0),
     p_belt_stripes, (now() AT TIME ZONE 'Asia/Jakarta')::date, auth.uid(), p_notes);
END;
$$;


ALTER FUNCTION "public"."admin_promote_account_belt"("p_user_id" "uuid", "p_from_belt" "text", "p_from_stripes" integer, "p_belt_rank" "text", "p_belt_stripes" integer, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_record_payment"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_payment_method" "text", "p_paid_at" "date", "p_proof_url" "text", "p_notes" "text" DEFAULT NULL::"text", "p_invoice_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
    IF v_plan.plan_type = 'trial' THEN
      RAISE EXCEPTION 'A free trial is granted from the member page, not invoiced.';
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

  INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, new_data)
  VALUES (v_actor, 'payment_recorded', 'payment_history', v_pay_id,
          jsonb_build_object('invoice_number', v_inv.invoice_number, 'member_id', v_inv.user_id, 'amount', v_inv.amount));

  RETURN jsonb_build_object(
    'invoice_id', v_inv.id,
    'plan_name', v_inv.plan_name_snapshot,
    'end_date', v_result.end_date
  );
END;
$$;


ALTER FUNCTION "public"."admin_record_payment"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_payment_method" "text", "p_paid_at" "date", "p_proof_url" "text", "p_notes" "text", "p_invoice_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_resend_booking_confirmation"("p_booking_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  b            public.bookings%ROWTYPE;
  v_class_name text;
  v_child_name text;
  v            jsonb;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'bookings') THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO b FROM public.bookings WHERE id = p_booking_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking not found' USING ERRCODE = 'no_data_found';
  END IF;
  IF b.status IS DISTINCT FROM 'confirmed' OR NOT COALESCE(b.is_manual, false) THEN
    RAISE EXCEPTION 'Not eligible for resend' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT public.is_automation_enabled('booking_by_admin') THEN
    RAISE EXCEPTION 'This notification is switched off in Auto Notifications.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT name INTO v_class_name FROM public.classes WHERE id = b.class_id;
  v_class_name := COALESCE(v_class_name, b.class_name_snapshot, 'class');

  IF b.user_id IS NOT NULL THEN
    v := public.render_automation('booking_by_admin', jsonb_build_object(
           'member', 'you', 'class', v_class_name, 'date', to_char(b.booking_date, 'Mon DD, YYYY')));
    INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
    VALUES (b.user_id, v->>'title', v->>'message', '/user/bookings/' || b.id, 'booking_confirmations', 'booking_by_admin');
  ELSIF b.member_id IS NOT NULL THEN
    SELECT split_part(COALESCE(full_name, ''), ' ', 1) INTO v_child_name FROM public.members WHERE id = b.member_id;
    v := public.render_automation('booking_by_admin', jsonb_build_object(
           'member', COALESCE(NULLIF(v_child_name, ''), 'your child'), 'class', v_class_name,
           'date', to_char(b.booking_date, 'Mon DD, YYYY')));
    INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
    SELECT ra.account_id, v->>'title', v->>'message', '/user/bookings/' || b.id, 'booking_confirmations', 'booking_by_admin'
      FROM public.member_recipient_accounts(b.member_id) ra;
  END IF;

  INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
  VALUES (b.id, auth.uid(), 'resend_confirmation', 'confirmed', 'confirmed', 'Confirmation resent by admin');
END;
$$;


ALTER FUNCTION "public"."admin_resend_booking_confirmation"("p_booking_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_restore_tables"("p_tables" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
DECLARE
  -- Parent-first: a slot needs its class, so classes are put back before class_schedule.
  c_order CONSTANT text[] := ARRAY[
    'locations', 'classes', 'class_schedule', 'membership_plans', 'page_content',
    'testimonials', 'gallery', 'faqs', 'announcements', 'site_settings', 'automation_settings'
  ];
  v_today    date := public.jakarta_today();
  v_table    text;
  v_pk       text;
  v_rows     jsonb;
  v_row      jsonb;
  v_reason   text;
  v_keep     jsonb;
  v_skipped  jsonb;
  v_cols     text[];
  v_col_list text;
  v_cur_list text;
  v_set_list text;
  v_set_exc  text;
  v_inserted bigint;
  v_updated  bigint;
  v_result   jsonb := '{}'::jsonb;
  v_missing  int;
  v_cur      public.class_schedule%ROWTYPE;
  v_new      public.class_schedule%ROWTYPE;
BEGIN
  IF NOT public.is_admin_account(auth.uid()) THEN
    RAISE EXCEPTION 'Only an admin can restore a backup.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_tables IS NULL OR jsonb_typeof(p_tables) <> 'object' THEN
    RAISE EXCEPTION 'The restore request is not a list of tables.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  FOR v_table IN SELECT jsonb_object_keys(p_tables) LOOP
    IF NOT v_table = ANY (c_order) THEN
      RAISE EXCEPTION 'The table % cannot be restored from a backup file.', v_table
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF jsonb_typeof(p_tables -> v_table) <> 'array' THEN
      RAISE EXCEPTION 'The rows for % are not a list.', v_table USING ERRCODE = 'invalid_parameter_value';
    END IF;
  END LOOP;

  FOREACH v_table IN ARRAY c_order LOOP
    CONTINUE WHEN NOT p_tables ? v_table;
    v_rows := p_tables -> v_table;
    v_pk := CASE v_table
              WHEN 'site_settings' THEN 'setting_key'
              WHEN 'automation_settings' THEN 'key'
              ELSE 'id'
            END;

    -- a slot whose class or coach is gone stops the whole restore (the page checks first).
    IF v_table = 'class_schedule' THEN
      SELECT count(*) INTO v_missing
        FROM jsonb_array_elements(v_rows) r
       WHERE r ->> 'class_id' IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.classes c WHERE c.id = (r ->> 'class_id')::uuid);
      IF v_missing > 0 THEN
        RAISE EXCEPTION 'Class Schedule: % slot(s) belong to a class that no longer exists. Tick Classes too.', v_missing
          USING ERRCODE = 'foreign_key_violation';
      END IF;
      SELECT count(*) INTO v_missing
        FROM jsonb_array_elements(v_rows) r
       WHERE r ->> 'coach_id' IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.coaches c WHERE c.id = (r ->> 'coach_id')::uuid);
      IF v_missing > 0 THEN
        RAISE EXCEPTION 'Class Schedule: % slot(s) name a coach that no longer exists.', v_missing
          USING ERRCODE = 'foreign_key_violation';
      END IF;
    END IF;

    v_keep := '[]'::jsonb;
    v_skipped := '[]'::jsonb;

    FOR v_row IN SELECT value FROM jsonb_array_elements(v_rows) LOOP
      v_reason := NULL;

      IF jsonb_typeof(v_row) <> 'object' OR coalesce(v_row ->> v_pk, '') = '' THEN
        v_reason := 'no_id';

      ELSIF v_table = 'class_schedule' THEN
        SELECT * INTO v_cur FROM public.class_schedule WHERE id = (v_row ->> 'id')::uuid;
        IF FOUND THEN
          v_new := jsonb_populate_record(v_cur, v_row);
          IF (v_new.start_time, v_new.end_time, v_new.day_of_week, v_new.specific_date, v_new.class_id,
              v_new.coach_id, v_new.extra_coach_ids, v_new.is_cancelled, v_new.is_active)
             IS DISTINCT FROM
             (v_cur.start_time, v_cur.end_time, v_cur.day_of_week, v_cur.specific_date, v_cur.class_id,
              v_cur.coach_id, v_cur.extra_coach_ids, v_cur.is_cancelled, v_cur.is_active)
          THEN
            -- The notify trigger's own rule for an upcoming booking.
            IF EXISTS (SELECT 1 FROM public.bookings b
                        WHERE b.schedule_id = v_cur.id
                          AND b.booking_date >= v_today
                          AND b.status NOT IN ('cancelled')) THEN
              v_reason := 'booked';
            ELSIF v_new.specific_date IS NULL
                  AND v_new.day_of_week IS DISTINCT FROM v_cur.day_of_week
                  AND EXISTS (SELECT 1 FROM public.special_classes sc
                               WHERE sc.schedule_id = v_cur.id AND sc.session_date >= v_today) THEN
              v_reason := 'special_classes';
            END IF;
          END IF;
        END IF;

      ELSIF v_table IN ('classes', 'membership_plans') AND v_row ? 'slug' THEN
        IF v_table = 'classes' AND EXISTS (
             SELECT 1 FROM public.classes x
              WHERE x.slug = v_row ->> 'slug' AND x.id <> (v_row ->> 'id')::uuid) THEN
          v_reason := 'newer_row_same_name';
        ELSIF v_table = 'membership_plans' AND EXISTS (
             SELECT 1 FROM public.membership_plans x
              WHERE x.slug = v_row ->> 'slug' AND x.id <> (v_row ->> 'id')::uuid) THEN
          v_reason := 'newer_row_same_name';
        END IF;

      ELSIF v_table = 'page_content' AND v_row ? 'page_slug' AND v_row ? 'section_key' THEN
        IF EXISTS (SELECT 1 FROM public.page_content x
                    WHERE x.page_slug = v_row ->> 'page_slug'
                      AND x.section_key = v_row ->> 'section_key'
                      AND x.id <> (v_row ->> 'id')::uuid) THEN
          v_reason := 'newer_row_same_name';
        END IF;

      ELSIF v_table = 'announcements' THEN
        IF v_row ->> 'special_class_id' IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM public.special_classes sc
                            WHERE sc.id = (v_row ->> 'special_class_id')::uuid) THEN
          v_reason := 'special_class_gone';
        ELSIF v_row ->> 'created_by' IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = (v_row ->> 'created_by')::uuid) THEN
          v_row := jsonb_set(v_row, '{created_by}', 'null'::jsonb);
        END IF;

      ELSIF v_table = 'gallery' THEN
        IF v_row ->> 'uploaded_by' IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = (v_row ->> 'uploaded_by')::uuid) THEN
          v_row := jsonb_set(v_row, '{uploaded_by}', 'null'::jsonb);
        END IF;
      END IF;

      IF v_reason IS NULL THEN
        v_keep := v_keep || jsonb_build_array(v_row);
      ELSE
        v_skipped := v_skipped || jsonb_build_array(
          jsonb_build_object('id', v_row ->> v_pk, 'reason', v_reason));
      END IF;
    END LOOP;

    v_inserted := 0;
    v_updated := 0;

    IF jsonb_array_length(v_keep) > 0 THEN
      -- Write only the columns the file has (generated columns never).
      SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position) INTO v_cols
        FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND c.table_name = v_table
         AND c.is_generated = 'NEVER'
         AND c.column_name IN (SELECT DISTINCT k FROM jsonb_array_elements(v_keep) e, jsonb_object_keys(e.value) k);

      IF v_cols IS NULL OR NOT v_pk = ANY (v_cols) THEN
        RAISE EXCEPTION 'The rows for % have no %.', v_table, v_pk USING ERRCODE = 'invalid_parameter_value';
      END IF;

      SELECT string_agg(quote_ident(c), ', '),
             string_agg('t.' || quote_ident(c), ', ') FILTER (WHERE c <> 'updated_at'),
             string_agg(quote_ident(c), ', ') FILTER (WHERE c <> 'updated_at'),
             string_agg('EXCLUDED.' || quote_ident(c), ', ') FILTER (WHERE c <> 'updated_at')
        INTO v_col_list, v_cur_list, v_set_list, v_set_exc
        FROM unnest(v_cols) c;

      EXECUTE format(
        'WITH up AS (
           INSERT INTO public.%1$I AS t (%2$s)
           SELECT %2$s FROM jsonb_populate_recordset(NULL::public.%1$I, $1)
           ON CONFLICT (%3$I) DO UPDATE SET (%5$s) = ROW(%6$s)
           WHERE ROW(%4$s) IS DISTINCT FROM ROW(%6$s)
           RETURNING (xmax = 0) AS inserted
         )
         SELECT count(*) FILTER (WHERE inserted), count(*) FILTER (WHERE NOT inserted) FROM up',
        v_table, v_col_list, v_pk, v_cur_list, v_set_list, v_set_exc)
      INTO v_inserted, v_updated
      USING v_keep;
    END IF;

    v_result := v_result || jsonb_build_object(v_table, jsonb_build_object(
      'inserted', v_inserted,
      'updated', v_updated,
      'unchanged', jsonb_array_length(v_keep) - v_inserted - v_updated,
      'skipped', v_skipped));
  END LOOP;

  RETURN v_result;
END;
$_$;


ALTER FUNCTION "public"."admin_restore_tables"("p_tables" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."admin_restore_tables"("p_tables" "jsonb") IS 'Backup & Restore: puts chosen settings-and-content tables back from a backup file, in one transaction, without removing anything or notifying anyone. Full admins only.';



CREATE OR REPLACE FUNCTION "public"."admin_send_class_reminder"("p_schedule_id" "uuid", "p_date" "date") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  r       record;
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_day   text;
  v_sent  integer := 0;
  v       jsonb;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'bookings') THEN
    RAISE EXCEPTION 'Not allowed.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NOT public.is_automation_enabled('class_reminder') THEN
    RAISE EXCEPTION 'Class reminders are switched off in Auto Notifications.' USING ERRCODE = 'check_violation';
  END IF;

  v_day := CASE
             WHEN p_date = v_today THEN 'today'
             WHEN p_date = v_today + 1 THEN 'tomorrow'
             ELSE 'on ' || to_char(p_date, 'FMDay, DD Mon')
           END;

  FOR r IN
    SELECT b.id, b.user_id, b.member_id,
           COALESCE(o.start_time, s.start_time) AS start_time,
           COALESCE(sc.title, b.class_name_snapshot, c.name, 'Your class') AS class_name,
           (SELECT split_part(m.full_name, ' ', 1) FROM public.members m WHERE m.id = b.member_id) AS member_first
      FROM public.bookings b
      JOIN public.class_schedule s ON s.id = b.schedule_id
      LEFT JOIN public.schedule_overrides o ON o.schedule_id = b.schedule_id AND o.override_date = b.booking_date
      LEFT JOIN public.classes c ON c.id = b.class_id
      LEFT JOIN public.special_classes sc ON sc.schedule_id = b.schedule_id AND sc.session_date = b.booking_date
     WHERE b.schedule_id = p_schedule_id
       AND b.booking_date = p_date
       AND b.status = 'confirmed'
  LOOP
    v := public.render_automation('class_reminder', jsonb_build_object(
           'class', CASE WHEN r.user_id IS NULL AND r.member_first IS NOT NULL
                         THEN r.member_first || '’s ' || r.class_name ELSE r.class_name END,
           'time',  to_char(r.start_time, 'HH24:MI'),
           'day',   v_day));
    IF r.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
      VALUES (r.user_id, v->>'title', v->>'message', '/user/bookings/' || r.id, 'class_reminders', 'class_reminder');
    ELSIF r.member_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
      SELECT ra.account_id, v->>'title', v->>'message', '/user/bookings/' || r.id, 'class_reminders', 'class_reminder'
        FROM public.member_recipient_accounts(r.member_id) ra;
    END IF;
    INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
    VALUES (r.id, auth.uid(), 'class_reminder', NULL, NULL, 'Reminder sent by admin');
    v_sent := v_sent + 1;
  END LOOP;

  RETURN v_sent;
END;
$$;


ALTER FUNCTION "public"."admin_send_class_reminder"("p_schedule_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_set_booking_status"("p_booking_ids" "uuid"[], "p_status" "text", "p_only_from" "text" DEFAULT NULL::"text", "p_note" "text" DEFAULT NULL::"text", "p_reason" "text" DEFAULT NULL::"text", "p_late_cancel" boolean DEFAULT false) RETURNS SETOF "uuid"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'bookings') THEN
    RAISE EXCEPTION 'Not permitted: admin access, or a sub-admin grant covering bookings, is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_status NOT IN ('attended', 'no_show', 'confirmed', 'cancelled') THEN
    RAISE EXCEPTION 'Unknown booking status: %', p_status USING ERRCODE = 'check_violation';
  END IF;

  RETURN QUERY
  WITH target AS (
    SELECT b.id, b.status AS from_status
      FROM public.bookings b
     WHERE b.id = ANY (p_booking_ids)
       AND b.status IS DISTINCT FROM p_status
       AND (p_only_from IS NULL OR b.status = p_only_from)
     FOR UPDATE
  ),
  changed AS (
    UPDATE public.bookings b
       SET status        = p_status,
           checked_in_at = CASE
                             WHEN p_status = 'attended'  THEN now()
                             WHEN p_status = 'cancelled' THEN b.checked_in_at
                             ELSE NULL
                           END,
           cancelled_at  = CASE WHEN p_status = 'cancelled' THEN now()       ELSE b.cancelled_at END,
           cancelled_by  = CASE WHEN p_status = 'cancelled' THEN auth.uid()  ELSE b.cancelled_by END,
           cancel_reason = CASE WHEN p_status = 'cancelled' THEN nullif(btrim(coalesce(p_reason, '')), '') ELSE b.cancel_reason END,
           late_cancel   = CASE WHEN p_status = 'cancelled' THEN coalesce(p_late_cancel, false) ELSE b.late_cancel END
      FROM target t
     WHERE b.id = t.id
    RETURNING b.id, t.from_status
  ),
  logged AS (
    INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
    SELECT c.id,
           auth.uid(),
           CASE p_status
             WHEN 'attended'  THEN 'checked_in'
             WHEN 'no_show'   THEN 'marked_absent'
             WHEN 'cancelled' THEN 'cancelled'
             ELSE 'undo'
           END,
           c.from_status,
           p_status,
           coalesce(
             p_note,
             CASE p_status
               WHEN 'attended'  THEN 'Checked in by admin'
               WHEN 'no_show'   THEN 'Marked absent by admin'
               WHEN 'cancelled' THEN nullif(btrim(coalesce(p_reason, '')), '')
               ELSE 'Status reverted by admin'
             END
           )
      FROM changed c
    RETURNING booking_id
  )
  SELECT booking_id FROM logged;
END;
$$;


ALTER FUNCTION "public"."admin_set_booking_status"("p_booking_ids" "uuid"[], "p_status" "text", "p_only_from" "text", "p_note" "text", "p_reason" "text", "p_late_cancel" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_set_member_belt"("p_member_id" "uuid", "p_belt_rank" "text", "p_belt_stripes" integer DEFAULT 0, "p_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_old_belt    text;
  v_old_stripes integer;
  v_account     uuid;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'belt_promotions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to set belts';
  END IF;
  IF p_belt_stripes < 0 OR p_belt_stripes > 4 THEN
    RAISE EXCEPTION 'Stripes must be between 0 and 4';
  END IF;

  SELECT belt_rank, COALESCE(belt_stripes, 0), account_id
    INTO v_old_belt, v_old_stripes, v_account
    FROM public.members WHERE id = p_member_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;

  UPDATE public.members
    SET belt_rank = p_belt_rank, belt_stripes = p_belt_stripes, updated_at = now()
    WHERE id = p_member_id;

  IF v_old_belt IS DISTINCT FROM p_belt_rank OR v_old_stripes IS DISTINCT FROM p_belt_stripes THEN
    INSERT INTO public.belt_promotions
      (user_id, member_id, from_belt, to_belt, from_stripes, to_stripes, promotion_date, promoted_by, instructor_notes)
    VALUES
      (v_account, p_member_id, v_old_belt, p_belt_rank, v_old_stripes, p_belt_stripes, public.jakarta_today(), auth.uid(), p_notes);
  END IF;
END;
$$;


ALTER FUNCTION "public"."admin_set_member_belt"("p_member_id" "uuid", "p_belt_rank" "text", "p_belt_stripes" integer, "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_shop_order_notes"() RETURNS TABLE("order_id" "uuid", "admin_notes" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  IF NOT (public.is_admin_account(v_actor) OR public.moderator_can_write(v_actor, 'shop_orders')) THEN
    RAISE EXCEPTION 'You do not have permission to read shop order notes.';
  END IF;
  RETURN QUERY
    SELECT o.id, o.admin_notes
      FROM public.shop_orders o
     WHERE o.admin_notes IS NOT NULL AND btrim(o.admin_notes) <> '';
END;
$$;


ALTER FUNCTION "public"."admin_shop_order_notes"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."admin_shop_order_notes"() IS 'Staff-only notes of shop orders (admin, or a moderator whose grant covers shop_orders). The column itself is not granted to authenticated, so a member cannot read the note of their own order.';



CREATE OR REPLACE FUNCTION "public"."admin_why_cant_book"("p_user_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") RETURNS TABLE("rule" "text", "rule_order" integer, "status" "text", "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member uuid;
BEGIN
  IF NOT public.can_write_admin_table((SELECT auth.uid()), 'members') THEN
    RAISE EXCEPTION 'Only staff who may open Members can run a Why check.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT m.id INTO v_member
  FROM public.members m
  WHERE m.legacy_user_id = p_user_id OR m.account_id = p_user_id
  ORDER BY (m.legacy_user_id = p_user_id) DESC NULLS LAST
  LIMIT 1;

  rule := 'registration_finished'; rule_order := 0;
  message := 'Their registration is not finished.';
  status := CASE WHEN EXISTS (SELECT 1 FROM public.incomplete_registrations() ir WHERE ir.user_id = p_user_id)
                 THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  RETURN QUERY
  SELECT c.rule, c.rule_order, c.status, c.message
  FROM public.member_booking_rule_checks(p_user_id, v_member, p_schedule_id, p_booking_date, public.is_active_coach(p_user_id)) c;

  rule := 'not_already_booked'; rule_order := 10;
  message := 'You''ve already booked this class.';
  status := CASE WHEN EXISTS (
              SELECT 1 FROM public.bookings b
              WHERE b.schedule_id = p_schedule_id
                AND b.booking_date = p_booking_date
                AND b.status <> 'cancelled'
                AND (b.user_id = p_user_id OR (v_member IS NOT NULL AND b.member_id = v_member))
            ) THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;
END;
$$;


ALTER FUNCTION "public"."admin_why_cant_book"("p_user_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_why_cant_book_child"("p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") RETURNS TABLE("rule" "text", "rule_order" integer, "status" "text", "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_dob   date;
  v_class uuid;
BEGIN
  IF NOT public.can_write_admin_table((SELECT auth.uid()), 'members') THEN
    RAISE EXCEPTION 'Only staff who may open Members can run a Why check.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT m.date_of_birth INTO v_dob FROM public.members m WHERE m.id = p_member_id;
  SELECT cs.class_id INTO v_class FROM public.class_schedule cs WHERE cs.id = p_schedule_id;

  rule := 'guardian_verified'; rule_order := 0;
  message := 'No verified guardian can book for this child.';
  status := CASE WHEN public.child_lacks_verified_guardian(p_member_id) THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  -- A guardian's booking: no user id, the child's member id, never a coach booking themselves.
  RETURN QUERY
  SELECT c.rule, c.rule_order, c.status, c.message
  FROM public.member_booking_rule_checks(NULL, p_member_id, p_schedule_id, p_booking_date, false) c;

  rule := 'not_already_booked'; rule_order := 10;
  message := 'You''ve already booked this class.';
  status := CASE WHEN EXISTS (
              SELECT 1 FROM public.bookings b
              WHERE b.schedule_id = p_schedule_id
                AND b.booking_date = p_booking_date
                AND b.status <> 'cancelled'
                AND b.member_id = p_member_id
            ) THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  -- Not read for an open session (no class, as in admin_booking_refusal) or an unknown birth date.
  rule := 'age_fits_class'; rule_order := 11;
  message := 'Their age does not fit this class.';
  status := CASE WHEN v_class IS NULL OR v_dob IS NULL THEN 'skip'
                 WHEN public.booking_age_misfits_class(v_dob, v_class, p_booking_date) THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;
END;
$$;


ALTER FUNCTION "public"."admin_why_cant_book_child"("p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_why_cant_check_in"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") RETURNS TABLE("rule" "text", "rule_order" integer, "status" "text", "message" "text", "detail" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member  uuid := p_member_id;
  v_booking public.bookings%ROWTYPE;
  v_found   boolean := false;
BEGIN
  IF NOT public.can_write_admin_table((SELECT auth.uid()), 'members') THEN
    RAISE EXCEPTION 'Only staff who may open Members can run a Why check.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (p_user_id IS NULL) = (p_member_id IS NULL) THEN
    RAISE EXCEPTION 'Give an account or a child member, not both.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_user_id IS NOT NULL THEN
    SELECT m.id INTO v_member
    FROM public.members m
    WHERE m.legacy_user_id = p_user_id OR m.account_id = p_user_id
    ORDER BY (m.legacy_user_id = p_user_id) DESC NULLS LAST
    LIMIT 1;

    rule := 'registration_finished'; rule_order := 0; detail := NULL;
    message := 'Their registration is not finished.';
    status := CASE WHEN EXISTS (SELECT 1 FROM public.incomplete_registrations() ir WHERE ir.user_id = p_user_id)
                   THEN 'fail' ELSE 'pass' END;
    RETURN NEXT;
  ELSE
    rule := 'guardian_verified'; rule_order := 0; detail := NULL;
    message := 'No guardian link of theirs is verified.';
    status := CASE WHEN public.child_lacks_verified_guardian(p_member_id) THEN 'fail' ELSE 'pass' END;
    RETURN NEXT;
  END IF;

  -- Their booking for the session: a live one before a cancelled one, the newest first.
  SELECT b.* INTO v_booking
  FROM public.bookings b
  WHERE b.schedule_id = p_schedule_id
    AND b.booking_date = p_booking_date
    AND (CASE WHEN p_user_id IS NOT NULL
              THEN b.user_id = p_user_id OR (v_member IS NOT NULL AND b.member_id = v_member)
              ELSE b.member_id = p_member_id END)
  ORDER BY (b.status <> 'cancelled') DESC, b.created_at DESC NULLS LAST
  LIMIT 1;
  v_found := FOUND;

  rule := 'has_booking'; rule_order := 1; detail := NULL;
  message := 'They have no booking for this session.';
  status := CASE WHEN v_found THEN 'pass' ELSE 'fail' END;
  RETURN NEXT;

  rule := 'booking_confirmed'; rule_order := 2; detail := v_booking.status;
  message := 'Only a confirmed booking can be checked in.';
  status := CASE WHEN NOT v_found THEN 'skip' WHEN v_booking.status = 'confirmed' THEN 'pass' ELSE 'fail' END;
  RETURN NEXT;

  -- The window matters only for a booking that can still be checked in.
  RETURN QUERY
  SELECT c.rule, c.rule_order,
         CASE WHEN v_found AND v_booking.status = 'confirmed' THEN c.status ELSE 'skip' END,
         c.message, NULL::text
  FROM public.member_check_in_rule_checks(p_schedule_id, p_booking_date,
                                          CASE WHEN v_found THEN v_booking.class_time_snapshot END, now()) c;
END;
$$;


ALTER FUNCTION "public"."admin_why_cant_check_in"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_why_no_notifications"("p_user_id" "uuid", "p_member_id" "uuid") RETURNS TABLE("rule" "text", "rule_order" integer, "status" "text", "message" "text", "detail" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_recipients uuid[];
  v_category   text;
  v_order      integer := 10;
BEGIN
  IF NOT public.can_write_admin_table((SELECT auth.uid()), 'members') THEN
    RAISE EXCEPTION 'Only staff who may open Members can run a Why check.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (p_user_id IS NULL) = (p_member_id IS NULL) THEN
    RAISE EXCEPTION 'Give an account or a child member, not both.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_user_id IS NOT NULL THEN
    v_recipients := ARRAY[p_user_id];
    rule := 'registration_finished'; rule_order := 0; detail := NULL;
    message := 'Their registration is not finished.';
    status := CASE WHEN EXISTS (SELECT 1 FROM public.incomplete_registrations() ir WHERE ir.user_id = p_user_id)
                   THEN 'fail' ELSE 'pass' END;
    RETURN NEXT;
  ELSE
    SELECT COALESCE(array_agg(g.guardian_account_id), '{}') INTO v_recipients
    FROM public.guardian_relationships g
    WHERE g.member_id = p_member_id AND g.verification_status = 'verified';
    rule := 'guardian_verified'; rule_order := 0; detail := NULL;
    message := 'No guardian link of theirs is verified.';
    status := CASE WHEN public.child_lacks_verified_guardian(p_member_id) THEN 'fail' ELSE 'pass' END;
    RETURN NEXT;
  END IF;

  FOR v_category IN
    SELECT DISTINCT a.category FROM public.automation_settings a WHERE a.category IS NOT NULL ORDER BY a.category
  LOOP
    v_order := v_order + 1;
    rule := 'pref:' || v_category; rule_order := v_order;
    message := 'Switched off in their Notification Settings.';
    IF cardinality(v_recipients) = 0 THEN
      status := 'skip'; detail := NULL;
    ELSIF p_user_id IS NOT NULL THEN
      status := CASE WHEN public.notification_pref_on(p_user_id, v_category) THEN 'pass' ELSE 'fail' END;
      detail := CASE WHEN status = 'fail'
                      AND (SELECT u.notification_prefs ->> v_category FROM public.users u WHERE u.id = p_user_id) IS NULL
                     THEN 'default' END;
    ELSE
      SELECT string_agg(COALESCE(NULLIF(u.full_name, ''), 'A guardian'), ', ' ORDER BY u.full_name)
        INTO detail
      FROM unnest(v_recipients) r(id)
      JOIN public.users u ON u.id = r.id
      WHERE NOT public.notification_pref_on(r.id, v_category);
      status := CASE WHEN detail IS NULL THEN 'pass' ELSE 'fail' END;
    END IF;
    RETURN NEXT;
  END LOOP;

  RETURN QUERY
  SELECT 'template:' || a.key, 100 + (row_number() OVER (ORDER BY a.key))::integer,
         CASE WHEN a.enabled THEN 'pass' ELSE 'fail' END,
         a.title, a.category
  FROM public.automation_settings a;

  rule := 'push_device'; rule_order := 1000; detail := NULL;
  message := 'Push is not switched on on any of their devices.';
  status := CASE WHEN cardinality(v_recipients) = 0 THEN 'skip'
                 WHEN EXISTS (SELECT 1 FROM public.push_subscriptions p WHERE p.user_id = ANY (v_recipients)) THEN 'pass'
                 ELSE 'fail' END;
  RETURN NEXT;
END;
$$;


ALTER FUNCTION "public"."admin_why_no_notifications"("p_user_id" "uuid", "p_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."announce_new_member"("p_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
  v_user public.users%ROWTYPE;
  v jsonb;
BEGIN
  SELECT * INTO v_user FROM public.users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.notification_dispatch_log (kind, ref)
  VALUES ('member_announced', p_user_id::text)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN;  -- already announced
  END IF;

  -- The same three messages the users-INSERT triggers send for a staff-created account.
  PERFORM public.fn_notify_all_admins(
    'New Member',
    COALESCE(v_user.full_name, split_part(v_user.email, '@', 1), 'Someone') || ' has signed up and joined the academy'
  );

  BEGIN
    v := public.render_automation('welcome_member', jsonb_build_object('member_name', COALESCE(v_user.full_name, 'there')));
    IF (v->>'enabled')::boolean THEN
      INSERT INTO public.notifications (user_id, title, message) VALUES (p_user_id, v->>'title', v->>'message');
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  IF v_user.email IS NOT NULL AND v_user.email NOT ILIKE '%@legacy.credence.local' THEN
    BEGIN
      PERFORM net.http_post(
        url := 'https://PROJECT_REF.supabase.co/functions/v1/send-welcome-email',
        body := jsonb_build_object('user_id', p_user_id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        timeout_milliseconds := 5000
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'welcome email not queued for user %: %', p_user_id, SQLERRM;
    END;
  END IF;
END;
$$;


ALTER FUNCTION "public"."announce_new_member"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."apply_member_details"("p_member_id" "uuid", "p_details" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE d jsonb := COALESCE(p_details, '{}'::jsonb);
BEGIN
  UPDATE public.members m SET
    weight_kg        = CASE WHEN d ? 'weight_kg' THEN public.profile_number(d ->> 'weight_kg', 5, 300) ELSE m.weight_kg END,
    height_cm        = CASE WHEN d ? 'height_cm' THEN public.profile_number(d ->> 'height_cm', 50, 250) ELSE m.height_cm END,
    institution      = CASE WHEN d ? 'institution' THEN public.profile_text(d ->> 'institution', 120) ELSE m.institution END,
    residence_area   = CASE WHEN d ? 'residence_area' THEN public.profile_text(d ->> 'residence_area', 120) ELSE m.residence_area END,
    previous_academy = CASE WHEN d ? 'previous_academy' THEN public.profile_text(d ->> 'previous_academy', 120) ELSE m.previous_academy END,
    referral_source  = CASE WHEN d ? 'referral_source' THEN public.profile_text(d ->> 'referral_source', 200) ELSE m.referral_source END,
    program_interest = CASE WHEN d ? 'program_interest' THEN public.profile_program(d ->> 'program_interest') ELSE m.program_interest END,
    medical_notes    = CASE WHEN d ? 'medical_notes' THEN public.profile_text(d ->> 'medical_notes', 1000) ELSE m.medical_notes END,
    support_notes    = CASE WHEN d ? 'support_notes' THEN public.profile_text(d ->> 'support_notes', 1000) ELSE m.support_notes END,
    emergency_contact_name  = CASE WHEN d ? 'emergency_contact_name' THEN public.profile_text(d ->> 'emergency_contact_name', 100) ELSE m.emergency_contact_name END,
    emergency_contact_phone = CASE WHEN d ? 'emergency_contact_phone' THEN public.profile_text(d ->> 'emergency_contact_phone', 30) ELSE m.emergency_contact_phone END,
    declared_belt    = CASE WHEN d ? 'declared_belt' AND lower(d ->> 'declared_belt') IN
                         ('white','grey','yellow','orange','green','blue','purple','brown','black')
                         THEN lower(d ->> 'declared_belt') ELSE m.declared_belt END,
    first_time_bjj   = CASE WHEN jsonb_typeof(d -> 'first_time_bjj') = 'boolean'
                         THEN (d ->> 'first_time_bjj')::boolean ELSE m.first_time_bjj END,
    updated_at       = now()
  WHERE m.id = p_member_id;
END;
$$;


ALTER FUNCTION "public"."apply_member_details"("p_member_id" "uuid", "p_details" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."approve_package_request"("p_request_id" "uuid", "p_plan_id" "uuid" DEFAULT NULL::"uuid", "p_amount" numeric DEFAULT NULL::numeric, "p_start_date" "date" DEFAULT NULL::"date", "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_req public.package_requests%ROWTYPE;
  v_invoice uuid;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;
  SELECT * INTO v_req FROM public.package_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been handled.';
  END IF;
  IF COALESCE(p_plan_id, v_req.membership_plan_id) IS NULL THEN
    RAISE EXCEPTION 'Choose the package to invoice.';
  END IF;
  v_invoice := public.create_payment_invoice(
    v_req.user_id, v_req.beneficiary_member_id, COALESCE(p_plan_id, v_req.membership_plan_id),
    p_amount, p_start_date, p_notes);
  UPDATE public.package_requests
     SET status = 'approved', invoice_id = v_invoice, decided_by = auth.uid(), decided_at = now()
   WHERE id = v_req.id;
  RETURN v_invoice;
END;
$$;


ALTER FUNCTION "public"."approve_package_request"("p_request_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."are_friends"("p_a" "uuid", "p_b" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.friendships f
     WHERE f.status = 'accepted'
       AND ((f.requester_id = p_a AND f.addressee_id = p_b) OR (f.requester_id = p_b AND f.addressee_id = p_a))
  );
$$;


ALTER FUNCTION "public"."are_friends"("p_a" "uuid", "p_b" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."assign_white_belt_on_first_attendance"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.status = 'attended' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'attended') THEN
    UPDATE public.users
    SET
      belt_rank = 'white',
      updated_at = now()
    WHERE id = NEW.user_id
      AND first_time_bjj = true
      AND belt_rank IS NULL;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."assign_white_belt_on_first_attendance"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."belt_color_key"("p_belt" "text") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_order text[] := ARRAY['white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black'];
  b text := lower(btrim(coalesce(p_belt, '')));
  k text;
BEGIN
  IF b IN ('', 'no_belt', 'none') THEN
    RETURN NULL;
  END IF;
  FOREACH k IN ARRAY v_order LOOP
    IF b = k OR b LIKE k || ' %' THEN RETURN k; END IF;
  END LOOP;
  FOREACH k IN ARRAY v_order LOOP
    IF position(k IN b) > 0 THEN RETURN k; END IF;
  END LOOP;
  RETURN 'white';
END;
$$;


ALTER FUNCTION "public"."belt_color_key"("p_belt" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."belt_display_label"("p_belt" "text", "p_stripes" integer) RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  k text := public.belt_color_key(p_belt);
  s integer := coalesce(p_stripes, 0);
BEGIN
  IF k IS NULL THEN
    RETURN 'No Belt Yet';
  END IF;
  RETURN initcap(k) || ' Belt'
    || CASE WHEN s > 0 THEN ' · ' || s || CASE WHEN s = 1 THEN ' Stripe' ELSE ' Stripes' END ELSE '' END;
END;
$$;


ALTER FUNCTION "public"."belt_display_label"("p_belt" "text", "p_stripes" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."belt_rank_position"("p_belt" "text") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT coalesce(array_position(
    ARRAY['white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black'],
    public.belt_color_key(p_belt)), 0);
$$;


ALTER FUNCTION "public"."belt_rank_position"("p_belt" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."booking_age_misfits_class"("p_dob" "date", "p_class_id" "uuid", "p_date" "date") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE((
    SELECT (date_part('year', age(p_date, p_dob)) < 16) IS DISTINCT FROM (lower(btrim(c.category)) = 'kids')
      FROM public.classes c
     WHERE c.id = p_class_id
       AND lower(btrim(c.category)) IN ('kids', 'adults', 'open')
       AND p_dob IS NOT NULL
  ), false);
$$;


ALTER FUNCTION "public"."booking_age_misfits_class"("p_dob" "date", "p_class_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."booking_daily_pass_used"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_start     date;
  v_um_member uuid;
  v_um_user   uuid;
  v_used      integer;
BEGIN
  IF public.is_open_session(p_schedule_id) THEN
    RETURN false;
  END IF;

  SELECT um.start_date, um.member_id, um.user_id
    INTO v_start, v_um_member, v_um_user
  FROM public.user_memberships um
  JOIN public.membership_plans mp ON mp.id = um.plan_id
  WHERE mp.plan_type = 'daily_pass'
    AND um.status = 'active'
    AND ( (p_member_id IS NOT NULL AND um.member_id = p_member_id)
          OR (p_user_id IS NOT NULL AND um.user_id = p_user_id) )
  ORDER BY um.created_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT count(*) INTO v_used
  FROM public.bookings b
  WHERE b.status <> 'cancelled'
    AND NOT public.is_open_session(b.schedule_id)
    AND ( (v_um_member IS NOT NULL AND b.member_id = v_um_member)
          OR (v_um_member IS NULL AND v_um_user IS NOT NULL AND b.user_id = v_um_user) )
    AND (v_start IS NULL OR b.booking_date >= v_start);

  RETURN v_used >= 1;
END;
$$;


ALTER FUNCTION "public"."booking_daily_pass_used"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."booking_package_excludes_class"("p_user_id" "uuid", "p_member_id" "uuid", "p_class_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT public.booking_package_excludes_class(
    p_user_id, p_member_id, p_class_id, (now() AT TIME ZONE 'Asia/Jakarta')::date
  );
$$;


ALTER FUNCTION "public"."booking_package_excludes_class"("p_user_id" "uuid", "p_member_id" "uuid", "p_class_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."booking_package_excludes_class"("p_user_id" "uuid", "p_member_id" "uuid", "p_class_id" "uuid", "p_booking_date" "date") RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_today  date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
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
         count(*) FILTER (
           WHERE jsonb_array_length(COALESCE(mp.class_access, '[]'::jsonb)) = 0
              OR COALESCE(mp.class_access, '[]'::jsonb) ? p_class_id::text
         )
    INTO v_usable, v_covers
  FROM public.user_memberships um
  JOIN public.membership_plans mp ON mp.id = um.plan_id
  WHERE ( (p_user_id   IS NOT NULL AND um.user_id   = p_user_id)
       OR (p_member_id IS NOT NULL AND um.member_id = p_member_id) )
    AND um.status = 'active'
    AND (um.start_date IS NULL OR um.start_date <= COALESCE(p_booking_date, v_today))
    AND CASE
          WHEN mp.plan_type IN ('daily_pass', 'trial')
            THEN COALESCE(um.bookings_remaining, 0) > 0
                 AND (um.end_date IS NULL OR um.end_date >= v_today)
          ELSE um.end_date IS NOT NULL AND um.end_date >= v_today
        END;

  RETURN v_usable > 0 AND v_covers = 0;
END;
$$;


ALTER FUNCTION "public"."booking_package_excludes_class"("p_user_id" "uuid", "p_member_id" "uuid", "p_class_id" "uuid", "p_booking_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."booking_session_window"("p_schedule_id" "uuid", "p_booking_date" "date", "p_time_snapshot" "text") RETURNS TABLE("starts_at" timestamp with time zone, "ends_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
DECLARE
  v_start time;
  v_end   time;
BEGIN
  IF p_schedule_id IS NOT NULL THEN
    SELECT o.start_time, o.end_time
      INTO v_start, v_end
    FROM public.schedule_overrides o
    WHERE o.schedule_id = p_schedule_id
      AND o.override_date = p_booking_date
      AND o.start_time IS NOT NULL
      AND o.override_type IS DISTINCT FROM 'cancelled'
      AND NOT COALESCE(o.is_cancelled, false)
    ORDER BY o.created_at DESC NULLS LAST
    LIMIT 1;

    IF v_start IS NULL THEN
      SELECT cs.start_time, cs.end_time
        INTO v_start, v_end
      FROM public.class_schedule cs
      WHERE cs.id = p_schedule_id;
    END IF;
  END IF;

  IF v_start IS NULL AND p_time_snapshot ~ '^\d{2}:\d{2} - \d{2}:\d{2}$' THEN
    v_start := split_part(p_time_snapshot, ' - ', 1)::time;
    v_end   := split_part(p_time_snapshot, ' - ', 2)::time;
  END IF;

  IF v_start IS NULL THEN
    RETURN;  -- unknown time: the caller decides
  END IF;

  starts_at := (p_booking_date + v_start) AT TIME ZONE 'Asia/Jakarta';
  ends_at   := (p_booking_date + COALESCE(v_end, v_start)) AT TIME ZONE 'Asia/Jakarta';
  IF ends_at < starts_at THEN
    ends_at := ends_at + interval '1 day';
  END IF;
  RETURN NEXT;
END;
$_$;


ALTER FUNCTION "public"."booking_session_window"("p_schedule_id" "uuid", "p_booking_date" "date", "p_time_snapshot" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."booking_session_window"("p_schedule_id" "uuid", "p_booking_date" "date", "p_time_snapshot" "text") IS 'Start and end of a booked session in Asia/Jakarta: that date''s override, else the weekly slot, else (slot deleted) the booking''s time snapshot.';



CREATE OR REPLACE FUNCTION "public"."booking_trial_used_up"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_limit     integer;
  v_start     date;
  v_end       date;
  v_um_member uuid;
  v_um_user   uuid;
  v_used      integer;
BEGIN
  IF public.is_open_session(p_schedule_id) THEN
    RETURN false;
  END IF;

  SELECT mp.booking_limit, um.start_date, um.end_date, um.member_id, um.user_id
    INTO v_limit, v_start, v_end, v_um_member, v_um_user
  FROM public.user_memberships um
  JOIN public.membership_plans mp ON mp.id = um.plan_id
  WHERE mp.plan_type = 'trial'
    AND um.status = 'active'
    AND ( (p_member_id IS NOT NULL AND um.member_id = p_member_id)
          OR (p_user_id IS NOT NULL AND um.user_id = p_user_id) )
    AND (um.start_date IS NULL OR um.start_date <= p_booking_date)
    AND (um.end_date   IS NULL OR um.end_date   >= p_booking_date)
  ORDER BY um.created_at DESC
  LIMIT 1;

  IF v_limit IS NULL THEN
    RETURN false;
  END IF;

  SELECT count(*) INTO v_used
  FROM public.bookings b
  WHERE b.status <> 'cancelled'
    AND NOT public.is_open_session(b.schedule_id)
    AND ( (v_um_member IS NOT NULL AND b.member_id = v_um_member)
          OR (v_um_member IS NULL AND v_um_user IS NOT NULL AND b.user_id = v_um_user) )
    AND (v_start IS NULL OR b.booking_date >= v_start)
    AND (v_end   IS NULL OR b.booking_date <= v_end);

  RETURN v_used >= v_limit;
END;
$$;


ALTER FUNCTION "public"."booking_trial_used_up"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."booking_write_is_privileged"() RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT pg_trigger_depth() > 1                              -- written by another trigger (the past-data freeze)
      OR auth.uid() IS NULL                                  -- service role, cron, SQL editor; anon never gets here (RLS)
      OR public.can_write_admin_table(auth.uid(), 'bookings') -- admin, or a moderator holding the Bookings grant
      OR current_setting('credence.booking_cancel_source', true) = 'guardian_rejected'; -- admin_decide_guardian_link
$$;


ALTER FUNCTION "public"."booking_write_is_privileged"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."booking_write_is_privileged"() IS 'True when a bookings write is exempt from the member rules: another trigger, a session with no user, or staff with write access to bookings. Called only from the bookings triggers.';



CREATE OR REPLACE FUNCTION "public"."can_book_class_category"("_class_id" "uuid", "_user_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  class_category text;
BEGIN
  SELECT category INTO class_category FROM public.classes WHERE id = _class_id;
  IF class_category IS NULL THEN RETURN true; END IF;
  RETURN EXISTS (
    SELECT 1 FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
    WHERE um.user_id = _user_id
      AND um.status = 'active'
      AND (
        mp.target_audience IS NULL
        OR (mp.target_audience IN ('adult','adults') AND class_category IN ('adults','adult'))
        OR (mp.target_audience IN ('kids','children') AND class_category IN ('kids','children'))
      )
  );
END;
$$;


ALTER FUNCTION "public"."can_book_class_category"("_class_id" "uuid", "_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_manage_member"("p_member_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.id = p_member_id AND m.account_id = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.guardian_relationships g
    WHERE g.member_id = p_member_id
      AND g.guardian_account_id = auth.uid()
      AND g.verification_status = 'verified'
  );
$$;


ALTER FUNCTION "public"."can_manage_member"("p_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_view_session_photos"("p_schedule_id" "uuid", "p_date" "date", "p_uploaded_by" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT auth.uid() IS NOT NULL AND (
       public.is_admin_account(auth.uid())
    OR public.moderator_can_write(auth.uid(), 'session_photos')
    OR (public.is_active_coach(auth.uid()) AND (
          p_uploaded_by = auth.uid()
          OR (p_schedule_id IS NOT NULL
              AND public.coach_teaches_session(public.current_coach_id(), p_schedule_id, p_date)))));
$$;


ALTER FUNCTION "public"."can_view_session_photos"("p_schedule_id" "uuid", "p_date" "date", "p_uploaded_by" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_write_admin_table"("p_user_id" "uuid", "p_table" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT public.is_admin_account(p_user_id)
      OR public.moderator_can_write(p_user_id, p_table);
$$;


ALTER FUNCTION "public"."can_write_admin_table"("p_user_id" "uuid", "p_table" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."can_write_admin_table"("p_user_id" "uuid", "p_table" "text") IS 'Admin-or-permitted-moderator check for INSERT/UPDATE policies. DELETE policies must keep using is_admin_account() alone.';



CREATE OR REPLACE FUNCTION "public"."cancel_payment_invoice"("p_invoice_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_inv     public.payment_invoices%ROWTYPE;
  v_reason  text := trim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;
  IF length(v_reason) < 5 THEN
    RAISE EXCEPTION 'A reason of at least 5 characters is required.';
  END IF;

  SELECT * INTO v_inv FROM public.payment_invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;
  IF v_inv.status NOT IN ('unpaid', 'denied') THEN
    RAISE EXCEPTION 'Only an unpaid or denied invoice can be cancelled.';
  END IF;

  UPDATE public.payment_invoices
     SET status = 'cancelled', cancel_reason = v_reason, cancelled_by = v_actor, cancelled_at = now()
   WHERE id = v_inv.id;

  PERFORM public.invoice_notify_member(
    v_inv.user_id, 'invoice_cancelled',
    jsonb_build_object(
      'invoice_number', v_inv.invoice_number,
      'plan', COALESCE(v_inv.plan_name_snapshot, 'membership'),
      'for_member', public.invoice_for_member_suffix(v_inv.beneficiary_member_id),
      'reason', v_reason
    ),
    '/user/membership/invoices/' || v_inv.id
  );

  INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, new_data)
  VALUES (v_actor, 'invoice_cancelled', 'payment_invoices', v_inv.id,
          jsonb_build_object('invoice_number', v_inv.invoice_number, 'member_id', v_inv.user_id, 'reason', v_reason));
END;
$$;


ALTER FUNCTION "public"."cancel_payment_invoice"("p_invoice_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cancel_session_bookings"("p_schedule_id" "uuid", "p_dates" "date"[], "p_class_name" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor     uuid := auth.uid();
  v_ids       uuid[];
  v_cancelled uuid[];
  v_count     integer;
  v_start     time;
BEGIN
  SELECT array_agg(id) INTO v_ids
  FROM public.session_cancellable_booking_ids(p_schedule_id, p_dates) AS id;
  IF v_ids IS NULL THEN
    RETURN 0;
  END IF;

  -- The generic notify_booking_cancelled / fn_admin_notify_booking_cancelled step
  -- aside for exactly this statement; cleared on the way out, error or not.
  -- guard_booking_user_update lets the UPDATE through (it runs from a trigger).
  PERFORM set_config('credence.booking_cancel_source', 'session_cancelled', true);
  BEGIN
    WITH cancelled AS (
      UPDATE public.bookings b
         SET status        = 'cancelled',
             cancelled_at  = now(),
             cancelled_by  = v_actor,
             cancel_reason = 'Class cancelled for this date'
       WHERE b.id = ANY (v_ids)
         AND b.status = 'confirmed'
      RETURNING b.id, b.user_id, b.booked_by
    ), events AS (
      INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
      SELECT c.id, a.actor_id, 'cancelled', 'confirmed', 'cancelled',
             'Cancelled automatically: the class was cancelled for this date'
      FROM cancelled c
      CROSS JOIN LATERAL (SELECT COALESCE(v_actor, c.booked_by, c.user_id) AS actor_id) a
      WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = a.actor_id)
      RETURNING 1
    )
    SELECT array_agg(c.id) INTO v_cancelled FROM cancelled c;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('credence.booking_cancel_source', '', true);
    RAISE;
  END;
  PERFORM set_config('credence.booking_cancel_source', '', true);

  IF v_cancelled IS NULL THEN
    RETURN 0;
  END IF;
  v_count := cardinality(v_cancelled);

  -- The member (a child's booking reaches its account and verified guardians).
  BEGIN
    INSERT INTO public.notifications (user_id, title, message, automation_key, category)
    SELECT DISTINCT rcp.account_id, m.v->>'title', m.v->>'message',
           'booking_session_cancelled', 'schedule_changes'
    FROM public.bookings b
    CROSS JOIN LATERAL (
      SELECT public.render_automation('booking_session_cancelled', jsonb_build_object(
               'class', COALESCE(b.class_name_snapshot, p_class_name, 'class'),
               'date',  to_char(b.booking_date, 'Mon DD, YYYY'))) AS v
    ) m
    CROSS JOIN LATERAL (
      SELECT b.user_id AS account_id WHERE b.user_id IS NOT NULL
      UNION
      SELECT r.account_id FROM public.member_recipient_accounts(b.member_id) r WHERE b.user_id IS NULL
    ) rcp
    WHERE b.id = ANY (v_cancelled)
      AND COALESCE((m.v->>'enabled')::boolean, false)
      AND rcp.account_id IS NOT NULL;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Session cancel: member notification failed: %', SQLERRM;
  END;

  -- Admins: one summary.
  BEGIN
    SELECT cs.start_time INTO v_start FROM public.class_schedule cs WHERE cs.id = p_schedule_id;
    PERFORM public.fn_notify_all_admins(
      'Session Cancelled',
      format('%s · %s was cancelled · %s upcoming booking%s cancelled.',
             COALESCE(p_class_name, 'A class'),
             concat_ws(' ',
               (SELECT string_agg(to_char(d, 'Mon DD, YYYY'), ', ' ORDER BY d) FROM unnest(p_dates) d),
               to_char(v_start, 'HH24:MI')),
             v_count,
             CASE WHEN v_count = 1 THEN '' ELSE 's' END));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Session cancel: admin notification failed: %', SQLERRM;
  END;

  RETURN v_count;
END;
$$;


ALTER FUNCTION "public"."cancel_session_bookings"("p_schedule_id" "uuid", "p_dates" "date"[], "p_class_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cancel_shop_order"("p_order_id" "uuid", "p_note" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_order  public.shop_orders%ROWTYPE;
  v_staff  boolean;
  v_note   text := NULLIF(btrim(COALESCE(p_note, '')), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  v_staff := public.can_write_admin_table(v_actor, 'shop_orders');

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT (v_staff OR v_order.user_id IS NOT DISTINCT FROM v_actor) THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF v_staff THEN
    IF v_order.status NOT IN ('awaiting_payment', 'waiting_verification', 'reserved', 'ready_for_pickup') THEN
      RAISE EXCEPTION 'Only an open order can be cancelled.';
    END IF;
    IF length(COALESCE(v_note, '')) < 5 THEN
      RAISE EXCEPTION 'A reason of at least 5 characters is required.';
    END IF;
  ELSIF NOT ((v_order.checkout_method = 'transfer' AND v_order.status IN ('awaiting_payment', 'waiting_verification'))
          OR (v_order.checkout_method = 'desk' AND v_order.status IN ('reserved', 'ready_for_pickup'))) THEN
    RAISE EXCEPTION 'This order can no longer be cancelled. Contact the academy.';
  END IF;

  UPDATE public.shop_orders
     SET status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = v_actor,
         cancel_note = v_note,
         expires_on = NULL
   WHERE id = v_order.id;

  PERFORM public.shop_release_stock(v_order.id);

  INSERT INTO public.shop_order_events (order_id, event, note, actor_id)
  VALUES (v_order.id, 'cancelled', v_note, v_actor);
END;
$$;


ALTER FUNCTION "public"."cancel_shop_order"("p_order_id" "uuid", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_and_increment_rate_limit"("p_key" "text", "p_max_requests" integer, "p_window_seconds" integer) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_now TIMESTAMPTZ;
  v_window_start TIMESTAMPTZ;
  v_request_count INTEGER;
BEGIN
  v_now := CURRENT_TIMESTAMP;
  -- Calculate the start of the current window (deterministic bucket)
  v_window_start := to_timestamp((floor((EXTRACT(EPOCH FROM v_now) / p_window_seconds)::BIGINT) * p_window_seconds));

  -- Atomic upsert: increment the counter for this (key, window_start) pair
  INSERT INTO rate_limit_log (key, window_start, request_count)
  VALUES (p_key, v_window_start, 1)
  ON CONFLICT (key, window_start) DO UPDATE
  SET request_count = rate_limit_log.request_count + 1
  RETURNING request_count INTO v_request_count;

  -- Clean up old windows for this key (older than 2 window durations) to prevent unbounded growth
  DELETE FROM rate_limit_log
  WHERE key = p_key
    AND window_start < v_window_start - make_interval(secs => p_window_seconds * 2);

  RETURN v_request_count <= p_max_requests;
END;
$$;


ALTER FUNCTION "public"."check_and_increment_rate_limit"("p_key" "text", "p_max_requests" integer, "p_window_seconds" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."check_booking_category"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."check_booking_category"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."child_lacks_verified_guardian"("p_member_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
           SELECT 1 FROM public.members m
            WHERE m.id = p_member_id AND m.account_id IS NULL
         )
     AND NOT EXISTS (
           SELECT 1 FROM public.guardian_relationships g
            WHERE g.member_id = p_member_id AND g.verification_status = 'verified'
         );
$$;


ALTER FUNCTION "public"."child_lacks_verified_guardian"("p_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."class_capacity_limits_enabled"() RETURNS boolean
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT COALESCE(
    (SELECT lower(trim(s.setting_value)) <> 'false'
       FROM public.site_settings s
      WHERE s.setting_key = 'class_capacity_limits'),
    true);
$$;


ALTER FUNCTION "public"."class_capacity_limits_enabled"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."coach_check_in"("p_schedule_id" "uuid", "p_session_date" "date", "p_photo_path" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  c_open_before   constant interval := interval '30 minutes';
  c_on_time_grace constant interval := interval '10 minutes';
  v_uid      uuid := auth.uid();
  v_coach_id uuid;
  v_win      record;
  v_now      timestamptz := now();
  v_status   text;
  v_id       uuid;
BEGIN
  v_coach_id := public.current_coach_id();
  IF v_coach_id IS NULL THEN
    RAISE EXCEPTION 'Only an active coach can check in.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_win FROM public.coach_session_window(v_coach_id, p_schedule_id, p_session_date, true);

  IF v_now < v_win.start_at - c_open_before THEN
    RAISE EXCEPTION 'Check-in opens 30 minutes before the session starts.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_now > v_win.end_at THEN
    RAISE EXCEPTION 'Check-in closed when the session ended.' USING ERRCODE = 'check_violation';
  END IF;

  IF NULLIF(p_photo_path, '') IS NOT NULL AND split_part(p_photo_path, '/', 1) <> v_uid::text THEN
    RAISE EXCEPTION 'That photo does not belong to you.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  v_status := CASE WHEN v_now <= v_win.start_at + c_on_time_grace THEN 'on_time' ELSE 'late' END;

  INSERT INTO public.coach_session_attendance (
    coach_id, user_id, schedule_id, session_date,
    scheduled_start_at, scheduled_end_at, checked_in_at, check_in_status, photo_path,
    class_id, class_name_snapshot
  ) VALUES (
    v_coach_id, v_uid, p_schedule_id, p_session_date,
    v_win.start_at, v_win.end_at, v_now, v_status, NULLIF(p_photo_path, ''),
    v_win.class_id, v_win.class_name
  )
  ON CONFLICT (coach_id, schedule_id, session_date) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'You already checked in for this session.' USING ERRCODE = 'unique_violation';
  END IF;

  RETURN jsonb_build_object('id', v_id, 'check_in_status', v_status, 'checked_in_at', v_now);
END;
$$;


ALTER FUNCTION "public"."coach_check_in"("p_schedule_id" "uuid", "p_session_date" "date", "p_photo_path" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."coach_check_out"("p_attendance_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  -- Check-out stays open for an hour after the session ends; without it the
  -- session simply has no taught duration.
  c_close_after constant interval := interval '60 minutes';
  v_coach_id uuid;
  v_row      record;
  v_now      timestamptz := now();
BEGIN
  v_coach_id := public.current_coach_id();
  IF v_coach_id IS NULL THEN
    RAISE EXCEPTION 'Only an active coach can check out.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_row FROM public.coach_session_attendance WHERE id = p_attendance_id;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'That check-in does not exist.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_row.coach_id <> v_coach_id THEN
    RAISE EXCEPTION 'That check-in belongs to another coach.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF v_row.checked_out_at IS NOT NULL THEN
    RAISE EXCEPTION 'You already checked out of this session.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_now > v_row.scheduled_end_at + c_close_after THEN
    RAISE EXCEPTION 'Check-out closed one hour after the session ended.' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.coach_session_attendance
     SET checked_out_at = v_now
   WHERE id = p_attendance_id;

  RETURN jsonb_build_object('id', p_attendance_id, 'checked_out_at', v_now);
END;
$$;


ALTER FUNCTION "public"."coach_check_out"("p_attendance_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."coach_deletion_blockers"("p_coach_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_user_id uuid;
BEGIN
  -- DELETE is never granted to a moderator.
  IF NOT public.is_admin_account((SELECT auth.uid())) THEN
    RAISE EXCEPTION 'Only an admin can delete a coach' USING ERRCODE = '42501';
  END IF;

  SELECT c.user_id INTO v_user_id FROM public.coaches c WHERE c.id = p_coach_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Coach not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN public.coach_history_counts(p_coach_id, v_user_id)
      || jsonb_build_object('has_login', v_user_id IS NOT NULL);
END;
$$;


ALTER FUNCTION "public"."coach_deletion_blockers"("p_coach_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."coach_history_counts"("p_coach_id" "uuid", "p_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v jsonb;
BEGIN
  SELECT jsonb_build_object(
    -- Teaching record of the coach profile.
    'check_ins', (SELECT count(*) FROM public.coach_session_attendance a
                   WHERE a.coach_id = p_coach_id),
    'schedule_slots', (SELECT count(*) FROM public.class_schedule s
                        WHERE s.coach_id = p_coach_id
                           OR p_coach_id = ANY (COALESCE(s.extra_coach_ids, '{}'::uuid[]))),
    'schedule_overrides', (SELECT count(*) FROM public.schedule_overrides o
                            WHERE o.coach_id = p_coach_id
                               OR p_coach_id = ANY (COALESCE(o.extra_coach_ids, '{}'::uuid[]))),
    'taught_bookings', (SELECT count(*) FROM public.bookings b WHERE b.coach_id = p_coach_id),
    -- Training record of the login: removing it would cascade these away.
    'bookings', (SELECT count(*) FROM public.bookings b
                  WHERE p_user_id IS NOT NULL AND b.user_id = p_user_id),
    'memberships', (SELECT count(*) FROM public.user_memberships m
                     WHERE p_user_id IS NOT NULL AND m.user_id = p_user_id),
    'payments', (SELECT count(*) FROM public.payment_history p
                  WHERE p_user_id IS NOT NULL
                    AND (p.user_id = p_user_id OR p.payer_account_id = p_user_id)),
    'registrations', (SELECT count(*) FROM public.registrations r
                       WHERE p_user_id IS NOT NULL AND r.user_id = p_user_id),
    'merch_orders', (SELECT count(*) FROM public.shop_orders so
                      WHERE p_user_id IS NOT NULL AND so.user_id = p_user_id),
    'guardianships', (SELECT count(*) FROM public.guardian_relationships g
                       WHERE p_user_id IS NOT NULL AND g.guardian_account_id = p_user_id),
    -- A staff login is never removed through the coach pages.
    'staff', (p_user_id IS NOT NULL AND (
                EXISTS (SELECT 1 FROM public.user_roles ur
                         WHERE ur.user_id = p_user_id AND ur.role IN ('admin', 'moderator'))
                OR EXISTS (SELECT 1 FROM public.admin_users au WHERE au.user_id = p_user_id)
                OR EXISTS (SELECT 1 FROM public.admin_managed_accounts ama WHERE ama.user_id = p_user_id)))
  ) INTO v;

  RETURN v || jsonb_build_object('blocked',
       (v->>'check_ins')::int > 0
    OR (v->>'schedule_slots')::int > 0
    OR (v->>'schedule_overrides')::int > 0
    OR (v->>'taught_bookings')::int > 0
    OR (v->>'bookings')::int > 0
    OR (v->>'memberships')::int > 0
    OR (v->>'payments')::int > 0
    OR (v->>'registrations')::int > 0
    OR (v->>'merch_orders')::int > 0
    OR (v->>'guardianships')::int > 0
    OR (v->>'staff')::boolean);
END;
$$;


ALTER FUNCTION "public"."coach_history_counts"("p_coach_id" "uuid", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."coach_session_participants"("p_schedule_id" "uuid", "p_date" "date") RETURNS TABLE("member_name" "text", "belt_rank" "text", "belt_stripes" integer, "is_child" boolean, "pass_type" "text", "member_id" "uuid", "medical_notes" "text", "support_notes" "text", "media_opt_out" boolean)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
      SELECT mp.plan_type
        FROM public.user_memberships um
        JOIN public.membership_plans mp ON mp.id = um.plan_id
       WHERE um.status = 'active'
         AND ((b.member_id IS NOT NULL AND um.member_id = b.member_id) OR (b.user_id IS NOT NULL AND um.user_id = b.user_id))
         AND mp.plan_type IN ('daily_pass', 'trial')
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
$$;


ALTER FUNCTION "public"."coach_session_participants"("p_schedule_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."coach_session_roster"("p_schedule_id" "uuid", "p_date" "date") RETURNS TABLE("member_name" "text", "belt_rank" "text", "belt_stripes" integer, "is_child" boolean, "pass_type" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
      SELECT mp.plan_type
        FROM public.user_memberships um
        JOIN public.membership_plans mp ON mp.id = um.plan_id
       WHERE um.status = 'active'
         AND ((b.member_id IS NOT NULL AND um.member_id = b.member_id) OR (b.user_id IS NOT NULL AND um.user_id = b.user_id))
         AND mp.plan_type IN ('daily_pass', 'trial')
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
$$;


ALTER FUNCTION "public"."coach_session_roster"("p_schedule_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."coach_session_window"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_self" boolean, OUT "start_at" timestamp with time zone, OUT "end_at" timestamp with time zone, OUT "class_id" "uuid", OUT "class_name" "text") RETURNS "record"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
#variable_conflict use_variable
DECLARE
  v_sched      record;
  v_ov         record;
  v_start_time time;
  v_end_time   time;
  v_coach_main uuid;
  v_extra      uuid[];
BEGIN
  SELECT cs.id, cs.class_id, cs.coach_id, cs.extra_coach_ids, cs.start_time, cs.end_time,
         cs.is_cancelled, cs.day_of_week, cs.specific_date
    INTO v_sched
    FROM public.class_schedule cs
   WHERE cs.id = p_schedule_id;

  IF v_sched.id IS NULL THEN
    RAISE EXCEPTION 'That class session does not exist.' USING ERRCODE = 'no_data_found';
  END IF;
  IF COALESCE(v_sched.is_cancelled, false) THEN
    RAISE EXCEPTION 'That class is cancelled.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_sched.specific_date IS NOT NULL THEN
    IF v_sched.specific_date <> p_session_date THEN
      RAISE EXCEPTION 'That session does not run on this date.' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF EXTRACT(DOW FROM p_session_date)::int <> v_sched.day_of_week THEN
    RAISE EXCEPTION 'That session does not run on this date.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT so.class_id, so.coach_id, so.extra_coach_ids, so.start_time, so.end_time, so.is_cancelled, so.override_type
    INTO v_ov
    FROM public.schedule_overrides so
   WHERE so.schedule_id = p_schedule_id AND so.override_date = p_session_date
   LIMIT 1;

  IF v_ov.override_type IS NOT NULL AND COALESCE(v_ov.is_cancelled, false) THEN
    RAISE EXCEPTION 'That session is cancelled for this date.' USING ERRCODE = 'check_violation';
  END IF;

  v_coach_main := COALESCE(v_ov.coach_id, v_sched.coach_id);
  v_extra      := COALESCE(v_ov.extra_coach_ids, v_sched.extra_coach_ids, ARRAY[]::uuid[]);
  v_start_time := COALESCE(v_ov.start_time, v_sched.start_time);
  v_end_time   := COALESCE(v_ov.end_time, v_sched.end_time);
  class_id     := COALESCE(v_ov.class_id, v_sched.class_id);

  IF p_coach_id IS DISTINCT FROM v_coach_main AND NOT (p_coach_id = ANY (v_extra)) THEN
    IF p_self THEN
      RAISE EXCEPTION 'You are not assigned to teach this session.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RAISE EXCEPTION 'That coach is not assigned to teach this session.' USING ERRCODE = 'check_violation';
  END IF;

  IF v_start_time IS NULL OR v_end_time IS NULL THEN
    RAISE EXCEPTION 'That session has no scheduled time.' USING ERRCODE = 'check_violation';
  END IF;

  start_at := (p_session_date + v_start_time) AT TIME ZONE 'Asia/Jakarta';
  end_at   := (p_session_date + v_end_time)   AT TIME ZONE 'Asia/Jakarta';
  SELECT c.name INTO class_name FROM public.classes c WHERE c.id = class_id;
END;
$$;


ALTER FUNCTION "public"."coach_session_window"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_self" boolean, OUT "start_at" timestamp with time zone, OUT "end_at" timestamp with time zone, OUT "class_id" "uuid", OUT "class_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."coach_teaches_session"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_date" "date") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT p_coach_id IS NOT NULL AND EXISTS (
    SELECT 1
      FROM public.class_schedule cs
      LEFT JOIN public.schedule_overrides so
        ON so.schedule_id = cs.id AND so.override_date = p_date
     WHERE cs.id = p_schedule_id
       AND (p_coach_id = COALESCE(so.coach_id, cs.coach_id)
            OR p_coach_id = ANY (COALESCE(so.extra_coach_ids, cs.extra_coach_ids, ARRAY[]::uuid[]))));
$$;


ALTER FUNCTION "public"."coach_teaches_session"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."complete_child_registration"("p_member_id" "uuid", "p_details" "jsonb", "p_accept_terms" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_staff boolean := public.can_write_admin_table(auth.uid(), 'members');
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF NOT (v_staff OR EXISTS (
       SELECT 1 FROM public.guardian_relationships g
        WHERE g.member_id = p_member_id AND g.guardian_account_id = auth.uid()
          AND g.verification_status <> 'rejected')) THEN
    RAISE EXCEPTION 'Not authorized to edit this member';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = p_member_id AND m.member_type = 'child') THEN
    RAISE EXCEPTION 'Not a child member';
  END IF;
  PERFORM public.apply_member_details(p_member_id, p_details);
  IF p_accept_terms THEN
    PERFORM public.record_membership_agreement(p_member_id, auth.uid(), public.current_terms_version(),
      CASE WHEN v_staff THEN 'admin' ELSE 'guardian_portal' END);
  END IF;
END;
$$;


ALTER FUNCTION "public"."complete_child_registration"("p_member_id" "uuid", "p_details" "jsonb", "p_accept_terms" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."complete_registration"("p_plan_id" "uuid" DEFAULT NULL::"uuid", "p_program" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_request text := 'none';
  v_message text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to finish your registration.';
  END IF;

  -- The package chosen on the form. A refusal (inactive plan, other age group, already asked)
  -- never stops the registration - the member can ask again from Membership.
  IF p_plan_id IS NOT NULL OR public.profile_program(p_program) = 'private' THEN
    BEGIN
      PERFORM public.insert_package_request(v_uid, NULL, p_plan_id, p_program, NULL, 'signup');
      v_request := 'filed';
    EXCEPTION WHEN OTHERS THEN
      v_request := 'refused';
      v_message := SQLERRM;
    END;
  END IF;

  INSERT INTO public.notification_dispatch_log (kind, ref)
  VALUES ('registration_completed', v_uid::text)
  ON CONFLICT DO NOTHING;

  PERFORM public.announce_new_member(v_uid);

  RETURN jsonb_build_object('package_request', v_request, 'message', v_message);
END;
$$;


ALTER FUNCTION "public"."complete_registration"("p_plan_id" "uuid", "p_program" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."count_cancellable_schedule_bookings"("p_schedule_ids" "uuid"[]) RETURNS integer
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'class_schedule') THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT count(*)::integer FROM public.schedule_cancellable_booking_ids(p_schedule_ids));
END;
$$;


ALTER FUNCTION "public"."count_cancellable_schedule_bookings"("p_schedule_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."count_cancellable_session_bookings"("p_schedule_id" "uuid", "p_dates" "date"[]) RETURNS integer
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT (public.can_write_admin_table(auth.uid(), 'schedule_overrides')
          OR public.can_write_admin_table(auth.uid(), 'class_schedule')) THEN
    RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT count(*)::integer FROM public.session_cancellable_booking_ids(p_schedule_id, p_dates));
END;
$$;


ALTER FUNCTION "public"."count_cancellable_session_bookings"("p_schedule_id" "uuid", "p_dates" "date"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_payment_invoice"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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
  IF v_plan.plan_type = 'trial' THEN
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

  INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, new_data)
  VALUES (v_actor, 'invoice_created', 'payment_invoices', v_id,
          jsonb_build_object('invoice_number', v_number, 'member_id', p_user_id, 'plan', v_plan.name, 'amount', v_amount));

  RETURN v_id;
END;
$$;


ALTER FUNCTION "public"."create_payment_invoice"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_self_member_for_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.user_roles r
             WHERE r.user_id = NEW.id AND r.role IN ('admin','moderator'))
     OR EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = NEW.id) THEN
    RETURN NEW; -- staff account: not a training member
  END IF;

  INSERT INTO public.members (
    account_id, legacy_user_id, member_type, full_name, date_of_birth, gender,
    belt_rank, belt_stripes, dan_degree, declared_belt, first_time_bjj, experience_level,
    profile_photo_url, bio, emergency_contact_name, emergency_contact_phone,
    is_active, is_public
  )
  SELECT
    NEW.id, NEW.id,
    CASE WHEN NEW.date_of_birth IS NOT NULL
           AND date_part('year', age(public.jakarta_today(), NEW.date_of_birth)) < 18
         THEN 'child' ELSE 'adult' END,
    COALESCE(NEW.full_name, NEW.email, 'Member'),
    NEW.date_of_birth, NEW.gender,
    NEW.belt_rank, COALESCE(NEW.belt_stripes, 0), NEW.dan_degree, NEW.declared_belt,
    NEW.first_time_bjj, NEW.experience_level,
    NEW.profile_photo_url, NEW.bio, NEW.emergency_contact_name, NEW.emergency_contact_phone,
    COALESCE(NEW.is_active, true),
    CASE WHEN NEW.date_of_birth IS NOT NULL
           AND date_part('year', age(public.jakarta_today(), NEW.date_of_birth)) < 18
         THEN false ELSE true END
  WHERE NOT EXISTS (SELECT 1 FROM public.members m WHERE m.legacy_user_id = NEW.id);
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."create_self_member_for_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."current_coach_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT c.id FROM public.coaches c
   WHERE c.user_id = auth.uid() AND COALESCE(c.is_active, false)
   LIMIT 1;
$$;


ALTER FUNCTION "public"."current_coach_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."current_terms_version"() RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$ SELECT '2026-10-06'::text $$;


ALTER FUNCTION "public"."current_terms_version"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."decline_package_request"("p_request_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_req public.package_requests%ROWTYPE;
  v_reason text := btrim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;
  IF length(v_reason) < 5 THEN
    RAISE EXCEPTION 'A reason of at least 5 characters is required.';
  END IF;
  SELECT * INTO v_req FROM public.package_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been handled.';
  END IF;
  UPDATE public.package_requests
     SET status = 'declined', decline_reason = v_reason, decided_by = auth.uid(), decided_at = now()
   WHERE id = v_req.id;
  PERFORM public.invoice_notify_member(
    v_req.user_id, 'package_request_declined',
    jsonb_build_object(
      'plan', COALESCE((SELECT name FROM public.membership_plans WHERE id = v_req.membership_plan_id),
                       CASE WHEN v_req.program_interest = 'private' THEN 'Private Class' ELSE 'requested' END),
      'for_member', public.invoice_for_member_suffix(v_req.beneficiary_member_id),
      'reason', v_reason),
    '/user/membership', false);
END;
$$;


ALTER FUNCTION "public"."decline_package_request"("p_request_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."deny_invoice_payment"("p_payment_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_pay     public.payment_history%ROWTYPE;
  v_inv     public.payment_invoices%ROWTYPE;
  v_reason  text := trim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_history') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering payments.';
  END IF;
  IF length(v_reason) < 5 THEN
    RAISE EXCEPTION 'A reason of at least 5 characters is required.';
  END IF;

  SELECT * INTO v_pay FROM public.payment_history WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found.';
  END IF;
  SELECT * INTO v_inv FROM public.payment_invoices WHERE id = v_pay.invoice_id FOR UPDATE;
  SELECT * INTO v_pay FROM public.payment_history WHERE id = p_payment_id FOR UPDATE;

  IF v_pay.status <> 'pending' OR v_inv.status <> 'waiting_verification' THEN
    RAISE EXCEPTION 'This submission has already been processed.';
  END IF;

  PERFORM set_config('credence.invoice_rpc', 'on', true);
  UPDATE public.payment_history
     SET status = 'rejected',
         rejection_reason = v_reason,
         processed_by = v_actor,
         processed_at = now()
   WHERE id = v_pay.id;
  PERFORM set_config('credence.invoice_rpc', 'off', true);

  UPDATE public.payment_invoices SET status = 'denied' WHERE id = v_inv.id;

  PERFORM public.invoice_notify_member(
    v_inv.user_id, 'payment_denied',
    jsonb_build_object('for_member', public.invoice_for_member_suffix(v_inv.beneficiary_member_id), 'reason', v_reason),
    '/user/membership/invoices/' || v_inv.id
  );

  INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, new_data)
  VALUES (v_actor, 'payment_denied', 'payment_history', v_pay.id,
          jsonb_build_object('invoice_number', v_inv.invoice_number, 'member_id', v_inv.user_id, 'reason', v_reason));
END;
$$;


ALTER FUNCTION "public"."deny_invoice_payment"("p_payment_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."deny_shop_order_payment"("p_order_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_order   public.shop_orders%ROWTYPE;
  v_reason  text := btrim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'shop_orders') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering merch orders.';
  END IF;
  IF length(v_reason) < 5 THEN
    RAISE EXCEPTION 'A reason of at least 5 characters is required.';
  END IF;

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;
  IF v_order.status <> 'waiting_verification' THEN
    RAISE EXCEPTION 'This payment has already been processed.';
  END IF;

  UPDATE public.shop_orders
     SET status = 'awaiting_payment',
         denied_reason = v_reason,
         denied_at = now(),
         expires_on = public.jakarta_today()
                      + (SELECT s.transfer_expiry_days FROM public.shop_settings s)
   WHERE id = v_order.id;

  INSERT INTO public.shop_order_events (order_id, event, note, actor_id)
  VALUES (v_order.id, 'denied', v_reason, v_actor);
END;
$$;


ALTER FUNCTION "public"."deny_shop_order_payment"("p_order_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."effective_class_capacity"("p_capacity" integer) RETURNS integer
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT CASE WHEN public.class_capacity_limits_enabled() THEN COALESCE(p_capacity, 0) ELSE 0 END;
$$;


ALTER FUNCTION "public"."effective_class_capacity"("p_capacity" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."expire_past_memberships"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_ids uuid[];
  v_id  uuid;
BEGIN
  WITH done AS (
    UPDATE public.user_memberships
       SET status = 'expired', updated_at = now()
     WHERE status = 'active'
       AND end_date IS NOT NULL
       AND end_date < public.jakarta_today()
    RETURNING id
  )
  SELECT array_agg(id) INTO v_ids FROM done;

  IF v_ids IS NULL THEN
    RETURN;
  END IF;

  FOREACH v_id IN ARRAY v_ids LOOP
    BEGIN
      PERFORM public.notify_membership_ended(v_id, 'membership_expired');
    EXCEPTION WHEN OTHERS THEN
      -- A notice must never undo the expiry itself.
      RAISE WARNING 'membership_expired notice for % failed: %', v_id, SQLERRM;
    END;
  END LOOP;
END;
$$;


ALTER FUNCTION "public"."expire_past_memberships"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."expire_shop_orders"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_id     uuid;
  v_count  integer := 0;
BEGIN
  FOR v_id IN
    SELECT o.id FROM public.shop_orders o
     WHERE o.status IN ('awaiting_payment', 'reserved', 'ready_for_pickup')
       AND o.expires_on IS NOT NULL
       AND o.expires_on < public.jakarta_today()
     ORDER BY o.expires_on, o.id
       FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE public.shop_orders SET status = 'expired', expired_at = now() WHERE id = v_id;
    PERFORM public.shop_release_stock(v_id);
    INSERT INTO public.shop_order_events (order_id, event) VALUES (v_id, 'expired');
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END;
$$;


ALTER FUNCTION "public"."expire_shop_orders"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."extend_shop_order"("p_order_id" "uuid", "p_days" integer) RETURNS "date"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_order  public.shop_orders%ROWTYPE;
  v_until  date;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'shop_orders') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering merch orders.';
  END IF;
  IF p_days IS NULL OR p_days NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'Choose between 1 and 30 extra days.';
  END IF;

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;
  IF v_order.expires_on IS NULL
     OR v_order.status NOT IN ('awaiting_payment', 'reserved', 'ready_for_pickup') THEN
    RAISE EXCEPTION 'This order has no deadline to extend.';
  END IF;

  v_until := GREATEST(v_order.expires_on, public.jakarta_today()) + p_days;
  UPDATE public.shop_orders SET expires_on = v_until WHERE id = v_order.id;

  INSERT INTO public.shop_order_events (order_id, event, note, actor_id)
  VALUES (v_order.id, 'extended', 'Until ' || to_char(v_until, 'FMDD Mon YYYY'), v_actor);
  RETURN v_until;
END;
$$;


ALTER FUNCTION "public"."extend_shop_order"("p_order_id" "uuid", "p_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_admin_notify_booking_cancelled"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_member_name text; v_title text;
BEGIN
  IF NEW.status <> 'cancelled' OR OLD.status = 'cancelled' THEN
    RETURN NEW;
  END IF;
  -- A slot deletion or a session cancelled for a date sends admins one summary instead; a
  -- guardian rejection is the staff member's own action.
  IF current_setting('credence.booking_cancel_source', true) IN ('schedule_deleted', 'session_cancelled', 'guardian_rejected') THEN
    RETURN NEW;
  END IF;
  IF NEW.user_id IS NOT NULL THEN
    SELECT COALESCE(full_name, email, 'Unknown') INTO v_member_name FROM users WHERE id = NEW.user_id;
  ELSIF NEW.member_id IS NOT NULL THEN
    SELECT COALESCE(full_name, 'Unknown') INTO v_member_name FROM members WHERE id = NEW.member_id;
  END IF;
  v_title := CASE WHEN NEW.late_cancel THEN 'Late Cancellation' ELSE 'Booking Cancelled' END;
  PERFORM fn_notify_all_admins(
    v_title,
    COALESCE(v_member_name, 'Someone') || ' · '
      || COALESCE(NEW.class_name_snapshot, 'a class')
      || ' · ' || to_char(NEW.booking_date::date, 'DD Mon YYYY')
  );
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."fn_admin_notify_booking_cancelled"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_admin_notify_booking_created"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member_name text;
  v_actor_name  text;
  v_class       text;
  v_date        text;
  v_title       text;
  v_message     text;
  v_link        text;
BEGIN
  IF NEW.status <> 'confirmed' THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS NOT NULL THEN
    SELECT COALESCE(full_name, email, 'Unknown') INTO v_member_name
      FROM public.users WHERE id = NEW.user_id;
  ELSIF NEW.member_id IS NOT NULL THEN
    SELECT COALESCE(full_name, 'Unknown') INTO v_member_name
      FROM public.members WHERE id = NEW.member_id;
  END IF;
  v_member_name := COALESCE(v_member_name, 'Someone');

  SELECT name INTO v_class FROM public.classes WHERE id = NEW.class_id;
  v_class := COALESCE(NEW.class_name_snapshot, v_class, 'a class');
  v_date  := to_char(NEW.booking_date::date, 'DD Mon YYYY');

  IF COALESCE(NEW.is_manual, false) THEN
    SELECT COALESCE(full_name, email) INTO v_actor_name
      FROM public.users WHERE id = COALESCE(NEW.booked_by, auth.uid());
    v_title   := 'Booked by Admin';
    v_message := COALESCE(v_actor_name, 'An admin') || ' booked ' || v_member_name
                 || ' into ' || v_class || ' on ' || v_date;
  ELSE
    v_title   := 'New Booking';
    v_message := v_member_name || ' booked ' || v_class || ' on ' || v_date;
  END IF;

  IF NEW.schedule_id IS NOT NULL THEN
    v_link := '/admin/bookings?date=' || NEW.booking_date::text
              || '&schedule_id=' || NEW.schedule_id::text || '&view=by_class';
  END IF;

  -- Same recipients as fn_notify_all_admins(), one row per booking (no 5-minute guard).
  INSERT INTO public.notifications (user_id, title, message, link_to)
  SELECT recipient.user_id, v_title, v_message, v_link
  FROM (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
    UNION
    SELECT ama.user_id FROM public.admin_managed_accounts ama WHERE ama.is_active = true
  ) recipient;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_admin_notify_booking_created"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_admin_notify_membership_activated"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member_name text;
  v_plan_name   text;
BEGIN
  SELECT COALESCE(u.full_name, u.email, 'Unknown')
    INTO v_member_name
    FROM public.users u
   WHERE u.id = NEW.user_id;

  SELECT mp.name
    INTO v_plan_name
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
   WHERE um.id = NEW.membership_id;

  PERFORM fn_notify_all_admins(
    'Membership Activated',
    COALESCE(v_member_name, 'A member') || '''s '
      || COALESCE(v_plan_name, 'membership') || ' has been activated'
  );

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_admin_notify_membership_activated"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_admin_notify_new_coach"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_title   text := 'New Coach';
  v_message text;
BEGIN
  IF NEW.user_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id THEN
    RETURN NEW;
  END IF;

  v_message := COALESCE(NULLIF(NEW.full_name, ''), NULLIF(NEW.name, ''), 'A coach')
               || ' was added as a coach and can now sign in';

  INSERT INTO public.notifications (user_id, title, message, link_to)
  SELECT recipient.user_id, v_title, v_message, '/admin/coaches/' || NEW.id
  FROM (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
    UNION
    SELECT ama.user_id FROM public.admin_managed_accounts ama WHERE ama.is_active = true
  ) recipient
  WHERE NOT EXISTS (
    SELECT 1 FROM public.notifications n
    WHERE n.user_id = recipient.user_id
      AND n.title   = v_title
      AND n.message = v_message
      AND n.created_at > now() - interval '5 minutes'
  );
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_admin_notify_new_coach"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_admin_notify_new_member"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member_name text;
BEGIN
  IF NEW.registration_type <> 'new_member' THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(full_name, email, 'Unknown')
    INTO v_member_name
    FROM users
   WHERE id = NEW.user_id;

  PERFORM fn_notify_all_admins(
    'New Member 🥋',
    v_member_name || ' has signed up and joined the academy'
  );

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_admin_notify_new_member"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_admin_notify_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- A self sign-up is announced when its registration is completed (complete_registration).
  IF public.is_self_registered_account(NEW.id) THEN
    RETURN NEW;
  END IF;

  IF public.is_coach_provisioned_account(NEW.id) THEN
    RETURN NEW;
  END IF;

  PERFORM fn_notify_all_admins(
    'New Member',
    COALESCE(NEW.full_name, split_part(NEW.email, '@', 1), 'Someone') || ' has signed up and joined the academy'
  );
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_admin_notify_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_admin_notify_payment_proof"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member_name text;
BEGIN
  IF NEW.payment_proof_url IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(full_name, email, 'Unknown')
    INTO v_member_name
    FROM users
   WHERE id = NEW.user_id;

  PERFORM fn_notify_all_admins(
    'Payment Proof 📄',
    v_member_name || ' submitted proof – Rp '
      || to_char(NEW.amount, 'FM999,999,999')
  );

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_admin_notify_payment_proof"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_apply_notification_prefs"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_key text;
  v_category text;
BEGIN
  IF NEW.automation_key IS NOT NULL THEN
    SELECT a.key, a.category INTO v_key, v_category
      FROM public.automation_settings a WHERE a.key = NEW.automation_key;
  ELSE
    -- The older automation triggers do not pass a key; their titles have no placeholders.
    SELECT a.key, a.category INTO v_key, v_category
      FROM public.automation_settings a WHERE a.title = NEW.title
     ORDER BY a.key LIMIT 1;
  END IF;
  NEW.automation_key := v_key;

  IF NEW.category IS NULL THEN
    NEW.category := COALESCE(v_category, public.notification_category_for(NEW.title));
  END IF;
  IF NEW.category IS NOT NULL AND NOT public.notification_pref_on(NEW.user_id, NEW.category) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_apply_notification_prefs"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_assert_member_matches_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.user_id IS NOT NULL AND NEW.member_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.id = NEW.member_id
      AND (m.legacy_user_id = NEW.user_id OR m.account_id = NEW.user_id)
  ) THEN
    RAISE EXCEPTION 'member_id % does not belong to user_id % on %', NEW.member_id, NEW.user_id, TG_TABLE_NAME
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."fn_assert_member_matches_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_block_minor_friendships"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id IN (NEW.requester_id, NEW.addressee_id)
      AND u.date_of_birth IS NOT NULL
      AND date_part('year', age(public.jakarta_today(), u.date_of_birth)) < 18
  ) THEN
    RAISE EXCEPTION 'Friendships are not available for members under 18';
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_block_minor_friendships"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_cancel_bookings_on_one_time_cancel"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM public.cancel_session_bookings(
    NEW.id,
    ARRAY[NEW.specific_date],
    COALESCE((SELECT c.name FROM public.classes c WHERE c.id = NEW.class_id),
             (SELECT sc.title FROM public.special_classes sc WHERE sc.schedule_id = NEW.id LIMIT 1)));
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_cancel_bookings_on_one_time_cancel"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_cancel_bookings_on_override_cancel"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  PERFORM public.cancel_session_bookings(
    NEW.schedule_id,
    ARRAY[NEW.override_date],
    (SELECT c.name FROM public.class_schedule cs JOIN public.classes c ON c.id = cs.class_id
      WHERE cs.id = NEW.schedule_id));
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_cancel_bookings_on_override_cancel"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_cancel_bookings_on_schedule_delete"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor     uuid := auth.uid();
  v_ids       uuid[];
  v_cancelled uuid[];
  v_count     integer;
  v_class     text;
  v_when      text;
BEGIN
  SELECT array_agg(id) INTO v_ids
  FROM public.schedule_cancellable_booking_ids(ARRAY[OLD.id]) AS id;

  IF v_ids IS NULL THEN
    RETURN OLD;
  END IF;

  -- Cancel + audit. The setting keeps the two generic notification triggers
  -- quiet for exactly this statement; it is cleared on the way out, error or not.
  -- guard_booking_user_update lets the UPDATE through: it runs from a trigger
  -- (booking_write_is_privileged() → pg_trigger_depth() > 1).
  PERFORM set_config('credence.booking_cancel_source', 'schedule_deleted', true);
  BEGIN
    WITH cancelled AS (
      UPDATE public.bookings b
         SET status        = 'cancelled',
             cancelled_at  = now(),
             cancelled_by  = v_actor,
             cancel_reason = 'Schedule deleted',
             -- Reached through DELETE CLASS, the class row is already gone: clear
             -- the link here, as bookings_class_id_fkey (ON DELETE SET NULL) will.
             class_id      = CASE WHEN EXISTS (SELECT 1 FROM public.classes c WHERE c.id = b.class_id)
                                  THEN b.class_id END
       WHERE b.id = ANY (v_ids)
         AND b.status = 'confirmed'
      RETURNING b.id, b.user_id, b.booked_by
    ), events AS (
      -- actor_id is NOT NULL: the deleting admin, or - for a delete with no user
      -- (SQL editor, service role) - whoever the booking belongs to.
      INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
      SELECT c.id, a.actor_id, 'cancelled', 'confirmed', 'cancelled',
             'Cancelled automatically: the class schedule was deleted'
      FROM cancelled c
      CROSS JOIN LATERAL (SELECT COALESCE(v_actor, c.booked_by, c.user_id) AS actor_id) a
      WHERE EXISTS (SELECT 1 FROM auth.users u WHERE u.id = a.actor_id)
      RETURNING 1
    )
    SELECT array_agg(c.id) INTO v_cancelled FROM cancelled c;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('credence.booking_cancel_source', '', true);
    RAISE;
  END;
  PERFORM set_config('credence.booking_cancel_source', '', true);

  IF v_cancelled IS NULL THEN
    RETURN OLD;
  END IF;
  v_count := cardinality(v_cancelled);

  -- The member (a child's booking goes to its account and verified guardians,
  -- as notify_booking_cancelled does). A notification failure never blocks the delete.
  BEGIN
    INSERT INTO public.notifications (user_id, title, message)
    SELECT DISTINCT rcp.account_id, m.v->>'title', m.v->>'message'
    FROM public.bookings b
    CROSS JOIN LATERAL (
      SELECT public.render_automation('booking_schedule_removed', jsonb_build_object(
               'class', COALESCE(b.class_name_snapshot,
                                 (SELECT c.name FROM public.classes c WHERE c.id = OLD.class_id),
                                 'class'),
               'date',  to_char(b.booking_date, 'Mon DD, YYYY'))) AS v
    ) m
    CROSS JOIN LATERAL (
      SELECT b.user_id AS account_id WHERE b.user_id IS NOT NULL
      UNION
      SELECT r.account_id FROM public.member_recipient_accounts(b.member_id) r WHERE b.user_id IS NULL
    ) rcp
    WHERE b.id = ANY (v_cancelled)
      AND COALESCE((m.v->>'enabled')::boolean, false)
      AND rcp.account_id IS NOT NULL;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Schedule delete: member notification failed: %', SQLERRM;
  END;

  -- Admins: one summary for the slot.
  BEGIN
    v_class := COALESCE(
      (SELECT c.name FROM public.classes c WHERE c.id = OLD.class_id),
      (SELECT b.class_name_snapshot FROM public.bookings b WHERE b.id = v_cancelled[1]),
      'A class');
    v_when := CASE
      WHEN OLD.specific_date IS NOT NULL THEN to_char(OLD.specific_date, 'Mon DD, YYYY')
      ELSE (ARRAY['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'])[OLD.day_of_week + 1]
    END;
    PERFORM public.fn_notify_all_admins(
      'Schedule Deleted',
      format('%s · %s was deleted · %s upcoming booking%s cancelled.',
             v_class,
             concat_ws(' ', v_when, to_char(OLD.start_time, 'HH24:MI')),
             v_count,
             CASE WHEN v_count = 1 THEN '' ELSE 's' END));
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Schedule delete: admin notification failed: %', SQLERRM;
  END;

  RETURN OLD;
END;
$$;


ALTER FUNCTION "public"."fn_cancel_bookings_on_schedule_delete"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_check_bundle_item"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.products p WHERE p.id = NEW.bundle_id AND p.is_bundle) THEN
    RAISE EXCEPTION 'Items can only be added to a bundle';
  END IF;
  IF EXISTS (SELECT 1 FROM public.products p WHERE p.id = NEW.product_id AND p.is_bundle) THEN
    RAISE EXCEPTION 'A bundle cannot contain another bundle';
  END IF;
  IF NEW.fixed_variant_id IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.product_variants v
        WHERE v.id = NEW.fixed_variant_id AND v.product_id = NEW.product_id) THEN
    RAISE EXCEPTION 'The fixed variant belongs to another product';
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_check_bundle_item"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_check_product_variant"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.products p WHERE p.id = NEW.product_id AND p.is_bundle) THEN
    RAISE EXCEPTION 'A bundle has no variants of its own';
  END IF;
  NEW.size := NULLIF(btrim(NEW.size), '');
  NEW.colour := NULLIF(btrim(NEW.colour), '');
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_check_product_variant"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_enforce_daily_pass_quota"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.status = 'cancelled' THEN
    RETURN NEW;
  END IF;

  IF public.booking_daily_pass_used(NEW.user_id, NEW.member_id, NEW.schedule_id) THEN
    RAISE EXCEPTION 'Daily pass already used for one class.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_enforce_daily_pass_quota"() OWNER TO "postgres";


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
  NEW.cancelled_at  := NULL;
  NEW.cancelled_by  := NULL;
  NEW.cancel_reason := NULL;
  NEW.late_cancel   := false;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_enforce_member_booking_rules"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_enforce_trial_quota"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.status = 'cancelled' THEN
    RETURN NEW;
  END IF;

  IF public.booking_trial_used_up(NEW.user_id, NEW.member_id, NEW.schedule_id, NEW.booking_date) THEN
    RAISE EXCEPTION 'Your free trial sessions are all used up.'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_enforce_trial_quota"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_fill_invoice_snapshots"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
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

  IF NEW.membership_plan_id IS NOT NULL AND NEW.plan_audience_snapshot IS NULL THEN
    SELECT target_audience INTO NEW.plan_audience_snapshot
    FROM public.membership_plans WHERE id = NEW.membership_plan_id;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_fill_invoice_snapshots"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_freeze_coach_snapshot_on_schedule_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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

  -- Part 1: Freeze OLD coach name into past bookings where coach_name_snapshot is NULL.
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
      AND b.booking_date <= public.jakarta_today()
      AND b.coach_name_snapshot IS NULL;
  END IF;

  -- Part 2: Freeze OLD time into past bookings where class_time_snapshot is NULL.
  IF time_changed AND OLD.start_time IS NOT NULL AND OLD.end_time IS NOT NULL THEN
    v_old_time := to_char(OLD.start_time::time, 'HH24:MI') || ' - ' || to_char(OLD.end_time::time, 'HH24:MI');
    UPDATE bookings b
    SET class_time_snapshot = v_old_time
    WHERE b.schedule_id = OLD.id
      AND b.booking_date <= public.jakarta_today()
      AND b.class_time_snapshot IS NULL;
  END IF;

  -- Part 2b: Freeze OLD training_format into past bookings where snapshot is NULL.
  IF format_changed THEN
    UPDATE bookings b
    SET training_format_snapshot = OLD.training_format
    WHERE b.schedule_id = OLD.id
      AND b.booking_date <= public.jakarta_today()
      AND b.training_format_snapshot IS NULL;
  END IF;

  -- Part 3: Insert schedule_overrides freeze records for all past day-of-week occurrences
  --        that don't already have an override (covers By Class cards with zero bookings).
  --        It ends at public.jakarta_today() (not - 1), so yesterday is never missed while UTC lags.
  INSERT INTO schedule_overrides (
    schedule_id, class_id, coach_id, extra_coach_ids,
    override_date, override_type, start_time, end_time, is_cancelled, training_format
  )
  SELECT
    OLD.id, OLD.class_id, OLD.coach_id, OLD.extra_coach_ids,
    gs.d::date, 'modified', OLD.start_time, OLD.end_time, false, OLD.training_format
  FROM generate_series(
    (public.jakarta_today() - INTERVAL '2 years')::date,
    public.jakarta_today(),
    INTERVAL '1 day'
  ) AS gs(d)
  WHERE EXTRACT(DOW FROM gs.d)::int = OLD.day_of_week
    AND NOT EXISTS (
      SELECT 1 FROM schedule_overrides so
      WHERE so.schedule_id = OLD.id AND so.override_date = gs.d::date
    );

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_freeze_coach_snapshot_on_schedule_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_guard_coach_delete"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v jsonb;
BEGIN
  IF OLD.user_id IS NOT NULL THEN
    RAISE EXCEPTION 'This coach has a login. Delete the coach from the Coaches page so the login is removed too.'
      USING ERRCODE = 'P0001';
  END IF;

  v := public.coach_history_counts(OLD.id, NULL);
  IF (v->>'blocked')::boolean THEN
    RAISE EXCEPTION 'This coach has a teaching record and cannot be deleted. Deactivate the coach instead.'
      USING ERRCODE = 'P0001', DETAIL = v::text;
  END IF;

  RETURN OLD;
END;
$$;


ALTER FUNCTION "public"."fn_guard_coach_delete"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_guard_friend_request_prefs"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.is_admin_account(auth.uid())
     AND COALESCE(public.privacy_setting(NEW.addressee_id, 'requests')::boolean, true) = false THEN
    RAISE EXCEPTION 'This member is not accepting friend requests.';
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_guard_friend_request_prefs"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_guard_notification_sent_by"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.sent_by IS NULL THEN
      RETURN NEW;
    END IF;
    IF auth.uid() IS NULL
       OR NEW.sent_by <> auth.uid()
       OR NOT public.can_write_admin_table(auth.uid(), 'notifications') THEN
      RAISE EXCEPTION 'sent_by must be the signed-in admin sending the notification'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.sent_by IS DISTINCT FROM OLD.sent_by THEN
    RAISE EXCEPTION 'sent_by cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_guard_notification_sent_by"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_guardian_link_defaults"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.added_by IS NULL THEN
    NEW.added_by := CASE WHEN NEW.guardian_account_id = auth.uid() THEN 'guardian' ELSE 'staff' END;
  END IF;
  IF NEW.decided_at IS NULL AND NEW.verification_status IN ('verified', 'rejected') THEN
    NEW.decided_at := now();
  END IF;
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."fn_guardian_link_defaults"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_invoice_package_fits_age"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_problem text;
BEGIN
  IF NEW.membership_plan_id IS NULL THEN RETURN NEW; END IF;
  v_problem := public.plan_audience_problem(NEW.user_id, NEW.beneficiary_member_id, NEW.membership_plan_id);
  IF v_problem IS NOT NULL THEN RAISE EXCEPTION '%', v_problem; END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_invoice_package_fits_age"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_normalize_one_time_slot"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.specific_date IS NULL THEN
    RETURN NEW;
  END IF;

  -- Every reader keys a one-time session on both, so they must agree with the date.
  NEW.day_of_week  := extract(DOW FROM NEW.specific_date)::int;
  NEW.is_recurring := false;

  IF NOT COALESCE(NEW.is_cancelled, false)
     AND (TG_OP = 'INSERT'
          OR OLD.specific_date IS DISTINCT FROM NEW.specific_date
          OR OLD.start_time   IS DISTINCT FROM NEW.start_time
          OR COALESCE(OLD.is_cancelled, false))
     AND EXISTS (
       SELECT 1 FROM public.class_schedule cs
        WHERE cs.specific_date = NEW.specific_date
          AND cs.start_time = NEW.start_time
          AND cs.id <> NEW.id
          AND NOT COALESCE(cs.is_cancelled, false)
     ) THEN
    RAISE EXCEPTION 'Another one-time class already starts at % on that date.', to_char(NEW.start_time, 'HH24:MI')
      USING ERRCODE = 'unique_violation';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_normalize_one_time_slot"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_normalize_profile_answers"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.referral_source := public.profile_referral(NEW.referral_source);
  NEW.residence_area := public.profile_area(NEW.residence_area);
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_normalize_profile_answers"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_all_admins"("p_title" "text", "p_message" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO notifications (user_id, title, message)
  SELECT recipient.user_id, p_title, p_message
  FROM (
    SELECT ur.user_id FROM user_roles ur WHERE ur.role = 'admin'
    UNION
    SELECT ama.user_id FROM admin_managed_accounts ama WHERE ama.is_active = true
  ) recipient
  WHERE NOT EXISTS (
    SELECT 1 FROM notifications n
    WHERE n.user_id = recipient.user_id
      AND n.title   = p_title
      AND n.message = p_message
      AND n.created_at > now() - interval '5 minutes'
  );
END;
$$;


ALTER FUNCTION "public"."fn_notify_all_admins"("p_title" "text", "p_message" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_belt_promotion"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_today  date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_from   integer;
  v_to     integer;
  v_key    text;
  v_suffix text := '';
  v        jsonb;
  v_logged integer;
BEGIN
  IF NEW.promotion_date < v_today - 14 THEN
    RETURN NEW;
  END IF;

  v_from := public.belt_rank_position(NEW.from_belt);
  v_to   := public.belt_rank_position(NEW.to_belt);
  IF v_to = 0 THEN
    RETURN NEW;
  ELSIF v_to > v_from THEN
    v_key := 'belt_promoted';
  ELSIF v_to = v_from AND coalesce(NEW.to_stripes, 0) > coalesce(NEW.from_stripes, 0) THEN
    v_key := 'stripe_awarded';
  ELSE
    RETURN NEW;
  END IF;

  IF NEW.user_id IS NOT NULL THEN
    IF NOT public.is_member_account(NEW.user_id) THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.member_id IS NOT NULL THEN
    SELECT coalesce(' for ' || mb.full_name, '') INTO v_suffix
      FROM public.members mb WHERE mb.id = NEW.member_id;
  ELSE
    RETURN NEW;
  END IF;

  v := public.render_automation(v_key, jsonb_build_object(
         'belt', public.belt_display_label(NEW.to_belt, NEW.to_stripes),
         'stripes', coalesce(NEW.to_stripes, 0)::text,
         'for_member', coalesce(v_suffix, '')));
  IF NOT coalesce((v->>'enabled')::boolean, false) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notification_dispatch_log (kind, ref)
  VALUES ('belt_promotion', NEW.id::text)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_logged = ROW_COUNT;
  IF v_logged = 0 THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
    VALUES (NEW.user_id, v->>'title', v->>'message', '/user/progress', v_key);
  ELSE
    INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
    SELECT ra.account_id, v->>'title', v->>'message', '/user/progress', v_key
      FROM public.member_recipient_accounts(NEW.member_id) ra;
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_notify_belt_promotion: % (%)', SQLERRM, SQLSTATE;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_notify_belt_promotion"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_expiring_memberships"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  r          record;
  v          jsonb;
  v_sent     integer := 0;
BEGIN
  IF NOT public.is_automation_enabled('membership_expiring') THEN
    RETURN 0;
  END IF;

  FOR r IN
    SELECT um.user_id,
           um.member_id,
           um.end_date,
           mp.name AS plan_name
      FROM public.user_memberships um
      LEFT JOIN public.membership_plans mp ON mp.id = um.plan_id
     WHERE um.status = 'active'
       AND um.end_date IS NOT NULL
       AND (um.end_date - public.jakarta_today()) IN (7, 3, 1)
       AND NOT public.membership_has_successor(um.id)
  LOOP
    v := public.render_automation(
           'membership_expiring',
           jsonb_build_object(
             'plan', COALESCE(r.plan_name, 'membership'),
             'end_date', to_char(r.end_date, 'Mon DD, YYYY')
           ));

    CONTINUE WHEN NOT (v->>'enabled')::boolean;

    IF r.user_id IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.notifications
         WHERE user_id = r.user_id
           AND title = v->>'title'
           AND created_at::date = public.jakarta_today()
      ) THEN
        INSERT INTO public.notifications (user_id, title, message)
        VALUES (r.user_id, v->>'title', v->>'message');
        v_sent := v_sent + 1;
      END IF;

    ELSIF r.member_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message)
      SELECT ra.account_id, v->>'title', v->>'message'
        FROM public.member_recipient_accounts(r.member_id) ra
       WHERE NOT EXISTS (
         SELECT 1 FROM public.notifications n
          WHERE n.user_id = ra.account_id
            AND n.title = v->>'title'
            AND n.created_at::date = public.jakarta_today()
       );
      v_sent := v_sent + 1;
    END IF;
  END LOOP;

  RETURN v_sent;
END;
$$;


ALTER FUNCTION "public"."fn_notify_expiring_memberships"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_friend_request"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_name text;
  v jsonb;
BEGIN
  BEGIN
    IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
      SELECT split_part(full_name, ' ', 1) INTO v_name FROM public.users WHERE id = NEW.requester_id;
      v := public.render_automation('friend_request', jsonb_build_object('name', COALESCE(NULLIF(v_name, ''), 'A member')));
      IF (v->>'enabled')::boolean THEN
        INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
        VALUES (NEW.addressee_id, v->>'title', v->>'message', '/user/friends', 'friends', 'friend_request');
      END IF;
    ELSIF TG_OP = 'UPDATE' AND NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' THEN
      SELECT split_part(full_name, ' ', 1) INTO v_name FROM public.users WHERE id = NEW.addressee_id;
      v := public.render_automation('friend_request_accepted', jsonb_build_object('name', COALESCE(NULLIF(v_name, ''), 'A member')));
      IF (v->>'enabled')::boolean THEN
        INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
        VALUES (NEW.requester_id, v->>'title', v->>'message', '/user/profile/' || NEW.addressee_id, 'friends', 'friend_request_accepted');
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_notify_friend_request"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_friends_booked"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_name text;
  v_class text;
  v jsonb;
BEGIN
  IF NEW.status <> 'confirmed' OR NEW.user_id IS NULL OR NEW.schedule_id IS NULL THEN
    RETURN NEW;
  END IF;
  BEGIN
    IF COALESCE(public.privacy_setting(NEW.user_id, 'lists')::boolean, true) = false THEN
      RETURN NEW;
    END IF;
    SELECT split_part(full_name, ' ', 1) INTO v_name FROM public.users WHERE id = NEW.user_id;
    v_class := COALESCE(NEW.class_name_snapshot, (SELECT c.name FROM public.classes c WHERE c.id = NEW.class_id), 'a class');
    v := public.render_automation('friend_booked_class', jsonb_build_object(
           'name',  COALESCE(NULLIF(v_name, ''), 'A friend'),
           'class', v_class,
           'date',  to_char(NEW.booking_date, 'Dy DD Mon')));
    IF NOT (v->>'enabled')::boolean THEN
      RETURN NEW;
    END IF;
    INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
    SELECT DISTINCT ON (b.user_id) b.user_id, v->>'title', v->>'message',
           '/user/bookings/' || b.id, 'friends', 'friend_booked_class'
      FROM public.bookings b
     WHERE b.schedule_id = NEW.schedule_id
       AND b.booking_date = NEW.booking_date
       AND b.status = 'confirmed'
       AND b.user_id IS NOT NULL
       AND b.user_id <> NEW.user_id
       AND public.are_friends(b.user_id, NEW.user_id);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_notify_friends_booked"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_guardian_link_decided"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_key   text := CASE NEW.verification_status WHEN 'verified' THEN 'guardian_verified' ELSE 'guardian_rejected' END;
  v_child text;
  v       jsonb;
BEGIN
  BEGIN
    IF public.is_automation_enabled(v_key) THEN
      SELECT split_part(btrim(COALESCE(m.full_name, '')), ' ', 1) INTO v_child FROM public.members m WHERE m.id = NEW.member_id;
      v := public.render_automation(v_key, jsonb_build_object(
        'child', COALESCE(NULLIF(v_child, ''), 'your child'),
        -- the template puts its own full stop after {{reason}}
        'reason', rtrim(btrim(COALESCE(NEW.rejection_reason, '')), '.')
      ));
      IF (v->>'enabled')::boolean THEN
        INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
        VALUES (NEW.guardian_account_id, v->>'title', v->>'message', '/user/family', v_key);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; -- a notice must never undo the verification
  END;
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."fn_notify_guardian_link_decided"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_guardian_link_pending"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_parent text;
  v_child  text;
BEGIN
  BEGIN
    SELECT COALESCE(u.full_name, u.email, 'A member') INTO v_parent FROM public.users u WHERE u.id = NEW.guardian_account_id;
    SELECT COALESCE(m.full_name, 'a child') INTO v_child FROM public.members m WHERE m.id = NEW.member_id;
    -- One row per recipient, not fn_notify_all_admins(): its 5-minute same-text guard would lose
    -- the second alert when one parent adds two children with the same name in a row.
    INSERT INTO public.notifications (user_id, title, message, link_to)
    SELECT r.user_id, 'Guardian to Verify',
           COALESCE(v_parent, 'A member') || ' added ' || COALESCE(v_child, 'a child')
             || ' as their child. Verify them as guardian so they can book and pay for this child.',
           '/admin/members/' || NEW.guardian_account_id::text || '?tab=family'
      FROM (
        SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
        UNION
        SELECT ama.user_id FROM public.admin_managed_accounts ama
         WHERE ama.is_active = true
           AND jsonb_typeof(ama.permissions) = 'array'
           AND ama.permissions ? '/admin/members'
      ) r;
  EXCEPTION WHEN OTHERS THEN NULL; -- an alert must never undo the child being added
  END;
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."fn_notify_guardian_link_pending"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_guardian_link_requested"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_child text;
  v       jsonb;
BEGIN
  BEGIN
    IF public.is_automation_enabled('guardian_link_requested') THEN
      SELECT split_part(btrim(COALESCE(m.full_name, '')), ' ', 1) INTO v_child FROM public.members m WHERE m.id = NEW.member_id;
      v := public.render_automation('guardian_link_requested',
        jsonb_build_object('child', COALESCE(NULLIF(v_child, ''), 'your child')));
      IF (v->>'enabled')::boolean THEN
        INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
        VALUES (NEW.guardian_account_id, v->>'title', v->>'message', '/user/family', 'guardian_link_requested');
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; -- a notice must never undo the child being added
  END;
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."fn_notify_guardian_link_requested"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_on_override_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_class_name      text;
  v_coach_name      text;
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

  ELSIF v_time_changed OR v_class_changed THEN
    v_title   := 'Schedule Changed';
    v_message := 'Your ' || COALESCE(v_class_name, 'class')
               || ' class on ' || v_date_str || ' has a new time: '
               || to_char(NEW.start_time, 'HH24:MI') || ' – ' || to_char(NEW.end_time, 'HH24:MI') || '.';

  ELSIF v_coach_changed THEN
    SELECT string_agg(c.full_name, ' · ' ORDER BY
        CASE WHEN c.id = NEW.coach_id THEN 0 ELSE 1 END,
        array_position(NEW.extra_coach_ids, c.id)
      )
    INTO v_coach_name
    FROM coaches c
    WHERE c.id = NEW.coach_id
       OR (NEW.extra_coach_ids IS NOT NULL AND c.id = ANY(NEW.extra_coach_ids));

    v_title   := 'Schedule Changed';
    v_message := 'Your ' || COALESCE(v_class_name, 'class')
               || ' class on ' || v_date_str || ' has a new coach: '
               || COALESCE(v_coach_name, 'a new coach') || '.';

  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO notifications (user_id, title, message)
  SELECT DISTINCT recip.account_id, v_title, v_message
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


ALTER FUNCTION "public"."fn_notify_on_override_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_on_schedule_change"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_class_name        text;
  v_coach_name        text;
  v_kind              text;
  v_title             text;
  v_message           text;
  v_time_changed      boolean;
  v_day_changed       boolean;
  v_coach_changed     boolean;
  v_cancelled_changed boolean;
BEGIN
  v_time_changed      := (OLD.start_time IS DISTINCT FROM NEW.start_time)
                      OR (OLD.end_time   IS DISTINCT FROM NEW.end_time);
  v_day_changed       := OLD.day_of_week IS DISTINCT FROM NEW.day_of_week;
  v_coach_changed     := (OLD.coach_id IS DISTINCT FROM NEW.coach_id)
                      OR (OLD.extra_coach_ids IS DISTINCT FROM NEW.extra_coach_ids);
  v_cancelled_changed := OLD.is_cancelled IS DISTINCT FROM NEW.is_cancelled;

  IF NOT v_time_changed AND NOT v_day_changed AND NOT v_coach_changed AND NOT v_cancelled_changed THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_class_name FROM classes WHERE id = NEW.class_id;

  v_kind := CASE
              WHEN NEW.specific_date IS NOT NULL
                THEN ' class on ' || to_char(NEW.specific_date, 'FMDay, DD Mon')
              ELSE ' recurring class'
            END;

  IF v_cancelled_changed AND NEW.is_cancelled = true THEN
    v_title   := 'Class Cancelled';
    v_message := 'Your ' || COALESCE(v_class_name, 'class') || v_kind || ' has been cancelled.';

  ELSIF v_cancelled_changed AND NEW.is_cancelled = false THEN
    v_title   := 'Class Restored';
    v_message := 'Your ' || COALESCE(v_class_name, 'class') || v_kind || ' has been restored.';

  ELSIF v_coach_changed AND NOT v_time_changed AND NOT v_day_changed THEN
    SELECT string_agg(c.full_name, ' · ' ORDER BY
        CASE WHEN c.id = NEW.coach_id THEN 0 ELSE 1 END,
        array_position(NEW.extra_coach_ids, c.id)
      )
    INTO v_coach_name
    FROM coaches c
    WHERE c.id = NEW.coach_id
       OR (NEW.extra_coach_ids IS NOT NULL AND c.id = ANY(NEW.extra_coach_ids));

    v_title   := 'Schedule Changed';
    IF NEW.specific_date IS NOT NULL THEN
      v_message := 'Your ' || COALESCE(v_class_name, 'class') || v_kind
                 || ' has a new coach: ' || COALESCE(v_coach_name, 'a new coach') || '.';
    ELSE
      v_message := 'Your ' || COALESCE(v_class_name, 'class')
                 || ' recurring class coach has been updated to '
                 || COALESCE(v_coach_name, 'a new coach') || '.';
    END IF;

  ELSE
    v_title   := 'Schedule Changed';
    IF NEW.specific_date IS NOT NULL THEN
      v_message := 'Your ' || COALESCE(v_class_name, 'class') || v_kind
                 || ' has a new time: '
                 || substring(NEW.start_time::text, 1, 5) || ' – ' || substring(NEW.end_time::text, 1, 5) || '.';
    ELSE
      v_message := 'Your ' || COALESCE(v_class_name, 'class')
                 || ' recurring class schedule has been updated. New time: '
                 || substring(NEW.start_time::text, 1, 5) || ' – ' || substring(NEW.end_time::text, 1, 5) || '.';
    END IF;
  END IF;

  INSERT INTO notifications (user_id, title, message)
  SELECT DISTINCT recip.account_id, v_title, v_message
  FROM bookings b
  CROSS JOIN LATERAL (
    SELECT b.user_id AS account_id WHERE b.user_id IS NOT NULL
    UNION
    SELECT r.account_id FROM public.member_recipient_accounts(b.member_id) r
  ) recip
  WHERE b.schedule_id = NEW.id
    AND b.booking_date >= public.jakarta_today()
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


ALTER FUNCTION "public"."fn_notify_on_schedule_change"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_pass_used_up"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  r      record;
  v_used integer;
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
  IF NEW.status = 'cancelled' OR public.is_open_session(NEW.schedule_id) THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status IS NOT DISTINCT FROM NEW.status THEN
      RETURN NULL;
    END IF;
  END IF;

  BEGIN
    FOR r IN
      SELECT um.id, um.member_id AS m, um.user_id AS u, um.start_date AS sd, um.end_date AS ed,
             mp.plan_type,
             CASE WHEN mp.plan_type = 'daily_pass' THEN 1 ELSE mp.booking_limit END AS lim
        FROM public.user_memberships um
        JOIN public.membership_plans mp ON mp.id = um.plan_id
       WHERE mp.plan_type IN ('trial', 'daily_pass')
         AND um.status = 'active'
         AND (um.end_date IS NULL OR um.end_date >= v_today)
         AND ( (NEW.member_id IS NOT NULL AND um.member_id = NEW.member_id)
            OR (NEW.user_id IS NOT NULL AND um.user_id = NEW.user_id) )
    LOOP
      CONTINUE WHEN r.lim IS NULL OR r.lim <= 0;

      SELECT count(*) INTO v_used
        FROM public.bookings b
       WHERE b.status <> 'cancelled'
         AND NOT public.is_open_session(b.schedule_id)
         AND ( (r.m IS NOT NULL AND b.member_id = r.m)
            OR (r.m IS NULL AND r.u IS NOT NULL AND b.user_id = r.u) )
         AND (r.sd IS NULL OR b.booking_date >= r.sd)
         AND (r.plan_type = 'daily_pass' OR r.ed IS NULL OR b.booking_date <= r.ed);

      IF v_used >= r.lim THEN
        PERFORM public.notify_membership_ended(r.id, 'pass_used_up');
      END IF;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    -- A notice must never block or undo a booking.
    RAISE WARNING 'pass_used_up notice failed for booking %: %', NEW.id, SQLERRM;
  END;

  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."fn_notify_pass_used_up"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_payment_submission"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member_name text;
  v_inv         public.payment_invoices%ROWTYPE;
  v_amount      text;
  v_suffix      text;
  v_resubmit    boolean;
  v_title       text;
  v_message     text;
  v_kind        text;
BEGIN
  SELECT COALESCE(u.full_name, u.email, 'Member') INTO v_member_name
    FROM public.users u WHERE u.id = NEW.user_id;
  SELECT * INTO v_inv FROM public.payment_invoices WHERE id = NEW.invoice_id;

  v_amount := to_char(NEW.amount, 'FM999,999,999');
  v_suffix := COALESCE(' for the ' || v_inv.plan_name_snapshot || ' package', '')
           || COALESCE(' (for ' || (SELECT m.full_name FROM public.members m WHERE m.id = v_inv.beneficiary_member_id) || ')', '');
  v_resubmit := EXISTS (
    SELECT 1 FROM public.payment_history ph
    WHERE ph.invoice_id = NEW.invoice_id AND ph.id <> NEW.id AND ph.status = 'rejected'
  );

  -- Receipt for the member
  INSERT INTO public.notifications (user_id, title, message, link_to)
  VALUES (
    NEW.user_id,
    'Payment Proof Submitted',
    'We received your payment proof of Rp ' || v_amount || v_suffix ||
    ' (invoice ' || v_inv.invoice_number || '). It is waiting for admin verification.',
    '/user/membership/invoices/' || v_inv.id
  );

  v_title   := CASE WHEN v_resubmit THEN 'Payment Proof Re-submitted' ELSE 'New Payment Submission' END;
  v_message := v_member_name || CASE WHEN v_resubmit THEN ' uploaded a new payment proof of Rp ' ELSE ' uploaded a payment proof of Rp ' END
               || v_amount || v_suffix || ' (invoice ' || v_inv.invoice_number || '). Waiting for verification.';
  v_kind    := CASE WHEN v_resubmit THEN 'payment_resubmitted_admin' ELSE 'payment_submitted_admin' END;

  -- Alert (and email) for every admin and every active sub-admin who can verify payments.
  INSERT INTO public.notifications (user_id, title, message, link_to, email_kind)
  SELECT r.user_id, v_title, v_message,
         '/admin/memberships/payments?status=waiting',
         CASE WHEN r.can_verify THEN v_kind END
    FROM (
      SELECT ur.user_id, true AS can_verify FROM public.user_roles ur WHERE ur.role = 'admin'
      UNION
      SELECT ama.user_id, (ama.permissions ? '/admin/memberships/payments')
        FROM public.admin_managed_accounts ama WHERE ama.is_active = true
    ) r;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- A notification failure must never fail the payment submission.
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_notify_payment_submission"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_shop_back_in_stock"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_product  public.products%ROWTYPE;
  v_option   text;
  v          jsonb;
BEGIN
  IF NOT (NEW.is_active AND NEW.stock > 0) OR (OLD.is_active AND OLD.stock > 0) THEN
    RETURN NEW;
  END IF;
  SELECT * INTO v_product FROM public.products WHERE id = NEW.product_id;
  IF NOT FOUND OR NOT COALESCE(v_product.is_active, false) THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.shop_stock_requests r WHERE r.variant_id = NEW.id AND r.notified_at IS NULL) THEN
    RETURN NEW;
  END IF;

  v_option := COALESCE(' (' || NULLIF(public.shop_variant_label(NEW.size, NEW.colour), '') || ')', '');
  v := public.render_automation('shop_back_in_stock', jsonb_build_object(
         'product', v_product.name, 'option', v_option));

  IF COALESCE((v ->> 'enabled')::boolean, false) THEN
    INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
    SELECT r.user_id, v ->> 'title', v ->> 'message', '/user/merch/' || v_product.id, 'shop_news', 'shop_back_in_stock'
      FROM public.shop_stock_requests r
     WHERE r.variant_id = NEW.id AND r.notified_at IS NULL
       AND public.shop_can_buy(r.user_id);
  END IF;

  -- Cleared even when the template is off or the member switched shop news off: the request
  -- was answered by the stock coming back.
  UPDATE public.shop_stock_requests SET notified_at = now()
   WHERE variant_id = NEW.id AND notified_at IS NULL;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_notify_shop_back_in_stock: % (%)', SQLERRM, SQLSTATE;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_notify_shop_back_in_stock"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_shop_order_event"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  o         public.shop_orders%ROWTYPE;
  v_key     text;
  v         jsonb;
  v_amount  text;
  v_buyer   text;
  v_items   text;
BEGIN
  SELECT * INTO o FROM public.shop_orders WHERE id = NEW.order_id;
  IF NOT FOUND OR o.source <> 'member' THEN
    -- A desk sale is recorded by staff on the spot; a legacy order was copied in.
    RETURN NEW;
  END IF;

  v_amount := to_char(o.total_amount, 'FM999,999,999');

  -- Staff alerts
  IF NEW.event IN ('placed', 'proof_submitted') THEN
    SELECT COALESCE(NULLIF(btrim(u.full_name), ''), u.email, 'A member') INTO v_buyer
      FROM public.users u WHERE u.id = o.user_id;
    IF NEW.event = 'placed' THEN
      SELECT string_agg(l.quantity || '× ' || l.product_name_snapshot
                        || COALESCE(' (' || NULLIF(public.shop_variant_label(l.size_snapshot, l.colour_snapshot), '') || ')', ''),
                        ', ' ORDER BY l.created_at, l.id)
        INTO v_items
        FROM public.shop_order_lines l
       WHERE l.order_id = o.id AND l.parent_line_id IS NULL;
      PERFORM public.shop_notify_staff(
        'New Order',
        o.order_number || ' from ' || COALESCE(v_buyer, 'A member') || ': ' || COALESCE(v_items, 'items')
          || ' — Rp ' || v_amount
          || CASE o.checkout_method WHEN 'transfer' THEN ', bank transfer.' ELSE ', pays at the desk.' END,
        '/admin/merch/orders', 'shop_orders');
    ELSE
      PERFORM public.shop_notify_staff(
        'Order Proof Uploaded',
        o.order_number || ' from ' || COALESCE(v_buyer, 'A member') || ': Rp ' || v_amount
          || '. Check the transfer and verify it.',
        '/admin/merch/orders', 'shop_orders');
    END IF;
  END IF;

  -- Member notice
  v_key := CASE NEW.event
    WHEN 'placed'    THEN CASE o.checkout_method WHEN 'transfer' THEN 'shop_order_placed' ELSE 'shop_order_reserved' END
    WHEN 'verified'  THEN 'shop_payment_verified'
    WHEN 'denied'    THEN 'shop_payment_denied'
    WHEN 'ready'     THEN 'shop_order_ready'
    WHEN 'cancelled' THEN CASE WHEN NEW.actor_id IS DISTINCT FROM o.user_id THEN 'shop_order_cancelled' END
    WHEN 'expired'   THEN 'shop_order_expired'
  END;
  IF v_key IS NULL OR o.user_id IS NULL OR NOT public.shop_can_buy(o.user_id) THEN
    RETURN NEW;
  END IF;

  v := public.render_automation(v_key, jsonb_build_object(
         'order_number', o.order_number,
         'amount', v_amount,
         'deadline', COALESCE(to_char(o.expires_on, 'Mon DD, YYYY'), ''),
         'reason', COALESCE(NULLIF(btrim(NEW.note), ''), 'no reason given')));
  IF NOT COALESCE((v ->> 'enabled')::boolean, false) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
  VALUES (o.user_id, v ->> 'title', v ->> 'message', public.shop_order_link(o.id), v_key);

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_notify_shop_order_event: % (%)', SQLERRM, SQLSTATE;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_notify_shop_order_event"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_shop_product"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_logged    integer;
  v_was_sale  boolean;
  v_is_sale   boolean;
BEGIN
  IF NOT COALESCE(NEW.is_active, false) THEN
    RETURN NEW;
  END IF;

  -- First time the product is visible: announced once, ever.
  IF TG_OP = 'INSERT' OR NOT COALESCE(OLD.is_active, false) THEN
    INSERT INTO public.notification_dispatch_log (kind, ref)
    VALUES ('shop_new_product', NEW.id::text)
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_logged = ROW_COUNT;
    IF v_logged > 0 THEN
      PERFORM public.shop_broadcast('shop_new_product',
        jsonb_build_object('product', NEW.name), '/user/merch/' || NEW.id);
    END IF;
    RETURN NEW;
  END IF;

  -- A product already on show starts a sale: once per product per Jakarta day.
  v_was_sale := public.shop_price_now(100, OLD.sale_percent, OLD.sale_ends_at) < 100;
  v_is_sale  := public.shop_price_now(100, NEW.sale_percent, NEW.sale_ends_at) < 100;
  IF v_is_sale AND NOT v_was_sale THEN
    INSERT INTO public.notification_dispatch_log (kind, ref)
    VALUES ('shop_sale_started', NEW.id::text || ':' || public.jakarta_today()::text)
    ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS v_logged = ROW_COUNT;
    IF v_logged > 0 THEN
      PERFORM public.shop_broadcast('shop_sale_started',
        jsonb_build_object(
          'product', NEW.name,
          'percent', NEW.sale_percent::text,
          'sale_until', COALESCE(' until ' || to_char((NEW.sale_ends_at AT TIME ZONE 'Asia/Jakarta')::date, 'Mon DD, YYYY'), '')),
        '/user/merch/' || NEW.id);
    END IF;
  END IF;

  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_notify_shop_product: % (%)', SQLERRM, SQLSTATE;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_notify_shop_product"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_notify_special_class"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_start time;
  v jsonb;
BEGIN
  IF NEW.session_date < (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RETURN NEW;
  END IF;
  BEGIN
    SELECT COALESCE(o.start_time, s.start_time) INTO v_start
      FROM public.class_schedule s
      LEFT JOIN public.schedule_overrides o ON o.schedule_id = s.id AND o.override_date = NEW.session_date
     WHERE s.id = NEW.schedule_id;
    v := public.render_automation('special_class_announced', jsonb_build_object(
           'label',       COALESCE(NULLIF(NEW.label, ''), 'Special Class'),
           'title',       NEW.title,
           'date',        to_char(NEW.session_date, 'FMDay, DD Mon'),
           'time',        COALESCE(to_char(v_start, 'HH24:MI') || ' WIB', ''),
           'description', COALESCE(NULLIF(NEW.description, ''), 'Open the timetable to book your spot.')));
    IF (v->>'enabled')::boolean THEN
      INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
      SELECT u.id, v->>'title', v->>'message',
             '/user/book-class?date=' || NEW.session_date || '&session=' || NEW.schedule_id,
             'special_events', 'special_class_announced'
        FROM public.users u
       WHERE public.is_member_account(u.id);
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_notify_special_class"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_populate_booking_snapshots"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_class_time   TEXT;
  v_coach_name   TEXT;
  v_format       TEXT;
  v_ov_coach_id  UUID;
  v_ov_extra_ids UUID[];
  v_cs_coach_id  UUID;
  v_cs_extra_ids UUID[];
BEGIN
  IF NEW.class_name_snapshot IS NULL THEN
    SELECT name INTO NEW.class_name_snapshot FROM classes WHERE id = NEW.class_id;
  END IF;

  IF NEW.schedule_id IS NOT NULL THEN
    SELECT so.coach_id, so.extra_coach_ids
    INTO v_ov_coach_id, v_ov_extra_ids
    FROM schedule_overrides so
    WHERE so.schedule_id = NEW.schedule_id
      AND so.override_date = NEW.booking_date
      AND NOT COALESCE(so.is_cancelled, false)
      AND COALESCE(so.override_type, '') <> 'cancelled'
    LIMIT 1;

    IF NEW.class_time_snapshot IS NULL THEN
      SELECT to_char(so.start_time::time, 'HH24:MI') || ' - ' || to_char(so.end_time::time, 'HH24:MI')
      INTO v_class_time
      FROM schedule_overrides so
      WHERE so.schedule_id = NEW.schedule_id
        AND so.override_date = NEW.booking_date
        AND so.start_time IS NOT NULL AND so.end_time IS NOT NULL
        AND NOT COALESCE(so.is_cancelled, false)
        AND COALESCE(so.override_type, '') <> 'cancelled'
      LIMIT 1;

      IF v_class_time IS NULL THEN
        SELECT to_char(cs.start_time::time, 'HH24:MI') || ' - ' || to_char(cs.end_time::time, 'HH24:MI')
        INTO v_class_time
        FROM class_schedule cs
        WHERE cs.id = NEW.schedule_id
          AND cs.start_time IS NOT NULL AND cs.end_time IS NOT NULL;
      END IF;

      NEW.class_time_snapshot := v_class_time;
    END IF;

    IF NEW.coach_name_snapshot IS NULL THEN
      SELECT nullif(btrim(sc.coach_display), '')
      INTO v_coach_name
      FROM special_classes sc
      WHERE sc.schedule_id = NEW.schedule_id
        AND sc.session_date = NEW.booking_date
      LIMIT 1;

      IF v_coach_name IS NULL
         AND (v_ov_coach_id IS NOT NULL
              OR (v_ov_extra_ids IS NOT NULL AND array_length(v_ov_extra_ids, 1) > 0)) THEN
        SELECT string_agg(c_name, ' · ' ORDER BY sort_order)
        INTO v_coach_name
        FROM (
          SELECT co.full_name AS c_name, 0 AS sort_order
          FROM coaches co WHERE co.id = v_ov_coach_id AND v_ov_coach_id IS NOT NULL
          UNION ALL
          SELECT co2.full_name, gs.idx::int
          FROM LATERAL unnest(COALESCE(v_ov_extra_ids, '{}')) WITH ORDINALITY AS gs(eid, idx)
          JOIN coaches co2 ON co2.id = gs.eid
        ) sub;
      END IF;

      IF v_coach_name IS NULL THEN
        SELECT cs.coach_id, cs.extra_coach_ids
        INTO v_cs_coach_id, v_cs_extra_ids
        FROM class_schedule cs WHERE cs.id = NEW.schedule_id;

        SELECT string_agg(c_name, ' · ' ORDER BY sort_order)
        INTO v_coach_name
        FROM (
          SELECT co.full_name AS c_name, 0 AS sort_order
          FROM coaches co WHERE co.id = v_cs_coach_id AND v_cs_coach_id IS NOT NULL
          UNION ALL
          SELECT co2.full_name, gs.idx::int
          FROM LATERAL unnest(COALESCE(v_cs_extra_ids, '{}')) WITH ORDINALITY AS gs(eid, idx)
          JOIN coaches co2 ON co2.id = gs.eid
        ) sub;
      END IF;

      NEW.coach_name_snapshot := v_coach_name;
    END IF;

    IF NEW.training_format_snapshot IS NULL THEN
      SELECT so.training_format INTO v_format
      FROM schedule_overrides so
      WHERE so.schedule_id = NEW.schedule_id
        AND so.override_date = NEW.booking_date
        AND so.training_format IS NOT NULL
        AND NOT COALESCE(so.is_cancelled, false)
        AND COALESCE(so.override_type, '') <> 'cancelled'
      LIMIT 1;

      IF v_format IS NULL THEN
        SELECT cs.training_format INTO v_format
        FROM class_schedule cs WHERE cs.id = NEW.schedule_id;
      END IF;

      IF v_format IS NULL THEN
        SELECT fn_training_format_from_class_type(c.class_type) INTO v_format
        FROM classes c WHERE c.id = NEW.class_id;
      END IF;

      NEW.training_format_snapshot := v_format;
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
$$;


ALTER FUNCTION "public"."fn_populate_booking_snapshots"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_prevent_user_belt_modification"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- Server-side service role (edge functions) is trusted to set belts.
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Admins, and moderators whose grant covers belt promotions.
  IF NOT public.can_write_admin_table(auth.uid(), 'belt_promotions') THEN
    IF NEW.belt_rank IS DISTINCT FROM OLD.belt_rank THEN
      RAISE EXCEPTION 'Users cannot modify belt rank. Contact an admin for belt promotions.';
    END IF;
    IF NEW.belt_stripes IS DISTINCT FROM OLD.belt_stripes THEN
      RAISE EXCEPTION 'Users cannot modify belt stripes. Contact an admin for promotions.';
    END IF;
    IF NEW.dan_degree IS DISTINCT FROM OLD.dan_degree THEN
      RAISE EXCEPTION 'Users cannot modify dan degree. Contact an admin for promotions.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_prevent_user_belt_modification"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."fn_prevent_user_belt_modification"() IS 'Prevents non-admin users from modifying their own belt rank, stripes, or dan degree. Only admins can change these values through the admin policy.';



CREATE OR REPLACE FUNCTION "public"."fn_prune_special_classes_on_slot_move"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.specific_date IS NULL AND NEW.day_of_week IS DISTINCT FROM OLD.day_of_week THEN
    DELETE FROM public.special_classes sc
     WHERE sc.schedule_id = NEW.id
       AND sc.session_date >= (now() AT TIME ZONE 'Asia/Jakarta')::date
       AND extract(DOW FROM sc.session_date)::int <> NEW.day_of_week;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_prune_special_classes_on_slot_move"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_queue_notification_email"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
BEGIN
  BEGIN
    PERFORM net.http_post(
      url := 'https://PROJECT_REF.supabase.co/functions/v1/send-payment-email',
      body := jsonb_build_object('notification_id', NEW.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    -- An email is a courtesy; the notification itself must never fail because of it.
    RAISE WARNING 'email not queued for notification %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."fn_queue_notification_email"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_queue_push_for_notification"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
begin
  -- Most accounts never switch push on; they cost nothing beyond this lookup.
  if not exists (select 1 from public.push_subscriptions where user_id = new.user_id) then
    return null;
  end if;

  begin
    perform net.http_post(
      url := 'https://PROJECT_REF.supabase.co/functions/v1/send-push',
      body := jsonb_build_object('notification_id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  exception when others then
    -- A push is a courtesy; the notification itself must never fail because of it.
    raise warning 'push not queued for notification %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;


ALTER FUNCTION "public"."fn_queue_push_for_notification"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_queue_welcome_email"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
BEGIN
  -- A self sign-up gets its welcome email when its registration is completed
  -- (complete_registration → announce_new_member).
  IF public.is_self_registered_account(NEW.id) THEN
    RETURN NEW;
  END IF;

  -- A coach's login is provisioned by Add Coach, not a sign-up.
  IF public.is_coach_provisioned_account(NEW.id) THEN
    RETURN NEW;
  END IF;

  -- A legacy-import placeholder address has no real inbox (src/lib/placeholderEmail.ts).
  IF NEW.email ILIKE '%@legacy.credence.local' THEN
    RETURN NEW;
  END IF;

  -- Admin-created accounts (Add Member, Import, Add Coach, managed-admin CRUD) already hand
  -- the person a temporary password directly; they did not just sign themselves up.
  IF EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = NEW.id
      AND au.raw_app_meta_data ->> 'provisioned_by' = 'admin'
  ) THEN
    RETURN NEW;
  END IF;

  BEGIN
    PERFORM net.http_post(
      url := 'https://PROJECT_REF.supabase.co/functions/v1/send-welcome-email',
      body := jsonb_build_object('user_id', NEW.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    -- A welcome email is a courtesy; sign-up must never fail because of it.
    RAISE WARNING 'welcome email not queued for user %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_queue_welcome_email"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_read_settled_invoice_notifications"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.notifications n
     SET is_read = true
   WHERE n.link_to = '/user/membership/invoices/' || NEW.id
     AND NOT coalesce(n.is_read, false)
     AND ((n.automation_key = 'payment_denied' AND NEW.status <> 'denied')
       OR (n.automation_key = 'invoice_created' AND NEW.status <> 'unpaid'));
  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."fn_read_settled_invoice_notifications"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_sanitize_portal_prefs"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  k text;
  v jsonb;
  n jsonb := '{}'::jsonb;
  p jsonb := '{}'::jsonb;
BEGIN
  IF jsonb_typeof(NEW.notification_prefs) = 'object' THEN
    FOR k, v IN SELECT * FROM jsonb_each(NEW.notification_prefs) LOOP
      IF k IN ('class_reminders', 'booking_confirmations', 'booking_changes', 'schedule_changes', 'special_events',
               'payments', 'friends', 'training_reminders', 'streak_reminders')
         AND jsonb_typeof(v) = 'boolean' THEN
        n := n || jsonb_build_object(k, v);
      ELSIF k = 'popup_mode' AND jsonb_typeof(v) = 'string' AND (v #>> '{}') IN ('full', 'compact', 'off') THEN
        n := n || jsonb_build_object(k, v);
      END IF;
    END LOOP;
  END IF;
  IF jsonb_typeof(NEW.privacy_prefs) = 'object' THEN
    FOR k, v IN SELECT * FROM jsonb_each(NEW.privacy_prefs) LOOP
      IF k IN ('photo', 'belt', 'stats', 'history', 'achievements')
         AND jsonb_typeof(v) = 'string' AND (v #>> '{}') IN ('friends', 'members', 'only_me') THEN
        p := p || jsonb_build_object(k, v);
      ELSIF k = 'find' AND jsonb_typeof(v) = 'string' AND (v #>> '{}') IN ('members', 'none') THEN
        p := p || jsonb_build_object(k, v);
      ELSIF k IN ('lists', 'requests') AND jsonb_typeof(v) = 'boolean' THEN
        p := p || jsonb_build_object(k, v);
      END IF;
    END LOOP;
  END IF;
  NEW.notification_prefs := n;
  NEW.privacy_prefs := p;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_sanitize_portal_prefs"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_set_notification_link"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- Only in-app paths are kept; anything else is replaced by the derived link.
  IF NEW.link_to IS NULL OR NEW.link_to !~ '^/[^/]' THEN
    NEW.link_to := public.notification_default_link(NEW.user_id, NEW.title, NEW.message);
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_set_notification_link"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_special_class_announcement"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  BEGIN
    PERFORM public.sync_special_class_announcement(NEW.id);
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_special_class_announcement"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_special_class_announcement_from_override"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_row public.schedule_overrides%ROWTYPE;
  v_id  uuid;
BEGIN
  v_row := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  BEGIN
    SELECT sc.id INTO v_id
      FROM public.special_classes sc
     WHERE sc.schedule_id = v_row.schedule_id
       AND sc.session_date = v_row.override_date;
    IF v_id IS NOT NULL THEN
      PERFORM public.sync_special_class_announcement(v_id);
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."fn_special_class_announcement_from_override"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_special_class_announcement_from_slot"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_id uuid;
BEGIN
  BEGIN
    FOR v_id IN
      SELECT sc.id
        FROM public.special_classes sc
       WHERE sc.schedule_id = NEW.id
         AND sc.session_date >= (now() AT TIME ZONE 'Asia/Jakarta')::date
    LOOP
      PERFORM public.sync_special_class_announcement(v_id);
    END LOOP;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_special_class_announcement_from_slot"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_special_class_name_snapshot"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.class_name_snapshot IS NULL AND NEW.schedule_id IS NOT NULL THEN
    SELECT sc.title INTO NEW.class_name_snapshot
      FROM public.special_classes sc
     WHERE sc.schedule_id = NEW.schedule_id
       AND sc.session_date = CASE TG_TABLE_NAME
                               WHEN 'bookings' THEN (to_jsonb(NEW)->>'booking_date')::date
                               ELSE (to_jsonb(NEW)->>'session_date')::date
                             END;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_special_class_name_snapshot"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_sync_coach_login_access"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- A login detached from this profile: lift the lock this profile put on it, unless the
  -- login still holds another inactive coach profile.
  IF TG_OP = 'UPDATE' AND OLD.user_id IS NOT NULL AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    UPDATE auth.users au
       SET banned_until = NULL
     WHERE au.id = OLD.user_id
       AND au.banned_until IS NOT NULL
       AND NOT EXISTS (
         SELECT 1 FROM public.coaches c
          WHERE c.user_id = OLD.user_id AND c.id <> NEW.id AND c.is_active IS FALSE
       );
  END IF;

  IF NEW.user_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- Nothing that decides access changed.
  IF TG_OP = 'UPDATE'
     AND NEW.user_id IS NOT DISTINCT FROM OLD.user_id
     AND NEW.is_active IS NOT DISTINCT FROM OLD.is_active THEN
    RETURN NULL;
  END IF;

  IF NEW.is_active IS FALSE THEN
    UPDATE auth.users au
       SET banned_until = now() + interval '100 years'
     WHERE au.id = NEW.user_id;
    DELETE FROM auth.refresh_tokens rt WHERE rt.user_id = NEW.user_id::text;
    DELETE FROM auth.sessions s WHERE s.user_id = NEW.user_id;
  ELSE
    UPDATE auth.users au
       SET banned_until = NULL
     WHERE au.id = NEW.user_id
       AND au.banned_until IS NOT NULL;
  END IF;

  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."fn_sync_coach_login_access"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_sync_coach_role"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- Account detached from this profile (or the profile deleted): drop the role, unless
  -- that account still holds another coach profile.
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.user_id IS NOT NULL
     AND (TG_OP = 'DELETE' OR NEW.user_id IS DISTINCT FROM OLD.user_id)
  THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.coaches c
       WHERE c.user_id = OLD.user_id AND c.id <> OLD.id
    ) THEN
      DELETE FROM public.user_roles
       WHERE user_id = OLD.user_id AND role = 'coach'::public.app_role;
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.user_id IS NOT NULL THEN
    -- Written with an explicit NOT EXISTS rather than ON CONFLICT: this does not depend
    -- on user_roles carrying a UNIQUE (user_id, role) constraint.
    IF NOT EXISTS (
      SELECT 1 FROM public.user_roles
       WHERE user_id = NEW.user_id AND role = 'coach'::public.app_role
    ) THEN
      INSERT INTO public.user_roles (user_id, role)
      VALUES (NEW.user_id, 'coach'::public.app_role);
    END IF;
  END IF;

  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."fn_sync_coach_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_sync_daily_pass_remaining"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_member uuid;
  v_user   uuid;
  r        record;
  v_used   integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_member := OLD.member_id; v_user := OLD.user_id;
  ELSE
    v_member := NEW.member_id; v_user := NEW.user_id;
  END IF;

  FOR r IN
    SELECT um.id, um.start_date AS sd, um.member_id AS m, um.user_id AS u
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
    WHERE mp.plan_type = 'daily_pass'
      AND um.status = 'active'
      AND ( (v_member IS NOT NULL AND um.member_id = v_member)
            OR (v_user IS NOT NULL AND um.user_id = v_user) )
  LOOP
    SELECT count(*) INTO v_used
    FROM public.bookings b
    WHERE b.status <> 'cancelled'
      AND NOT public.is_open_session(b.schedule_id)
      AND ( (r.m IS NOT NULL AND b.member_id = r.m)
            OR (r.m IS NULL AND r.u IS NOT NULL AND b.user_id = r.u) )
      AND (r.sd IS NULL OR b.booking_date >= r.sd);

    UPDATE public.user_memberships
      SET bookings_remaining = GREATEST(1 - v_used, 0)
      WHERE id = r.id;
  END LOOP;

  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."fn_sync_daily_pass_remaining"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_sync_self_member_details"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  UPDATE public.members m SET
    weight_kg        = NEW.weight_kg,
    height_cm        = NEW.height_cm,
    institution      = NEW.institution,
    residence_area   = NEW.residence_area,
    previous_academy = NEW.previous_academy,
    referral_source  = NEW.referral_source,
    program_interest = NEW.program_interest,
    updated_at       = now()
  WHERE m.legacy_user_id = NEW.id
    AND (m.weight_kg, m.height_cm, m.institution, m.residence_area, m.previous_academy,
         m.referral_source, m.program_interest)
        IS DISTINCT FROM
        (NEW.weight_kg, NEW.height_cm, NEW.institution, NEW.residence_area, NEW.previous_academy,
         NEW.referral_source, NEW.program_interest);
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_sync_self_member_details"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_sync_trial_remaining"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_member uuid;
  v_user   uuid;
  r        record;
  v_used   integer;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_member := OLD.member_id; v_user := OLD.user_id;
  ELSE
    v_member := NEW.member_id; v_user := NEW.user_id;
  END IF;

  FOR r IN
    SELECT um.id, mp.booking_limit AS lim, um.start_date AS sd, um.end_date AS ed,
           um.member_id AS m, um.user_id AS u
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
    WHERE mp.plan_type = 'trial'
      AND um.status = 'active'
      AND ( (v_member IS NOT NULL AND um.member_id = v_member)
            OR (v_user IS NOT NULL AND um.user_id = v_user) )
  LOOP
    SELECT count(*) INTO v_used
    FROM public.bookings b
    WHERE b.status <> 'cancelled'
      AND NOT public.is_open_session(b.schedule_id)
      AND ( (r.m IS NOT NULL AND b.member_id = r.m)
            OR (r.m IS NULL AND r.u IS NOT NULL AND b.user_id = r.u) )
      AND (r.sd IS NULL OR b.booking_date >= r.sd)
      AND (r.ed IS NULL OR b.booking_date <= r.ed);

    UPDATE public.user_memberships
      SET bookings_remaining = GREATEST(COALESCE(r.lim, 0) - v_used, 0)
      WHERE id = r.id;
  END LOOP;

  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."fn_sync_trial_remaining"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_testimonials_google_review_rules"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.source = 'google_uploaded' AND COALESCE(NEW.is_published, true) THEN
    IF NULLIF(btrim(COALESCE(NEW.screenshot_url, '')), '') IS NULL THEN
      RAISE EXCEPTION 'A Google review needs its screenshot before it can show on the website.'
        USING ERRCODE = 'check_violation';
    END IF;

    IF (
      SELECT count(*)
      FROM public.testimonials t
      WHERE t.source = 'google_uploaded'
        AND COALESCE(t.is_published, true)
        AND NULLIF(btrim(COALESCE(t.screenshot_url, '')), '') IS NOT NULL
        AND t.id <> NEW.id
    ) >= 3 THEN
      RAISE EXCEPTION 'At most 3 Google reviews can show on the website. Hide one first.'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_testimonials_google_review_rules"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_training_format_from_class_type"("p" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT CASE
    WHEN p IS NULL THEN NULL
    WHEN lower(p) LIKE '%open%' THEN 'mixed'
    WHEN lower(p) LIKE '%nogi%' OR lower(p) LIKE '%no_gi%' OR lower(p) LIKE '%no-gi%' THEN 'nogi'
    WHEN lower(p) LIKE '%gi%'  OR lower(p) LIKE '%kids%' THEN 'gi'
    ELSE NULL
  END
$$;


ALTER FUNCTION "public"."fn_training_format_from_class_type"("p" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."fn_validate_special_class"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_slot  record;
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
BEGIN
  NEW.label := coalesce(nullif(btrim(NEW.label), ''), 'Special Class');
  NEW.title := btrim(NEW.title);

  SELECT day_of_week, specific_date INTO v_slot
    FROM public.class_schedule WHERE id = NEW.schedule_id;

  IF v_slot IS NULL THEN
    RAISE EXCEPTION 'That class session does not exist.' USING ERRCODE = 'no_data_found';
  END IF;

  IF v_slot.specific_date IS NOT NULL THEN
    IF v_slot.specific_date <> NEW.session_date THEN
      RAISE EXCEPTION 'That session only runs on %.', to_char(v_slot.specific_date, 'DD Mon YYYY')
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF extract(DOW FROM NEW.session_date)::int <> v_slot.day_of_week THEN
    RAISE EXCEPTION 'That class does not run on %.', to_char(NEW.session_date, 'FMDay, DD Mon YYYY')
      USING ERRCODE = 'check_violation';
  END IF;

  IF (TG_OP = 'INSERT' OR NEW.session_date IS DISTINCT FROM OLD.session_date)
     AND NEW.session_date < v_today THEN
    RAISE EXCEPTION 'A special class cannot be set on a past date.' USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."fn_validate_special_class"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_class_bookers"("p_class_id" "uuid", "p_booking_date" "date") RETURNS TABLE("user_id" "uuid", "user_full_name" "text", "profile_photo_url" "text", "belt_rank" "text", "belt_stripes" integer, "is_coach" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    u.id            AS user_id,
    u.full_name     AS user_full_name,
    CASE WHEN public.privacy_allows(u.id, auth.uid(), 'photo') THEN u.profile_photo_url END,
    CASE WHEN public.privacy_allows(u.id, auth.uid(), 'belt') THEN u.belt_rank END,
    CASE WHEN public.privacy_allows(u.id, auth.uid(), 'belt') THEN u.belt_stripes END,
    public.is_active_coach(u.id) AS is_coach
  FROM public.bookings b
  JOIN public.users u ON u.id = b.user_id
  WHERE b.class_id = p_class_id
    AND b.booking_date = p_booking_date
    AND b.status IN ('confirmed', 'attended')
    AND (
      public.has_role(auth.uid(), 'admin'::app_role)
      OR u.date_of_birth IS NULL
      OR date_part('year', age(public.jakarta_today(), u.date_of_birth)) >= 18
    )
    AND (
      u.id = auth.uid()
      OR public.has_role(auth.uid(), 'admin'::app_role)
      OR COALESCE(public.privacy_setting(u.id, 'lists')::boolean, true)
    )
  ORDER BY u.full_name;
$$;


ALTER FUNCTION "public"."get_class_bookers"("p_class_id" "uuid", "p_booking_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_class_report_metrics"("date_from" "date" DEFAULT NULL::"date", "date_to" "date" DEFAULT NULL::"date") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RETURN '{}'::jsonb;
  END IF;

  WITH filtered_bookings AS (
    SELECT b.id, b.booking_date, b.status,
      COALESCE(b.class_id, cs.class_id) AS resolved_class_id,
      cs.day_of_week, cs.start_time
    FROM bookings b
    LEFT JOIN class_schedule cs ON cs.id = b.schedule_id
    WHERE (date_from IS NULL OR b.booking_date >= date_from)
      AND (date_to IS NULL OR b.booking_date <= date_to)
  ),
  active_classes AS (
    SELECT c.id, c.name, GREATEST(COALESCE(c.max_capacity, c.capacity, 0), 0) AS class_capacity
    FROM classes c WHERE COALESCE(c.is_active, true) = true
  ),
  booking_totals AS (
    SELECT
      count(*)::int AS total_bookings,
      count(*) FILTER (WHERE status IN ('attended','checked_in'))::int AS attended_like,
      count(*) FILTER (WHERE status = 'attended')::int AS attended,
      count(*) FILTER (WHERE status = 'checked_in')::int AS checked_in,
      count(*) FILTER (WHERE status = 'no_show')::int AS no_show,
      count(*) FILTER (WHERE status = 'cancelled')::int AS cancelled
    FROM filtered_bookings
  ),
  popular_class AS (
    SELECT ac.name, count(*)::int AS booking_count
    FROM filtered_bookings fb JOIN active_classes ac ON ac.id = fb.resolved_class_id
    GROUP BY ac.name ORDER BY booking_count DESC, ac.name ASC LIMIT 1
  ),
  peak_days AS (
    SELECT
      CASE fb.day_of_week
        WHEN 0 THEN 'Sunday' WHEN 1 THEN 'Monday' WHEN 2 THEN 'Tuesday'
        WHEN 3 THEN 'Wednesday' WHEN 4 THEN 'Thursday' WHEN 5 THEN 'Friday'
        WHEN 6 THEN 'Saturday' ELSE 'Unknown' END AS day,
      count(*)::int AS count
    FROM filtered_bookings fb GROUP BY fb.day_of_week
  ),
  peak_hours AS (
    SELECT to_char(fb.start_time, 'HH12 AM') AS hour_label, fb.start_time, count(*)::int AS bookings
    FROM filtered_bookings fb WHERE fb.start_time IS NOT NULL
    GROUP BY fb.start_time, to_char(fb.start_time, 'HH12 AM')
  ),
  class_utilization AS (
    SELECT ac.id, ac.name, ac.class_capacity AS capacity, count(fb.id)::int AS booked,
      CASE WHEN ac.class_capacity > 0
        THEN round((count(fb.id)::numeric / ac.class_capacity::numeric) * 100, 1)
        ELSE 0 END AS rate
    FROM active_classes ac LEFT JOIN filtered_bookings fb ON fb.resolved_class_id = ac.id
    GROUP BY ac.id, ac.name, ac.class_capacity
  ),
  utilization_totals AS (
    SELECT COALESCE(sum(cu.capacity), 0)::int AS total_capacity,
      COALESCE(sum(cu.booked), 0)::int AS total_booked,
      count(*) FILTER (WHERE cu.booked > 0)::int AS classes_with_bookings
    FROM class_utilization cu
  ),
  day_hour_matrix AS (
    SELECT fb.day_of_week, to_char(fb.start_time, 'HH24:MI') AS start_time_str, count(*)::int AS bookings
    FROM filtered_bookings fb
    WHERE fb.day_of_week IS NOT NULL AND fb.start_time IS NOT NULL
    GROUP BY fb.day_of_week, fb.start_time
  )
  SELECT jsonb_build_object(
    'overview', jsonb_build_object(
      'total_classes', (SELECT count(*)::int FROM active_classes),
      'total_bookings', (SELECT total_bookings FROM booking_totals),
      'attendance_rate', CASE WHEN (SELECT total_bookings FROM booking_totals) > 0
        THEN round(((SELECT attended_like FROM booking_totals)::numeric / (SELECT total_bookings FROM booking_totals)::numeric) * 100, 1)
        ELSE 0 END,
      'popular_class', COALESCE((SELECT name FROM popular_class), 'N/A')
    ),
    'peak_days', COALESCE((SELECT jsonb_agg(jsonb_build_object('day', pd.day, 'count', pd.count) ORDER BY pd.count DESC, pd.day ASC) FROM peak_days pd), '[]'::jsonb),
    'class_utilization', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', cu.id, 'name', cu.name, 'capacity', cu.capacity, 'booked', cu.booked, 'rate', cu.rate) ORDER BY cu.booked DESC, cu.name ASC) FROM class_utilization cu), '[]'::jsonb),
    'peak_hours', COALESCE((SELECT jsonb_agg(jsonb_build_object('hour', ph.hour_label, 'start_time', ph.start_time, 'bookings', ph.bookings) ORDER BY ph.start_time ASC) FROM peak_hours ph), '[]'::jsonb),
    'day_hour_matrix', COALESCE((SELECT jsonb_agg(jsonb_build_object('day_of_week', dhm.day_of_week, 'start_time', dhm.start_time_str, 'bookings', dhm.bookings)) FROM day_hour_matrix dhm), '[]'::jsonb),
    'booking_status', jsonb_build_object(
      'attended', (SELECT attended FROM booking_totals),
      'checked_in', (SELECT checked_in FROM booking_totals),
      'no_show', (SELECT no_show FROM booking_totals),
      'cancelled', (SELECT cancelled FROM booking_totals)
    ),
    'insights', jsonb_build_object(
      'average_class_size', CASE WHEN (SELECT classes_with_bookings FROM utilization_totals) > 0
        THEN round((SELECT total_booked FROM utilization_totals)::numeric / (SELECT classes_with_bookings FROM utilization_totals)::numeric, 1)
        ELSE 0 END,
      'overall_capacity_utilization', CASE WHEN (SELECT total_capacity FROM utilization_totals) > 0
        THEN round((SELECT total_booked FROM utilization_totals)::numeric / (SELECT total_capacity FROM utilization_totals)::numeric * 100, 1)
        ELSE 0 END
    )
  ) INTO v_result;
  RETURN v_result;
END;
$$;


ALTER FUNCTION "public"."get_class_report_metrics"("date_from" "date", "date_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_coach_account_ids"() RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT DISTINCT c.user_id
  FROM public.coaches c
  WHERE c.user_id IS NOT NULL
    AND (
      public.is_admin_account((SELECT auth.uid()))
      OR public.has_role((SELECT auth.uid()), 'moderator')
    );
$$;


ALTER FUNCTION "public"."get_coach_account_ids"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_coach_attendance_metrics"("p_from" "date" DEFAULT NULL::"date", "p_to" "date" DEFAULT NULL::"date") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_result jsonb;
  v_from date := COALESCE(p_from, public.jakarta_today() - 30);
  v_to   date := COALESCE(p_to, public.jakarta_today());
BEGIN
  -- Admins, and moderators granted the Bookings page (admin_path_tables).
  IF NOT public.can_write_admin_table(auth.uid(), 'coach_session_attendance') THEN
    RETURN jsonb_build_object('rows', '[]'::jsonb);
  END IF;

  WITH dates AS (
    SELECT d::date AS session_date
      FROM generate_series(v_from, v_to, interval '1 day') d
  ),
  occurrences AS (
    SELECT
      cs.id AS schedule_id,
      dt.session_date,
      COALESCE(so.coach_id, cs.coach_id) AS main_coach,
      COALESCE(so.extra_coach_ids, cs.extra_coach_ids, ARRAY[]::uuid[]) AS extra_coaches,
      COALESCE(so.start_time, cs.start_time) AS start_time,
      COALESCE(so.end_time, cs.end_time) AS end_time,
      COALESCE(so.is_cancelled, false) AS cancelled
    FROM public.class_schedule cs
    JOIN dates dt
      ON EXTRACT(DOW FROM dt.session_date)::int = cs.day_of_week
      -- A one-time session runs on its own date only, not every matching weekday.
     AND (cs.specific_date IS NULL OR cs.specific_date = dt.session_date)
    LEFT JOIN public.schedule_overrides so
      ON so.schedule_id = cs.id AND so.override_date = dt.session_date
    WHERE COALESCE(cs.is_cancelled, false) = false
  ),
  assigned AS (
    SELECT DISTINCT
      o.schedule_id, o.session_date, o.start_time, o.end_time, c AS coach_id
    FROM occurrences o
    CROSS JOIN LATERAL unnest(ARRAY[o.main_coach] || o.extra_coaches) AS c
    WHERE NOT o.cancelled
      AND c IS NOT NULL
      AND o.start_time IS NOT NULL
      AND o.end_time IS NOT NULL
  ),
  attendance AS (
    SELECT att.*
      FROM public.coach_session_attendance att
     WHERE att.session_date BETWEEN v_from AND v_to
  ),
  sessions AS (
    SELECT
      a.coach_id,
      ((a.session_date + a.end_time) AT TIME ZONE 'Asia/Jakarta') AS ends_at,
      att.id AS attendance_id,
      att.check_in_status,
      att.checked_in_at,
      att.checked_out_at
    FROM assigned a
    LEFT JOIN attendance att
      ON att.coach_id = a.coach_id
     AND att.schedule_id = a.schedule_id
     AND att.session_date = a.session_date
    UNION ALL
    SELECT
      att.coach_id,
      att.scheduled_end_at,
      att.id,
      att.check_in_status,
      att.checked_in_at,
      att.checked_out_at
    FROM attendance att
    WHERE NOT EXISTS (
      SELECT 1 FROM assigned a
       WHERE a.coach_id = att.coach_id
         AND a.schedule_id = att.schedule_id
         AND a.session_date = att.session_date
    )
  ),
  per_coach AS (
    SELECT
      s.coach_id,
      count(*)::int AS assigned_sessions,
      count(s.attendance_id)::int AS attended,
      count(*) FILTER (WHERE s.check_in_status = 'on_time')::int AS on_time,
      count(*) FILTER (WHERE s.check_in_status = 'late')::int AS late,
      count(*) FILTER (WHERE s.attendance_id IS NULL AND s.ends_at < now())::int AS missed,
      COALESCE(
        sum(EXTRACT(EPOCH FROM (s.checked_out_at - s.checked_in_at)) / 3600.0)
          FILTER (WHERE s.checked_out_at IS NOT NULL),
        0
      )::numeric AS hours_taught
    FROM sessions s
    GROUP BY s.coach_id
  )
  SELECT jsonb_build_object(
    'rows',
    COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'coach_id', pc.coach_id,
          'coach_name', COALESCE(co.full_name, 'Coach'),
          'is_linked', (co.user_id IS NOT NULL),
          'assigned_sessions', pc.assigned_sessions,
          'attended', pc.attended,
          'on_time', pc.on_time,
          'late', pc.late,
          'missed', pc.missed,
          'hours_taught', round(pc.hours_taught, 1)
        )
        ORDER BY pc.assigned_sessions DESC, COALESCE(co.full_name, 'Coach') ASC
      )
      FROM per_coach pc
      JOIN public.coaches co ON co.id = pc.coach_id
    ), '[]'::jsonb)
  ) INTO v_result;

  RETURN v_result;
END;
$$;


ALTER FUNCTION "public"."get_coach_attendance_metrics"("p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_coach_breakdown_metrics"("date_from" "date" DEFAULT NULL::"date", "date_to" "date" DEFAULT NULL::"date") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RETURN '[]'::jsonb;
  END IF;

  WITH filtered_bookings AS (
    SELECT b.id, b.booking_date, b.status, b.class_id,
      COALESCE(b.coach_name_snapshot, 'Unassigned') AS coach_name
    FROM bookings b
    WHERE (date_from IS NULL OR b.booking_date >= date_from)
      AND (date_to IS NULL OR b.booking_date <= date_to)
  ),
  occurrence_stats AS (
    SELECT fb.coach_name, fb.booking_date, fb.class_id,
      count(*) FILTER (WHERE fb.status NOT IN ('cancelled'))::int AS booked,
      count(*) FILTER (WHERE fb.status = 'attended')::int AS attended,
      count(*) FILTER (WHERE fb.status = 'no_show')::int AS no_show_count,
      GREATEST(COALESCE(max(c.max_capacity), max(c.capacity), 0), 0) AS capacity
    FROM filtered_bookings fb LEFT JOIN classes c ON c.id = fb.class_id
    GROUP BY fb.coach_name, fb.booking_date, fb.class_id
  ),
  coach_stats AS (
    SELECT os.coach_name,
      count(*)::int AS total_occurrences,
      COALESCE(sum(os.booked), 0)::int AS total_bookings,
      COALESCE(sum(os.attended), 0)::int AS total_attended,
      COALESCE(sum(os.no_show_count), 0)::int AS total_no_show,
      CASE WHEN count(*) FILTER (WHERE os.capacity > 0) > 0
        THEN round(avg(CASE WHEN os.capacity > 0 THEN os.booked::numeric / os.capacity ELSE NULL END) * 100)
        ELSE NULL END AS avg_fill_rate,
      CASE WHEN sum(os.booked) > 0 THEN round(sum(os.attended)::numeric / sum(os.booked) * 100) ELSE NULL END AS check_in_rate,
      CASE WHEN sum(os.booked) > 0 THEN round(sum(os.no_show_count)::numeric / sum(os.booked) * 100) ELSE NULL END AS no_show_rate
    FROM occurrence_stats os GROUP BY os.coach_name
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'coach_name', cs.coach_name,
    'total_occurrences', cs.total_occurrences,
    'total_bookings', cs.total_bookings,
    'total_attended', cs.total_attended,
    'total_no_show', cs.total_no_show,
    'avg_fill_rate', cs.avg_fill_rate,
    'check_in_rate', cs.check_in_rate,
    'no_show_rate', cs.no_show_rate
  ) ORDER BY cs.total_bookings DESC, cs.coach_name ASC), '[]'::jsonb)
  INTO v_result FROM coach_stats cs;
  RETURN v_result;
END;
$$;


ALTER FUNCTION "public"."get_coach_breakdown_metrics"("date_from" "date", "date_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_friend_training"("p_user_ids" "uuid"[]) RETURNS TABLE("user_id" "uuid", "booking_date" "date", "class_name" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT b.user_id,
         b.booking_date,
         COALESCE(b.class_name_snapshot, c.name, 'Class') AS class_name
    FROM public.bookings b
    LEFT JOIN public.classes c ON c.id = b.class_id
   WHERE b.user_id = ANY (p_user_ids)
     AND b.status IN ('attended', 'checked_in')
     AND b.user_id <> auth.uid()
     AND (public.privacy_allows(b.user_id, auth.uid(), 'stats')
       OR public.privacy_allows(b.user_id, auth.uid(), 'history')
       OR public.privacy_allows(b.user_id, auth.uid(), 'achievements'));
$$;


ALTER FUNCTION "public"."get_friend_training"("p_user_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_member_family"("p_member_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_account uuid;
  v_dob     date;
  result jsonb;
BEGIN
  IF NOT (public.can_write_admin_table(auth.uid(), 'members') OR public.can_manage_member(p_member_id)) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT account_id, date_of_birth INTO v_account, v_dob FROM public.members WHERE id = p_member_id;

  SELECT jsonb_build_object(
    -- On a child: its guardians, one guardian link each.
    'guardians', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'relationship_id', g.id,
        'account_id', g.guardian_account_id,
        'member_id', gm.id,
        'full_name', COALESCE(gm.full_name, u.full_name, u.email, 'Guardian'),
        'relationship_type', g.relationship_type,
        'verification_status', g.verification_status,
        'added_by', g.added_by,
        'created_at', g.created_at,
        'decided_at', g.decided_at,
        'rejection_reason', g.rejection_reason,
        'child_date_of_birth', v_dob,
        'guardian_membership_status', public.account_membership_status(g.guardian_account_id),
        'profile_photo_url', gm.profile_photo_url,
        'belt_rank', gm.belt_rank,
        'belt_stripes', gm.belt_stripes
      ) ORDER BY g.created_at)
      FROM public.guardian_relationships g
      LEFT JOIN public.members gm ON gm.account_id = g.guardian_account_id
      LEFT JOIN public.users u ON u.id = g.guardian_account_id
      WHERE g.member_id = p_member_id
    ), '[]'::jsonb),

    -- On a guardian: its children, one guardian link each.
    'children', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'relationship_id', g.id,
        'member_id', m.id,
        'full_name', m.full_name,
        'member_type', m.member_type,
        'date_of_birth', m.date_of_birth,
        'relationship_type', g.relationship_type,
        'verification_status', g.verification_status,
        'added_by', g.added_by,
        'created_at', g.created_at,
        'decided_at', g.decided_at,
        'rejection_reason', g.rejection_reason,
        'guardian_membership_status', public.account_membership_status(v_account),
        'profile_photo_url', m.profile_photo_url,
        'belt_rank', m.belt_rank,
        'belt_stripes', m.belt_stripes
      ) ORDER BY g.created_at)
      FROM public.guardian_relationships g
      JOIN public.members m ON m.id = g.member_id
      WHERE v_account IS NOT NULL AND g.guardian_account_id = v_account
    ), '[]'::jsonb),

    'siblings', COALESCE((
      SELECT jsonb_agg(DISTINCT jsonb_build_object(
        'member_id', m.id,
        'full_name', m.full_name,
        'member_type', m.member_type,
        'profile_photo_url', m.profile_photo_url,
        'belt_rank', m.belt_rank,
        'belt_stripes', m.belt_stripes
      ))
      FROM public.guardian_relationships mine
      JOIN public.guardian_relationships sib
        ON sib.guardian_account_id = mine.guardian_account_id
       AND sib.verification_status = 'verified'
       AND sib.member_id <> p_member_id
      JOIN public.members m ON m.id = sib.member_id
      WHERE mine.member_id = p_member_id AND mine.verification_status = 'verified'
    ), '[]'::jsonb)
  ) INTO result;

  RETURN COALESCE(result, jsonb_build_object('guardians', '[]'::jsonb, 'children', '[]'::jsonb, 'siblings', '[]'::jsonb));
END;
$$;


ALTER FUNCTION "public"."get_member_family"("p_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_members_report_metrics"("date_from" "date" DEFAULT NULL::"date", "date_to" "date" DEFAULT NULL::"date") RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
with requesting_admin as (
  select case
    when auth.uid() is null then true
    else exists (
      select 1
      from user_roles ur
      where ur.user_id = auth.uid()
        and ur.role = 'admin'
    )
  end as ok
),
non_member_ids as (
  select ur.user_id from user_roles ur where ur.role in ('admin', 'moderator')
  union
  select au.user_id from admin_users au
  union
  select ama.user_id from admin_managed_accounts ama
  union
  select c.user_id from coaches c where c.user_id is not null
),
scoped_users as (
  select
    u.id,
    coalesce(u.joined_at, u.created_at::date) as joined_on,
    coalesce(u.belt_rank, 'white') as belt_rank,
    coalesce(u.is_active, true) as is_active
  from users u
  join requesting_admin ra on ra.ok
  where not exists (
    select 1
    from non_member_ids nm
    where nm.user_id = u.id
  )
    and (date_from is null or coalesce(u.joined_at, u.created_at::date) >= date_from)
    and (date_to is null or coalesce(u.joined_at, u.created_at::date) <= date_to)
),
overview as (
  select
    count(*)::int as total_members,
    count(*) filter (where su.is_active)::int as active_members,
    count(*) filter (where not su.is_active)::int as inactive_members,
    count(*)::int as new_in_range
  from scoped_users su
),
belt_distribution as (
  select
    su.belt_rank as belt,
    count(*)::int as count
  from scoped_users su
  group by su.belt_rank
  order by count desc, belt asc
),
scoped_memberships as (
  select
    um.user_id,
    um.status,
    um.end_date
  from user_memberships um
  join scoped_users su on su.id = um.user_id
),
membership_summary as (
  select
    count(*) filter (
      where lower(coalesce(sm.status, '')) = 'active'
        and sm.end_date >= public.jakarta_today()
    )::int as active_memberships,
    count(*) filter (
      where lower(coalesce(sm.status, '')) = 'expired'
        or (lower(coalesce(sm.status, '')) = 'active' and sm.end_date < public.jakarta_today())
    )::int as expired_memberships
  from scoped_memberships sm
),
month_series as (
  select
    generate_series(
      date_trunc('month', public.jakarta_today()) - interval '5 months',
      date_trunc('month', public.jakarta_today()),
      interval '1 month'
    )::date as month_start
),
monthly_growth as (
  select
    to_char(ms.month_start, 'Mon') as month,
    count(su.id)::int as count,
    ms.month_start
  from month_series ms
  left join scoped_users su
    on su.joined_on >= ms.month_start
   and su.joined_on < (ms.month_start + interval '1 month')
  group by ms.month_start
  order by ms.month_start asc
)
select jsonb_build_object(
  'overview', jsonb_build_object(
    'total_members', (select total_members from overview),
    'active_members', (select active_members from overview),
    'inactive_members', (select inactive_members from overview),
    'new_in_range', (select new_in_range from overview),
    'active_memberships', coalesce((select active_memberships from membership_summary), 0),
    'expired_memberships', coalesce((select expired_memberships from membership_summary), 0)
  ),
  'belt_distribution', coalesce(
    (select jsonb_agg(jsonb_build_object('belt', bd.belt, 'count', bd.count) order by bd.count desc, bd.belt asc) from belt_distribution bd),
    '[]'::jsonb
  ),
  'monthly_growth', coalesce(
    (select jsonb_agg(jsonb_build_object('month', mg.month, 'count', mg.count) order by mg.month_start asc) from monthly_growth mg),
    '[]'::jsonb
  )
);
$$;


ALTER FUNCTION "public"."get_members_report_metrics"("date_from" "date", "date_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_my_family"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  WITH fam AS (
    SELECT m.id, m.full_name, m.member_type, m.profile_photo_url, m.belt_rank,
           m.belt_stripes, m.date_of_birth, m.is_active,
           'self'::text AS role, 'verified'::text AS verification_status, NULL::text AS relationship_type,
           NULL::text AS rejection_reason, NULL::timestamptz AS decided_at
    FROM public.members m
    WHERE m.account_id = auth.uid()
    UNION ALL
    SELECT m.id, m.full_name, m.member_type, m.profile_photo_url, m.belt_rank,
           m.belt_stripes, m.date_of_birth, m.is_active,
           'child'::text, g.verification_status, g.relationship_type,
           g.rejection_reason, g.decided_at
    FROM public.guardian_relationships g
    JOIN public.members m ON m.id = g.member_id
    WHERE g.guardian_account_id = auth.uid()
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', f.id,
    'full_name', f.full_name,
    'member_type', f.member_type,
    'profile_photo_url', f.profile_photo_url,
    'belt_rank', f.belt_rank,
    'belt_stripes', f.belt_stripes,
    'date_of_birth', f.date_of_birth,
    'is_active', f.is_active,
    'role', f.role,
    'verification_status', f.verification_status,
    'relationship_type', f.relationship_type,
    'rejection_reason', f.rejection_reason,
    'decided_at', f.decided_at,
    'membership', (
      SELECT jsonb_build_object('plan', mp.name, 'status', um.status, 'end_date', um.end_date)
      FROM public.user_memberships um
      JOIN public.membership_plans mp ON mp.id = um.plan_id
      WHERE um.member_id = f.id AND um.status IN ('active','pending')
      ORDER BY um.created_at DESC LIMIT 1
    ),
    'next_class', (
      SELECT jsonb_build_object('date', b.booking_date, 'class', COALESCE(b.class_name_snapshot, c.name))
      FROM public.bookings b
      LEFT JOIN public.classes c ON c.id = b.class_id
      WHERE b.member_id = f.id AND b.status = 'confirmed' AND b.booking_date >= public.jakarta_today()
      ORDER BY b.booking_date ASC LIMIT 1
    )
  ) ORDER BY (f.role = 'self') DESC, f.full_name), '[]'::jsonb)
  FROM fam f;
$$;


ALTER FUNCTION "public"."get_my_family"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_profile_visibility"("p_user_id" "uuid") RETURNS TABLE("is_friend" boolean, "photo" boolean, "belt" boolean, "stats" boolean, "history" boolean, "achievements" boolean, "accepts_requests" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT public.are_friends(p_user_id, auth.uid()),
         public.privacy_allows(p_user_id, auth.uid(), 'photo'),
         public.privacy_allows(p_user_id, auth.uid(), 'belt'),
         public.privacy_allows(p_user_id, auth.uid(), 'stats'),
         public.privacy_allows(p_user_id, auth.uid(), 'history'),
         public.privacy_allows(p_user_id, auth.uid(), 'achievements'),
         COALESCE(public.privacy_setting(p_user_id, 'requests')::boolean, true);
$$;


ALTER FUNCTION "public"."get_profile_visibility"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_public_profiles"("p_ids" "uuid"[] DEFAULT NULL::"uuid"[], "p_search" "text" DEFAULT NULL::"text", "p_exclude" "uuid" DEFAULT NULL::"uuid", "p_limit" integer DEFAULT NULL::integer, "p_members_only" boolean DEFAULT false) RETURNS TABLE("id" "uuid", "full_name" "text", "profile_photo_url" "text", "belt_rank" "text", "belt_stripes" integer, "bio" "text", "created_at" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT u.id,
         u.full_name,
         CASE WHEN public.privacy_allows(u.id, auth.uid(), 'photo') THEN u.profile_photo_url END,
         CASE WHEN public.privacy_allows(u.id, auth.uid(), 'belt') THEN u.belt_rank END,
         CASE WHEN public.privacy_allows(u.id, auth.uid(), 'belt') THEN u.belt_stripes END,
         u.bio,
         u.created_at
  FROM public.users u
  WHERE (u.date_of_birth IS NULL
         OR date_part('year', age(public.jakarta_today()::timestamptz, u.date_of_birth::timestamptz)) >= 18)
    AND (p_ids IS NULL     OR u.id = ANY(p_ids))
    AND (p_search IS NULL  OR (u.full_name ILIKE '%' || p_search || '%'
                               AND (public.privacy_setting(u.id, 'find') <> 'none' OR public.are_friends(u.id, auth.uid()))))
    AND (p_exclude IS NULL OR u.id <> p_exclude)
    AND (NOT p_members_only OR (
          NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = u.id AND r.role IN ('admin', 'moderator', 'coach'))
      AND NOT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM public.coaches c WHERE c.user_id = u.id)
    ))
  ORDER BY u.full_name
  LIMIT p_limit;
$$;


ALTER FUNCTION "public"."get_public_profiles"("p_ids" "uuid"[], "p_search" "text", "p_exclude" "uuid", "p_limit" integer, "p_members_only" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_revenue_report_metrics"("date_from" "date" DEFAULT NULL::"date", "date_to" "date" DEFAULT NULL::"date", "bucket" "text" DEFAULT 'monthly'::"text") RETURNS "jsonb"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
with requesting_admin as (
  select case
    when auth.uid() is null then true
    else exists (
      select 1
      from user_roles ur
      where ur.user_id = auth.uid()
        and ur.role = 'admin'
    )
  end as ok
),
filtered_payments as (
  select
    ph.id,
    ph.amount::numeric as amount,
    ph.paid_at,
    ph.created_at,
    ph.membership_id,
    coalesce(ph.paid_at, ph.created_at) as effective_paid_at
  from payment_history ph
  join requesting_admin ra on ra.ok
  where lower(coalesce(ph.status, '')) = 'completed'
    and (date_from is null or coalesce(ph.paid_at, ph.created_at)::date >= date_from)
    and (date_to is null or coalesce(ph.paid_at, ph.created_at)::date <= date_to)
),
all_time_payments as (
  select
    coalesce(sum(ph.amount), 0)::numeric as all_time_revenue
  from payment_history ph
  join requesting_admin ra on ra.ok
  where lower(coalesce(ph.status, '')) = 'completed'
),
summary as (
  select
    coalesce(sum(fp.amount), 0)::numeric as revenue_in_range,
    count(*)::int as transactions_in_range,
    coalesce(avg(fp.amount), 0)::numeric as avg_ticket_in_range,
    (select all_time_revenue from all_time_payments) as all_time_revenue
  from filtered_payments fp
),
trend as (
  select
    case
      when lower(bucket) = 'daily' then to_char(date_trunc('day', fp.effective_paid_at), 'YYYY-MM-DD')
      when lower(bucket) = 'weekly' then 'Week of ' || to_char(date_trunc('week', fp.effective_paid_at), 'Mon DD')
      else to_char(date_trunc('month', fp.effective_paid_at), 'Mon YYYY')
    end as name,
    min(
      case
        when lower(bucket) = 'daily' then date_trunc('day', fp.effective_paid_at)
        when lower(bucket) = 'weekly' then date_trunc('week', fp.effective_paid_at)
        else date_trunc('month', fp.effective_paid_at)
      end
    ) as period_start,
    coalesce(sum(fp.amount), 0)::numeric as revenue
  from filtered_payments fp
  group by 1
  order by period_start asc
),
by_package as (
  select
    coalesce(mp.name, 'Unknown Plan') as name,
    coalesce(sum(fp.amount), 0)::numeric as value
  from filtered_payments fp
  left join user_memberships um on um.id = fp.membership_id
  left join membership_plans mp on mp.id = um.plan_id
  group by coalesce(mp.name, 'Unknown Plan')
  order by value desc, name asc
),
recent_transactions as (
  select
    fp.id,
    fp.amount,
    fp.paid_at,
    fp.created_at
  from filtered_payments fp
  order by fp.effective_paid_at desc
  limit 10
)
select jsonb_build_object(
  'summary', jsonb_build_object(
    'revenue_in_range', round((select revenue_in_range from summary), 0),
    'transactions_in_range', (select transactions_in_range from summary),
    'avg_ticket_in_range', round((select avg_ticket_in_range from summary), 0),
    'all_time_revenue', round((select all_time_revenue from summary), 0)
  ),
  'trend', coalesce(
    (select jsonb_agg(jsonb_build_object('name', t.name, 'revenue', round(t.revenue, 0)) order by t.period_start asc) from trend t),
    '[]'::jsonb
  ),
  'by_package', coalesce(
    (select jsonb_agg(jsonb_build_object('name', bp.name, 'value', round(bp.value, 0)) order by bp.value desc, bp.name asc) from by_package bp),
    '[]'::jsonb
  ),
  'recent_transactions', coalesce(
    (select jsonb_agg(jsonb_build_object('id', rt.id, 'amount', round(rt.amount, 0), 'paid_at', rt.paid_at, 'created_at', rt.created_at) order by coalesce(rt.paid_at, rt.created_at) desc) from recent_transactions rt),
    '[]'::jsonb
  )
);
$$;


ALTER FUNCTION "public"."get_revenue_report_metrics"("date_from" "date", "date_to" "date", "bucket" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_schedule_booking_counts"("p_from" "date") RETURNS TABLE("schedule_id" "uuid", "class_id" "uuid", "booking_date" "date", "booked_count" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT b.schedule_id, b.class_id, b.booking_date, COUNT(*)::bigint AS booked_count
  FROM public.bookings b
  WHERE b.booking_date >= p_from
    AND b.status IN ('confirmed', 'attended')
  GROUP BY b.schedule_id, b.class_id, b.booking_date;
$$;


ALTER FUNCTION "public"."get_schedule_booking_counts"("p_from" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_session_bookers"("p_schedule_id" "uuid", "p_booking_date" "date") RETURNS TABLE("user_id" "uuid", "user_full_name" "text", "profile_photo_url" "text", "belt_rank" "text", "belt_stripes" integer, "is_coach" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT
    u.id            AS user_id,
    u.full_name     AS user_full_name,
    CASE WHEN public.privacy_allows(u.id, auth.uid(), 'photo') THEN u.profile_photo_url END,
    CASE WHEN public.privacy_allows(u.id, auth.uid(), 'belt') THEN u.belt_rank END,
    CASE WHEN public.privacy_allows(u.id, auth.uid(), 'belt') THEN u.belt_stripes END,
    public.is_active_coach(u.id) AS is_coach
  FROM public.bookings b
  JOIN public.users u ON u.id = b.user_id
  WHERE b.schedule_id = p_schedule_id
    AND b.booking_date = p_booking_date
    AND b.status IN ('confirmed', 'attended')
    AND (
      public.has_role(auth.uid(), 'admin'::app_role)
      OR u.date_of_birth IS NULL
      OR date_part('year', age(public.jakarta_today(), u.date_of_birth)) >= 18
    )
    AND (
      u.id = auth.uid()
      OR public.has_role(auth.uid(), 'admin'::app_role)
      OR COALESCE(public.privacy_setting(u.id, 'lists')::boolean, true)
    )
  ORDER BY u.full_name;
$$;


ALTER FUNCTION "public"."get_session_bookers"("p_schedule_id" "uuid", "p_booking_date" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_staff_account_ids"() RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT DISTINCT s.user_id
  FROM (
    SELECT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('admin', 'moderator')
    UNION
    SELECT au.user_id FROM public.admin_users au
    UNION
    SELECT ama.user_id FROM public.admin_managed_accounts ama
  ) s
  WHERE s.user_id IS NOT NULL
    AND (
      public.is_admin_account((SELECT auth.uid()))
      OR public.has_role((SELECT auth.uid()), 'moderator')
    );
$$;


ALTER FUNCTION "public"."get_staff_account_ids"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."grant_admin"("p_email" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_user_id uuid;
BEGIN
  -- Block signed-in non-admins. auth.uid() IS NULL means a privileged backend
  -- context (SQL editor / service_role), which is allowed for bootstrapping.
  IF auth.uid() IS NOT NULL AND NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Only admins can grant admin privileges';
  END IF;

  SELECT id INTO v_user_id FROM public.users WHERE email = p_email;

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User "%" not found in public.users. Make sure they have signed up or been created via the Supabase dashboard first.', p_email;
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_user_id, 'admin')
  ON CONFLICT (user_id, role) DO NOTHING;

  INSERT INTO public.admin_users (user_id, role)
  VALUES (v_user_id, 'super_admin')
  ON CONFLICT (user_id) DO NOTHING;
END;
$$;


ALTER FUNCTION "public"."grant_admin"("p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_belt_rank_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Server-side service role (edge functions) is trusted to set belts.
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  -- Admins, and moderators whose grant covers belt promotions.
  IF public.can_write_admin_table(auth.uid(), 'belt_promotions') THEN
    RETURN NEW;
  END IF;
  IF OLD.belt_rank IS DISTINCT FROM NEW.belt_rank THEN
    NEW.belt_rank := OLD.belt_rank;
  END IF;
  IF OLD.belt_stripes IS DISTINCT FROM NEW.belt_stripes THEN
    NEW.belt_stripes := OLD.belt_stripes;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."guard_belt_rank_changes"() OWNER TO "postgres";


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
        NEW.cancelled_at := now();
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
    ELSE
      -- Marking absent, reversing, re-confirming: staff only.
      NEW.status := OLD.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."guard_booking_user_update"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_paid_invoice_payment_delete"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF OLD.status IN ('completed', 'verified') AND EXISTS (
    SELECT 1 FROM public.payment_invoices i WHERE i.id = OLD.invoice_id AND i.status = 'paid'
  ) THEN
    RAISE EXCEPTION 'This payment belongs to a paid invoice and cannot be deleted.';
  END IF;
  RETURN OLD;
END;
$$;


ALTER FUNCTION "public"."guard_paid_invoice_payment_delete"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_payment_history_user_insert"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- The invoice functions set this for the rows they write.
  IF current_setting('credence.invoice_rpc', true) = 'on' THEN
    RETURN NEW;
  END IF;

  -- No signed-in user: the service role, cron or the SQL editor.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  -- A full admin restoring a backup (the row still needs its invoice_id: NOT NULL + FK).
  IF public.is_admin_account(auth.uid()) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Payments are recorded through an invoice.';
END;
$$;


ALTER FUNCTION "public"."guard_payment_history_user_insert"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_plan_delete_open_invoices"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.payment_invoices i
    WHERE i.membership_plan_id = OLD.id
      AND i.status IN ('unpaid', 'waiting_verification', 'denied')
  ) THEN
    RAISE EXCEPTION 'This package still has open invoices. Cancel them before deleting the package.';
  END IF;
  RETURN OLD;
END;
$$;


ALTER FUNCTION "public"."guard_plan_delete_open_invoices"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_show_help_tools_write"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF (NEW.setting_key IN ('show_help_tools', 'show_ask')
      OR (TG_OP = 'UPDATE' AND OLD.setting_key IN ('show_help_tools', 'show_ask')))
     AND auth.uid() IS NOT NULL
     AND NOT public.is_admin_account(auth.uid())
  THEN
    RAISE EXCEPTION 'Only an admin can change Show help tools or Show Ask.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."guard_show_help_tools_write"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_user_is_active_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
      NEW.is_active := OLD.is_active;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."guard_user_is_active_changes"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guardian_link_reject_impact"("p_relationship_id" "uuid") RETURNS integer
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member  uuid;
  v_child   boolean;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'guardian_relationships') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to change guardian verification';
  END IF;

  SELECT g.member_id, (m.account_id IS NULL)
    INTO v_member, v_child
    FROM public.guardian_relationships g
    JOIN public.members m ON m.id = g.member_id
   WHERE g.id = p_relationship_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Guardian link not found';
  END IF;

  IF NOT v_child OR EXISTS (
       SELECT 1 FROM public.guardian_relationships g
        WHERE g.member_id = v_member
          AND g.id <> p_relationship_id
          AND g.verification_status = 'verified'
     ) THEN
    RETURN 0;
  END IF;

  RETURN (SELECT count(*)::int FROM public.member_unstarted_booking_ids(v_member));
END; $$;


ALTER FUNCTION "public"."guardian_link_reject_impact"("p_relationship_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_meta jsonb := COALESCE(NEW.raw_user_meta_data, '{}'::jsonb);
  v_app  jsonb := COALESCE(NEW.raw_app_meta_data, '{}'::jsonb);
  v_dob date;
  v_member uuid;
  v_plan uuid;
BEGIN
  IF COALESCE(v_app ->> 'provisioned_by', '') <> 'admin'
     AND COALESCE(v_app ->> 'account_type', '') <> 'coach'
     AND EXISTS (
       SELECT 1 FROM public.site_settings
       WHERE setting_key = 'allow_registrations'
         AND lower(btrim(setting_value, ' "')) = 'false'
     ) THEN
    RAISE EXCEPTION 'New registrations are closed at the moment.'
      USING ERRCODE = 'check_violation';
  END IF;

  BEGIN
    v_dob := NULLIF(TRIM(v_meta ->> 'date_of_birth'), '')::date;
    IF v_dob < DATE '1900-01-01' OR v_dob > public.jakarta_today() THEN
      v_dob := NULL;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    v_dob := NULL;
  END;

  IF v_dob IS NOT NULL
     AND date_part('year', age((now() AT TIME ZONE 'Asia/Jakarta')::date, v_dob)) < 18 THEN
    RAISE EXCEPTION 'Members under 18 are added by a parent or guardian, not with their own account.'
      USING ERRCODE = 'check_violation';
  END IF;

  INSERT INTO public.users (
    id, email, full_name,
    phone, date_of_birth, gender, experience_level, first_time_bjj, declared_belt,
    emergency_contact_name, emergency_contact_phone,
    weight_kg, height_cm, institution, residence_area, previous_academy, referral_source, program_interest
  )
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NULLIF(TRIM(v_meta ->> 'full_name'), ''), split_part(NEW.email, '@', 1)),
    LEFT(NULLIF(TRIM(v_meta ->> 'phone'), ''), 30),
    v_dob,
    CASE WHEN v_meta ->> 'gender' IN ('male', 'female') THEN v_meta ->> 'gender' END,
    CASE
      WHEN v_meta ->> 'experience_level' IN ('beginner', 'some_experience', 'intermediate', 'advanced')
        THEN v_meta ->> 'experience_level'
      ELSE 'beginner'
    END,
    CASE WHEN jsonb_typeof(v_meta -> 'first_time_bjj') = 'boolean'
      THEN (v_meta ->> 'first_time_bjj')::boolean END,
    CASE WHEN lower(v_meta ->> 'declared_belt') IN ('white', 'blue', 'purple', 'brown', 'black', 'coral', 'red')
      THEN lower(v_meta ->> 'declared_belt') END,
    LEFT(NULLIF(TRIM(v_meta ->> 'emergency_contact_name'), ''), 100),
    LEFT(NULLIF(TRIM(v_meta ->> 'emergency_contact_phone'), ''), 30),
    public.profile_number(v_meta ->> 'weight_kg', 5, 300),
    public.profile_number(v_meta ->> 'height_cm', 50, 250),
    public.profile_text(v_meta ->> 'institution', 120),
    public.profile_text(v_meta ->> 'residence_area', 120),
    public.profile_text(v_meta ->> 'previous_academy', 120),
    public.profile_text(v_meta ->> 'referral_source', 200),
    public.profile_program(v_meta ->> 'program_interest')
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  SELECT NEW.id, 'user'
  WHERE NOT EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = NEW.id AND ur.role = 'user');

  SELECT m.id INTO v_member FROM public.members m WHERE m.legacy_user_id = NEW.id LIMIT 1;
  IF v_member IS NOT NULL THEN
    IF v_meta ? 'medical_notes' THEN
      UPDATE public.members SET medical_notes = public.profile_text(v_meta ->> 'medical_notes', 1000)
       WHERE id = v_member;
    END IF;
    IF NULLIF(btrim(v_meta ->> 'terms_version'), '') IS NOT NULL THEN
      PERFORM public.record_membership_agreement(v_member, NEW.id, left(btrim(v_meta ->> 'terms_version'), 20), 'signup');
    END IF;
  END IF;

  IF v_member IS NOT NULL AND (v_meta ? 'requested_plan_id' OR v_meta ->> 'program_interest' = 'private') THEN
    BEGIN
      v_plan := NULLIF(btrim(v_meta ->> 'requested_plan_id'), '')::uuid;
      PERFORM public.insert_package_request(NEW.id, NULL, v_plan, v_meta ->> 'program_interest', NULL, 'signup');
    EXCEPTION WHEN OTHERS THEN
      NULL;
    END;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_role"("_user_id" "uuid", "_role" "public"."app_role") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  )
$$;


ALTER FUNCTION "public"."has_role"("_user_id" "uuid", "_role" "public"."app_role") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."incomplete_registrations"() RETURNS TABLE("user_id" "uuid", "signup_for" "text", "created_at" timestamp with time zone)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT u.id, NULLIF(au.raw_user_meta_data ->> 'signup_for', ''), u.created_at
    FROM public.users u
    JOIN auth.users au ON au.id = u.id
   WHERE COALESCE(au.raw_app_meta_data ->> 'provisioned_by', '') <> 'admin'
     AND COALESCE(au.raw_app_meta_data ->> 'account_type', '') <> 'coach'
     -- Only the current sign-up (user_metadata.signup_flow = 2) can be half-finished on
     -- purpose; an older account is judged by its columns in the browser.
     AND COALESCE(au.raw_user_meta_data ->> 'signup_flow', '') = '2'
     AND NOT EXISTS (
       SELECT 1 FROM public.notification_dispatch_log l
        WHERE l.kind = 'registration_completed' AND l.ref = u.id::text)
     AND (
       public.is_admin_account((SELECT auth.uid()))
       OR public.has_role((SELECT auth.uid()), 'moderator')
     );
$$;


ALTER FUNCTION "public"."incomplete_registrations"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."insert_package_request"("p_user_id" "uuid", "p_child" "uuid", "p_plan_id" "uuid", "p_program" "text", "p_note" "text", "p_source" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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
    IF v_plan.plan_type = 'trial' THEN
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
$$;


ALTER FUNCTION "public"."insert_package_request"("p_user_id" "uuid", "p_child" "uuid", "p_plan_id" "uuid", "p_program" "text", "p_note" "text", "p_source" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."invoice_apply_membership"("p_invoice_id" "uuid", "p_actor" "uuid") RETURNS TABLE("membership_id" "uuid", "end_date" "date", "is_daily" boolean, "created" boolean)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_inv       public.payment_invoices%ROWTYPE;
  v_plan      public.membership_plans%ROWTYPE;
  v_today     date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_daily     boolean;
  v_months    integer;
  v_category  text;
  v_existing  public.user_memberships%ROWTYPE;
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

  v_daily    := v_plan.plan_type = 'daily_pass';
  v_months   := GREATEST(COALESCE(v_plan.duration_months, 1), 1);
  v_category := CASE WHEN lower(trim(v_plan.target_audience)) IN ('kids', 'kid', 'children') THEN 'kids' ELSE 'adults' END;

  IF NOT v_daily THEN
    SELECT max(um.end_date) INTO v_chain_end
      FROM public.user_memberships um
      LEFT JOIN public.membership_plans mp ON mp.id = um.plan_id
     WHERE um.status = 'active'
       AND COALESCE(mp.plan_type, 'monthly') NOT IN ('daily_pass', 'trial')
       AND um.end_date IS NOT NULL
       AND um.end_date >= v_today
       AND CASE WHEN v_inv.beneficiary_member_id IS NOT NULL
                THEN um.member_id = v_inv.beneficiary_member_id
                ELSE um.user_id = v_inv.user_id END;

    v_start := GREATEST(COALESCE(v_inv.start_date, v_today), v_chain_end + 1);
    v_end   := (v_start + make_interval(months => v_months))::date;

    IF v_start IS DISTINCT FROM v_inv.start_date THEN
      UPDATE public.payment_invoices SET start_date = v_start WHERE id = v_inv.id;
    END IF;

    INSERT INTO public.user_memberships (
      user_id, member_id, plan_id, category, start_date, end_date, status,
      bookings_remaining, cancellations_remaining, activated_by, activated_at
    ) VALUES (
      CASE WHEN v_inv.beneficiary_member_id IS NULL THEN v_inv.user_id END,
      v_inv.beneficiary_member_id,
      v_plan.id, v_category, v_start, v_end, 'active',
      NULL, NULL,
      p_actor, now()
    )
    RETURNING id INTO v_id;

    RETURN QUERY SELECT v_id, v_end, false, true;
    RETURN;
  END IF;

  IF v_inv.beneficiary_member_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.user_memberships um
     WHERE um.member_id = v_inv.beneficiary_member_id AND um.plan_id = v_plan.id AND um.status = 'active'
     ORDER BY um.end_date DESC NULLS LAST LIMIT 1;
  ELSE
    SELECT * INTO v_existing FROM public.user_memberships um
     WHERE um.user_id = v_inv.user_id AND um.plan_id = v_plan.id AND um.status = 'active'
     ORDER BY um.end_date DESC NULLS LAST LIMIT 1;
  END IF;

  v_end := v_inv.start_date + 1;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.user_memberships
       SET start_date = v_inv.start_date,
           end_date = v_end,
           bookings_remaining = 1,
           cancellations_remaining = 1,
           category = v_category
     WHERE id = v_existing.id;
    RETURN QUERY SELECT v_existing.id, v_end, true, false;
    RETURN;
  END IF;

  INSERT INTO public.user_memberships (
    user_id, member_id, plan_id, category, start_date, end_date, status,
    bookings_remaining, cancellations_remaining, activated_by, activated_at
  ) VALUES (
    CASE WHEN v_inv.beneficiary_member_id IS NULL THEN v_inv.user_id END,
    v_inv.beneficiary_member_id,
    v_plan.id, v_category, v_inv.start_date, v_end, 'active',
    1, 1,
    p_actor, now()
  )
  RETURNING id INTO v_id;

  RETURN QUERY SELECT v_id, v_end, true, true;
END;
$$;


ALTER FUNCTION "public"."invoice_apply_membership"("p_invoice_id" "uuid", "p_actor" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."invoice_for_member_suffix"("p_beneficiary_member_id" "uuid") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE((SELECT ' for ' || m.full_name FROM public.members m WHERE m.id = p_beneficiary_member_id), '');
$$;


ALTER FUNCTION "public"."invoice_for_member_suffix"("p_beneficiary_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."invoice_notify_member"("p_user_id" "uuid", "p_key" "text", "p_vars" "jsonb", "p_link" "text", "p_email" boolean DEFAULT true) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v jsonb;
BEGIN
  v := public.render_automation(p_key, p_vars);
  IF NOT COALESCE((v->>'enabled')::boolean, false) THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key, email_kind)
  VALUES (p_user_id, v->>'title', v->>'message', p_link, 'payments', p_key, CASE WHEN p_email THEN p_key END);
END;
$$;


ALTER FUNCTION "public"."invoice_notify_member"("p_user_id" "uuid", "p_key" "text", "p_vars" "jsonb", "p_link" "text", "p_email" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."invoice_record_registration"("p_invoice_id" "uuid", "p_payment_id" "uuid", "p_is_daily" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_inv   public.payment_invoices%ROWTYPE;
  v_count integer;
BEGIN
  SELECT * INTO v_inv FROM public.payment_invoices WHERE id = p_invoice_id;
  IF v_inv.beneficiary_member_id IS NOT NULL THEN
    SELECT count(*) INTO v_count FROM public.user_memberships WHERE member_id = v_inv.beneficiary_member_id;
  ELSE
    SELECT count(*) INTO v_count FROM public.user_memberships WHERE user_id = v_inv.user_id;
  END IF;

  INSERT INTO public.registrations (user_id, package_id, payment_id, registration_type, status)
  VALUES (
    v_inv.user_id, v_inv.membership_plan_id, p_payment_id,
    CASE WHEN v_count > 1 THEN CASE WHEN p_is_daily THEN 'daily_pass' ELSE 'renewal' END ELSE 'new_member' END,
    'active'
  );
END;
$$;


ALTER FUNCTION "public"."invoice_record_registration"("p_invoice_id" "uuid", "p_payment_id" "uuid", "p_is_daily" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."invoice_validate_target"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid") RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF p_user_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id) THEN
    RAISE EXCEPTION 'Member not found.';
  END IF;

  IF public.is_admin_account(p_user_id)
     OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_user_id AND ur.role IN ('moderator', 'coach'))
     OR EXISTS (SELECT 1 FROM public.admin_managed_accounts ama WHERE ama.user_id = p_user_id)
     OR EXISTS (SELECT 1 FROM public.coaches c WHERE c.user_id = p_user_id) THEN
    RAISE EXCEPTION 'Invoices can only be created for members.';
  END IF;

  IF p_beneficiary_member_id IS NULL THEN
    RETURN NULL;
  END IF;

  -- The account's own member row is the account itself.
  IF EXISTS (
    SELECT 1 FROM public.members m
    WHERE m.id = p_beneficiary_member_id
      AND (m.account_id = p_user_id OR m.legacy_user_id = p_user_id)
  ) THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.guardian_relationships g
    WHERE g.member_id = p_beneficiary_member_id
      AND g.guardian_account_id = p_user_id
      AND g.verification_status = 'verified'
  ) THEN
    RAISE EXCEPTION 'This child is not managed by the selected account.';
  END IF;

  RETURN p_beneficiary_member_id;
END;
$$;


ALTER FUNCTION "public"."invoice_validate_target"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_active_coach"("p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT p_user_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM public.coaches c
        WHERE c.user_id = p_user_id AND COALESCE(c.is_active, false)
     );
$$;


ALTER FUNCTION "public"."is_active_coach"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin_account"("p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT
    p_user_id IS NOT NULL
    AND (
      public.has_role(p_user_id, 'admin'::public.app_role)
      OR EXISTS (
        SELECT 1 FROM public.admin_users WHERE admin_users.user_id = p_user_id
      )
    );
$$;


ALTER FUNCTION "public"."is_admin_account"("p_user_id" "uuid") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."is_admin_account"("p_user_id" "uuid") IS 'True when the user is an admin by EITHER marker (user_roles.role = ''admin'' OR a row in admin_users). Use this in RLS policies instead of a bare has_role or an inline EXISTS(admin_users).';



CREATE OR REPLACE FUNCTION "public"."is_automation_enabled"("automation_key" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE((SELECT enabled FROM public.automation_settings WHERE key = automation_key), true);
$$;


ALTER FUNCTION "public"."is_automation_enabled"("automation_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_coach_provisioned_account"("p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users au
     WHERE au.id = p_user_id
       AND au.raw_app_meta_data->>'account_type' = 'coach'
  );
$$;


ALTER FUNCTION "public"."is_coach_provisioned_account"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_email_registered"("p_email" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_headers json;
  v_client text;
BEGIN
  IF p_email IS NULL OR TRIM(p_email) = '' THEN
    RETURN false;
  END IF;

  BEGIN
    v_headers := NULLIF(current_setting('request.headers', true), '')::json;
  EXCEPTION WHEN OTHERS THEN
    v_headers := NULL;
  END;
  v_client := COALESCE(
    NULLIF(TRIM(v_headers ->> 'cf-connecting-ip'), ''),
    NULLIF(TRIM(v_headers ->> 'x-real-ip'), ''),
    NULLIF(TRIM(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), ''),
    'unknown'
  );

  -- 20 lookups per 10 minutes per client IP keeps email enumeration expensive.
  IF NOT public.check_and_increment_rate_limit('signup-email-check:' || v_client, 20, 600) THEN
    RETURN NULL;
  END IF;

  RETURN EXISTS (SELECT 1 FROM auth.users u WHERE lower(u.email) = lower(TRIM(p_email)));
END;
$$;


ALTER FUNCTION "public"."is_email_registered"("p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_member_account"("p_user" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p_user AND r.role IN ('admin', 'moderator', 'coach'))
     AND NOT EXISTS (SELECT 1 FROM public.admin_users a WHERE a.user_id = p_user)
     AND NOT EXISTS (SELECT 1 FROM public.coaches c WHERE c.user_id = p_user);
$$;


ALTER FUNCTION "public"."is_member_account"("p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_open_session"("p_schedule_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.class_schedule cs
     WHERE cs.id = p_schedule_id AND cs.class_id IS NULL
  );
$$;


ALTER FUNCTION "public"."is_open_session"("p_schedule_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_self_registered_account"("p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users au
     WHERE au.id = p_user_id
       AND COALESCE(au.raw_app_meta_data ->> 'provisioned_by', '') <> 'admin'
       AND COALESCE(au.raw_app_meta_data ->> 'account_type', '') <> 'coach'
  );
$$;


ALTER FUNCTION "public"."is_self_registered_account"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_app_failure"("p_surface" "text", "p_kind" "text", "p_what" "text", "p_path" "text", "p_reason" "text", "p_detail" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid) THEN
    RETURN NULL;
  END IF;

  -- One caller at a time per account, so the cap holds under parallel calls.
  PERFORM pg_advisory_xact_lock(hashtextextended('app_failures:' || v_uid::text, 0));

  IF (
    SELECT count(*) FROM public.app_failures f
    WHERE f.user_id = v_uid AND f.occurred_at > now() - interval '1 hour'
  ) >= 60 THEN
    RETURN NULL;
  END IF;

  v_role := CASE
    WHEN public.is_admin_account(v_uid) THEN 'admin'
    WHEN public.has_role(v_uid, 'moderator'::app_role)
         AND EXISTS (SELECT 1 FROM public.admin_managed_accounts a WHERE a.user_id = v_uid AND a.is_active)
      THEN 'moderator'
    WHEN public.is_active_coach(v_uid) THEN 'coach'
    ELSE 'member'
  END;

  INSERT INTO public.app_failures (user_id, role, surface, kind, what, path, reason, detail)
  VALUES (
    v_uid,
    v_role,
    p_surface,
    p_kind,
    p_what,
    nullif(left(btrim(coalesce(p_path, '')), 200), ''),
    p_reason,
    nullif(left(coalesce(p_detail, ''), 500), '')
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;


ALTER FUNCTION "public"."log_app_failure"("p_surface" "text", "p_kind" "text", "p_what" "text", "p_path" "text", "p_reason" "text", "p_detail" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."log_ask_unanswered"("p_question" "text", "p_page_path" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_question text := left(btrim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g')), 300);
BEGIN
  IF v_uid IS NULL
     OR NOT (
       public.is_admin_account(v_uid)
       OR (public.has_role(v_uid, 'moderator'::app_role)
           AND EXISTS (SELECT 1 FROM public.admin_managed_accounts a WHERE a.user_id = v_uid AND a.is_active))
     )
  THEN
    RAISE EXCEPTION 'Only staff can log an Ask question.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF v_question = '' THEN
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.site_settings
    WHERE setting_key = 'show_ask' AND lower(btrim(setting_value)) = 'false'
  ) THEN
    RETURN;
  END IF;

  INSERT INTO public.ask_unanswered_questions (question, page_path)
  VALUES (v_question, nullif(left(btrim(coalesce(p_page_path, '')), 200), ''));
END;
$$;


ALTER FUNCTION "public"."log_ask_unanswered"("p_question" "text", "p_page_path" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_app_failure_recovered"("p_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR p_id IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.app_failures
  SET recovered_at = now()
  WHERE id = p_id AND user_id = v_uid AND recovered_at IS NULL;

  RETURN FOUND;
END;
$$;


ALTER FUNCTION "public"."mark_app_failure_recovered"("p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_shop_order_picked_up"("p_order_id" "uuid", "p_paid_method" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_order   public.shop_orders%ROWTYPE;
  v_method  text;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'shop_orders') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering merch orders.';
  END IF;

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;
  IF NOT (v_order.status = 'ready_for_pickup'
          OR (v_order.status = 'reserved' AND v_order.checkout_method = 'desk')) THEN
    RAISE EXCEPTION 'This order is not ready to be picked up.';
  END IF;

  IF v_order.checkout_method = 'transfer' THEN
    v_method := COALESCE(v_order.paid_method, 'transfer');
  ELSE
    IF p_paid_method IS NULL OR p_paid_method NOT IN ('cash', 'qris', 'transfer') THEN
      RAISE EXCEPTION 'Choose how the order was paid.';
    END IF;
    v_method := p_paid_method;
  END IF;

  UPDATE public.shop_orders
     SET status = 'picked_up',
         paid_method = v_method,
         paid_at = COALESCE(paid_at, now()),
         picked_up_at = now(),
         handed_over_by = v_actor,
         expires_on = NULL
   WHERE id = v_order.id;

  INSERT INTO public.shop_order_events (order_id, event, note, actor_id)
  VALUES (v_order.id, 'picked_up',
          CASE WHEN v_order.checkout_method = 'desk' THEN 'Paid: ' || v_method END, v_actor);
END;
$$;


ALTER FUNCTION "public"."mark_shop_order_picked_up"("p_order_id" "uuid", "p_paid_method" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_shop_order_ready"("p_order_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_order  public.shop_orders%ROWTYPE;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'shop_orders') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering merch orders.';
  END IF;

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;
  IF v_order.status <> 'reserved' THEN
    RAISE EXCEPTION 'Only a reserved order can be marked ready for pickup.';
  END IF;

  -- expires_on stays: a desk order not collected still expires.
  UPDATE public.shop_orders SET status = 'ready_for_pickup', ready_at = now() WHERE id = v_order.id;

  INSERT INTO public.shop_order_events (order_id, event, actor_id) VALUES (v_order.id, 'ready', v_actor);
END;
$$;


ALTER FUNCTION "public"."mark_shop_order_ready"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."member_agreements"("p_member_id" "uuid" DEFAULT NULL::"uuid") RETURNS TABLE("consent_type" "text", "policy_version" "text", "granted_at" timestamp with time zone, "withdrawn_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_member uuid := COALESCE(p_member_id, public.my_self_member_id());
BEGIN
  IF v_member IS NULL OR NOT (public.can_manage_member(v_member)
     OR public.can_write_admin_table(auth.uid(), 'users')) THEN
    RAISE EXCEPTION 'Not permitted';
  END IF;
  RETURN QUERY
  SELECT DISTINCT ON (c.consent_type) c.consent_type, c.policy_version, c.granted_at, c.withdrawn_at
    FROM public.consent_records c
   WHERE c.member_id = v_member
   ORDER BY c.consent_type, c.granted_at DESC;
END;
$$;


ALTER FUNCTION "public"."member_agreements"("p_member_id" "uuid") OWNER TO "postgres";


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
END;
$$;


ALTER FUNCTION "public"."member_booking_rule_checks"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date", "p_coach_self" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."member_check_in_rule_checks"("p_schedule_id" "uuid", "p_booking_date" "date", "p_time_snapshot" "text", "p_at" timestamp with time zone DEFAULT "now"()) RETURNS TABLE("rule" "text", "rule_order" integer, "status" "text", "message" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_starts timestamptz;
  v_ends   timestamptz;
BEGIN
  SELECT w.starts_at, w.ends_at INTO v_starts, v_ends
  FROM public.booking_session_window(p_schedule_id, p_booking_date, p_time_snapshot) w;

  -- An unknown start time refuses.
  rule := 'check_in_opened'; rule_order := 3;
  message := 'Check-in opens when your class starts.';
  status := CASE WHEN v_starts IS NULL OR p_at < v_starts THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'not_ended'; rule_order := 4;
  message := 'This class has already ended.';
  status := CASE WHEN v_ends IS NULL THEN 'skip' WHEN p_at > v_ends THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;
END;
$$;


ALTER FUNCTION "public"."member_check_in_rule_checks"("p_schedule_id" "uuid", "p_booking_date" "date", "p_time_snapshot" "text", "p_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."member_media_opt_out"("p_member_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.consent_records c
                  WHERE c.member_id = p_member_id AND c.consent_type = 'media' AND c.withdrawn_at IS NOT NULL)
     AND NOT EXISTS (SELECT 1 FROM public.consent_records c
                  WHERE c.member_id = p_member_id AND c.consent_type = 'media' AND c.withdrawn_at IS NULL);
$$;


ALTER FUNCTION "public"."member_media_opt_out"("p_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."member_recipient_accounts"("p_member_id" "uuid") RETURNS TABLE("account_id" "uuid")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT m.account_id
    FROM public.members m
    WHERE m.id = p_member_id AND m.account_id IS NOT NULL
  UNION
  SELECT g.guardian_account_id
    FROM public.guardian_relationships g
    WHERE g.member_id = p_member_id AND g.verification_status = 'verified';
$$;


ALTER FUNCTION "public"."member_recipient_accounts"("p_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."member_unstarted_booking_ids"("p_member_id" "uuid") RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT b.id
    FROM public.bookings b
   WHERE b.member_id = p_member_id
     AND b.status = 'confirmed'
     AND b.booking_date >= public.jakarta_today()
     AND COALESCE(
           (SELECT w.starts_at
              FROM public.booking_session_window(b.schedule_id, b.booking_date, b.class_time_snapshot) w),
           b.booking_date::timestamp AT TIME ZONE 'Asia/Jakarta'
         ) > now();
$$;


ALTER FUNCTION "public"."member_unstarted_booking_ids"("p_member_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."members_awaiting_payment"() RETURNS TABLE("user_id" "uuid", "member_id" "uuid", "source" "text", "status" "text", "plan_name" "text", "created_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT (
    public.can_write_admin_table(auth.uid(), 'users')
    OR public.can_write_admin_table(auth.uid(), 'payment_invoices')
  ) THEN
    RAISE EXCEPTION 'Not allowed' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
    SELECT
      CASE WHEN m.member_type = 'child' THEN NULL ELSE i.user_id END,
      CASE WHEN m.member_type = 'child' THEN m.id ELSE NULL END,
      'invoice'::text,
      i.status::text,
      i.plan_name_snapshot::text,
      i.created_at
    FROM public.payment_invoices i
    LEFT JOIN public.members m ON m.id = i.beneficiary_member_id
    WHERE i.status IN ('unpaid', 'waiting_verification', 'denied')
  UNION ALL
    SELECT
      CASE WHEN m.member_type = 'child' THEN NULL ELSE r.user_id END,
      CASE WHEN m.member_type = 'child' THEN m.id ELSE NULL END,
      'request'::text,
      r.status::text,
      COALESCE(p.name, 'Package request')::text,
      r.created_at
    FROM public.package_requests r
    LEFT JOIN public.members m ON m.id = r.beneficiary_member_id
    LEFT JOIN public.membership_plans p ON p.id = r.membership_plan_id
    WHERE r.status = 'pending';
END;
$$;


ALTER FUNCTION "public"."members_awaiting_payment"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."membership_has_successor"("p_membership_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.user_memberships m
      JOIN public.user_memberships o ON o.id <> m.id
      LEFT JOIN public.membership_plans op ON op.id = o.plan_id
     WHERE m.id = p_membership_id
       AND o.status = 'active'
       AND ( (m.member_id IS NOT NULL AND o.member_id = m.member_id)
          OR (m.member_id IS NULL AND m.user_id IS NOT NULL AND o.user_id = m.user_id) )
       AND (o.end_date IS NULL OR o.end_date >= (now() AT TIME ZONE 'Asia/Jakarta')::date)
       AND COALESCE(op.plan_type, 'monthly') <> 'daily_pass'
       AND (COALESCE(op.plan_type, 'monthly') <> 'trial' OR COALESCE(o.bookings_remaining, 0) > 0)
  );
$$;


ALTER FUNCTION "public"."membership_has_successor"("p_membership_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."moderator_can_write"("p_user_id" "uuid", "p_table" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.admin_managed_accounts a
    JOIN public.admin_path_tables m
      ON m.admin_path = ANY (
           SELECT jsonb_array_elements_text(
             CASE WHEN jsonb_typeof(a.permissions) = 'array'
                  THEN a.permissions ELSE '[]'::jsonb END)
         )
    WHERE a.user_id = p_user_id
      AND a.is_active
      AND m.table_name = p_table
      AND public.has_role(p_user_id, 'moderator'::app_role)
  );
$$;


ALTER FUNCTION "public"."moderator_can_write"("p_user_id" "uuid", "p_table" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."moderator_can_write"("p_user_id" "uuid", "p_table" "text") IS 'True when an ACTIVE moderator has been granted an admin path that writes p_table. INSERT/UPDATE only — never call this from a DELETE policy.';



CREATE OR REPLACE FUNCTION "public"."monthly_recap_figures"("p_from" "date", "p_to" "date") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  WITH counted AS (
    SELECT lower(trim(COALESCE(b.status, 'confirmed'))) AS st, b.booking_date
      FROM public.bookings b
      JOIN public.class_schedule cs ON cs.id = b.schedule_id
     WHERE b.booking_date BETWEEN p_from AND p_to
       AND NOT (
         b.user_id IS NOT NULL
         AND b.user_id IN (SELECT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('admin', 'moderator')
                           UNION SELECT au.user_id FROM public.admin_users au
                           UNION SELECT ama.user_id FROM public.admin_managed_accounts ama)
         AND NOT EXISTS (SELECT 1 FROM public.coaches c WHERE c.user_id = b.user_id)
       )
  )
  SELECT jsonb_build_object(
    'bookings',       count(*) FILTER (WHERE st <> 'cancelled'),
    'attended',       count(*) FILTER (WHERE st IN ('attended', 'checked_in')),
    'no_show',        count(*) FILTER (WHERE st = 'no_show'),
    'not_checked_in', count(*) FILTER (WHERE st NOT IN ('attended', 'checked_in', 'no_show', 'cancelled')
                                         AND booking_date < public.jakarta_today())
  )
  FROM counted;
$$;


ALTER FUNCTION "public"."monthly_recap_figures"("p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."my_self_member_id"() RETURNS "uuid"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT m.id FROM public.members m
   WHERE m.account_id = auth.uid() OR m.legacy_user_id = auth.uid()
   ORDER BY (m.member_type = 'adult') DESC, (m.legacy_user_id = auth.uid()) DESC, m.created_at
   LIMIT 1;
$$;


ALTER FUNCTION "public"."my_self_member_id"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."my_training_waiver"() RETURNS timestamp with time zone
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT c.granted_at FROM public.consent_records c
   WHERE c.member_id = public.my_self_member_id()
     AND c.consent_type = 'training_waiver' AND c.withdrawn_at IS NULL
   ORDER BY c.granted_at DESC LIMIT 1;
$$;


ALTER FUNCTION "public"."my_training_waiver"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."normalize_user_belt_rank"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NEW.belt_rank IS NULL OR btrim(NEW.belt_rank) = '' OR lower(NEW.belt_rank) = 'no_belt' THEN
    NEW.belt_rank := 'white';
  ELSE
    NEW.belt_rank := lower(NEW.belt_rank);
  END IF;

  IF NEW.declared_belt IS NULL OR btrim(NEW.declared_belt) = '' OR lower(NEW.declared_belt) = 'no_belt' THEN
    NEW.declared_belt := NEW.belt_rank;
  ELSE
    NEW.declared_belt := lower(NEW.declared_belt);
  END IF;

  IF NEW.first_time_bjj IS NULL THEN
    NEW.first_time_bjj := false;
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."normalize_user_belt_rank"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notification_category_for"("p_title" "text") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(
    (SELECT a.category
       FROM public.automation_settings a
      WHERE a.title = p_title AND a.category IS NOT NULL
      ORDER BY a.key
      LIMIT 1),
    CASE
      WHEN p_title IN ('Booking Confirmed', 'Booking Cancelled', 'Booking cancelled') THEN 'booking_confirmations'
      WHEN p_title IN ('Checked In', 'Marked Absent') THEN 'booking_changes'
      WHEN p_title IN ('Schedule Changed', 'Class Cancelled', 'Class Restored') THEN 'schedule_changes'
      WHEN p_title IN ('Payment Proof Submitted', 'Payment Approved', 'Payment Proof Denied', 'Payment Recorded', 'Membership Expiring Soon')
        OR p_title LIKE 'Membership Activated%' THEN 'payments'
    END
  );
$$;


ALTER FUNCTION "public"."notification_category_for"("p_title" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notification_default_link"("p_user_id" "uuid", "p_title" "text", "p_message" "text") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_text  text := lower(coalesce(p_title, '') || ' ' || coalesce(p_message, ''));
  v_staff boolean;
BEGIN
  v_staff := public.is_admin_account(p_user_id)
    OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_user_id AND ur.role = 'moderator')
    OR EXISTS (SELECT 1 FROM public.admin_managed_accounts ama WHERE ama.user_id = p_user_id);

  IF v_staff THEN
    IF v_text ~ '(payment|pembayaran|proof|bukti)' THEN RETURN '/admin/memberships/payments';
    ELSIF v_text ~ '(order|merch)' THEN RETURN '/admin/merch/orders';
    ELSIF v_text ~ '(book|cancel|check|class|schedule)' THEN RETURN '/admin/bookings';
    ELSIF v_text ~ '(member|signed up)' THEN RETURN '/admin/members';
    END IF;
    RETURN '/admin/notifications';
  END IF;

  IF v_text ~ '(payment|pembayaran|proof|bukti|membership|expir|renew)' THEN RETURN '/user/membership';
  ELSIF v_text ~ '(order|merch|pickup)' THEN RETURN '/user/orders';
  ELSIF v_text ~ '(belt|promot|stripe)' THEN RETURN '/user/progress';
  ELSIF v_text ~ '(book|class|schedule|cancel|check|session)' THEN RETURN '/user/schedule';
  ELSIF v_text ~ 'welcome' THEN RETURN '/dashboard';
  END IF;
  RETURN '/user/notifications';
END;
$$;


ALTER FUNCTION "public"."notification_default_link"("p_user_id" "uuid", "p_title" "text", "p_message" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notification_pref_on"("p_user" "uuid", "p_category" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(
    (SELECT (u.notification_prefs ->> p_category)::boolean FROM public.users u WHERE u.id = p_user),
    p_category <> 'streak_reminders'
  );
$$;


ALTER FUNCTION "public"."notification_pref_on"("p_user" "uuid", "p_category" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_booking_cancelled"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_class_name text; v jsonb;
BEGIN
  -- A slot deletion (booking_schedule_removed) or a session cancelled for a date
  -- (booking_session_cancelled) sends its own message; a guardian rejection sends guardian_rejected.
  IF current_setting('credence.booking_cancel_source', true) IN ('schedule_deleted', 'session_cancelled', 'guardian_rejected') THEN
    RETURN NEW;
  END IF;
  BEGIN
    IF NEW.status = 'cancelled' AND (OLD.status IS DISTINCT FROM 'cancelled') AND public.is_automation_enabled('booking_cancelled') THEN
      SELECT name INTO v_class_name FROM public.classes WHERE id = NEW.class_id;
      v := public.render_automation('booking_cancelled', jsonb_build_object(
             'class', COALESCE(v_class_name, 'class'),
             'date',  to_char(NEW.booking_date, 'Mon DD, YYYY')));
      IF (v->>'enabled')::boolean THEN
        IF NEW.user_id IS NOT NULL THEN
          INSERT INTO public.notifications (user_id, title, message)
          VALUES (NEW.user_id, v->>'title', v->>'message');
        ELSIF NEW.member_id IS NOT NULL THEN
          INSERT INTO public.notifications (user_id, title, message)
          SELECT r.account_id, v->>'title', v->>'message'
          FROM public.member_recipient_accounts(NEW.member_id) r;
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."notify_booking_cancelled"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_booking_confirmed"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_key        text;
  v_class_name text;
  v_child_name text;
  v            jsonb;
  v_child      jsonb;
BEGIN
  BEGIN
    v_key := CASE WHEN COALESCE(NEW.is_manual, false) THEN 'booking_by_admin' ELSE 'booking_confirmed' END;
    IF public.is_automation_enabled(v_key) THEN
      SELECT name INTO v_class_name FROM public.classes WHERE id = NEW.class_id;
      v_class_name := COALESCE(v_class_name, NEW.class_name_snapshot, 'class');

      v := public.render_automation(v_key, jsonb_build_object(
             'member', 'you',
             'class',  v_class_name,
             'date',   to_char(NEW.booking_date, 'Mon DD, YYYY')));
      IF (v->>'enabled')::boolean THEN
        IF NEW.user_id IS NOT NULL THEN
          INSERT INTO public.notifications (user_id, title, message, automation_key)
          VALUES (NEW.user_id, v->>'title', v->>'message', v_key);
        ELSIF NEW.member_id IS NOT NULL THEN
          -- A child's booking goes to its guardians, about the child.
          SELECT split_part(COALESCE(full_name, ''), ' ', 1) INTO v_child_name
            FROM public.members WHERE id = NEW.member_id;
          v_child := public.render_automation(v_key, jsonb_build_object(
                       'member', COALESCE(NULLIF(v_child_name, ''), 'your child'),
                       'class',  v_class_name,
                       'date',   to_char(NEW.booking_date, 'Mon DD, YYYY')));
          INSERT INTO public.notifications (user_id, title, message, automation_key)
          SELECT r.account_id, v_child->>'title', v_child->>'message', v_key
          FROM public.member_recipient_accounts(NEW.member_id) r;
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."notify_booking_confirmed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_membership_activated"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_plan_name text;
  v_key       text;
  v jsonb;
BEGIN
  BEGIN
    v_key := CASE WHEN NEW.start_date > (now() AT TIME ZONE 'Asia/Jakarta')::date
                  THEN 'membership_scheduled' ELSE 'membership_activated' END;
    IF public.is_automation_enabled(v_key) THEN
      SELECT name INTO v_plan_name FROM public.membership_plans WHERE id = NEW.plan_id;
      v := public.render_automation(v_key, jsonb_build_object(
             'plan',       COALESCE(v_plan_name, 'membership'),
             'start_date', to_char(NEW.start_date, 'Mon DD, YYYY'),
             'end_date',   to_char(NEW.end_date, 'Mon DD, YYYY')));
      IF (v->>'enabled')::boolean THEN
        IF NEW.user_id IS NOT NULL THEN
          INSERT INTO public.notifications (user_id, title, message, category, automation_key)
          VALUES (NEW.user_id, v->>'title', v->>'message', 'payments', v_key);
        ELSIF NEW.member_id IS NOT NULL THEN
          INSERT INTO public.notifications (user_id, title, message, category, automation_key)
          SELECT r.account_id, v->>'title', v->>'message', 'payments', v_key
          FROM public.member_recipient_accounts(NEW.member_id) r;
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."notify_membership_activated"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_membership_ended"("p_membership_id" "uuid", "p_key" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  m        record;
  v        jsonb;
  v_suffix text := '';
  v_sent   integer := 0;
BEGIN
  IF p_key NOT IN ('membership_expired', 'pass_used_up') THEN
    RETURN 0;
  END IF;

  SELECT um.id, um.user_id, um.member_id, um.end_date, mp.name AS plan_name
    INTO m
    FROM public.user_memberships um
    LEFT JOIN public.membership_plans mp ON mp.id = um.plan_id
   WHERE um.id = p_membership_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Once per membership; and a pass already announced as used up is not announced again when
  -- its end date passes the next morning.
  IF EXISTS (SELECT 1 FROM public.notification_dispatch_log l
              WHERE l.ref = p_membership_id::text
                AND (l.kind = p_key OR (p_key = 'membership_expired' AND l.kind = 'pass_used_up')))
     OR public.membership_has_successor(p_membership_id) THEN
    RETURN 0;
  END IF;

  -- A child's plan (no account of its own) is named in the guardian's notice.
  IF m.user_id IS NULL AND m.member_id IS NOT NULL THEN
    SELECT COALESCE(' for ' || mb.full_name, '') INTO v_suffix
      FROM public.members mb WHERE mb.id = m.member_id;
  END IF;

  v := public.render_automation(p_key, jsonb_build_object(
         'plan', COALESCE(m.plan_name, 'membership'),
         'end_date', COALESCE(to_char(m.end_date, 'Mon DD, YYYY'), ''),
         'for_member', COALESCE(v_suffix, '')));
  IF NOT COALESCE((v->>'enabled')::boolean, false) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.notification_dispatch_log (kind, ref)
  VALUES (p_key, p_membership_id::text)
  ON CONFLICT DO NOTHING;

  IF m.user_id IS NOT NULL THEN
    IF public.is_member_account(m.user_id) THEN
      INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
      VALUES (m.user_id, v->>'title', v->>'message', '/user/membership/plans', 'payments', p_key);
      v_sent := 1;
    END IF;
  ELSIF m.member_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
    SELECT ra.account_id, v->>'title', v->>'message', '/user/membership/plans', 'payments', p_key
      FROM public.member_recipient_accounts(m.member_id) ra;
    GET DIAGNOSTICS v_sent = ROW_COUNT;
  END IF;

  RETURN v_sent;
END;
$$;


ALTER FUNCTION "public"."notify_membership_ended"("p_membership_id" "uuid", "p_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_membership_expiring"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_plan_name text; v jsonb;
BEGIN
  BEGIN
    IF NEW.status = 'active' AND NEW.end_date <= (public.jakarta_today() + INTERVAL '7 days') AND NEW.end_date >= public.jakarta_today()
       AND public.is_automation_enabled('membership_expiring') THEN
      SELECT name INTO v_plan_name FROM public.membership_plans WHERE id = NEW.plan_id;
      v := public.render_automation('membership_expiring', jsonb_build_object(
             'plan', COALESCE(v_plan_name, 'membership'),
             'end_date', to_char(NEW.end_date, 'Mon DD, YYYY')));
      IF (v->>'enabled')::boolean THEN
        IF NEW.user_id IS NOT NULL THEN
          IF NOT EXISTS (SELECT 1 FROM public.notifications
                         WHERE user_id = NEW.user_id AND title = v->>'title' AND created_at::date = public.jakarta_today()) THEN
            INSERT INTO public.notifications (user_id, title, message)
            VALUES (NEW.user_id, v->>'title', v->>'message');
          END IF;
        ELSIF NEW.member_id IS NOT NULL THEN
          INSERT INTO public.notifications (user_id, title, message)
          SELECT r.account_id, v->>'title', v->>'message'
          FROM public.member_recipient_accounts(NEW.member_id) r
          WHERE NOT EXISTS (SELECT 1 FROM public.notifications n
                            WHERE n.user_id = r.account_id AND n.title = v->>'title' AND n.created_at::date = public.jakarta_today());
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."notify_membership_expiring"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_payment_recorded"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v jsonb;
BEGIN
  BEGIN
    IF public.is_automation_enabled('payment_recorded') THEN
      v := public.render_automation('payment_recorded', jsonb_build_object('amount', to_char(NEW.amount, 'FM999,999,999')));
      IF (v->>'enabled')::boolean THEN
        INSERT INTO public.notifications (user_id, title, message) VALUES (NEW.user_id, v->>'title', v->>'message');
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."notify_payment_recorded"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_unprocessed_check_ins"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_day     date := public.jakarta_today() - 1;
  v_count   integer;
  v         jsonb;
  v_report  text;
  v_sent    integer := 0;
BEGIN
  SELECT count(*) INTO v_count
    FROM public.bookings b
    JOIN public.class_schedule cs ON cs.id = b.schedule_id
   WHERE b.booking_date = v_day
     AND lower(trim(COALESCE(b.status, 'confirmed'))) NOT IN ('attended', 'checked_in', 'no_show', 'cancelled')
     -- Staff are never members; a staff account that also coaches still counts where it trains.
     AND NOT (
       b.user_id IS NOT NULL
       AND b.user_id IN (SELECT ur.user_id FROM public.user_roles ur WHERE ur.role IN ('admin', 'moderator')
                         UNION SELECT au.user_id FROM public.admin_users au
                         UNION SELECT ama.user_id FROM public.admin_managed_accounts ama)
       AND NOT EXISTS (SELECT 1 FROM public.coaches c WHERE c.user_id = b.user_id)
     );

  IF COALESCE(v_count, 0) = 0 THEN
    RETURN 0;
  END IF;

  v := public.render_automation('checkins_pending', jsonb_build_object(
    'date', to_char(v_day, 'Mon DD, YYYY'),
    'bookings', v_count || CASE WHEN v_count = 1 THEN ' booking' ELSE ' bookings' END
  ));
  IF NOT COALESCE((v ->> 'enabled')::boolean, false) THEN
    RETURN 0;
  END IF;

  -- Once per day, even if the job is run again by hand.
  INSERT INTO public.notification_dispatch_log (kind, ref) VALUES ('checkins_pending', v_day::text)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- = perSessionReportUrl(day, day, undefined, "needs_check_in") (classSessionsData.ts).
  v_report := '/admin/reports/classes/sessions?reportRange=custom&reportFrom=' || v_day
           || '&reportTo=' || v_day || '&status=needs_check_in';

  -- Admins, and active moderators whose grant covers bookings. A moderator without the Reports
  -- grant cannot open the report, so their notice opens that day in Bookings instead.
  INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
  SELECT r.user_id,
         v ->> 'title',
         v ->> 'message',
         CASE
           WHEN public.is_admin_account(r.user_id)
             OR EXISTS (SELECT 1 FROM public.admin_managed_accounts a
                         WHERE a.user_id = r.user_id AND a.is_active
                           AND jsonb_typeof(a.permissions) = 'array'
                           AND a.permissions ? '/admin/reports')
           THEN v_report
           ELSE '/admin/bookings?date=' || v_day || '&view=by_class'
         END,
         'checkins_pending'
    FROM (SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
          UNION
          SELECT ama.user_id FROM public.admin_managed_accounts ama WHERE ama.is_active) r
   WHERE public.can_write_admin_table(r.user_id, 'bookings');
  GET DIAGNOSTICS v_sent = ROW_COUNT;
  RETURN v_sent;
END;
$$;


ALTER FUNCTION "public"."notify_unprocessed_check_ins"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_welcome_member"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v jsonb;
BEGIN
  -- A self sign-up is welcomed when its registration is completed (complete_registration).
  IF public.is_self_registered_account(NEW.id) THEN
    RETURN NEW;
  END IF;

  IF public.is_coach_provisioned_account(NEW.id) THEN
    RETURN NEW;
  END IF;

  BEGIN
    v := public.render_automation('welcome_member', jsonb_build_object('member_name', COALESCE(NEW.full_name, 'there')));
    IF (v->>'enabled')::boolean THEN
      INSERT INTO public.notifications (user_id, title, message) VALUES (NEW.id, v->>'title', v->>'message');
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END; $$;


ALTER FUNCTION "public"."notify_welcome_member"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."package_request_context"("p_ids" "uuid"[]) RETURNS TABLE("request_id" "uuid", "beneficiary_dob" "date", "guardian_link_id" "uuid", "guardian_status" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;
  RETURN QUERY
  SELECT pr.id,
         CASE WHEN pr.beneficiary_member_id IS NOT NULL THEN m.date_of_birth ELSE u.date_of_birth END,
         gr.id,
         gr.verification_status
    FROM public.package_requests pr
    LEFT JOIN public.members m ON m.id = pr.beneficiary_member_id
    LEFT JOIN public.users u ON u.id = pr.user_id
    LEFT JOIN public.guardian_relationships gr
           ON pr.beneficiary_member_id IS NOT NULL
          AND gr.member_id = pr.beneficiary_member_id
          AND gr.guardian_account_id = pr.user_id
   WHERE pr.id = ANY(p_ids);
END; $$;


ALTER FUNCTION "public"."package_request_context"("p_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."payment_child_beneficiaries"("p_payment_ids" "uuid"[]) RETURNS TABLE("payment_id" "uuid", "member_id" "uuid", "member_name" "text")
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'payment_history') THEN
    RAISE EXCEPTION 'Not permitted';
  END IF;

  RETURN QUERY
  SELECT ph.id, m.id, m.full_name
    FROM public.payment_history ph
    JOIN public.members m ON m.id = ph.beneficiary_member_id
   WHERE ph.id = ANY (p_payment_ids)
     AND m.account_id IS DISTINCT FROM ph.user_id
     AND m.legacy_user_id IS DISTINCT FROM ph.user_id;
END;
$$;


ALTER FUNCTION "public"."payment_child_beneficiaries"("p_payment_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."phone_key"("p_phone" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT PARALLEL SAFE
    SET "search_path" TO 'pg_catalog'
    AS $$
  SELECT NULLIF(ltrim(CASE WHEN d LIKE '62%' THEN substr(d, 3) ELSE d END, '0'), '')
  FROM (SELECT regexp_replace(p_phone, '\D', '', 'g') AS d) s
$$;


ALTER FUNCTION "public"."phone_key"("p_phone" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."phone_key"("p_phone" "text") IS 'The comparable form of a phone number: digits after the +62 country code, leading zeros removed (mirrors localPhoneDigits in src/lib/phoneNumber.ts). NULL when there are no digits.';



CREATE OR REPLACE FUNCTION "public"."place_shop_order"("p_lines" "jsonb", "p_checkout_method" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_id      uuid;
  v_total   numeric;
  v_days    integer;
  v_limit   integer;
  v_unpaid  integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  IF NOT public.shop_can_buy(v_actor) THEN
    RAISE EXCEPTION 'Only members and coaches can order from the shop.';
  END IF;
  IF p_checkout_method IS NULL OR p_checkout_method NOT IN ('transfer', 'desk') THEN
    RAISE EXCEPTION 'Choose how you will pay.';
  END IF;

  SELECT CASE p_checkout_method WHEN 'transfer' THEN s.transfer_expiry_days ELSE s.desk_expiry_days END,
         s.max_unpaid_orders
    INTO v_days, v_limit
    FROM public.shop_settings s;

  -- Serialise one account's checkouts so two tabs cannot both pass the count; released at commit.
  PERFORM pg_advisory_xact_lock(hashtextextended('shop-unpaid:' || v_actor::text, 0));
  SELECT count(*) INTO v_unpaid
    FROM public.shop_orders o
   WHERE o.user_id = v_actor
     AND o.source <> 'desk_sale'
     AND ((o.checkout_method = 'transfer' AND o.status = 'awaiting_payment')
       OR (o.checkout_method = 'desk' AND o.status IN ('reserved', 'ready_for_pickup')));
  IF v_unpaid >= COALESCE(v_limit, 2) THEN
    RAISE EXCEPTION 'You already have the most unpaid orders allowed. Pay for or cancel one before placing another.';
  END IF;

  INSERT INTO public.shop_orders (
    order_number, user_id, source, checkout_method, status, total_amount, expires_on, created_by)
  VALUES (
    public.shop_next_order_number(), v_actor, 'member', p_checkout_method,
    CASE p_checkout_method WHEN 'transfer' THEN 'awaiting_payment' ELSE 'reserved' END,
    0, public.jakarta_today() + COALESCE(v_days, 3), v_actor)
  RETURNING id INTO v_id;

  v_total := public.shop_add_order_lines(v_id, p_lines);
  UPDATE public.shop_orders SET total_amount = v_total WHERE id = v_id;

  INSERT INTO public.shop_order_events (order_id, event, actor_id) VALUES (v_id, 'placed', v_actor);
  RETURN v_id;
END;
$$;


ALTER FUNCTION "public"."place_shop_order"("p_lines" "jsonb", "p_checkout_method" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."plan_audience_problem"("p_user_id" "uuid", "p_child" "uuid", "p_plan_id" "uuid") RETURNS "text"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_dob date;
  v_aud text;
  v_kids_person boolean;
  v_kids_plan boolean;
BEGIN
  SELECT lower(btrim(target_audience)) INTO v_aud FROM public.membership_plans WHERE id = p_plan_id;
  IF v_aud IS NULL THEN RETURN NULL; END IF;
  IF p_child IS NOT NULL THEN
    SELECT date_of_birth INTO v_dob FROM public.members WHERE id = p_child;
  ELSE
    SELECT date_of_birth INTO v_dob FROM public.users WHERE id = p_user_id;
  END IF;
  IF v_dob IS NULL THEN RETURN NULL; END IF;
  v_kids_person := date_part('year', age((now() AT TIME ZONE 'Asia/Jakarta')::date, v_dob)) < 16;
  v_kids_plan := v_aud IN ('kids', 'kid', 'children');
  IF v_kids_person = v_kids_plan THEN RETURN NULL; END IF;
  RETURN 'This package is for a different age group.';
END;
$$;


ALTER FUNCTION "public"."plan_audience_problem"("p_user_id" "uuid", "p_child" "uuid", "p_plan_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."privacy_allows"("p_owner" "uuid", "p_viewer" "uuid", "p_item" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT CASE
    WHEN p_viewer IS NULL THEN false
    WHEN p_owner = p_viewer THEN true
    WHEN public.is_admin_account(p_viewer) THEN true
    ELSE CASE public.privacy_setting(p_owner, p_item)
      WHEN 'members' THEN true
      WHEN 'friends' THEN public.are_friends(p_owner, p_viewer)
      ELSE false
    END
  END;
$$;


ALTER FUNCTION "public"."privacy_allows"("p_owner" "uuid", "p_viewer" "uuid", "p_item" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."privacy_setting"("p_user" "uuid", "p_item" "text") RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT COALESCE(
    (SELECT u.privacy_prefs ->> p_item FROM public.users u WHERE u.id = p_user),
    CASE p_item
      WHEN 'photo' THEN 'members'
      WHEN 'belt' THEN 'members'
      WHEN 'find' THEN 'members'
      WHEN 'lists' THEN 'true'
      WHEN 'requests' THEN 'true'
      ELSE 'friends'
    END
  );
$$;


ALTER FUNCTION "public"."privacy_setting"("p_user" "uuid", "p_item" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."profile_answer_key"("p_value" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT btrim(regexp_replace(lower(COALESCE(p_value, '')), '[^a-z0-9]+', ' ', 'g'));
$$;


ALTER FUNCTION "public"."profile_answer_key"("p_value" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."profile_area"("p_value" "text") RETURNS "text"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v text := public.profile_text(p_value, 120);
  k text;
  found text;
BEGIN
  IF v IS NULL THEN RETURN NULL; END IF;
  k := public.profile_answer_key(v);
  SELECT a.area INTO found
  FROM public.profile_residence_areas() a
  WHERE EXISTS (SELECT 1 FROM unnest(a.aliases) x WHERE position(' ' || x || ' ' IN ' ' || k || ' ') > 0)
  ORDER BY a.ord
  LIMIT 1;
  RETURN COALESCE(found, v);
END;
$$;


ALTER FUNCTION "public"."profile_area"("p_value" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."profile_number"("p_value" "text", "p_min" numeric, "p_max" numeric) RETURNS numeric
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
DECLARE v numeric;
BEGIN
  v := round(NULLIF(btrim(replace(COALESCE(p_value, ''), ',', '.')), '')::numeric, 1);
  IF v < p_min OR v > p_max THEN RETURN NULL; END IF;
  RETURN v;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."profile_number"("p_value" "text", "p_min" numeric, "p_max" numeric) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."profile_program"("p_value" "text") RETURNS "text"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $_$
  SELECT CASE
    WHEN btrim(p_value) IN ('drop_in', 'private') THEN btrim(p_value)
    WHEN btrim(p_value) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         AND EXISTS (SELECT 1 FROM public.classes c WHERE c.id = btrim(p_value)::uuid)
      THEN lower(btrim(p_value))
  END;
$_$;


ALTER FUNCTION "public"."profile_program"("p_value" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."profile_referral"("p_value" "text") RETURNS "text"
    LANGUAGE "plpgsql" STABLE
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v text := public.profile_text(p_value, 200);
  m text[];
  k text;
  r record;
BEGIN
  IF v IS NULL THEN RETURN NULL; END IF;
  -- Already `channel` / `channel: detail`.
  m := regexp_match(v, '^([A-Za-z_]+)\s*(?::\s*(.*))?$');
  IF m IS NOT NULL AND EXISTS (SELECT 1 FROM public.profile_referral_channels() c WHERE c.channel = lower(m[1])) THEN
    RETURN public.profile_referral_value(lower(m[1]), m[2]);
  END IF;
  -- Free text: the first channel one of whose aliases appears as whole words.
  k := public.profile_answer_key(v);
  FOR r IN SELECT * FROM public.profile_referral_channels() ORDER BY ord LOOP
    IF k = ANY (r.aliases) THEN RETURN r.channel; END IF;
    IF EXISTS (SELECT 1 FROM unnest(r.aliases) a WHERE position(' ' || a || ' ' IN ' ' || k || ' ') > 0) THEN
      RETURN public.profile_referral_value(r.channel, v);
    END IF;
  END LOOP;
  RETURN public.profile_referral_value('other', v);
END;
$_$;


ALTER FUNCTION "public"."profile_referral"("p_value" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."profile_referral_channels"() RETURNS TABLE("ord" integer, "channel" "text", "aliases" "text"[])
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  VALUES
    (1, 'friend', ARRAY['friend', 'friends', 'teman', 'temen', 'kawan', 'sahabat', 'keluarga', 'family', 'saudara', 'sodara', 'referral', 'referensi', 'rekomendasi', 'recommendation', 'recommended', 'word of mouth', 'rekan', 'colleague', 'coworker']::text[]),
    (2, 'instagram', ARRAY['instagram', 'ig', 'insta']::text[]),
    (3, 'tiktok', ARRAY['tiktok', 'tik tok']::text[]),
    (4, 'other_social', ARRAY['facebook', 'fb', 'youtube', 'twitter', 'threads', 'linkedin', 'social media', 'sosmed', 'sosial media']::text[]),
    (5, 'google', ARRAY['google', 'google search', 'google maps', 'gmaps', 'maps', 'website', 'internet', 'online', 'search']::text[]),
    (6, 'walk_by', ARRAY['walk by', 'walked by', 'walk in', 'walkin', 'lewat', 'passing by', 'lihat langsung', 'spanduk', 'banner', 'signage']::text[]),
    (7, 'event', ARRAY['event', 'seminar', 'workshop', 'tournament', 'turnamen', 'competition', 'kompetisi', 'kejuaraan', 'open mat', 'expo', 'bazaar', 'bazar']::text[]),
    (8, 'school_work', ARRAY['school', 'sekolah', 'kampus', 'campus', 'university', 'universitas', 'kuliah', 'office', 'kantor', 'company', 'perusahaan', 'workplace']::text[]),
    (9, 'other', ARRAY[]::text[])
$$;


ALTER FUNCTION "public"."profile_referral_channels"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."profile_referral_value"("p_channel" "text", "p_detail" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT CASE WHEN d = '' THEN p_channel ELSE p_channel || ': ' || d END
  FROM (SELECT btrim(left(COALESCE(public.profile_text(p_detail, 1000), ''), 120)) AS d) x;
$$;


ALTER FUNCTION "public"."profile_referral_value"("p_channel" "text", "p_detail" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."profile_residence_areas"() RETURNS TABLE("ord" integer, "area" "text", "aliases" "text"[])
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  VALUES
    (1, 'Kelapa Gading', ARRAY['kelapa gading', 'kelapagading', 'klp gading', 'bukit gading', 'gading nias']::text[]),
    (2, 'Sunter', ARRAY['sunter']::text[]),
    (3, 'Pulomas', ARRAY['pulomas', 'pulo mas']::text[]),
    (4, 'Pulo Gadung', ARRAY['pulo gadung', 'pulogadung']::text[]),
    (5, 'Rawamangun', ARRAY['rawamangun', 'rawa mangun']::text[]),
    (6, 'Cempaka Putih', ARRAY['cempaka putih', 'cempakaputih']::text[]),
    (7, 'Kemayoran', ARRAY['kemayoran']::text[]),
    (8, 'Tanjung Priok', ARRAY['tanjung priok', 'tj priok', 'priok']::text[]),
    (9, 'Pademangan / Ancol', ARRAY['pademangan', 'ancol']::text[]),
    (10, 'Pluit / Penjaringan', ARRAY['pluit', 'penjaringan', 'muara karang']::text[]),
    (11, 'PIK (Pantai Indah Kapuk)', ARRAY['pik', 'pantai indah kapuk']::text[]),
    (12, 'Cakung', ARRAY['cakung']::text[]),
    (13, 'Koja / Cilincing', ARRAY['koja', 'cilincing']::text[]),
    (14, 'Jakarta Utara (other area)', ARRAY['jakarta utara', 'jakut', 'north jakarta']::text[]),
    (15, 'Jakarta Timur (other area)', ARRAY['jakarta timur', 'jaktim', 'east jakarta']::text[]),
    (16, 'Jakarta Pusat (other area)', ARRAY['jakarta pusat', 'jakpus', 'central jakarta']::text[]),
    (17, 'Jakarta Selatan', ARRAY['jakarta selatan', 'jaksel', 'south jakarta']::text[]),
    (18, 'Jakarta Barat', ARRAY['jakarta barat', 'jakbar', 'west jakarta']::text[]),
    (19, 'Bekasi', ARRAY['bekasi']::text[]),
    (20, 'Tangerang', ARRAY['tangerang', 'tangsel', 'bsd', 'serpong', 'gading serpong', 'alam sutera', 'karawaci']::text[]),
    (21, 'Depok', ARRAY['depok']::text[]),
    (22, 'Bogor', ARRAY['bogor']::text[])
$$;


ALTER FUNCTION "public"."profile_residence_areas"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."profile_text"("p_value" "text", "p_max" integer) RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT NULLIF(left(btrim(regexp_replace(COALESCE(p_value, ''), '\s+', ' ', 'g')), p_max), '');
$$;


ALTER FUNCTION "public"."profile_text"("p_value" "text", "p_max" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."publish_session_photos"("p_ids" "uuid"[], "p_urls" "text"[], "p_title" "text", "p_category" "text" DEFAULT 'training'::"text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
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
  END LOOP;

  RETURN v_count;
END;
$_$;


ALTER FUNCTION "public"."publish_session_photos"("p_ids" "uuid"[], "p_urls" "text"[], "p_title" "text", "p_category" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_old_app_failures"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  DELETE FROM public.app_failures WHERE occurred_at < now() - interval '30 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;


ALTER FUNCTION "public"."purge_old_app_failures"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_old_ask_unanswered_questions"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  DELETE FROM public.ask_unanswered_questions WHERE asked_at < now() - interval '90 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;


ALTER FUNCTION "public"."purge_old_ask_unanswered_questions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."purge_old_notifications"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_count integer;
BEGIN
  DELETE FROM public.notifications WHERE created_at < now() - interval '14 days';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;


ALTER FUNCTION "public"."purge_old_notifications"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."queue_monthly_recap_email"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://PROJECT_REF.supabase.co/functions/v1/send-monthly-recap',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 30000
  );
END;
$$;


ALTER FUNCTION "public"."queue_monthly_recap_email"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_membership_agreement"("p_member_id" "uuid", "p_account_id" "uuid", "p_version" "text", "p_method" "text") RETURNS timestamp with time zone
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE v_type text;
BEGIN
  FOREACH v_type IN ARRAY ARRAY['terms', 'training_waiver', 'media'] LOOP
    CONTINUE WHEN v_type = 'media' AND EXISTS (
      SELECT 1 FROM public.consent_records c WHERE c.member_id = p_member_id AND c.consent_type = 'media');
    INSERT INTO public.consent_records (member_id, granted_by_account_id, consent_type, policy_version, verification_method)
    SELECT p_member_id, p_account_id, v_type, p_version, p_method
     WHERE NOT EXISTS (
       SELECT 1 FROM public.consent_records c
        WHERE c.member_id = p_member_id AND c.consent_type = v_type
          AND c.policy_version = p_version AND c.withdrawn_at IS NULL);
  END LOOP;
  RETURN now();
END;
$$;


ALTER FUNCTION "public"."record_membership_agreement"("p_member_id" "uuid", "p_account_id" "uuid", "p_version" "text", "p_method" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_shop_desk_sale"("p_user_id" "uuid", "p_walk_in_name" "text", "p_lines" "jsonb", "p_paid_method" "text", "p_note" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_name   text := NULLIF(btrim(COALESCE(p_walk_in_name, '')), '');
  v_id     uuid;
  v_total  numeric;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'shop_orders') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering merch orders.';
  END IF;
  IF (p_user_id IS NULL) = (v_name IS NULL) OR char_length(COALESCE(v_name, '')) > 120 THEN
    RAISE EXCEPTION 'Choose the member, or enter the walk-in buyer''s name.';
  END IF;
  IF p_user_id IS NOT NULL AND NOT public.shop_can_buy(p_user_id) THEN
    RAISE EXCEPTION 'Only members and coaches can order from the shop.';
  END IF;
  IF p_paid_method IS NULL OR p_paid_method NOT IN ('cash', 'qris', 'transfer') THEN
    RAISE EXCEPTION 'Choose how the order was paid.';
  END IF;

  INSERT INTO public.shop_orders (
    order_number, user_id, walk_in_name, source, checkout_method, status, paid_method,
    total_amount, paid_at, picked_up_at, handed_over_by, admin_notes, created_by)
  VALUES (
    public.shop_next_order_number(), p_user_id, CASE WHEN p_user_id IS NULL THEN v_name END,
    'desk_sale', 'desk', 'picked_up', p_paid_method,
    0, now(), now(), v_actor, NULLIF(btrim(COALESCE(p_note, '')), ''), v_actor)
  RETURNING id INTO v_id;

  v_total := public.shop_add_order_lines(v_id, p_lines);
  UPDATE public.shop_orders SET total_amount = v_total WHERE id = v_id;

  INSERT INTO public.shop_order_events (order_id, event, note, actor_id)
  VALUES (v_id, 'placed', 'Desk sale', v_actor),
         (v_id, 'picked_up', 'Paid: ' || p_paid_method, v_actor);
  RETURN v_id;
END;
$$;


ALTER FUNCTION "public"."record_shop_desk_sale"("p_user_id" "uuid", "p_walk_in_name" "text", "p_lines" "jsonb", "p_paid_method" "text", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."register_push_subscription"("p_subscription_id" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  if p_subscription_id is null or length(p_subscription_id) not between 8 and 100 then
    raise exception 'Invalid push subscription';
  end if;

  insert into public.push_subscriptions (subscription_id, user_id)
  values (p_subscription_id, auth.uid())
  on conflict (subscription_id) do update
    set user_id = excluded.user_id,
        last_seen_at = now();
end;
$$;


ALTER FUNCTION "public"."register_push_subscription"("p_subscription_id" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."remove_session_photo"("p_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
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
END;
$$;


ALTER FUNCTION "public"."remove_session_photo"("p_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."render_automation"("p_key" "text", "p_vars" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE v_title text; v_message text; v_enabled boolean; k text; val text;
BEGIN
  SELECT title, message, enabled INTO v_title, v_message, v_enabled
  FROM public.automation_settings WHERE key = p_key;
  IF NOT FOUND THEN RETURN jsonb_build_object('enabled', false); END IF;
  FOR k, val IN SELECT key, value FROM jsonb_each_text(COALESCE(p_vars, '{}'::jsonb)) LOOP
    v_title   := replace(v_title,   '{{' || k || '}}', COALESCE(val, ''));
    v_message := replace(v_message, '{{' || k || '}}', COALESCE(val, ''));
  END LOOP;
  RETURN jsonb_build_object('enabled', v_enabled, 'title', v_title, 'message', v_message);
END;
$$;


ALTER FUNCTION "public"."render_automation"("p_key" "text", "p_vars" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."request_package"("p_beneficiary_member_id" "uuid" DEFAULT NULL::"uuid", "p_plan_id" "uuid" DEFAULT NULL::"uuid", "p_program" "text" DEFAULT NULL::"text", "p_note" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_child uuid := p_beneficiary_member_id;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF v_child IS NOT NULL AND EXISTS (
       SELECT 1 FROM public.members m WHERE m.id = v_child AND (m.account_id = v_uid OR m.legacy_user_id = v_uid)) THEN
    v_child := NULL;
  END IF;
  IF v_child IS NOT NULL AND NOT EXISTS (
       SELECT 1 FROM public.guardian_relationships g
        WHERE g.member_id = v_child AND g.guardian_account_id = v_uid AND g.verification_status <> 'rejected') THEN
    RAISE EXCEPTION 'Not authorized for this member';
  END IF;
  RETURN public.insert_package_request(v_uid, v_child, p_plan_id, p_program, p_note, 'member_portal');
END;
$$;


ALTER FUNCTION "public"."request_package"("p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_program" "text", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."request_shop_stock_notice"("p_variant_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_stock  integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  IF NOT public.shop_can_buy(v_actor) THEN
    RAISE EXCEPTION 'Only members and coaches can order from the shop.';
  END IF;

  SELECT v.stock INTO v_stock
    FROM public.product_variants v JOIN public.products p ON p.id = v.product_id
   WHERE v.id = p_variant_id AND v.is_active AND COALESCE(p.is_active, false);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This item is no longer for sale.';
  END IF;
  IF v_stock > 0 THEN
    RAISE EXCEPTION 'This option is in stock. You can order it now.';
  END IF;

  INSERT INTO public.shop_stock_requests (user_id, variant_id)
  VALUES (v_actor, p_variant_id)
  ON CONFLICT ON CONSTRAINT shop_stock_requests_one_per_variant
  DO UPDATE SET notified_at = NULL, created_at = now();
END;
$$;


ALTER FUNCTION "public"."request_shop_stock_notice"("p_variant_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."resequence_gallery_display_order"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  -- Prevent recursive trigger calls from the UPDATE below.
  IF pg_trigger_depth() > 1 THEN
    RETURN NULL;
  END IF;

  WITH ranked AS (
    SELECT
      id,
      ROW_NUMBER() OVER (
        ORDER BY
          COALESCE(display_order, 2147483647),
          COALESCE(updated_at, created_at) DESC,
          created_at,
          id
      ) AS new_display_order
    FROM public.gallery
  )
  UPDATE public.gallery g
  SET display_order = ranked.new_display_order
  FROM ranked
  WHERE g.id = ranked.id
    AND g.display_order IS DISTINCT FROM ranked.new_display_order;

  RETURN NULL;
END;
$$;


ALTER FUNCTION "public"."resequence_gallery_display_order"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rls_auto_enable"() RETURNS "event_trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


ALTER FUNCTION "public"."rls_auto_enable"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_schedule_moves"("p_moves" "jsonb", "p_delete_ids" "uuid"[] DEFAULT '{}'::"uuid"[]) RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_move    jsonb;
  v_rows    integer;
  v_expect  integer;
BEGIN
  FOR v_move IN SELECT * FROM jsonb_array_elements(COALESCE(p_moves, '[]'::jsonb)) LOOP
    UPDATE public.class_schedule
       SET day_of_week = (v_move->>'day_of_week')::integer,
           start_time  = (v_move->>'start_time')::time,
           end_time    = (v_move->>'end_time')::time
     WHERE id = (v_move->>'id')::uuid;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      RAISE EXCEPTION 'Schedule slot % could not be updated', v_move->>'id' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  SELECT count(DISTINCT id) INTO v_expect FROM unnest(COALESCE(p_delete_ids, '{}')) AS id;
  IF v_expect > 0 THEN
    DELETE FROM public.class_schedule WHERE id = ANY (p_delete_ids);
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> v_expect THEN
      RAISE EXCEPTION 'Only % of % replaced slots could be deleted', v_rows, v_expect USING ERRCODE = '42501';
    END IF;
  END IF;
END;
$$;


ALTER FUNCTION "public"."save_schedule_moves"("p_moves" "jsonb", "p_delete_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_session_override"("p_dates" "date"[], "p_session" "jsonb", "p_schedule_id" "uuid" DEFAULT NULL::"uuid", "p_added_override_id" "uuid" DEFAULT NULL::"uuid", "p_replace" "jsonb" DEFAULT '[]'::"jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_class     uuid    := nullif(p_session->>'class_id', '')::uuid;
  v_coach_ids uuid[]  := ARRAY(SELECT jsonb_array_elements_text(coalesce(p_session->'coach_ids', '[]'::jsonb))::uuid);
  v_start     time    := nullif(p_session->>'start_time', '')::time;
  v_end       time    := nullif(p_session->>'end_time', '')::time;
  v_room      text    := nullif(btrim(coalesce(p_session->>'room', '')), '');
  v_cancelled boolean := coalesce((p_session->>'is_cancelled')::boolean, false);
  v_format    text    := nullif(p_session->>'training_format', '');
  v_item      jsonb;
  v_date      date;
  v_existing  uuid;
  v_i         int;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'schedule_overrides') THEN
    RAISE EXCEPTION 'Not permitted: admin access, or a sub-admin grant covering the schedule, is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_dates IS NULL OR array_length(p_dates, 1) IS NULL THEN
    RAISE EXCEPTION 'No date to save.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_class IS NULL THEN
    RAISE EXCEPTION 'Please select a class.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_start IS NULL OR v_end IS NULL OR v_end <= v_start THEN
    RAISE EXCEPTION 'The end time must be later than the start time.' USING ERRCODE = 'check_violation';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(coalesce(p_replace, '[]'::jsonb)) LOOP
    IF nullif(v_item->>'override_id', '') IS NOT NULL THEN
      UPDATE public.schedule_overrides
         SET override_type = 'cancelled', is_cancelled = true
       WHERE id = (v_item->>'override_id')::uuid;
    ELSE
      INSERT INTO public.schedule_overrides
        (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
         room, is_cancelled, training_format, override_type)
      SELECT cs.id, (v_item->>'date')::date, cs.class_id, cs.coach_id, coalesce(cs.extra_coach_ids, '{}'),
             cs.start_time, cs.end_time, cs.room, true, cs.training_format, 'cancelled'
        FROM public.class_schedule cs
       WHERE cs.id = (v_item->>'schedule_id')::uuid;
    END IF;
  END LOOP;

  IF p_schedule_id IS NOT NULL THEN
    FOREACH v_date IN ARRAY p_dates LOOP
      SELECT id INTO v_existing
        FROM public.schedule_overrides
       WHERE schedule_id = p_schedule_id AND override_date = v_date
       LIMIT 1;
      IF FOUND THEN
        UPDATE public.schedule_overrides
           SET class_id = v_class, coach_id = v_coach_ids[1],
               extra_coach_ids = coalesce(v_coach_ids[2:], '{}'),
               start_time = v_start, end_time = v_end, room = v_room,
               is_cancelled = v_cancelled, training_format = v_format, override_type = 'modified'
         WHERE id = v_existing;
      ELSE
        INSERT INTO public.schedule_overrides
          (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
           room, is_cancelled, training_format, override_type)
        VALUES
          (p_schedule_id, v_date, v_class, v_coach_ids[1], coalesce(v_coach_ids[2:], '{}'), v_start, v_end,
           v_room, v_cancelled, v_format, 'modified');
      END IF;
    END LOOP;

  ELSIF p_added_override_id IS NOT NULL THEN
    FOR v_i IN 1 .. array_length(p_dates, 1) LOOP
      IF v_i = 1 THEN
        UPDATE public.schedule_overrides
           SET override_date = p_dates[1], class_id = v_class, coach_id = v_coach_ids[1],
               extra_coach_ids = coalesce(v_coach_ids[2:], '{}'),
               start_time = v_start, end_time = v_end, room = v_room,
               is_cancelled = v_cancelled, training_format = v_format, override_type = 'added'
         WHERE id = p_added_override_id;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'The class being edited no longer exists.' USING ERRCODE = 'no_data_found';
        END IF;
      ELSE
        INSERT INTO public.schedule_overrides
          (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
           room, is_cancelled, training_format, override_type)
        VALUES
          (NULL, p_dates[v_i], v_class, v_coach_ids[1], coalesce(v_coach_ids[2:], '{}'), v_start, v_end,
           v_room, v_cancelled, v_format, 'added');
      END IF;
    END LOOP;

  ELSE
    INSERT INTO public.class_schedule
      (class_id, coach_id, extra_coach_ids, specific_date, day_of_week, start_time, end_time,
       room, is_cancelled, is_recurring, training_format)
    VALUES
      (v_class, v_coach_ids[1], coalesce(v_coach_ids[2:], '{}'), p_dates[1], extract(dow FROM p_dates[1])::int,
       v_start, v_end, v_room, v_cancelled, false, v_format);
  END IF;
END;
$$;


ALTER FUNCTION "public"."save_session_override"("p_dates" "date"[], "p_session" "jsonb", "p_schedule_id" "uuid", "p_added_override_id" "uuid", "p_replace" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_shop_product"("p_product_id" "uuid", "p_product" "jsonb", "p_variants" "jsonb", "p_items" "jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor       uuid := auth.uid();
  v_id          uuid := p_product_id;
  v_existing    public.products%ROWTYPE;
  v_is_bundle   boolean;
  v_name        text;
  v_category    text;
  v_description text;
  v_images      jsonb;
  v_active      boolean;
  v_gi          boolean;
  v_price       numeric;
  v_sale        integer;
  v_sale_ends   timestamptz;
  v_rows        jsonb;
  v_row         jsonb;
  v_ord         bigint;
  v_sent        uuid;
  v_other       uuid;
  v_size        text;
  v_colour      text;
  v_vprice      numeric;
  v_stock       integer;
  v_seen        integer;
  v_current     integer;
  v_kept        uuid[] := '{}';
  v_item_prod   public.products%ROWTYPE;
  v_fixed       uuid;
  v_qty         integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  IF NOT (public.can_write_admin_table(v_actor, 'products')
          AND public.can_write_admin_table(v_actor, 'product_variants')
          AND public.can_write_admin_table(v_actor, 'bundle_items')) THEN
    RAISE EXCEPTION 'You do not have permission to change shop products.';
  END IF;
  IF p_product IS NULL OR jsonb_typeof(p_product) <> 'object' THEN
    RAISE EXCEPTION 'The product could not be read. Reload the page and try again.';
  END IF;

  -- 1. The product's own fields
  v_name := btrim(COALESCE(p_product ->> 'name', ''));
  IF v_name = '' THEN
    RAISE EXCEPTION 'Give the product a name.';
  END IF;
  IF char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'A product name can be at most 120 characters.';
  END IF;
  v_category    := NULLIF(btrim(COALESCE(p_product ->> 'category', '')), '');
  v_description := NULLIF(btrim(COALESCE(p_product ->> 'description', '')), '');
  v_images      := CASE WHEN jsonb_typeof(p_product -> 'images') = 'array'
                        THEN (SELECT COALESCE(jsonb_agg(i), '[]'::jsonb)
                                FROM jsonb_array_elements(p_product -> 'images') i
                               WHERE jsonb_typeof(i) = 'string')
                        ELSE '[]'::jsonb END;
  IF jsonb_array_length(v_images) > 5 THEN
    RAISE EXCEPTION 'A product can have at most 5 photos.';
  END IF;
  v_active := CASE WHEN jsonb_typeof(p_product -> 'is_active') = 'boolean'
                   THEN (p_product ->> 'is_active')::boolean ELSE true END;
  v_gi     := CASE WHEN jsonb_typeof(p_product -> 'uses_gi_sizing') = 'boolean'
                   THEN (p_product ->> 'uses_gi_sizing')::boolean ELSE false END;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_existing FROM public.products WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'This product no longer exists. Reload the page.';
    END IF;
    v_is_bundle := v_existing.is_bundle;
    IF jsonb_typeof(p_product -> 'is_bundle') = 'boolean'
       AND (p_product ->> 'is_bundle')::boolean IS DISTINCT FROM v_is_bundle THEN
      RAISE EXCEPTION 'A product cannot become a bundle after it is created, or a bundle a product.';
    END IF;
  ELSE
    v_is_bundle := COALESCE(jsonb_typeof(p_product -> 'is_bundle') = 'boolean' AND (p_product ->> 'is_bundle')::boolean, false);
  END IF;

  -- Sale: a whole percentage off, until sale_ends_at (none = until it is cleared).
  IF jsonb_typeof(p_product -> 'sale_percent') = 'number' THEN
    IF (p_product ->> 'sale_percent')::numeric <> trunc((p_product ->> 'sale_percent')::numeric)
       OR (p_product ->> 'sale_percent')::numeric NOT BETWEEN 1 AND 99 THEN
      RAISE EXCEPTION 'A sale must be a whole percentage from 1 to 99.';
    END IF;
    v_sale := (p_product ->> 'sale_percent')::integer;
  ELSIF p_product ? 'sale_percent' AND jsonb_typeof(p_product -> 'sale_percent') <> 'null' THEN
    RAISE EXCEPTION 'A sale must be a whole percentage from 1 to 99.';
  END IF;
  IF v_sale IS NOT NULL AND jsonb_typeof(p_product -> 'sale_ends_at') = 'string' THEN
    v_sale_ends := (p_product ->> 'sale_ends_at')::timestamptz;
  END IF;

  IF v_is_bundle THEN
    IF jsonb_typeof(p_product -> 'price') IS DISTINCT FROM 'number'
       OR (p_product ->> 'price')::numeric <= 0 OR (p_product ->> 'price')::numeric > 1000000000 THEN
      RAISE EXCEPTION 'Set a bundle price above 0.';
    END IF;
    v_price := round((p_product ->> 'price')::numeric);
  END IF;

  -- 2. Check the variants or the items before writing anything
  IF NOT v_is_bundle THEN
    v_rows := CASE WHEN jsonb_typeof(p_variants) = 'array' THEN p_variants ELSE '[]'::jsonb END;
    IF jsonb_array_length(v_rows) = 0 THEN
      RAISE EXCEPTION 'Add at least one option with a price and stock.';
    END IF;
    IF jsonb_array_length(v_rows) > 60 THEN
      RAISE EXCEPTION 'A product can have at most 60 options.';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_rows) r WHERE jsonb_typeof(r) <> 'object') THEN
      RAISE EXCEPTION 'The product could not be read. Reload the page and try again.';
    END IF;
    IF EXISTS (
         SELECT 1 FROM jsonb_array_elements(v_rows) r
          WHERE char_length(btrim(COALESCE(r ->> 'size', ''))) > 20
             OR char_length(btrim(COALESCE(r ->> 'colour', ''))) > 40) THEN
      RAISE EXCEPTION 'A size can be at most 20 characters and a colour at most 40.';
    END IF;
    IF (SELECT count(*) <> count(DISTINCT (lower(btrim(COALESCE(r ->> 'size', ''))),
                                          lower(btrim(COALESCE(r ->> 'colour', '')))))
          FROM jsonb_array_elements(v_rows) r) THEN
      RAISE EXCEPTION 'Two options have the same size and colour.';
    END IF;
    IF EXISTS (
         SELECT 1 FROM jsonb_array_elements(v_rows) r
          WHERE jsonb_typeof(r -> 'price') IS DISTINCT FROM 'number'
             OR (r ->> 'price')::numeric <= 0 OR (r ->> 'price')::numeric > 1000000000) THEN
      RAISE EXCEPTION 'Every option needs a price above 0.';
    END IF;
    IF EXISTS (
         SELECT 1 FROM jsonb_array_elements(v_rows) r
          WHERE jsonb_typeof(r -> 'stock') IS DISTINCT FROM 'number'
             OR (r ->> 'stock')::numeric <> trunc((r ->> 'stock')::numeric)
             OR (r ->> 'stock')::numeric NOT BETWEEN 0 AND 9999
             OR (jsonb_typeof(r -> 'stock_seen') = 'number'
                 AND ((r ->> 'stock_seen')::numeric <> trunc((r ->> 'stock_seen')::numeric)
                      OR (r ->> 'stock_seen')::numeric NOT BETWEEN 0 AND 1000000))) THEN
      RAISE EXCEPTION 'Stock must be a whole number from 0 to 9999.';
    END IF;
  ELSE
    v_rows := CASE WHEN jsonb_typeof(p_items) = 'array' THEN p_items ELSE '[]'::jsonb END;
    IF jsonb_array_length(v_rows) = 0 THEN
      RAISE EXCEPTION 'A bundle needs at least one item.';
    END IF;
    IF jsonb_array_length(v_rows) > 10 THEN
      RAISE EXCEPTION 'A bundle can hold at most 10 items.';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_rows) r WHERE jsonb_typeof(r) <> 'object') THEN
      RAISE EXCEPTION 'The product could not be read. Reload the page and try again.';
    END IF;
    IF EXISTS (
         SELECT 1 FROM jsonb_array_elements(v_rows) r
          WHERE jsonb_typeof(r -> 'quantity') IS DISTINCT FROM 'number'
             OR (r ->> 'quantity')::numeric <> trunc((r ->> 'quantity')::numeric)
             OR (r ->> 'quantity')::numeric NOT BETWEEN 1 AND 20) THEN
      RAISE EXCEPTION 'An item quantity must be from 1 to 20.';
    END IF;
    FOR v_row IN SELECT value FROM jsonb_array_elements(v_rows) LOOP
      SELECT * INTO v_item_prod FROM public.products WHERE id = public.shop_try_uuid(v_row ->> 'product_id');
      IF NOT FOUND THEN
        RAISE EXCEPTION 'An item in this bundle is no longer in the shop. Reload the page.';
      END IF;
      IF v_item_prod.is_bundle OR v_item_prod.id = v_id THEN
        RAISE EXCEPTION 'A bundle can only hold products, not other bundles.';
      END IF;
      IF jsonb_typeof(v_row -> 'fixed_variant_id') = 'string' THEN
        v_fixed := public.shop_try_uuid(v_row ->> 'fixed_variant_id');
        IF v_fixed IS NULL OR NOT EXISTS (
             SELECT 1 FROM public.product_variants pv
              WHERE pv.id = v_fixed AND pv.product_id = v_item_prod.id AND pv.is_active) THEN
          RAISE EXCEPTION 'The fixed option of an item is no longer offered. Pick another.';
        END IF;
      END IF;
    END LOOP;
  END IF;

  -- 3. The product row
  IF v_id IS NULL THEN
    INSERT INTO public.products (
      name, description, category, image_url, images, uses_gi_sizing, is_active, display_order,
      is_bundle, price, sale_percent, sale_ends_at)
    VALUES (
      v_name, v_description, v_category, v_images ->> 0, v_images, v_gi AND NOT v_is_bundle, v_active,
      COALESCE((SELECT max(p.display_order) + 1 FROM public.products p), 0),
      v_is_bundle, COALESCE(v_price, 0), v_sale, v_sale_ends)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.products
       SET name = v_name,
           description = v_description,
           category = v_category,
           image_url = v_images ->> 0,
           images = v_images,
           uses_gi_sizing = v_gi AND NOT v_is_bundle,
           is_active = v_active,
           price = COALESCE(v_price, price),
           sale_price = NULL,
           sale_percent = v_sale,
           sale_ends_at = v_sale_ends
     WHERE id = v_id;
  END IF;

  -- 4. Variants
  IF NOT v_is_bundle THEN
    PERFORM 1 FROM public.product_variants WHERE product_id = v_id ORDER BY id FOR UPDATE;

    -- The rows the editor opened with and still shows (an id of another product is ignored).
    v_kept := ARRAY(
      SELECT DISTINCT pv.id FROM public.product_variants pv
       WHERE pv.product_id = v_id
         AND pv.id IN (SELECT public.shop_try_uuid(r ->> 'id') FROM jsonb_array_elements(v_rows) r));

    -- 4a. Rows the editor opened with: keep their id, apply the stock change.
    FOR v_row, v_ord IN SELECT value, ordinality FROM jsonb_array_elements(v_rows) WITH ORDINALITY LOOP
      v_sent := public.shop_try_uuid(v_row ->> 'id');
      CONTINUE WHEN v_sent IS NULL OR NOT (v_sent = ANY (v_kept));

      v_size   := NULLIF(btrim(COALESCE(v_row ->> 'size', '')), '');
      v_colour := NULLIF(btrim(COALESCE(v_row ->> 'colour', '')), '');
      v_vprice := round((v_row ->> 'price')::numeric);
      v_stock  := (v_row ->> 'stock')::integer;
      v_seen   := CASE WHEN jsonb_typeof(v_row -> 'stock_seen') = 'number' THEN (v_row ->> 'stock_seen')::integer END;
      SELECT stock INTO v_current FROM public.product_variants WHERE id = v_sent;
      v_stock := GREATEST(0, v_stock - (COALESCE(v_seen, v_current) - v_current));

      SELECT pv.id INTO v_other FROM public.product_variants pv
       WHERE pv.product_id = v_id AND pv.id <> v_sent
         AND lower(COALESCE(pv.size, '')) = lower(COALESCE(v_size, ''))
         AND lower(COALESCE(pv.colour, '')) = lower(COALESCE(v_colour, ''));

      IF v_other IS NULL THEN
        UPDATE public.product_variants
           SET size = v_size, colour = v_colour, price = v_vprice, stock = v_stock,
               is_active = true, display_order = v_ord::integer
         WHERE id = v_sent;
      ELSIF v_other = ANY (v_kept) THEN
        RAISE EXCEPTION 'Two options have the same size and colour.';
      ELSE
        -- The row moves onto the size and colour of a row switched off earlier: that row comes
        -- back (one row per option), and the one sent is switched off below.
        UPDATE public.product_variants
           SET price = v_vprice, stock = v_stock, is_active = true, display_order = v_ord::integer
         WHERE id = v_other;
        v_kept := array_append(array_remove(v_kept, v_sent), v_other);
      END IF;
    END LOOP;

    -- 4b. New rows: switch a matching old row back on, or add one.
    FOR v_row, v_ord IN SELECT value, ordinality FROM jsonb_array_elements(v_rows) WITH ORDINALITY LOOP
      v_sent := public.shop_try_uuid(v_row ->> 'id');
      CONTINUE WHEN v_sent IS NOT NULL AND v_sent = ANY (v_kept);
      CONTINUE WHEN v_sent IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.product_variants pv WHERE pv.id = v_sent AND pv.product_id = v_id);

      v_size   := NULLIF(btrim(COALESCE(v_row ->> 'size', '')), '');
      v_colour := NULLIF(btrim(COALESCE(v_row ->> 'colour', '')), '');
      v_vprice := round((v_row ->> 'price')::numeric);
      v_stock  := (v_row ->> 'stock')::integer;

      SELECT pv.id INTO v_other FROM public.product_variants pv
       WHERE pv.product_id = v_id
         AND lower(COALESCE(pv.size, '')) = lower(COALESCE(v_size, ''))
         AND lower(COALESCE(pv.colour, '')) = lower(COALESCE(v_colour, ''));

      IF v_other IS NOT NULL AND v_other = ANY (v_kept) THEN
        RAISE EXCEPTION 'Two options have the same size and colour.';
      ELSIF v_other IS NOT NULL THEN
        UPDATE public.product_variants
           SET size = v_size, colour = v_colour, price = v_vprice, stock = v_stock,
               is_active = true, display_order = v_ord::integer
         WHERE id = v_other;
        v_kept := array_append(v_kept, v_other);
      ELSE
        INSERT INTO public.product_variants (product_id, size, colour, price, stock, display_order)
        VALUES (v_id, v_size, v_colour, v_vprice, v_stock, v_ord::integer)
        RETURNING id INTO v_other;
        v_kept := array_append(v_kept, v_other);
      END IF;
    END LOOP;

    -- 4c. Every other row is switched off - unless a bundle sells it as its fixed choice.
    IF EXISTS (
         SELECT 1 FROM public.bundle_items bi
           JOIN public.product_variants pv ON pv.id = bi.fixed_variant_id
          WHERE pv.product_id = v_id AND pv.is_active AND NOT (pv.id = ANY (v_kept))) THEN
      RAISE EXCEPTION 'An option you took out is the fixed choice in a bundle. Change that bundle first.';
    END IF;
    UPDATE public.product_variants
       SET is_active = false
     WHERE product_id = v_id AND is_active AND NOT (id = ANY (v_kept));

  -- 5. Bundle items
  ELSE
    FOR v_row, v_ord IN SELECT value, ordinality FROM jsonb_array_elements(v_rows) WITH ORDINALITY LOOP
      v_fixed := CASE WHEN jsonb_typeof(v_row -> 'fixed_variant_id') = 'string'
                      THEN public.shop_try_uuid(v_row ->> 'fixed_variant_id') END;
      v_qty   := (v_row ->> 'quantity')::integer;
      v_sent  := public.shop_try_uuid(v_row ->> 'id');

      IF v_sent IS NOT NULL AND EXISTS (
           SELECT 1 FROM public.bundle_items bi WHERE bi.id = v_sent AND bi.bundle_id = v_id) THEN
        UPDATE public.bundle_items
           SET product_id = public.shop_try_uuid(v_row ->> 'product_id'),
               fixed_variant_id = v_fixed,
               quantity = v_qty,
               display_order = v_ord::integer
         WHERE id = v_sent;
      ELSE
        INSERT INTO public.bundle_items (bundle_id, product_id, fixed_variant_id, quantity, display_order)
        VALUES (v_id, public.shop_try_uuid(v_row ->> 'product_id'), v_fixed, v_qty, v_ord::integer);
      END IF;
    END LOOP;
  END IF;

  -- 6. A product's `price` = its cheapest active option, a summary for lists.
  -- The unused storefront columns (sale_price, sizes, size_stock, stock_quantity, bundle_includes)
  -- are not written: the shop reads product_variants / bundle_items.
  IF NOT v_is_bundle THEN
    UPDATE public.products p
       SET price = COALESCE((
             SELECT min(pv.price) FROM public.product_variants pv
              WHERE pv.product_id = v_id AND pv.is_active), p.price)
     WHERE p.id = v_id;
  END IF;

  RETURN v_id;
END;
$$;


ALTER FUNCTION "public"."save_shop_product"("p_product_id" "uuid", "p_product" "jsonb", "p_variants" "jsonb", "p_items" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."save_shop_product"("p_product_id" "uuid", "p_product" "jsonb", "p_variants" "jsonb", "p_items" "jsonb") IS 'Admin product & bundle editor: saves a product with its variants (stock as a change since the editor opened; left-out variants switched off) or a bundle with its items, in one transaction. Does not write the unused storefront columns.';



CREATE OR REPLACE FUNCTION "public"."save_special_class"("p_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_session" "jsonb" DEFAULT '{}'::"jsonb", "p_details" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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

  RETURN v_id;
END;
$$;


ALTER FUNCTION "public"."save_special_class"("p_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_session" "jsonb", "p_details" "jsonb") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."save_special_class"("p_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_session" "jsonb", "p_details" "jsonb") IS 'Creates or updates a special class. p_schedule_id NULL = own one-time session (slot written from p_session); set = takeover of that weekly slot on p_session_date. Guarded by can_write_admin_table(...,''special_classes'').';



CREATE OR REPLACE FUNCTION "public"."schedule_cancellable_booking_ids"("p_schedule_ids" "uuid"[]) RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT b.id
  FROM public.bookings b
  LEFT JOIN LATERAL public.booking_session_window(b.schedule_id, b.booking_date, b.class_time_snapshot) w ON true
  WHERE b.schedule_id = ANY (p_schedule_ids)
    AND b.status = 'confirmed'
    AND CASE
          -- The session's real start (override time on that date, else the slot's).
          WHEN w.starts_at IS NOT NULL THEN w.starts_at > now()
          -- Start time unknown: only a later date counts; today is treated as started.
          ELSE b.booking_date > (now() AT TIME ZONE 'Asia/Jakarta')::date
        END;
$$;


ALTER FUNCTION "public"."schedule_cancellable_booking_ids"("p_schedule_ids" "uuid"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."send_class_reminders"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  r record;
  v_now timestamp := now() AT TIME ZONE 'Asia/Jakarta';
  v_sent integer := 0;
  v jsonb;
BEGIN
  IF NOT public.is_automation_enabled('class_reminder') THEN
    RETURN 0;
  END IF;
  FOR r IN
    SELECT b.id, b.user_id, b.member_id, b.booking_date,
           COALESCE(o.start_time, s.start_time) AS start_time,
           COALESCE(sc.title, b.class_name_snapshot, c.name, 'Your class') AS class_name,
           (SELECT split_part(m.full_name, ' ', 1) FROM public.members m WHERE m.id = b.member_id) AS member_first
      FROM public.bookings b
      JOIN public.class_schedule s ON s.id = b.schedule_id
      LEFT JOIN public.schedule_overrides o ON o.schedule_id = b.schedule_id AND o.override_date = b.booking_date
      LEFT JOIN public.classes c ON c.id = b.class_id
      LEFT JOIN public.special_classes sc ON sc.schedule_id = b.schedule_id AND sc.session_date = b.booking_date
     WHERE b.status = 'confirmed'
       AND b.booking_date BETWEEN v_now::date AND v_now::date + 1
       AND NOT COALESCE(o.is_cancelled, false)
       AND COALESCE(o.override_type, '') <> 'cancelled'
       AND (b.booking_date + COALESCE(o.start_time, s.start_time)) > v_now
       AND (b.booking_date + COALESCE(o.start_time, s.start_time)) <= v_now + interval '2 hours'
       AND (b.created_at AT TIME ZONE 'Asia/Jakarta') < (b.booking_date + COALESCE(o.start_time, s.start_time)) - interval '2 hours'
       AND NOT EXISTS (SELECT 1 FROM public.notification_dispatch_log l WHERE l.kind = 'class_reminder' AND l.ref = b.id::text)
  LOOP
    INSERT INTO public.notification_dispatch_log (kind, ref) VALUES ('class_reminder', r.id::text) ON CONFLICT DO NOTHING;
    v := public.render_automation('class_reminder', jsonb_build_object(
           'class', CASE WHEN r.user_id IS NULL AND r.member_first IS NOT NULL
                         THEN r.member_first || '’s ' || r.class_name ELSE r.class_name END,
           'time',  to_char(r.start_time, 'HH24:MI'),
           'day',   CASE WHEN r.booking_date = v_now::date THEN 'today' ELSE 'tomorrow' END));
    IF r.user_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
      VALUES (r.user_id, v->>'title', v->>'message', '/user/bookings/' || r.id, 'class_reminders', 'class_reminder');
    ELSIF r.member_id IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
      SELECT ra.account_id, v->>'title', v->>'message', '/user/bookings/' || r.id, 'class_reminders', 'class_reminder'
        FROM public.member_recipient_accounts(r.member_id) ra;
    END IF;
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END;
$$;


ALTER FUNCTION "public"."send_class_reminders"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."send_streak_reminders"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_monday date := date_trunc('week', (now() AT TIME ZONE 'Asia/Jakarta'))::date;
  v_sent integer := 0;
  v_weeks integer;
  v_week date;
  v jsonb;
  r record;
BEGIN
  IF NOT public.is_automation_enabled('streak_reminder') THEN
    RETURN 0;
  END IF;
  FOR r IN
    SELECT DISTINCT b.user_id AS id
      FROM public.bookings b
     WHERE b.user_id IS NOT NULL
       AND b.status IN ('attended', 'checked_in')
       AND b.booking_date BETWEEN v_monday - 7 AND v_monday - 1
       AND public.is_member_account(b.user_id)
       AND NOT EXISTS (SELECT 1 FROM public.bookings x
                        WHERE x.user_id = b.user_id
                          AND x.booking_date BETWEEN v_monday AND v_monday + 6
                          AND x.status IN ('confirmed', 'attended', 'checked_in'))
       AND NOT EXISTS (SELECT 1 FROM public.notification_dispatch_log l
                        WHERE l.kind = 'streak_reminder' AND l.ref = b.user_id || '|' || v_monday)
  LOOP
    v_weeks := 0;
    v_week := v_monday - 7;
    WHILE EXISTS (SELECT 1 FROM public.bookings b
                   WHERE b.user_id = r.id AND b.status IN ('attended', 'checked_in')
                     AND b.booking_date BETWEEN v_week AND v_week + 6) LOOP
      v_weeks := v_weeks + 1;
      v_week := v_week - 7;
      EXIT WHEN v_weeks >= 520;
    END LOOP;
    CONTINUE WHEN v_weeks < 2;
    INSERT INTO public.notification_dispatch_log (kind, ref) VALUES ('streak_reminder', r.id || '|' || v_monday) ON CONFLICT DO NOTHING;
    v := public.render_automation('streak_reminder', jsonb_build_object('weeks', v_weeks));
    INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
    VALUES (r.id, v->>'title', v->>'message', '/user/book-class', 'streak_reminders', 'streak_reminder');
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END;
$$;


ALTER FUNCTION "public"."send_streak_reminders"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."send_training_reminders"() RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Jakarta')::date;
  v_monday date := date_trunc('week', (now() AT TIME ZONE 'Asia/Jakarta'))::date;
  v_sent integer := 0;
  v jsonb := public.render_automation('training_reminder', '{}'::jsonb);
  r record;
BEGIN
  IF NOT COALESCE((v->>'enabled')::boolean, false) THEN
    RETURN 0;
  END IF;
  FOR r IN
    SELECT u.id
      FROM public.users u
     WHERE public.is_member_account(u.id)
       AND EXISTS (SELECT 1 FROM public.user_memberships um
                    WHERE um.user_id = u.id AND um.status = 'active'
                      AND (um.end_date IS NULL OR um.end_date >= v_today))
       AND NOT EXISTS (SELECT 1 FROM public.bookings b
                        WHERE b.user_id = u.id
                          AND b.booking_date BETWEEN v_monday AND v_monday + 6
                          AND b.status IN ('confirmed', 'attended', 'checked_in'))
       AND NOT EXISTS (SELECT 1 FROM public.notification_dispatch_log l
                        WHERE l.kind = 'training_reminder' AND l.ref = u.id || '|' || v_monday)
  LOOP
    INSERT INTO public.notification_dispatch_log (kind, ref) VALUES ('training_reminder', r.id || '|' || v_monday) ON CONFLICT DO NOTHING;
    INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
    VALUES (r.id, v->>'title', v->>'message', '/user/book-class', 'training_reminders', 'training_reminder');
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END;
$$;


ALTER FUNCTION "public"."send_training_reminders"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."session_cancellable_booking_ids"("p_schedule_id" "uuid", "p_dates" "date"[]) RETURNS SETOF "uuid"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT b.id
  FROM public.schedule_cancellable_booking_ids(ARRAY[p_schedule_id]) AS ids(id)
  JOIN public.bookings b ON b.id = ids.id
  WHERE b.booking_date = ANY (p_dates);
$$;


ALTER FUNCTION "public"."session_cancellable_booking_ids"("p_schedule_id" "uuid", "p_dates" "date"[]) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_dashboard_default_layout"("p_cards" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.is_admin_account(v_uid) THEN
    RAISE EXCEPTION 'Only an admin can set the default dashboard.' USING ERRCODE = '42501';
  END IF;
  IF p_cards IS NULL OR jsonb_typeof(p_cards) <> 'array' THEN
    RAISE EXCEPTION 'The default dashboard must be a list of cards.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.dashboard_default_layout (id, cards, updated_by)
  VALUES (true, p_cards, v_uid)
  ON CONFLICT (id) DO UPDATE SET cards = EXCLUDED.cards, updated_by = EXCLUDED.updated_by;

  INSERT INTO public.dashboard_layouts (user_id, cards)
  VALUES (v_uid, p_cards)
  ON CONFLICT (user_id) DO UPDATE SET cards = EXCLUDED.cards;
END;
$$;


ALTER FUNCTION "public"."set_dashboard_default_layout"("p_cards" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_media_consent"("p_member_id" "uuid", "p_allow" boolean) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT (public.can_manage_member(p_member_id) OR public.can_write_admin_table(auth.uid(), 'users')) THEN
    RAISE EXCEPTION 'Not permitted';
  END IF;
  IF p_allow THEN
    INSERT INTO public.consent_records (member_id, granted_by_account_id, consent_type, policy_version, verification_method)
    SELECT p_member_id, auth.uid(), 'media', public.current_terms_version(), 'member_portal'
     WHERE NOT EXISTS (SELECT 1 FROM public.consent_records c
                        WHERE c.member_id = p_member_id AND c.consent_type = 'media' AND c.withdrawn_at IS NULL);
  ELSE
    UPDATE public.consent_records SET withdrawn_at = now()
     WHERE member_id = p_member_id AND consent_type = 'media' AND withdrawn_at IS NULL;
    IF NOT FOUND THEN
      INSERT INTO public.consent_records (member_id, granted_by_account_id, consent_type, policy_version, verification_method, withdrawn_at)
      VALUES (p_member_id, auth.uid(), 'media', public.current_terms_version(), 'member_portal', now());
    END IF;
  END IF;
END;
$$;


ALTER FUNCTION "public"."set_media_consent"("p_member_id" "uuid", "p_allow" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_user_membership_category_from_age"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_dob date;
  v_age integer;
BEGIN
  IF NEW.user_id IS NOT NULL THEN
    SELECT date_of_birth INTO v_dob FROM public.users WHERE id = NEW.user_id;
  END IF;
  IF v_dob IS NULL AND NEW.member_id IS NOT NULL THEN
    SELECT date_of_birth INTO v_dob FROM public.members WHERE id = NEW.member_id;
  END IF;

  IF v_dob IS NOT NULL THEN
    v_age := date_part('year', age(COALESCE(NEW.start_date, public.jakarta_today()), v_dob))::int;
    NEW.category := CASE WHEN v_age < 16 THEN 'kids' ELSE 'adults' END;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."set_user_membership_category_from_age"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_add_order_lines"("p_order_id" "uuid", "p_lines" "jsonb") RETURNS numeric
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_line     jsonb;
  v_picks    jsonb;
  v_qty      integer;
  v_need     integer;
  v_total    numeric := 0;
  v_price    numeric;
  v_line_id  uuid;
  v_pick     uuid;
  v_var      record;
  v_bundle   public.products%ROWTYPE;
  v_item     record;
BEGIN
  IF p_lines IS NULL OR jsonb_typeof(p_lines) <> 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'Your cart is empty.';
  END IF;
  IF jsonb_array_length(p_lines) > 30 THEN
    RAISE EXCEPTION 'An order can hold at most 30 items.';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_lines) l WHERE jsonb_typeof(l) <> 'object') THEN
    RAISE EXCEPTION 'This item is no longer for sale.';
  END IF;

  -- Lock every variant the order touches, in one fixed order, so two checkouts racing for the
  -- last unit queue up instead of deadlocking.
  PERFORM 1
     FROM public.product_variants pv
    WHERE pv.id IN (
            SELECT public.shop_try_uuid(l ->> 'variant_id') FROM jsonb_array_elements(p_lines) l
            UNION
            SELECT public.shop_try_uuid(pk ->> 'variant_id')
              FROM jsonb_array_elements(p_lines) l
             CROSS JOIN LATERAL jsonb_array_elements(
                     CASE WHEN jsonb_typeof(l -> 'picks') = 'array' THEN l -> 'picks' ELSE '[]'::jsonb END) pk
            UNION
            SELECT bi.fixed_variant_id
              FROM jsonb_array_elements(p_lines) l
              JOIN public.bundle_items bi ON bi.bundle_id = public.shop_try_uuid(l ->> 'bundle_id'))
    ORDER BY pv.id
      FOR UPDATE OF pv;

  FOR v_line IN SELECT value FROM jsonb_array_elements(p_lines) LOOP
    IF jsonb_typeof(v_line -> 'quantity') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Choose a quantity between 1 and 99.';
    END IF;
    IF (v_line ->> 'quantity')::numeric <> trunc((v_line ->> 'quantity')::numeric)
       OR (v_line ->> 'quantity')::numeric NOT BETWEEN 1 AND 99 THEN
      RAISE EXCEPTION 'Choose a quantity between 1 and 99.';
    END IF;
    v_qty := (v_line ->> 'quantity')::integer;

    IF v_line ? 'bundle_id' THEN
      -- Bundle line
      SELECT * INTO v_bundle FROM public.products WHERE id = public.shop_try_uuid(v_line ->> 'bundle_id');
      IF NOT FOUND OR NOT v_bundle.is_bundle OR NOT COALESCE(v_bundle.is_active, false)
         OR NOT EXISTS (SELECT 1 FROM public.bundle_items bi WHERE bi.bundle_id = v_bundle.id) THEN
        RAISE EXCEPTION 'This item is no longer for sale.';
      END IF;

      v_picks := CASE WHEN jsonb_typeof(v_line -> 'picks') = 'array' THEN v_line -> 'picks' ELSE '[]'::jsonb END;
      IF EXISTS (
           SELECT 1 FROM jsonb_array_elements(v_picks) pk
            WHERE jsonb_typeof(pk) <> 'object'
               OR NOT EXISTS (SELECT 1 FROM public.bundle_items bi
                               WHERE bi.id = public.shop_try_uuid(pk ->> 'bundle_item_id')
                                 AND bi.bundle_id = v_bundle.id)) THEN
        RAISE EXCEPTION 'This bundle has changed. Pick its items again.';
      END IF;

      v_price := public.shop_price_now(v_bundle.price, v_bundle.sale_percent, v_bundle.sale_ends_at);
      INSERT INTO public.shop_order_lines (
        order_id, product_id, variant_id, product_name_snapshot, quantity, unit_price, regular_price)
      VALUES (p_order_id, v_bundle.id, NULL, v_bundle.name, v_qty, v_price, v_bundle.price)
      RETURNING id INTO v_line_id;

      FOR v_item IN
        SELECT bi.id, bi.product_id, bi.fixed_variant_id, bi.quantity
          FROM public.bundle_items bi
         WHERE bi.bundle_id = v_bundle.id
         ORDER BY bi.display_order, bi.created_at
      LOOP
        v_pick := COALESCE(
          v_item.fixed_variant_id,
          (SELECT public.shop_try_uuid(pk ->> 'variant_id') FROM jsonb_array_elements(v_picks) pk
            WHERE public.shop_try_uuid(pk ->> 'bundle_item_id') = v_item.id LIMIT 1));
        IF v_pick IS NULL THEN
          RAISE EXCEPTION 'Pick an option for every item in the bundle.';
        END IF;

        SELECT v.id, v.size, v.colour, v.price, v.is_active, v.product_id, p.name, p.is_active AS product_active
          INTO v_var
          FROM public.product_variants v JOIN public.products p ON p.id = v.product_id
         WHERE v.id = v_pick;
        IF NOT FOUND OR v_var.product_id <> v_item.product_id THEN
          RAISE EXCEPTION 'This bundle has changed. Pick its items again.';
        END IF;
        IF NOT v_var.is_active OR NOT COALESCE(v_var.product_active, false) THEN
          RAISE EXCEPTION 'This item is no longer for sale.';
        END IF;

        v_need := v_item.quantity * v_qty;
        IF v_need > 99 THEN
          RAISE EXCEPTION 'Choose a quantity between 1 and 99.';
        END IF;
        PERFORM public.shop_take_stock(v_var.id, v_need);

        INSERT INTO public.shop_order_lines (
          order_id, parent_line_id, product_id, variant_id, product_name_snapshot,
          size_snapshot, colour_snapshot, quantity, unit_price, regular_price)
        VALUES (p_order_id, v_line_id, v_var.product_id, v_var.id, v_var.name,
                v_var.size, v_var.colour, v_need, 0, v_var.price);
      END LOOP;
    ELSE
      -- Product line
      SELECT v.id, v.size, v.colour, v.price, v.is_active, v.product_id,
             p.name, p.is_active AS product_active, p.is_bundle, p.sale_percent, p.sale_ends_at
        INTO v_var
        FROM public.product_variants v JOIN public.products p ON p.id = v.product_id
       WHERE v.id = public.shop_try_uuid(v_line ->> 'variant_id');
      IF NOT FOUND OR NOT v_var.is_active OR NOT COALESCE(v_var.product_active, false) OR v_var.is_bundle THEN
        RAISE EXCEPTION 'This item is no longer for sale.';
      END IF;

      PERFORM public.shop_take_stock(v_var.id, v_qty);

      v_price := public.shop_price_now(v_var.price, v_var.sale_percent, v_var.sale_ends_at);
      INSERT INTO public.shop_order_lines (
        order_id, product_id, variant_id, product_name_snapshot,
        size_snapshot, colour_snapshot, quantity, unit_price, regular_price)
      VALUES (p_order_id, v_var.product_id, v_var.id, v_var.name,
              v_var.size, v_var.colour, v_qty, v_price, v_var.price);
    END IF;

    v_total := v_total + v_price * v_qty;
  END LOOP;

  RETURN v_total;
END;
$$;


ALTER FUNCTION "public"."shop_add_order_lines"("p_order_id" "uuid", "p_lines" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_broadcast"("p_key" "text", "p_vars" "jsonb", "p_link" "text") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v       jsonb := public.render_automation(p_key, p_vars);
  v_sent  integer := 0;
BEGIN
  IF NOT COALESCE((v ->> 'enabled')::boolean, false) THEN
    RETURN 0;
  END IF;
  INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
  SELECT u.id, v ->> 'title', v ->> 'message', p_link, 'shop_news', p_key
    FROM public.users u
   WHERE public.shop_can_buy(u.id)
     AND NOT EXISTS (SELECT 1 FROM public.incomplete_registrations() ir WHERE ir.user_id = u.id);
  GET DIAGNOSTICS v_sent = ROW_COUNT;
  RETURN v_sent;
END;
$$;


ALTER FUNCTION "public"."shop_broadcast"("p_key" "text", "p_vars" "jsonb", "p_link" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_can_buy"("p_user_id" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  SELECT p_user_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id)
     AND (public.is_member_account(p_user_id) OR public.is_active_coach(p_user_id));
$$;


ALTER FUNCTION "public"."shop_can_buy"("p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_next_order_number"() RETURNS "text"
    LANGUAGE "sql"
    SET "search_path" TO 'public'
    AS $$
  SELECT 'ORD-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '-'
         || lpad(nextval('public.shop_order_number_seq')::text, 4, '0');
$$;


ALTER FUNCTION "public"."shop_next_order_number"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_notify_low_stock"("p_variant_id" "uuid", "p_left" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_name  text;
BEGIN
  SELECT p.name || COALESCE(' (' || NULLIF(public.shop_variant_label(v.size, v.colour), '') || ')', '')
    INTO v_name
    FROM public.product_variants v JOIN public.products p ON p.id = v.product_id
   WHERE v.id = p_variant_id;
  PERFORM public.shop_notify_staff(
    'Low Stock',
    COALESCE(v_name, 'A product') || CASE WHEN p_left = 0 THEN ' is sold out.' ELSE ' is down to ' || p_left || ' left.' END,
    '/admin/merch/products?view=inventory', 'product_variants');
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'shop_notify_low_stock: % (%)', SQLERRM, SQLSTATE;
END;
$$;


ALTER FUNCTION "public"."shop_notify_low_stock"("p_variant_id" "uuid", "p_left" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_notify_staff"("p_title" "text", "p_message" "text", "p_link" "text", "p_table" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  INSERT INTO public.notifications (user_id, title, message, link_to)
  SELECT r.user_id, p_title, p_message, p_link
    FROM (SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
          UNION
          SELECT ama.user_id FROM public.admin_managed_accounts ama WHERE ama.is_active) r
   WHERE public.can_write_admin_table(r.user_id, p_table);
END;
$$;


ALTER FUNCTION "public"."shop_notify_staff"("p_title" "text", "p_message" "text", "p_link" "text", "p_table" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_order_link"("p_order_id" "uuid") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT '/user/orders/' || p_order_id::text;
$$;


ALTER FUNCTION "public"."shop_order_link"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_price_now"("p_base" numeric, "p_sale_percent" integer, "p_sale_ends_at" timestamp with time zone) RETURNS numeric
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT CASE
    WHEN p_sale_percent IS NOT NULL AND p_sale_percent BETWEEN 1 AND 99
         AND (p_sale_ends_at IS NULL OR p_sale_ends_at > now())
      THEN round(p_base * (100 - p_sale_percent) / 100.0)
    ELSE p_base
  END;
$$;


ALTER FUNCTION "public"."shop_price_now"("p_base" numeric, "p_sale_percent" integer, "p_sale_ends_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_release_stock"("p_order_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.product_variants pv
     SET stock = pv.stock + h.qty
    FROM (SELECT l.variant_id, sum(l.quantity)::integer AS qty
            FROM public.shop_order_lines l
           WHERE l.order_id = p_order_id AND l.variant_id IS NOT NULL
           GROUP BY l.variant_id) h
   WHERE pv.id = h.variant_id;
END;
$$;


ALTER FUNCTION "public"."shop_release_stock"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_take_stock"("p_variant_id" "uuid", "p_qty" integer) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_left  integer;
  v_low   integer;
BEGIN
  UPDATE public.product_variants SET stock = stock - p_qty
   WHERE id = p_variant_id AND stock >= p_qty
  RETURNING stock INTO v_left;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Not enough stock left for one of the items in your cart.'
      USING DETAIL = p_variant_id::text;
  END IF;

  SELECT s.low_stock_threshold INTO v_low FROM public.shop_settings s;
  IF v_low IS NOT NULL AND v_left <= v_low AND v_left + p_qty > v_low THEN
    PERFORM public.shop_notify_low_stock(p_variant_id, v_left);
  END IF;
END;
$$;


ALTER FUNCTION "public"."shop_take_stock"("p_variant_id" "uuid", "p_qty" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_try_uuid"("p_value" "text") RETURNS "uuid"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $_$
  SELECT CASE WHEN p_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              THEN p_value::uuid END;
$_$;


ALTER FUNCTION "public"."shop_try_uuid"("p_value" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."shop_variant_label"("p_size" "text", "p_colour" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public'
    AS $$
  SELECT concat_ws(' · ', NULLIF(btrim(p_size), ''), NULLIF(btrim(p_colour), ''));
$$;


ALTER FUNCTION "public"."shop_variant_label"("p_size" "text", "p_colour" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sign_training_waiver"("p_full_name" "text" DEFAULT NULL::"text", "p_phone" "text" DEFAULT NULL::"text", "p_emergency_name" "text" DEFAULT NULL::"text", "p_emergency_phone" "text" DEFAULT NULL::"text", "p_medical_notes" "text" DEFAULT NULL::"text") RETURNS timestamp with time zone
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
DECLARE
  v_uid uuid := auth.uid();
  v_member uuid;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  v_member := public.my_self_member_id();
  IF v_member IS NULL THEN RAISE EXCEPTION 'No member profile for this account'; END IF;
  IF p_full_name IS NOT NULL AND length(btrim(p_full_name)) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'Name must be 2–100 characters';
  END IF;
  IF p_phone IS NOT NULL AND btrim(p_phone) <> '' AND btrim(p_phone) !~ '^\+?[0-9 ()-]{8,20}$' THEN
    RAISE EXCEPTION 'Phone number is not valid';
  END IF;

  UPDATE public.users u
     SET full_name = COALESCE(NULLIF(btrim(p_full_name), ''), u.full_name),
         phone = COALESCE(NULLIF(btrim(p_phone), ''), u.phone),
         emergency_contact_name = COALESCE(NULLIF(btrim(p_emergency_name), ''), u.emergency_contact_name),
         emergency_contact_phone = COALESCE(NULLIF(btrim(p_emergency_phone), ''), u.emergency_contact_phone)
   WHERE u.id = v_uid;
  IF p_medical_notes IS NOT NULL THEN
    UPDATE public.members SET medical_notes = public.profile_text(p_medical_notes, 1000) WHERE id = v_member;
  END IF;

  RETURN public.record_membership_agreement(v_member, v_uid, public.current_terms_version(), 'member_portal');
END;
$_$;


ALTER FUNCTION "public"."sign_training_waiver"("p_full_name" "text", "p_phone" "text", "p_emergency_name" "text", "p_emergency_phone" "text", "p_medical_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_invoice_payment"("p_invoice_id" "uuid", "p_proof_url" "text", "p_proof_path" "text", "p_payment_method" "text", "p_paid_at" "date", "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_inv    public.payment_invoices%ROWTYPE;
  v_id     uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;

  SELECT * INTO v_inv FROM public.payment_invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND
     OR NOT (v_inv.user_id = v_actor
             OR (v_inv.beneficiary_member_id IS NOT NULL AND public.can_manage_member(v_inv.beneficiary_member_id))) THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;

  IF v_inv.status NOT IN ('unpaid', 'denied') THEN
    RAISE EXCEPTION 'This invoice is not waiting for a payment proof.';
  END IF;

  IF p_payment_method IS NULL OR p_payment_method NOT IN ('bank_transfer', 'cash', 'other') THEN
    RAISE EXCEPTION 'Select a payment method.';
  END IF;
  IF p_paid_at IS NULL OR p_paid_at > (now() AT TIME ZONE 'Asia/Jakarta')::date THEN
    RAISE EXCEPTION 'Enter the date you paid (today or earlier).';
  END IF;

  -- The proof must be a file the caller uploaded into their own folder; the bucket itself
  -- enforces the type (JPG, PNG, WEBP, PDF) and the 10 MB limit.
  IF p_proof_url IS NULL OR trim(p_proof_url) = ''
     OR p_proof_path IS NULL
     OR split_part(p_proof_path, '/', 1) <> v_actor::text
     OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'payment-proofs' AND o.name = p_proof_path) THEN
    RAISE EXCEPTION 'Attach the payment proof file.';
  END IF;

  PERFORM set_config('credence.invoice_rpc', 'on', true);

  INSERT INTO public.payment_history (
    user_id, payer_account_id, beneficiary_member_id, membership_plan_id, invoice_id,
    amount, payment_method, payment_proof_url, status, notes,
    paid_at, payment_date, uploaded_by, uploaded_at
  ) VALUES (
    v_inv.user_id, v_actor, v_inv.beneficiary_member_id, v_inv.membership_plan_id, v_inv.id,
    v_inv.amount, p_payment_method, p_proof_url, 'pending', NULLIF(trim(p_notes), ''),
    p_paid_at, p_paid_at, v_actor, now()
  )
  RETURNING id INTO v_id;

  UPDATE public.payment_invoices SET status = 'waiting_verification' WHERE id = v_inv.id;

  PERFORM set_config('credence.invoice_rpc', 'off', true);
  RETURN v_id;
END;
$$;


ALTER FUNCTION "public"."submit_invoice_payment"("p_invoice_id" "uuid", "p_proof_url" "text", "p_proof_path" "text", "p_payment_method" "text", "p_paid_at" "date", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."submit_shop_order_proof"("p_order_id" "uuid", "p_proof_path" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_order  public.shop_orders%ROWTYPE;
  v_ref    text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.user_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;
  IF v_order.status <> 'awaiting_payment' THEN
    RAISE EXCEPTION 'This order is not waiting for a payment proof.';
  END IF;

  IF p_proof_path IS NULL
     OR split_part(p_proof_path, '/', 1) <> v_actor::text
     OR NOT EXISTS (SELECT 1 FROM storage.objects o
                     WHERE o.bucket_id = 'merch-payment-proofs' AND o.name = p_proof_path) THEN
    RAISE EXCEPTION 'Attach the payment proof file.';
  END IF;

  v_ref := 'merch-payment-proofs/' || p_proof_path;
  UPDATE public.shop_orders
     SET status = 'waiting_verification',
         payment_proof_path = v_ref,
         proof_submitted_at = now(),
         denied_reason = NULL,
         denied_at = NULL,
         -- The academy's turn now: a proof under review never expires.
         expires_on = NULL
   WHERE id = v_order.id;

  INSERT INTO public.shop_order_events (order_id, event, note, actor_id)
  VALUES (v_order.id, 'proof_submitted', v_ref, v_actor);
END;
$$;


ALTER FUNCTION "public"."submit_shop_order_proof"("p_order_id" "uuid", "p_proof_path" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_member_id_from_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.member_id IS NULL AND NEW.user_id IS NOT NULL THEN
    SELECT m.id INTO NEW.member_id
    FROM public.members m
    WHERE m.legacy_user_id = NEW.user_id OR m.account_id = NEW.user_id
    ORDER BY (m.legacy_user_id = NEW.user_id) DESC NULLS LAST
    LIMIT 1;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."sync_member_id_from_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_payment_member_refs"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.beneficiary_member_id IS NULL AND NEW.user_id IS NOT NULL THEN
    SELECT m.id INTO NEW.beneficiary_member_id
    FROM public.members m
    WHERE m.legacy_user_id = NEW.user_id OR m.account_id = NEW.user_id
    ORDER BY (m.legacy_user_id = NEW.user_id) DESC NULLS LAST
    LIMIT 1;
  END IF;
  IF NEW.payer_account_id IS NULL AND NEW.user_id IS NOT NULL THEN
    NEW.payer_account_id := NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."sync_payment_member_refs"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."sync_special_class_announcement"("p_special_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  r        record;
  v_ends   timestamptz;
  v_label  text;
  v_coach  text;
  v_title  text;
BEGIN
  SELECT sc.id, sc.session_date, sc.label, sc.title, sc.description, sc.coach_display,
         coalesce(o.start_time, s.start_time) AS start_time,
         coalesce(o.end_time, s.end_time)     AS end_time,
         coalesce(s.is_active, true)
           AND NOT coalesce(s.is_cancelled, false)
           AND NOT coalesce(o.is_cancelled, false) AS runs,
         CASE WHEN o.coach_id IS NOT NULL
              THEN array_prepend(o.coach_id, coalesce(o.extra_coach_ids, '{}'))
              ELSE array_prepend(s.coach_id, coalesce(s.extra_coach_ids, '{}'))
         END AS coach_ids
    INTO r
    FROM public.special_classes sc
    JOIN public.class_schedule s ON s.id = sc.schedule_id
    LEFT JOIN LATERAL (
      SELECT ov.start_time, ov.end_time, ov.is_cancelled, ov.coach_id, ov.extra_coach_ids
        FROM public.schedule_overrides ov
       WHERE ov.schedule_id = sc.schedule_id
         AND ov.override_date = sc.session_date
       ORDER BY ov.created_at DESC
       LIMIT 1
    ) o ON true
   WHERE sc.id = p_special_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_coach := nullif(btrim(coalesce(r.coach_display, '')), '');
  IF v_coach IS NULL THEN
    SELECT string_agg(c.full_name, ' & ' ORDER BY ids.ord)
      INTO v_coach
      FROM unnest(r.coach_ids) WITH ORDINALITY AS ids(id, ord)
      JOIN public.coaches c ON c.id = ids.id
     WHERE nullif(btrim(c.full_name), '') IS NOT NULL;
  END IF;

  v_ends  := (r.session_date + coalesce(r.end_time, '23:59'::time)) AT TIME ZONE 'Asia/Jakarta';
  v_label := coalesce(nullif(btrim(r.label), ''), 'Special Class');
  v_title := v_label || ': ' || r.title
             || coalesce(' with ' || v_coach, '')
             || ' · ' || to_char(r.session_date, 'Dy DD Mon')
             || coalesce(', ' || to_char(r.start_time, 'HH24:MI') || ' WIB', '');

  IF v_ends <= now() OR NOT r.runs THEN
    UPDATE public.announcements
       SET expires_at = least(v_ends, now()), updated_at = now()
     WHERE special_class_id = r.id
       AND (starts_at IS NULL OR starts_at < least(v_ends, now()));
    RETURN;
  END IF;

  INSERT INTO public.announcements
    (title, content, priority_label, display_order, is_active, starts_at, expires_at, special_class_id)
  VALUES
    (left(v_title, 200),
     coalesce(nullif(btrim(r.description), ''), r.title),
     'Special Class', 0, true, NULL, v_ends, r.id)
  ON CONFLICT (special_class_id) DO UPDATE
     SET title      = EXCLUDED.title,
         content    = EXCLUDED.content,
         expires_at = EXCLUDED.expires_at,
         updated_at = now();
END;
$$;


ALTER FUNCTION "public"."sync_special_class_announcement"("p_special_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."testimonial_insert_allowed"() RETURNS boolean
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN false
    WHEN public.is_admin_account(auth.uid()) THEN true
    WHEN public.moderator_can_write(auth.uid(), 'testimonials') THEN true
    ELSE public.check_and_increment_rate_limit('testimonial:' || auth.uid()::text, 5, 3600)
  END;
$$;


ALTER FUNCTION "public"."testimonial_insert_allowed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."tg_set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."tg_set_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."touch_managed_admin_last_login"() RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  UPDATE public.admin_managed_accounts
  SET last_login_at = now()
  WHERE user_id = auth.uid()
    AND has_role(auth.uid(), 'moderator'::app_role);
$$;


ALTER FUNCTION "public"."touch_managed_admin_last_login"() OWNER TO "postgres";


COMMENT ON FUNCTION "public"."touch_managed_admin_last_login"() IS 'Updates last_login_at for the authenticated sub-admin. Called on login. Only callable by authenticated users with moderator role. Uses SECURITY DEFINER so the UPDATE succeeds even though the RLS policy on admin_managed_accounts does not allow direct updates.';



CREATE OR REPLACE FUNCTION "public"."unregister_push_subscription"("p_subscription_id" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  delete from public.push_subscriptions
  where subscription_id = p_subscription_id
    and user_id = auth.uid();
end;
$$;


ALTER FUNCTION "public"."unregister_push_subscription"("p_subscription_id" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_member_details"("p_member_id" "uuid", "p_details" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT (public.can_manage_member(p_member_id) OR public.can_write_admin_table(auth.uid(), 'users')) THEN
    RAISE EXCEPTION 'Not authorized to edit this member';
  END IF;
  PERFORM public.apply_member_details(p_member_id, p_details);
END;
$$;


ALTER FUNCTION "public"."update_member_details"("p_member_id" "uuid", "p_details" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_member_profile"("p_member_id" "uuid", "p_full_name" "text", "p_date_of_birth" "date" DEFAULT NULL::"date", "p_gender" "text" DEFAULT NULL::"text", "p_emergency_contact_name" "text" DEFAULT NULL::"text", "p_emergency_contact_phone" "text" DEFAULT NULL::"text", "p_medical_notes" "text" DEFAULT NULL::"text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NOT (public.can_manage_member(p_member_id) OR public.can_write_admin_table(auth.uid(), 'users')) THEN
    RAISE EXCEPTION 'Not authorized to edit this member';
  END IF;
  IF COALESCE(btrim(p_full_name), '') = '' THEN
    RAISE EXCEPTION 'Full name is required';
  END IF;

  UPDATE public.members SET
    full_name               = btrim(p_full_name),
    date_of_birth           = p_date_of_birth,
    gender                  = p_gender,
    emergency_contact_name  = p_emergency_contact_name,
    emergency_contact_phone = p_emergency_contact_phone,
    medical_notes           = p_medical_notes,
    updated_at              = now()
  WHERE id = p_member_id;
END;
$$;


ALTER FUNCTION "public"."update_member_profile"("p_member_id" "uuid", "p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_emergency_contact_name" "text", "p_emergency_contact_phone" "text", "p_medical_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_updated_at_column"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."update_updated_at_column"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."verify_invoice_payment"("p_payment_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_pay     public.payment_history%ROWTYPE;
  v_inv     public.payment_invoices%ROWTYPE;
  v_result  record;
  v_child   text;
  v_whose   text;
  v_status  text;
  v_start   date;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_history') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering payments.';
  END IF;

  SELECT * INTO v_pay FROM public.payment_history WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found.';
  END IF;
  SELECT * INTO v_inv FROM public.payment_invoices WHERE id = v_pay.invoice_id FOR UPDATE;
  SELECT * INTO v_pay FROM public.payment_history WHERE id = p_payment_id FOR UPDATE;

  IF v_pay.status <> 'pending' OR v_inv.status <> 'waiting_verification' THEN
    RAISE EXCEPTION 'This submission has already been processed.';
  END IF;
  IF v_inv.membership_plan_id IS NULL THEN
    RAISE EXCEPTION 'This invoice has no membership package. Cancel it and create a new one.';
  END IF;

  SELECT * INTO v_result FROM public.invoice_apply_membership(v_inv.id, v_actor);
  SELECT um.start_date INTO v_start FROM public.user_memberships um WHERE um.id = v_result.membership_id;

  PERFORM set_config('credence.invoice_rpc', 'on', true);
  UPDATE public.payment_history
     SET status = 'completed',
         membership_id = v_result.membership_id,
         processed_by = v_actor,
         processed_at = now()
   WHERE id = v_pay.id;
  PERFORM set_config('credence.invoice_rpc', 'off', true);

  UPDATE public.payment_invoices
     SET status = 'paid', paid_at = now(), membership_id = v_result.membership_id
   WHERE id = v_inv.id;

  PERFORM public.invoice_record_registration(v_inv.id, v_pay.id, v_result.is_daily);

  SELECT m.full_name INTO v_child FROM public.members m WHERE m.id = v_inv.beneficiary_member_id;
  v_whose := CASE WHEN v_child IS NOT NULL THEN v_child || '''s' ELSE 'Your' END;
  v_status := CASE
    WHEN v_result.end_date IS NOT NULL AND v_start > (now() AT TIME ZONE 'Asia/Jakarta')::date
      THEN v_whose || ' new package starts on ' || to_char(v_start, 'Mon DD, YYYY')
           || ', right after the current one ends, and runs until ' || to_char(v_result.end_date, 'Mon DD, YYYY') || '.'
    WHEN v_result.end_date IS NOT NULL
      THEN v_whose || ' membership is active until ' || to_char(v_result.end_date, 'Mon DD, YYYY') || '.'
    ELSE v_whose || ' membership is now active.' END;

  PERFORM public.invoice_notify_member(
    v_inv.user_id, 'payment_approved',
    jsonb_build_object('plan', COALESCE(v_inv.plan_name_snapshot, 'membership'), 'membership_status', v_status),
    '/user/membership/invoices/' || v_inv.id
  );

  INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, new_data)
  VALUES (v_actor, 'payment_verified', 'payment_history', v_pay.id,
          jsonb_build_object('invoice_number', v_inv.invoice_number, 'member_id', v_inv.user_id, 'amount', v_pay.amount));

  RETURN jsonb_build_object(
    'plan_name', v_inv.plan_name_snapshot,
    'start_date', v_start,
    'end_date', v_result.end_date,
    'child_name', v_child
  );
END;
$$;


ALTER FUNCTION "public"."verify_invoice_payment"("p_payment_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."verify_shop_order_payment"("p_order_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_order  public.shop_orders%ROWTYPE;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'shop_orders') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering merch orders.';
  END IF;

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;
  IF v_order.status <> 'waiting_verification' THEN
    RAISE EXCEPTION 'This payment has already been processed.';
  END IF;

  UPDATE public.shop_orders
     SET status = 'ready_for_pickup',
         paid_method = 'transfer',
         paid_at = now(),
         verified_at = now(),
         verified_by = v_actor,
         ready_at = now(),
         expires_on = NULL
   WHERE id = v_order.id;

  INSERT INTO public.shop_order_events (order_id, event, actor_id) VALUES (v_order.id, 'verified', v_actor);
END;
$$;


ALTER FUNCTION "public"."verify_shop_order_payment"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."withdraw_package_request"("p_request_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  UPDATE public.package_requests SET status = 'withdrawn', decided_at = now()
   WHERE id = p_request_id AND user_id = auth.uid() AND status = 'pending';
  IF NOT FOUND THEN RAISE EXCEPTION 'This request can no longer be withdrawn.'; END IF;
END;
$$;


ALTER FUNCTION "public"."withdraw_package_request"("p_request_id" "uuid") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."activity_logs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "action" "text" NOT NULL,
    "entity_type" "text",
    "entity_id" "uuid",
    "old_data" "jsonb",
    "new_data" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "details" "jsonb",
    "ip_address" "inet"
);


ALTER TABLE "public"."activity_logs" OWNER TO "postgres";


COMMENT ON TABLE "public"."activity_logs" IS 'Audit trail for admin actions';



CREATE TABLE IF NOT EXISTS "public"."admin_managed_accounts" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "sequence_number" integer NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "permissions" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "created_by" "uuid",
    "last_login_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."admin_managed_accounts" OWNER TO "postgres";


COMMENT ON TABLE "public"."admin_managed_accounts" IS 'Sub-admin accounts created and managed by the root Admin. Each row represents a managed admin (Admin -N) with a sequential number, permission scope, and activity tracking.';



COMMENT ON COLUMN "public"."admin_managed_accounts"."sequence_number" IS 'Auto-assigned sequential number (Admin -1, Admin -2, etc.). Immutable — never changes or has gaps.';



COMMENT ON COLUMN "public"."admin_managed_accounts"."permissions" IS 'Array of route paths the sub-admin can access (e.g. [''/admin/members'', ''/admin/coaches'']). Validated server-side against VALID_ADMIN_PATHS whitelist.';



CREATE SEQUENCE IF NOT EXISTS "public"."admin_managed_accounts_sequence_number_seq"
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."admin_managed_accounts_sequence_number_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."admin_managed_accounts_sequence_number_seq" OWNED BY "public"."admin_managed_accounts"."sequence_number";



CREATE TABLE IF NOT EXISTS "public"."admin_path_tables" (
    "admin_path" "text" NOT NULL,
    "table_name" "text" NOT NULL
);


ALTER TABLE "public"."admin_path_tables" OWNER TO "postgres";


COMMENT ON TABLE "public"."admin_path_tables" IS 'Which tables each grantable admin path may write. Read by moderator_can_write(); INSERT/UPDATE only — DELETE is never granted to moderators.';



CREATE TABLE IF NOT EXISTS "public"."admin_quick_actions" (
    "user_id" "uuid" NOT NULL,
    "paths" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "admin_quick_actions_max_four" CHECK (("cardinality"("paths") <= 4))
);


ALTER TABLE "public"."admin_quick_actions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."admin_users" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "text" DEFAULT 'super_admin'::"text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "created_by" "uuid",
    "permissions" "jsonb" DEFAULT '[]'::"jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "admin_users_role_check" CHECK (("role" = ANY (ARRAY['super_admin'::"text", 'admin'::"text", 'coach'::"text"])))
);


ALTER TABLE "public"."admin_users" OWNER TO "postgres";


COMMENT ON TABLE "public"."admin_users" IS 'Admin/coach access control';



CREATE TABLE IF NOT EXISTS "public"."announcements" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "content" "text" NOT NULL,
    "priority_label" "text",
    "display_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "starts_at" timestamp with time zone,
    "expires_at" timestamp with time zone,
    "archived_at" timestamp with time zone,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "special_class_id" "uuid",
    CONSTRAINT "announcements_content_not_blank" CHECK (("length"("btrim"("content")) > 0)),
    CONSTRAINT "announcements_schedule_valid" CHECK ((("expires_at" IS NULL) OR ("starts_at" IS NULL) OR ("expires_at" > "starts_at"))),
    CONSTRAINT "announcements_title_not_blank" CHECK (("length"("btrim"("title")) > 0))
);


ALTER TABLE "public"."announcements" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."app_failures" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "occurred_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "text" NOT NULL,
    "surface" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "what" "text" NOT NULL,
    "path" "text",
    "reason" "text" NOT NULL,
    "detail" "text",
    "recovered_at" timestamp with time zone,
    CONSTRAINT "app_failures_detail_check" CHECK ((("detail" IS NULL) OR ("char_length"("detail") <= 500))),
    CONSTRAINT "app_failures_kind_check" CHECK (("kind" = ANY (ARRAY['load'::"text", 'action'::"text", 'crash'::"text"]))),
    CONSTRAINT "app_failures_path_check" CHECK ((("path" IS NULL) OR ("char_length"("path") <= 200))),
    CONSTRAINT "app_failures_reason_check" CHECK (("reason" = ANY (ARRAY['offline-after-send'::"text", 'server'::"text", 'refused'::"text", 'unknown'::"text"]))),
    CONSTRAINT "app_failures_role_check" CHECK (("role" = ANY (ARRAY['member'::"text", 'coach'::"text", 'admin'::"text", 'moderator'::"text"]))),
    CONSTRAINT "app_failures_surface_check" CHECK (("surface" = ANY (ARRAY['portal'::"text", 'coach'::"text", 'admin'::"text", 'register'::"text"]))),
    CONSTRAINT "app_failures_what_check" CHECK (("what" ~ '^[A-Za-z0-9][A-Za-z0-9._/:-]{0,119}$'::"text"))
);


ALTER TABLE "public"."app_failures" OWNER TO "postgres";


COMMENT ON TABLE "public"."app_failures" IS 'Failure log: one row per failure a signed-in person ran into (load / action / crash), kept 30 days. Admin-read only; written by log_app_failure() and mark_app_failure_recovered().';



CREATE TABLE IF NOT EXISTS "public"."ask_unanswered_questions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "question" "text" NOT NULL,
    "page_path" "text",
    "asked_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "ask_unanswered_questions_page_path_check" CHECK ((("page_path" IS NULL) OR ("char_length"("page_path") <= 200))),
    CONSTRAINT "ask_unanswered_questions_question_check" CHECK ((("char_length"("question") >= 1) AND ("char_length"("question") <= 300)))
);


ALTER TABLE "public"."ask_unanswered_questions" OWNER TO "postgres";


COMMENT ON TABLE "public"."ask_unanswered_questions" IS 'Questions the admin Ask box matched to nothing (text, page, time). Admin-read only, no UI; written by log_ask_unanswered().';



CREATE TABLE IF NOT EXISTS "public"."automation_settings" (
    "key" "text" NOT NULL,
    "enabled" boolean DEFAULT true NOT NULL,
    "title" "text" NOT NULL,
    "message" "text" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "category" "text"
);


ALTER TABLE "public"."automation_settings" OWNER TO "postgres";


COMMENT ON COLUMN "public"."automation_settings"."category" IS 'Notification category (users.notification_prefs key) a member can switch off; NULL = always delivered.';



CREATE TABLE IF NOT EXISTS "public"."belt_promotions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "from_belt" "text",
    "to_belt" "text" NOT NULL,
    "promotion_date" "date" DEFAULT "public"."jakarta_today"() NOT NULL,
    "instructor_notes" "text",
    "promoted_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "from_stripes" integer DEFAULT 0 NOT NULL,
    "to_stripes" integer DEFAULT 0 NOT NULL,
    "member_id" "uuid",
    CONSTRAINT "belt_promotions_owner_present" CHECK ((("user_id" IS NOT NULL) OR ("member_id" IS NOT NULL)))
);


ALTER TABLE "public"."belt_promotions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."booking_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "booking_id" "uuid" NOT NULL,
    "actor_id" "uuid" NOT NULL,
    "event_type" "text" NOT NULL,
    "from_status" "text",
    "to_status" "text",
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "booking_events_event_type_check" CHECK (("event_type" = ANY (ARRAY['created'::"text", 'checked_in'::"text", 'marked_absent'::"text", 'cancelled'::"text", 'undo'::"text", 'walk_in'::"text", 'promoted_from_waitlist'::"text", 'resend_confirmation'::"text", 'class_reminder'::"text", 'note_updated'::"text"])))
);


ALTER TABLE "public"."booking_events" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."bookings" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "schedule_id" "uuid",
    "booking_date" "date" NOT NULL,
    "status" "text" DEFAULT 'confirmed'::"text",
    "checked_in_by_user_at" timestamp with time zone,
    "confirmed_by_coach_at" timestamp with time zone,
    "coach_id" "uuid",
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "class_id" "uuid",
    "checked_in_at" timestamp with time zone,
    "is_manual" boolean DEFAULT false,
    "booked_by" "uuid",
    "coach_name_snapshot" "text",
    "class_name_snapshot" "text",
    "class_time_snapshot" "text",
    "cancelled_at" timestamp with time zone,
    "cancelled_by" "uuid",
    "cancel_reason" "text",
    "late_cancel" boolean DEFAULT false,
    "training_format_snapshot" "text",
    "member_id" "uuid",
    CONSTRAINT "bookings_owner_present" CHECK ((("user_id" IS NOT NULL) OR ("member_id" IS NOT NULL))),
    CONSTRAINT "bookings_status_check" CHECK (("status" = ANY (ARRAY['confirmed'::"text", 'cancelled'::"text", 'attended'::"text", 'no_show'::"text"]))),
    CONSTRAINT "bookings_training_format_snapshot_check" CHECK (("training_format_snapshot" = ANY (ARRAY['gi'::"text", 'nogi'::"text", 'mixed'::"text"])))
);


ALTER TABLE "public"."bookings" OWNER TO "postgres";


COMMENT ON TABLE "public"."bookings" IS 'User class bookings with check-in tracking';



COMMENT ON COLUMN "public"."bookings"."is_manual" IS 'TRUE when booking was created manually by an admin';



COMMENT ON COLUMN "public"."bookings"."booked_by" IS 'User ID of the admin who created the booking';



COMMENT ON COLUMN "public"."bookings"."cancelled_at" IS 'Timestamp when booking was cancelled';



COMMENT ON COLUMN "public"."bookings"."cancelled_by" IS 'User ID (admin) who cancelled the booking';



COMMENT ON COLUMN "public"."bookings"."cancel_reason" IS 'Optional reason provided at cancellation time';



COMMENT ON COLUMN "public"."bookings"."late_cancel" IS 'TRUE when booking was cancelled within the late-cancel window';



CREATE TABLE IF NOT EXISTS "public"."bundle_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "bundle_id" "uuid" NOT NULL,
    "product_id" "uuid" NOT NULL,
    "fixed_variant_id" "uuid",
    "quantity" integer DEFAULT 1 NOT NULL,
    "display_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "bundle_items_not_itself" CHECK (("bundle_id" <> "product_id")),
    CONSTRAINT "bundle_items_quantity_check" CHECK ((("quantity" >= 1) AND ("quantity" <= 20)))
);


ALTER TABLE "public"."bundle_items" OWNER TO "postgres";


COMMENT ON TABLE "public"."bundle_items" IS 'A real product inside a bundle. The bundle is sold out when any item has no active variant in stock (or its fixed variant is out).';



CREATE TABLE IF NOT EXISTS "public"."class_schedule" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "class_id" "uuid",
    "coach_id" "uuid",
    "day_of_week" integer NOT NULL,
    "start_time" time without time zone NOT NULL,
    "end_time" time without time zone NOT NULL,
    "location" "text" DEFAULT 'Main Studio'::"text",
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "room" "text" DEFAULT 'Main Room'::"text",
    "is_recurring" boolean DEFAULT true,
    "specific_date" "date",
    "is_cancelled" boolean DEFAULT false,
    "cancellation_reason" "text",
    "extra_coach_ids" "uuid"[] DEFAULT '{}'::"uuid"[],
    "training_format" "text",
    CONSTRAINT "class_schedule_class_or_one_time" CHECK ((("class_id" IS NOT NULL) OR ("specific_date" IS NOT NULL))),
    CONSTRAINT "class_schedule_day_of_week_check" CHECK ((("day_of_week" >= 0) AND ("day_of_week" <= 6))),
    CONSTRAINT "class_schedule_training_format_check" CHECK (("training_format" = ANY (ARRAY['gi'::"text", 'nogi'::"text", 'mixed'::"text"]))),
    CONSTRAINT "valid_time_range" CHECK (("end_time" > "start_time"))
);


ALTER TABLE "public"."class_schedule" OWNER TO "postgres";


COMMENT ON TABLE "public"."class_schedule" IS 'Weekly recurring class schedule';



CREATE TABLE IF NOT EXISTS "public"."classes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "class_type" "text" NOT NULL,
    "description" "text",
    "full_description" "text",
    "duration_minutes" integer DEFAULT 60,
    "capacity" integer,
    "image_url" "text",
    "what_you_learn" "jsonb" DEFAULT '[]'::"jsonb",
    "what_to_bring" "jsonb" DEFAULT '[]'::"jsonb",
    "is_active" boolean DEFAULT true,
    "order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "day" "text",
    "time_slot" "text",
    "instructor_name" "text",
    "max_capacity" integer DEFAULT 20,
    "skill_level" "text",
    "category" "text" DEFAULT 'adults'::"text",
    "card_dot_color" "text",
    "card_border_color" "text",
    "header_image_url" "text",
    CONSTRAINT "classes_class_type_check" CHECK (("class_type" = ANY (ARRAY['adult_gi'::"text", 'adult_nogi'::"text", 'kids'::"text", 'kids_gi'::"text", 'open_mat'::"text", 'private'::"text"])))
);


ALTER TABLE "public"."classes" OWNER TO "postgres";


COMMENT ON TABLE "public"."classes" IS 'Class programs: Adults Gi/No-Gi, Kids, Private';



COMMENT ON COLUMN "public"."classes"."header_image_url" IS 'Hero/header banner image for the class detail page. Falls back to image_url, then the class-type default, when null.';



CREATE TABLE IF NOT EXISTS "public"."coach_session_attendance" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "coach_id" "uuid" NOT NULL,
    "user_id" "uuid",
    "schedule_id" "uuid",
    "session_date" "date" NOT NULL,
    "scheduled_start_at" timestamp with time zone NOT NULL,
    "scheduled_end_at" timestamp with time zone NOT NULL,
    "checked_in_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "check_in_status" "text" NOT NULL,
    "photo_path" "text",
    "checked_out_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "class_id" "uuid",
    "class_name_snapshot" "text",
    "recorded_by" "uuid",
    "checked_out_by" "uuid",
    CONSTRAINT "coach_session_attendance_check_in_status_check" CHECK (("check_in_status" = ANY (ARRAY['on_time'::"text", 'late'::"text"])))
);


ALTER TABLE "public"."coach_session_attendance" OWNER TO "postgres";


COMMENT ON TABLE "public"."coach_session_attendance" IS 'One row per coach per taught session. "Missed" is NOT stored: it is an assigned session with no row once the session has ended.';



COMMENT ON COLUMN "public"."coach_session_attendance"."recorded_by" IS 'Staff account that checked the coach in from Bookings; NULL = the coach checked in themselves.';



COMMENT ON COLUMN "public"."coach_session_attendance"."checked_out_by" IS 'Staff account that checked the coach out from Bookings; NULL = the coach (or not checked out).';



CREATE TABLE IF NOT EXISTS "public"."coaches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "title" "text",
    "email" "text",
    "profile_image" "text",
    "belt_rank" "text" NOT NULL,
    "bio" "text",
    "full_bio" "text",
    "credentials" "text",
    "achievements" "text",
    "teaching_philosophy" "text",
    "is_active" boolean DEFAULT true,
    "order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "experience_years" integer,
    "full_name" "text",
    "phone" "text",
    "photo_url" "text",
    "specializations" "text"[],
    "certifications" "text"[],
    "social_handle" "text",
    "social_url" "text",
    "lineage_chain" "jsonb",
    "metrics_years_teaching" integer,
    "metrics_promoted_students" integer,
    "metrics_competition_medals" integer,
    "photo_focus_x" integer DEFAULT 50 NOT NULL,
    "photo_focus_y" integer DEFAULT 50 NOT NULL,
    "belt_degree" smallint DEFAULT 0 NOT NULL,
    "gender" "text",
    "since_year" integer,
    "hero_image_url" "text",
    "hero_zoom" integer DEFAULT 100 NOT NULL,
    "cta_focus_x" integer DEFAULT 50 NOT NULL,
    "cta_focus_y" integer DEFAULT 50 NOT NULL,
    "cta_zoom" integer DEFAULT 100 NOT NULL,
    "user_id" "uuid",
    CONSTRAINT "coaches_belt_degree_check" CHECK ((("belt_degree" >= 0) AND ("belt_degree" <= 4))),
    CONSTRAINT "coaches_belt_rank_check" CHECK (("belt_rank" = ANY (ARRAY['white'::"text", 'grey'::"text", 'yellow'::"text", 'orange'::"text", 'green'::"text", 'blue'::"text", 'purple'::"text", 'brown'::"text", 'black'::"text", 'coral'::"text", 'red'::"text"]))),
    CONSTRAINT "coaches_cta_focus_x_range" CHECK ((("cta_focus_x" >= 0) AND ("cta_focus_x" <= 100))),
    CONSTRAINT "coaches_cta_focus_y_range" CHECK ((("cta_focus_y" >= 0) AND ("cta_focus_y" <= 100))),
    CONSTRAINT "coaches_cta_zoom_range" CHECK ((("cta_zoom" >= 100) AND ("cta_zoom" <= 300))),
    CONSTRAINT "coaches_hero_zoom_range" CHECK ((("hero_zoom" >= 100) AND ("hero_zoom" <= 300))),
    CONSTRAINT "coaches_photo_focus_x_range" CHECK ((("photo_focus_x" >= 0) AND ("photo_focus_x" <= 100))),
    CONSTRAINT "coaches_photo_focus_y_range" CHECK ((("photo_focus_y" >= 0) AND ("photo_focus_y" <= 100)))
);


ALTER TABLE "public"."coaches" OWNER TO "postgres";


COMMENT ON TABLE "public"."coaches" IS 'Coach profiles with belt rank and profile pictures (required)';



COMMENT ON COLUMN "public"."coaches"."social_handle" IS 'Public social handle (e.g., @coachname).';



COMMENT ON COLUMN "public"."coaches"."social_url" IS 'Public social profile URL.';



COMMENT ON COLUMN "public"."coaches"."lineage_chain" IS 'Ordered lineage nodes as JSON array, e.g. [{"name":"Master","belt":"Black Belt"}].';



COMMENT ON COLUMN "public"."coaches"."metrics_years_teaching" IS 'Optional override for years coaching metric.';



COMMENT ON COLUMN "public"."coaches"."metrics_promoted_students" IS 'Optional promoted students metric shown on coach profile.';



COMMENT ON COLUMN "public"."coaches"."metrics_competition_medals" IS 'Optional competition medals metric shown on coach profile.';



COMMENT ON COLUMN "public"."coaches"."hero_image_url" IS 'Optional full-bleed cover image for the public coach detail page. Falls back to profile_image when null.';



COMMENT ON COLUMN "public"."coaches"."hero_zoom" IS 'Zoom (%) for the coach detail hero cover image. 100 = fit (no zoom).';



COMMENT ON COLUMN "public"."coaches"."cta_focus_x" IS 'Horizontal focal point (%) for the coach detail closing CTA band image. 50 = center.';



COMMENT ON COLUMN "public"."coaches"."cta_focus_y" IS 'Vertical focal point (%) for the coach detail closing CTA band image. 50 = center.';



COMMENT ON COLUMN "public"."coaches"."cta_zoom" IS 'Zoom (%) for the coach detail closing CTA band image. 100 = fit (no zoom).';



COMMENT ON COLUMN "public"."coaches"."user_id" IS 'The login this coach profile belongs to. NULL = profile only, no coach access.';



CREATE OR REPLACE VIEW "public"."coaches_public" WITH ("security_invoker"='on') AS
 SELECT "id",
    "full_name",
    "name",
    "slug",
    "title",
    "photo_url",
    "profile_image",
    "belt_rank",
    "bio",
    "full_bio",
    "order",
    "specializations",
    "certifications",
    "credentials",
    "achievements",
    "teaching_philosophy",
    "experience_years",
    "social_handle",
    "social_url",
    "lineage_chain",
    "metrics_years_teaching",
    "metrics_competition_medals",
    "metrics_promoted_students",
    "photo_focus_x",
    "photo_focus_y",
    "is_active",
    "created_at",
    "updated_at"
   FROM "public"."coaches"
  WHERE ("is_active" = true);


ALTER VIEW "public"."coaches_public" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."consent_records" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "member_id" "uuid" NOT NULL,
    "granted_by_account_id" "uuid",
    "consent_type" "text" NOT NULL,
    "policy_version" "text" NOT NULL,
    "granted_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "withdrawn_at" timestamp with time zone,
    "verification_method" "text",
    "ip_address" "text",
    "user_agent" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "consent_records_consent_type_check" CHECK (("consent_type" = ANY (ARRAY['training'::"text", 'photo'::"text", 'public_recognition'::"text", 'marketing'::"text", 'training_waiver'::"text", 'terms'::"text", 'media'::"text"])))
);


ALTER TABLE "public"."consent_records" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."contact_submissions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" character varying(255) NOT NULL,
    "email" character varying(255) NOT NULL,
    "phone" character varying(50),
    "subject" character varying(500),
    "message" "text" NOT NULL,
    "status" character varying(50) DEFAULT 'new'::character varying,
    "replied_at" timestamp with time zone,
    "replied_by" "uuid",
    "admin_notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."contact_submissions" OWNER TO "postgres";


COMMENT ON TABLE "public"."contact_submissions" IS 'Public contact form submissions. RLS policy blocks all direct inserts; submissions must go through a service_role edge function for validation, sanitization, and rate limiting.';



CREATE TABLE IF NOT EXISTS "public"."dashboard_default_layout" (
    "id" boolean DEFAULT true NOT NULL,
    "cards" "jsonb",
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "dashboard_default_layout_cards_check" CHECK ((("cards" IS NULL) OR ("jsonb_typeof"("cards") = 'array'::"text"))),
    CONSTRAINT "dashboard_default_layout_id_check" CHECK ("id")
);


ALTER TABLE "public"."dashboard_default_layout" OWNER TO "postgres";


COMMENT ON TABLE "public"."dashboard_default_layout" IS 'The admin dashboard''s default layout (one row): used by every staff account without its own dashboard_layouts row. Written by an admin only. cards NULL / no row = the layout in code.';



CREATE TABLE IF NOT EXISTS "public"."dashboard_layouts" (
    "user_id" "uuid" NOT NULL,
    "cards" "jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "dashboard_layouts_cards_check" CHECK ((("cards" IS NULL) OR ("jsonb_typeof"("cards") = 'array'::"text")))
);


ALTER TABLE "public"."dashboard_layouts" OWNER TO "postgres";


COMMENT ON TABLE "public"."dashboard_layouts" IS 'Admin dashboard card order and hidden cards, one row per staff account (admin or moderator). cards NULL = the default layout.';



CREATE TABLE IF NOT EXISTS "public"."email_templates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "subject" "text" NOT NULL,
    "body" "text" NOT NULL,
    "template_type" "text" DEFAULT 'general'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."email_templates" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."faqs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "question" "text" NOT NULL,
    "answer" "text" NOT NULL,
    "category" "text" DEFAULT 'general'::"text",
    "is_active" boolean DEFAULT true,
    "order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "is_featured" boolean DEFAULT false,
    "display_order" integer DEFAULT 0,
    "is_published" boolean DEFAULT true,
    CONSTRAINT "faqs_category_check" CHECK (("category" = ANY (ARRAY['general'::"text", 'getting_started'::"text", 'classes'::"text", 'pricing'::"text", 'membership'::"text", 'equipment'::"text", 'other'::"text"])))
);


ALTER TABLE "public"."faqs" OWNER TO "postgres";


COMMENT ON TABLE "public"."faqs" IS 'Frequently asked questions';



CREATE TABLE IF NOT EXISTS "public"."friendships" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "requester_id" "uuid" NOT NULL,
    "addressee_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "friendships_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'accepted'::"text", 'declined'::"text", 'blocked'::"text"])))
);


ALTER TABLE "public"."friendships" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."gallery" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "image_url" "text" NOT NULL,
    "thumbnail_url" "text",
    "title" "text",
    "description" "text",
    "category" "text" DEFAULT 'training'::"text" NOT NULL,
    "is_active" boolean DEFAULT true,
    "order" integer DEFAULT 0,
    "uploaded_at" timestamp with time zone DEFAULT "now"(),
    "uploaded_by" "uuid",
    "display_order" integer DEFAULT 0,
    "is_featured" boolean DEFAULT false,
    "is_published" boolean DEFAULT true,
    "tags" "text"[],
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "gallery_category_allowed" CHECK (("category" = ANY (ARRAY['training'::"text", 'academy'::"text", 'kids'::"text", 'competition'::"text", 'event'::"text"])))
);


ALTER TABLE "public"."gallery" OWNER TO "postgres";


COMMENT ON TABLE "public"."gallery" IS 'Photo gallery with categories';



CREATE TABLE IF NOT EXISTS "public"."guardian_relationships" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "guardian_account_id" "uuid" NOT NULL,
    "member_id" "uuid" NOT NULL,
    "relationship_type" "text",
    "is_primary" boolean DEFAULT false NOT NULL,
    "can_book" boolean DEFAULT true NOT NULL,
    "can_pay" boolean DEFAULT true NOT NULL,
    "can_edit_profile" boolean DEFAULT true NOT NULL,
    "can_pickup" boolean DEFAULT false NOT NULL,
    "verification_status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "verified_at" timestamp with time zone,
    "reviewed_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "added_by" "text" NOT NULL,
    "rejection_reason" "text",
    "decided_at" timestamp with time zone,
    CONSTRAINT "guardian_relationships_added_by_check" CHECK (("added_by" = ANY (ARRAY['guardian'::"text", 'staff'::"text"]))),
    CONSTRAINT "guardian_relationships_rejection_reason_length" CHECK ((("rejection_reason" IS NULL) OR (("char_length"("rejection_reason") >= 5) AND ("char_length"("rejection_reason") <= 300)))),
    CONSTRAINT "guardian_relationships_rejection_reason_present" CHECK ((("verification_status" <> 'rejected'::"text") OR ("rejection_reason" IS NOT NULL))),
    CONSTRAINT "guardian_relationships_verification_status_check" CHECK (("verification_status" = ANY (ARRAY['pending'::"text", 'verified'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."guardian_relationships" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."households" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text",
    "primary_account_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."households" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."locations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "address" "text" NOT NULL,
    "city" "text",
    "postal_code" "text",
    "phone" "text",
    "email" "text",
    "whatsapp_number" "text",
    "map_url" "text",
    "image_url" "text",
    "amenities" "jsonb" DEFAULT '[]'::"jsonb",
    "hours_of_operation" "jsonb" DEFAULT '{}'::"jsonb",
    "is_active" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "state" "text",
    "country" "text" DEFAULT 'Indonesia'::"text",
    "google_maps_url" "text",
    "operating_hours" "jsonb",
    "is_main_location" boolean DEFAULT false
);


ALTER TABLE "public"."locations" OWNER TO "postgres";


COMMENT ON TABLE "public"."locations" IS 'Academy location(s) and facility information';



CREATE TABLE IF NOT EXISTS "public"."members" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "account_id" "uuid",
    "household_id" "uuid",
    "member_type" "text" DEFAULT 'adult'::"text" NOT NULL,
    "full_name" "text" NOT NULL,
    "date_of_birth" "date",
    "gender" "text",
    "belt_rank" "text" DEFAULT 'white'::"text" NOT NULL,
    "belt_stripes" integer DEFAULT 0,
    "dan_degree" integer,
    "declared_belt" "text",
    "first_time_bjj" boolean,
    "experience_level" "text" DEFAULT 'beginner'::"text",
    "profile_photo_url" "text",
    "bio" "text",
    "emergency_contact_name" "text",
    "emergency_contact_phone" "text",
    "medical_notes" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "is_public" boolean DEFAULT false NOT NULL,
    "legacy_user_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "joined_at" "date" DEFAULT "public"."jakarta_today"(),
    "is_legacy_override" boolean,
    "weight_kg" numeric(5,1),
    "height_cm" numeric(5,1),
    "institution" "text",
    "residence_area" "text",
    "previous_academy" "text",
    "referral_source" "text",
    "program_interest" "text",
    "support_notes" "text",
    CONSTRAINT "members_belt_stripes_check" CHECK ((("belt_stripes" >= 0) AND ("belt_stripes" <= 4))),
    CONSTRAINT "members_gender_check" CHECK ((("gender" IS NULL) OR ("gender" = ANY (ARRAY['male'::"text", 'female'::"text"])))),
    CONSTRAINT "members_height_cm_range" CHECK ((("height_cm" IS NULL) OR (("height_cm" >= (50)::numeric) AND ("height_cm" <= (250)::numeric)))),
    CONSTRAINT "members_institution_len" CHECK ((("institution" IS NULL) OR ("length"("institution") <= 120))),
    CONSTRAINT "members_medical_notes_len" CHECK ((("medical_notes" IS NULL) OR ("length"("medical_notes") <= 1000))),
    CONSTRAINT "members_member_type_check" CHECK (("member_type" = ANY (ARRAY['adult'::"text", 'child'::"text"]))),
    CONSTRAINT "members_previous_academy_len" CHECK ((("previous_academy" IS NULL) OR ("length"("previous_academy") <= 120))),
    CONSTRAINT "members_program_interest_len" CHECK ((("program_interest" IS NULL) OR ("length"("program_interest") <= 60))),
    CONSTRAINT "members_referral_source_form" CHECK ((("referral_source" IS NULL) OR ("referral_source" ~ '^(friend|instagram|tiktok|other_social|google|walk_by|event|school_work|other)(: .+)?$'::"text"))),
    CONSTRAINT "members_referral_source_len" CHECK ((("referral_source" IS NULL) OR ("length"("referral_source") <= 200))),
    CONSTRAINT "members_residence_area_len" CHECK ((("residence_area" IS NULL) OR ("length"("residence_area") <= 120))),
    CONSTRAINT "members_support_notes_len" CHECK ((("support_notes" IS NULL) OR ("length"("support_notes") <= 1000))),
    CONSTRAINT "members_weight_kg_range" CHECK ((("weight_kg" IS NULL) OR (("weight_kg" >= (5)::numeric) AND ("weight_kg" <= (300)::numeric))))
);


ALTER TABLE "public"."members" OWNER TO "postgres";


COMMENT ON COLUMN "public"."members"."is_legacy_override" IS 'Manual legacy classification override: NULL=auto (joined_at < go-live), true=force legacy, false=force new.';



CREATE TABLE IF NOT EXISTS "public"."membership_plans" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "price" numeric(10,2) NOT NULL,
    "currency" "text" DEFAULT 'IDR'::"text",
    "plan_type" "text" NOT NULL,
    "target_audience" "text" NOT NULL,
    "duration_days" integer,
    "description" "text",
    "features" "jsonb" DEFAULT '[]'::"jsonb",
    "is_active" boolean DEFAULT true,
    "order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "duration_months" integer,
    "classes_per_week" integer,
    "class_access" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "access_track" "text",
    "booking_limit" integer,
    "card_color" "text",
    CONSTRAINT "membership_plans_access_track_check" CHECK ((("access_track" IS NULL) OR ("access_track" = ANY (ARRAY['all-levels'::"text", 'beginner'::"text"])))),
    CONSTRAINT "membership_plans_booking_limit_check" CHECK ((("booking_limit" IS NULL) OR (("booking_limit" >= 1) AND ("booking_limit" <= 3)))),
    CONSTRAINT "membership_plans_card_color_hex_check" CHECK ((("card_color" IS NULL) OR ("card_color" ~ '^#[0-9A-Fa-f]{6}$'::"text"))),
    CONSTRAINT "membership_plans_plan_type_check" CHECK (("plan_type" = ANY (ARRAY['monthly'::"text", 'daily_pass'::"text", 'trial'::"text"]))),
    CONSTRAINT "membership_plans_target_audience_check" CHECK (("target_audience" = ANY (ARRAY['adult'::"text", 'adults'::"text", 'kids'::"text", 'children'::"text"])))
);


ALTER TABLE "public"."membership_plans" OWNER TO "postgres";


COMMENT ON TABLE "public"."membership_plans" IS 'Pricing plans: Adult/Kids Monthly and Daily Pass';



COMMENT ON COLUMN "public"."membership_plans"."class_access" IS 'Array of class IDs (from public.classes) this package grants booking access to. Shared across all plans with the same (target_audience, plan_type) bucket — packages differ only by duration. Managed in the admin Membership Management page via the Shared Class Access editor.';



COMMENT ON COLUMN "public"."membership_plans"."booking_limit" IS 'Number of free bookings a trial plan grants (1-3). NULL for non-trial plans.';



COMMENT ON COLUMN "public"."membership_plans"."card_color" IS 'Hex color (#RRGGBB) used for this package''s pricing card accent. NULL = frontend default.';



CREATE TABLE IF NOT EXISTS "public"."notification_dispatch_log" (
    "kind" "text" NOT NULL,
    "ref" "text" NOT NULL,
    "sent_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."notification_dispatch_log" OWNER TO "postgres";


COMMENT ON TABLE "public"."notification_dispatch_log" IS 'Which scheduled reminder was already sent (no policies: written by the reminder jobs only).';



CREATE TABLE IF NOT EXISTS "public"."notification_templates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "label" "text" NOT NULL,
    "category" "text" DEFAULT 'General'::"text" NOT NULL,
    "title" "text" NOT NULL,
    "message" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."notification_templates" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "message" "text" NOT NULL,
    "is_read" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "link_to" "text",
    "category" "text",
    "push_sent_at" timestamp with time zone,
    "automation_key" "text",
    "sent_by" "uuid",
    "email_kind" "text",
    "email_sent_at" timestamp with time zone
);


ALTER TABLE "public"."notifications" OWNER TO "postgres";


COMMENT ON COLUMN "public"."notifications"."automation_key" IS 'automation_settings.key of the template that produced this notification, if any.';



COMMENT ON COLUMN "public"."notifications"."sent_by" IS '';



COMMENT ON COLUMN "public"."notifications"."email_kind" IS 'Set by a producer that also wants this notification emailed; names the email_templates.template_type to use.';



CREATE TABLE IF NOT EXISTS "public"."package_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "beneficiary_member_id" "uuid",
    "membership_plan_id" "uuid",
    "program_interest" "text",
    "note" "text",
    "source" "text" DEFAULT 'member_portal'::"text" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "invoice_id" "uuid",
    "decided_by" "uuid",
    "decided_at" timestamp with time zone,
    "decline_reason" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "package_requests_decline_reason" CHECK ((("status" <> 'declined'::"text") OR ("decline_reason" IS NOT NULL))),
    CONSTRAINT "package_requests_note_check" CHECK ((("note" IS NULL) OR ("length"("note") <= 500))),
    CONSTRAINT "package_requests_plan_or_program" CHECK ((("membership_plan_id" IS NOT NULL) OR ("program_interest" IS NOT NULL))),
    CONSTRAINT "package_requests_program_interest_check" CHECK ((("program_interest" IS NULL) OR ("length"("program_interest") <= 60))),
    CONSTRAINT "package_requests_source_check" CHECK (("source" = ANY (ARRAY['signup'::"text", 'member_portal'::"text"]))),
    CONSTRAINT "package_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'approved'::"text", 'declined'::"text", 'withdrawn'::"text"])))
);


ALTER TABLE "public"."package_requests" OWNER TO "postgres";


COMMENT ON TABLE "public"."package_requests" IS 'A package a member asked for (sign-up or portal). Approving creates an Unpaid invoice. Written only through request_package / approve_package_request / decline_package_request / withdraw_package_request.';



CREATE TABLE IF NOT EXISTS "public"."page_content" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "page_slug" "text" NOT NULL,
    "section_key" "text" NOT NULL,
    "content" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "is_published" boolean DEFAULT true,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "page_name" "text",
    "section_name" "text",
    "content_type" "text",
    "content_text" "text",
    "order" integer DEFAULT 0
);


ALTER TABLE "public"."page_content" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payment_history" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "membership_id" "uuid",
    "membership_plan_id" "uuid",
    "amount" numeric(10,2) NOT NULL,
    "payment_date" "date" DEFAULT "public"."jakarta_today"() NOT NULL,
    "payment_method" "text",
    "proof_image_url" "text",
    "status" "text" DEFAULT 'verified'::"text",
    "uploaded_by" "uuid",
    "uploaded_at" timestamp with time zone,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "paid_at" "date" DEFAULT "public"."jakarta_today"(),
    "payment_proof_url" "text",
    "processed_by" "uuid",
    "processed_at" timestamp with time zone,
    "beneficiary_member_id" "uuid",
    "payer_account_id" "uuid",
    "invoice_id" "uuid" NOT NULL,
    "rejection_reason" "text",
    CONSTRAINT "payment_history_payment_method_check" CHECK (("payment_method" = ANY (ARRAY['bank_transfer'::"text", 'cash'::"text", 'other'::"text"]))),
    CONSTRAINT "payment_history_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'verified'::"text", 'rejected'::"text", 'completed'::"text", 'failed'::"text"])))
);


ALTER TABLE "public"."payment_history" OWNER TO "postgres";


COMMENT ON TABLE "public"."payment_history" IS 'Manual payment tracking with proof images';



CREATE SEQUENCE IF NOT EXISTS "public"."payment_invoice_number_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."payment_invoice_number_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."payment_invoices" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "invoice_number" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "beneficiary_member_id" "uuid",
    "membership_plan_id" "uuid",
    "plan_name_snapshot" "text",
    "plan_type_snapshot" "text",
    "duration_months_snapshot" integer,
    "amount" numeric(12,2) NOT NULL,
    "start_date" "date" NOT NULL,
    "notes" "text",
    "status" "text" DEFAULT 'unpaid'::"text" NOT NULL,
    "source" "text" DEFAULT 'admin'::"text" NOT NULL,
    "membership_id" "uuid",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "paid_at" timestamp with time zone,
    "cancelled_by" "uuid",
    "cancelled_at" timestamp with time zone,
    "cancel_reason" "text",
    "billed_name_snapshot" "text",
    "billed_email_snapshot" "text",
    "billed_phone_snapshot" "text",
    "child_name_snapshot" "text",
    "plan_audience_snapshot" "text",
    CONSTRAINT "payment_invoices_amount_check" CHECK (("amount" >= (0)::numeric)),
    CONSTRAINT "payment_invoices_cancel_reason_present" CHECK ((("status" <> 'cancelled'::"text") OR ("cancel_reason" IS NOT NULL))),
    CONSTRAINT "payment_invoices_source_check" CHECK (("source" = ANY (ARRAY['admin'::"text", 'legacy'::"text"]))),
    CONSTRAINT "payment_invoices_status_check" CHECK (("status" = ANY (ARRAY['unpaid'::"text", 'waiting_verification'::"text", 'paid'::"text", 'denied'::"text", 'cancelled'::"text"])))
);


ALTER TABLE "public"."payment_invoices" OWNER TO "postgres";


COMMENT ON TABLE "public"."payment_invoices" IS 'Invoices (tagihan) an admin issues to a member. A member can upload a payment proof only against an Unpaid or Denied invoice. Written only through the invoice functions.';



COMMENT ON COLUMN "public"."payment_invoices"."billed_name_snapshot" IS 'The billed account''s name when the invoice was issued. The PDF prints the current name and notes a change.';



COMMENT ON COLUMN "public"."payment_invoices"."plan_audience_snapshot" IS 'membership_plans.target_audience (adult / kids) when the invoice was issued — the PDF''s TYPE column.';



CREATE TABLE IF NOT EXISTS "public"."payment_proof_edits" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "payment_id" "uuid" NOT NULL,
    "old_proof_url" "text",
    "new_proof_url" "text",
    "edited_by" "uuid" NOT NULL,
    "reason" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."payment_proof_edits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_variants" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" "uuid" NOT NULL,
    "size" "text",
    "colour" "text",
    "price" numeric(12,2) NOT NULL,
    "stock" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "display_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "product_variants_colour_check" CHECK ((("colour" IS NULL) OR (("char_length"("btrim"("colour")) >= 1) AND ("char_length"("btrim"("colour")) <= 40)))),
    CONSTRAINT "product_variants_price_check" CHECK (("price" >= (0)::numeric)),
    CONSTRAINT "product_variants_size_check" CHECK ((("size" IS NULL) OR (("char_length"("btrim"("size")) >= 1) AND ("char_length"("btrim"("size")) <= 20)))),
    CONSTRAINT "product_variants_stock_check" CHECK (("stock" >= 0))
);


ALTER TABLE "public"."product_variants" OWNER TO "postgres";


COMMENT ON TABLE "public"."product_variants" IS 'One size × colour of a product, with its own price and stock (stock = what can still be sold; open orders already hold theirs). A variant that was ever ordered is deactivated, not deleted.';



CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "price" numeric DEFAULT 0 NOT NULL,
    "description" "text",
    "category" "text",
    "image_url" "text",
    "is_active" boolean DEFAULT true,
    "display_order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "images" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "uses_gi_sizing" boolean DEFAULT false NOT NULL,
    "is_bundle" boolean DEFAULT false NOT NULL,
    "sale_ends_at" timestamp with time zone,
    "sale_percent" integer,
    CONSTRAINT "products_sale_percent_range" CHECK ((("sale_percent" IS NULL) OR (("sale_percent" >= 1) AND ("sale_percent" <= 99))))
);


ALTER TABLE "public"."products" OWNER TO "postgres";


COMMENT ON COLUMN "public"."products"."price" IS 'Bundle: the bundle price. Other products: legacy single price — the shop prices each variant (product_variants.price).';



COMMENT ON COLUMN "public"."products"."sale_percent" IS 'Percentage off every variant (or off the bundle price) while sale_ends_at is NULL or in the future. Read with shop_price_now().';



CREATE OR REPLACE VIEW "public"."public_coaches" WITH ("security_invoker"='true') AS
 SELECT "id",
    "full_name",
    "name",
    "title",
    "slug",
    "bio",
    "full_bio",
    "belt_rank",
    "photo_url",
    "profile_image",
    "certifications",
    "specializations",
    "social_handle",
    "social_url",
    "lineage_chain",
    "teaching_philosophy",
    "achievements",
    "credentials",
    "experience_years",
    "metrics_competition_medals",
    "metrics_years_teaching",
    "metrics_promoted_students",
    "photo_focus_x",
    "photo_focus_y",
    "is_active",
    "order",
    "created_at",
    "updated_at"
   FROM "public"."coaches"
  WHERE ("is_active" = true);


ALTER VIEW "public"."public_coaches" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."users" (
    "id" "uuid" NOT NULL,
    "email" "text" NOT NULL,
    "full_name" "text" NOT NULL,
    "phone" "text",
    "profile_photo_url" "text",
    "belt_rank" "text" DEFAULT 'white'::"text" NOT NULL,
    "belt_stripes" integer DEFAULT 0,
    "dan_degree" integer,
    "date_of_birth" "date",
    "emergency_contact_name" "text",
    "emergency_contact_phone" "text",
    "has_used_free_trial" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "bio" "text",
    "gender" "text",
    "experience_level" "text" DEFAULT 'beginner'::"text",
    "is_active" boolean DEFAULT true,
    "first_time_bjj" boolean,
    "declared_belt" "text",
    "joined_at" "date" DEFAULT "public"."jakarta_today"(),
    "is_legacy_override" boolean,
    "notification_prefs" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "privacy_prefs" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "tour_state" "text",
    "cover_photo_url" "text",
    "welcome_email_sent_at" timestamp with time zone,
    "weight_kg" numeric(5,1),
    "height_cm" numeric(5,1),
    "institution" "text",
    "residence_area" "text",
    "previous_academy" "text",
    "referral_source" "text",
    "program_interest" "text",
    CONSTRAINT "users_belt_rank_check" CHECK (("belt_rank" = ANY (ARRAY['white'::"text", 'grey'::"text", 'yellow'::"text", 'orange'::"text", 'green'::"text", 'blue'::"text", 'purple'::"text", 'brown'::"text", 'black'::"text", 'coral'::"text", 'red'::"text"]))),
    CONSTRAINT "users_belt_stripes_check" CHECK ((("belt_stripes" >= 0) AND ("belt_stripes" <= 4))),
    CONSTRAINT "users_dan_degree_check" CHECK ((("dan_degree" >= 1) AND ("dan_degree" <= 10))),
    CONSTRAINT "users_declared_belt_check" CHECK ((("declared_belt" IS NULL) OR ("lower"("declared_belt") = ANY (ARRAY['white'::"text", 'blue'::"text", 'purple'::"text", 'brown'::"text", 'black'::"text", 'coral'::"text", 'red'::"text"])))),
    CONSTRAINT "users_gender_check" CHECK ((("gender" IS NULL) OR ("gender" = ANY (ARRAY['male'::"text", 'female'::"text"])))),
    CONSTRAINT "users_height_cm_range" CHECK ((("height_cm" IS NULL) OR (("height_cm" >= (50)::numeric) AND ("height_cm" <= (250)::numeric)))),
    CONSTRAINT "users_institution_len" CHECK ((("institution" IS NULL) OR ("length"("institution") <= 120))),
    CONSTRAINT "users_previous_academy_len" CHECK ((("previous_academy" IS NULL) OR ("length"("previous_academy") <= 120))),
    CONSTRAINT "users_program_interest_len" CHECK ((("program_interest" IS NULL) OR ("length"("program_interest") <= 60))),
    CONSTRAINT "users_referral_source_form" CHECK ((("referral_source" IS NULL) OR ("referral_source" ~ '^(friend|instagram|tiktok|other_social|google|walk_by|event|school_work|other)(: .+)?$'::"text"))),
    CONSTRAINT "users_referral_source_len" CHECK ((("referral_source" IS NULL) OR ("length"("referral_source") <= 200))),
    CONSTRAINT "users_residence_area_len" CHECK ((("residence_area" IS NULL) OR ("length"("residence_area") <= 120))),
    CONSTRAINT "users_tour_state_check" CHECK ((("tour_state" IS NULL) OR ("tour_state" = ANY (ARRAY['done'::"text", 'skipped'::"text"])))),
    CONSTRAINT "users_weight_kg_range" CHECK ((("weight_kg" IS NULL) OR (("weight_kg" >= (5)::numeric) AND ("weight_kg" <= (300)::numeric))))
);


ALTER TABLE "public"."users" OWNER TO "postgres";


COMMENT ON TABLE "public"."users" IS 'Extended user profiles with belt rank and profile pictures (required)';



COMMENT ON COLUMN "public"."users"."is_legacy_override" IS 'Manual legacy classification override: NULL=auto (joined_at < go-live), true=force legacy, false=force new.';



CREATE OR REPLACE VIEW "public"."public_user_profiles" WITH ("security_invoker"='true') AS
 SELECT "id",
    "full_name",
    "profile_photo_url",
    "belt_rank",
    "bio",
    "created_at"
   FROM "public"."users";


ALTER VIEW "public"."public_user_profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."push_subscriptions" (
    "subscription_id" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "last_seen_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "push_subscriptions_subscription_id_check" CHECK ((("length"("subscription_id") >= 8) AND ("length"("subscription_id") <= 100)))
);


ALTER TABLE "public"."push_subscriptions" OWNER TO "postgres";


COMMENT ON TABLE "public"."push_subscriptions" IS 'Web push devices (OneSignal subscription ids) per account. Written only by register_/unregister_push_subscription.';



CREATE TABLE IF NOT EXISTS "public"."rate_limit_log" (
    "key" "text" NOT NULL,
    "window_start" timestamp with time zone NOT NULL,
    "request_count" integer DEFAULT 1 NOT NULL
);


ALTER TABLE "public"."rate_limit_log" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."registrations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "package_id" "uuid",
    "payment_id" "uuid",
    "registration_type" "text" DEFAULT 'member_registration'::"text" NOT NULL,
    "status" "text" DEFAULT 'active'::"text" NOT NULL,
    "registered_at" timestamp with time zone DEFAULT "now"(),
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."registrations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."report_email_recipients" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "text" NOT NULL,
    "name" "text",
    "created_by" "uuid" DEFAULT "auth"."uid"(),
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "report_email_recipients_email_check" CHECK (("email" ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'::"text"))
);


ALTER TABLE "public"."report_email_recipients" OWNER TO "postgres";


COMMENT ON TABLE "public"."report_email_recipients" IS 'Who receives the monthly recap email (send-monthly-recap). Admin-only.';



CREATE OR REPLACE VIEW "public"."rls_security_policies" WITH ("security_invoker"='on') AS
 SELECT 'contact_submissions'::"text" AS "table_name",
    'INSERT'::"text" AS "operation",
    'Only service_role (edge function) can insert'::"text" AS "authorization",
    'WITH CHECK (FALSE) blocks all direct client inserts; submit-contact edge function uses service_role to bypass RLS after validation'::"text" AS "rationale",
    'supabase/functions/submit-contact/index.ts'::"text" AS "implementation"
UNION ALL
 SELECT 'users'::"text" AS "table_name",
    'UPDATE'::"text" AS "operation",
    'Users can update own profile (non-belt columns); admins can update all'::"text" AS "authorization",
    'Trigger fn_prevent_user_belt_modification prevents users from setting belt_rank/belt_stripes/dan_degree'::"text" AS "rationale",
    'supabase/migrations/20260529000002_fix_users_update_rls_policy.sql'::"text" AS "implementation"
UNION ALL
 SELECT 'bookings'::"text" AS "table_name",
    'UPDATE'::"text" AS "operation",
    'Users can update own bookings; admins can update all'::"text" AS "authorization",
    'Ensures users only manage their own cancellations and check-ins'::"text" AS "rationale",
    'supabase/migrations/20251221000001_create_core_tables.sql'::"text" AS "implementation";


ALTER VIEW "public"."rls_security_policies" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."schedule_overrides" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "schedule_id" "uuid",
    "override_date" "date" NOT NULL,
    "class_id" "uuid" NOT NULL,
    "coach_id" "uuid",
    "start_time" time without time zone NOT NULL,
    "end_time" time without time zone NOT NULL,
    "room" "text",
    "is_cancelled" boolean DEFAULT false,
    "override_type" "text" DEFAULT 'modified'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "extra_coach_ids" "uuid"[] DEFAULT '{}'::"uuid"[] NOT NULL,
    "training_format" "text",
    CONSTRAINT "schedule_overrides_training_format_check" CHECK (("training_format" = ANY (ARRAY['gi'::"text", 'nogi'::"text", 'mixed'::"text"])))
);


ALTER TABLE "public"."schedule_overrides" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."session_photos" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "schedule_id" "uuid",
    "session_date" "date" NOT NULL,
    "class_id" "uuid",
    "class_name_snapshot" "text",
    "storage_path" "text" NOT NULL,
    "caption" "text",
    "uploaded_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "gallery_id" "uuid",
    "drive_file_id" "text",
    "drive_url" "text",
    "archived_at" timestamp with time zone,
    "storage_removed_at" timestamp with time zone,
    "removed_at" timestamp with time zone,
    "removed_by" "uuid",
    CONSTRAINT "session_photos_caption_check" CHECK ((("caption" IS NULL) OR ("char_length"("caption") <= 300)))
);


ALTER TABLE "public"."session_photos" OWNER TO "postgres";


COMMENT ON TABLE "public"."session_photos" IS 'Documentation photos of a class session (coach or staff). Writes only through add_session_photos / publish_session_photos / remove_session_photo.';



CREATE TABLE IF NOT EXISTS "public"."shop_order_events" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "event" "text" NOT NULL,
    "note" "text",
    "actor_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "clock_timestamp"() NOT NULL,
    CONSTRAINT "shop_order_events_event_check" CHECK (("event" = ANY (ARRAY['placed'::"text", 'proof_submitted'::"text", 'verified'::"text", 'denied'::"text", 'ready'::"text", 'picked_up'::"text", 'cancelled'::"text", 'expired'::"text", 'extended'::"text", 'note'::"text"])))
);


ALTER TABLE "public"."shop_order_events" OWNER TO "postgres";


COMMENT ON TABLE "public"."shop_order_events" IS 'Status timeline of a shop order (the order page and the admin inbox read it). Written by the shop order functions only.';



CREATE TABLE IF NOT EXISTS "public"."shop_order_lines" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "parent_line_id" "uuid",
    "product_id" "uuid" NOT NULL,
    "variant_id" "uuid",
    "product_name_snapshot" "text" NOT NULL,
    "size_snapshot" "text",
    "colour_snapshot" "text",
    "quantity" integer NOT NULL,
    "unit_price" numeric(12,2) NOT NULL,
    "regular_price" numeric(12,2) NOT NULL,
    "line_total" numeric(12,2) GENERATED ALWAYS AS ((("quantity")::numeric * "unit_price")) STORED,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "shop_order_lines_child_is_free" CHECK ((("parent_line_id" IS NULL) OR ("unit_price" = (0)::numeric))),
    CONSTRAINT "shop_order_lines_quantity_check" CHECK ((("quantity" >= 1) AND ("quantity" <= 99))),
    CONSTRAINT "shop_order_lines_regular_price_check" CHECK (("regular_price" >= (0)::numeric)),
    CONSTRAINT "shop_order_lines_unit_price_check" CHECK (("unit_price" >= (0)::numeric))
);


ALTER TABLE "public"."shop_order_lines" OWNER TO "postgres";


COMMENT ON TABLE "public"."shop_order_lines" IS 'The lines of a shop order, with the price locked at order time. A bundle''s picked items are child lines (parent_line_id) at unit price 0.';



CREATE SEQUENCE IF NOT EXISTS "public"."shop_order_number_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."shop_order_number_seq" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."shop_orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_number" "text" NOT NULL,
    "user_id" "uuid",
    "walk_in_name" "text",
    "source" "text" DEFAULT 'member'::"text" NOT NULL,
    "checkout_method" "text" NOT NULL,
    "status" "text" NOT NULL,
    "paid_method" "text",
    "total_amount" numeric(12,2) NOT NULL,
    "payment_proof_path" "text",
    "proof_submitted_at" timestamp with time zone,
    "denied_reason" "text",
    "denied_at" timestamp with time zone,
    "verified_at" timestamp with time zone,
    "verified_by" "uuid",
    "paid_at" timestamp with time zone,
    "ready_at" timestamp with time zone,
    "picked_up_at" timestamp with time zone,
    "handed_over_by" "uuid",
    "cancelled_at" timestamp with time zone,
    "cancelled_by" "uuid",
    "cancel_note" "text",
    "expired_at" timestamp with time zone,
    "expires_on" "date",
    "admin_notes" "text",
    "created_by" "uuid",
    "legacy_merch_order_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "shop_orders_buyer_present" CHECK ((("user_id" IS NOT NULL) OR (("source" = 'desk_sale'::"text") AND ("walk_in_name" IS NOT NULL)))),
    CONSTRAINT "shop_orders_checkout_method_check" CHECK (("checkout_method" = ANY (ARRAY['transfer'::"text", 'desk'::"text"]))),
    CONSTRAINT "shop_orders_paid_method_check" CHECK (("paid_method" = ANY (ARRAY['cash'::"text", 'qris'::"text", 'transfer'::"text"]))),
    CONSTRAINT "shop_orders_paid_when_picked_up" CHECK ((("status" <> 'picked_up'::"text") OR ("paid_method" IS NOT NULL))),
    CONSTRAINT "shop_orders_source_check" CHECK (("source" = ANY (ARRAY['member'::"text", 'desk_sale'::"text", 'legacy'::"text"]))),
    CONSTRAINT "shop_orders_status_check" CHECK (("status" = ANY (ARRAY['awaiting_payment'::"text", 'waiting_verification'::"text", 'reserved'::"text", 'ready_for_pickup'::"text", 'picked_up'::"text", 'cancelled'::"text", 'expired'::"text"]))),
    CONSTRAINT "shop_orders_status_fits_method" CHECK (
CASE "checkout_method"
    WHEN 'transfer'::"text" THEN ("status" <> 'reserved'::"text")
    ELSE ("status" <> ALL (ARRAY['awaiting_payment'::"text", 'waiting_verification'::"text"]))
END),
    CONSTRAINT "shop_orders_total_amount_check" CHECK (("total_amount" >= (0)::numeric)),
    CONSTRAINT "shop_orders_walk_in_name_check" CHECK ((("walk_in_name" IS NULL) OR (("char_length"("btrim"("walk_in_name")) >= 1) AND ("char_length"("btrim"("walk_in_name")) <= 120))))
);


ALTER TABLE "public"."shop_orders" OWNER TO "postgres";


COMMENT ON TABLE "public"."shop_orders" IS 'A merch order (several lines, pickup at the academy). Written only through the shop order functions; prices are locked into the lines when placed and stock is held while the order is open.';



CREATE TABLE IF NOT EXISTS "public"."shop_settings" (
    "id" boolean DEFAULT true NOT NULL,
    "transfer_expiry_days" integer DEFAULT 3 NOT NULL,
    "desk_expiry_days" integer DEFAULT 7 NOT NULL,
    "low_stock_threshold" integer DEFAULT 3 NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_by" "uuid",
    "max_unpaid_orders" integer DEFAULT 2 NOT NULL,
    CONSTRAINT "shop_settings_desk_expiry_days_check" CHECK ((("desk_expiry_days" >= 1) AND ("desk_expiry_days" <= 60))),
    CONSTRAINT "shop_settings_id_check" CHECK ("id"),
    CONSTRAINT "shop_settings_low_stock_threshold_check" CHECK ((("low_stock_threshold" >= 0) AND ("low_stock_threshold" <= 100))),
    CONSTRAINT "shop_settings_max_unpaid_orders_range" CHECK ((("max_unpaid_orders" >= 1) AND ("max_unpaid_orders" <= 10))),
    CONSTRAINT "shop_settings_transfer_expiry_days_check" CHECK ((("transfer_expiry_days" >= 1) AND ("transfer_expiry_days" <= 30)))
);


ALTER TABLE "public"."shop_settings" OWNER TO "postgres";


COMMENT ON TABLE "public"."shop_settings" IS 'The shop''s single settings row: order expiry (transfer / desk), the low-stock threshold and the unpaid-order limit.';



COMMENT ON COLUMN "public"."shop_settings"."max_unpaid_orders" IS 'How many unpaid orders one member can have at a time (transfer awaiting payment, desk reserved or ready for pickup). Checked by place_shop_order.';



CREATE TABLE IF NOT EXISTS "public"."shop_stock_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "variant_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "notified_at" timestamp with time zone
);


ALTER TABLE "public"."shop_stock_requests" OWNER TO "postgres";


COMMENT ON TABLE "public"."shop_stock_requests" IS '"Notify me" on a sold-out variant. Cleared (notified_at set) once the back-in-stock notification is sent.';



COMMENT ON COLUMN "public"."shop_stock_requests"."notified_at" IS 'When the back-in-stock notice was sent. Set = the request is cleared (read open requests with notified_at IS NULL); request_shop_stock_notice() re-arms it.';



CREATE TABLE IF NOT EXISTS "public"."site_settings" (
    "setting_key" "text" NOT NULL,
    "setting_value" "text" NOT NULL,
    "description" "text",
    "type" "text" DEFAULT 'text'::"text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "site_settings_type_check" CHECK (("type" = ANY (ARRAY['text'::"text", 'number'::"text", 'boolean'::"text", 'json'::"text", 'url'::"text", 'email'::"text", 'phone'::"text"])))
);


ALTER TABLE "public"."site_settings" OWNER TO "postgres";


COMMENT ON TABLE "public"."site_settings" IS 'Configurable site-wide settings';



CREATE TABLE IF NOT EXISTS "public"."size_guide_rows" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "category" "text" NOT NULL,
    "size_label" "text" NOT NULL,
    "measurements" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "display_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."size_guide_rows" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."special_classes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "schedule_id" "uuid" NOT NULL,
    "session_date" "date" NOT NULL,
    "label" "text" DEFAULT 'Special Class'::"text" NOT NULL,
    "title" "text" NOT NULL,
    "coach_display" "text",
    "description" "text",
    "highlights" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "price_label" "text",
    "price_note" "text",
    "poster_url" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "special_classes_coach_len" CHECK ((("coach_display" IS NULL) OR ("char_length"("coach_display") <= 60))),
    CONSTRAINT "special_classes_description_len" CHECK ((("description" IS NULL) OR ("char_length"("description") <= 600))),
    CONSTRAINT "special_classes_highlights_len" CHECK ((COALESCE("array_length"("highlights", 1), 0) <= 5)),
    CONSTRAINT "special_classes_label_len" CHECK ((("char_length"("btrim"("label")) >= 1) AND ("char_length"("btrim"("label")) <= 30))),
    CONSTRAINT "special_classes_price_len" CHECK ((("price_label" IS NULL) OR ("char_length"("price_label") <= 40))),
    CONSTRAINT "special_classes_price_note_len" CHECK ((("price_note" IS NULL) OR ("char_length"("price_note") <= 60))),
    CONSTRAINT "special_classes_title_len" CHECK ((("char_length"("btrim"("title")) >= 1) AND ("char_length"("btrim"("title")) <= 80)))
);


ALTER TABLE "public"."special_classes" OWNER TO "postgres";


COMMENT ON TABLE "public"."special_classes" IS 'A named one-off session shown on the homepage and the schedule. Own session = its slot carries specific_date; takeover = a weekly slot on one date. Written only through save_special_class().';



CREATE TABLE IF NOT EXISTS "public"."testimonials" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "student_name" "text",
    "student_image" "text",
    "rating" integer DEFAULT 5,
    "content" "text" NOT NULL,
    "class_type" "text",
    "is_featured" boolean DEFAULT false,
    "is_active" boolean DEFAULT true,
    "order" integer DEFAULT 0,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "source" "text" DEFAULT 'app_member'::"text" NOT NULL,
    "source_review_url" "text",
    "source_review_id" "text",
    "source_author_profile_url" "text",
    "source_published_at" "date",
    "author_name" "text",
    "author_photo_url" "text",
    "is_published" boolean DEFAULT true,
    "display_order" integer DEFAULT 0,
    "screenshot_url" "text",
    CONSTRAINT "testimonials_class_type_check" CHECK (("class_type" = ANY (ARRAY['adult_gi'::"text", 'adult_nogi'::"text", 'kids'::"text", 'private'::"text", 'general'::"text"]))),
    CONSTRAINT "testimonials_rating_check" CHECK ((("rating" >= 1) AND ("rating" <= 5))),
    CONSTRAINT "testimonials_source_check" CHECK (("source" = ANY (ARRAY['app_member'::"text", 'google_uploaded'::"text"])))
);


ALTER TABLE "public"."testimonials" OWNER TO "postgres";


COMMENT ON TABLE "public"."testimonials" IS 'Student testimonials and reviews.

Security: Authenticated users can submit testimonials via single rate-limited INSERT policy only.
Rate limit: 5 submissions per hour per user (enforced by check_and_increment_rate_limit RPC).
Old permissive policy removed in 20260529000004 due to RLS OR-logic vulnerability.

Admins can manage all testimonials (view, edit, delete, publish/feature) via admin ALL policy.

Schema:
- author_name, email: user info
- content: testimonial text
- rating: 1-5
- class_type: adults_gi, adults_no_gi, kids_bjj, open_mat (or NULL for general)
- is_published: false (default) until admin reviews and approves
- is_featured: false (default) until admin selects for homepage
- source: app_submission, google_review, facebook_review, manual_entry
- created_at, updated_at: timestamps';



COMMENT ON COLUMN "public"."testimonials"."screenshot_url" IS 'Google review only: public URL of the cropped screenshot (page-images/testimonials/...). content holds the same words as hidden text for search engines and screen readers.';



CREATE TABLE IF NOT EXISTS "public"."user_memberships" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "plan_id" "uuid",
    "status" "text" DEFAULT 'inactive'::"text" NOT NULL,
    "start_date" "date",
    "end_date" "date",
    "activated_by" "uuid",
    "activated_at" timestamp with time zone,
    "notes" "text",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "bookings_remaining" integer,
    "cancellations_remaining" integer,
    "category" "text",
    "member_id" "uuid",
    CONSTRAINT "user_memberships_category_check" CHECK ((("category" IS NULL) OR ("category" = ANY (ARRAY['adults'::"text", 'kids'::"text"])))),
    CONSTRAINT "user_memberships_owner_present" CHECK ((("user_id" IS NOT NULL) OR ("member_id" IS NOT NULL))),
    CONSTRAINT "user_memberships_status_check" CHECK (("status" = ANY (ARRAY['active'::"text", 'expired'::"text", 'inactive'::"text", 'trial'::"text"])))
);


ALTER TABLE "public"."user_memberships" OWNER TO "postgres";


COMMENT ON TABLE "public"."user_memberships" IS 'User membership status and history';



CREATE TABLE IF NOT EXISTS "public"."user_roles" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "role" "public"."app_role" NOT NULL
);


ALTER TABLE "public"."user_roles" OWNER TO "postgres";


ALTER TABLE ONLY "public"."admin_managed_accounts" ALTER COLUMN "sequence_number" SET DEFAULT "nextval"('"public"."admin_managed_accounts_sequence_number_seq"'::"regclass");



ALTER TABLE ONLY "public"."activity_logs"
    ADD CONSTRAINT "activity_logs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."admin_managed_accounts"
    ADD CONSTRAINT "admin_managed_accounts_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."admin_managed_accounts"
    ADD CONSTRAINT "admin_managed_accounts_sequence_number_key" UNIQUE ("sequence_number");



ALTER TABLE ONLY "public"."admin_managed_accounts"
    ADD CONSTRAINT "admin_managed_accounts_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."admin_path_tables"
    ADD CONSTRAINT "admin_path_tables_pkey" PRIMARY KEY ("admin_path", "table_name");



ALTER TABLE ONLY "public"."admin_quick_actions"
    ADD CONSTRAINT "admin_quick_actions_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."admin_users"
    ADD CONSTRAINT "admin_users_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."admin_users"
    ADD CONSTRAINT "admin_users_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."announcements"
    ADD CONSTRAINT "announcements_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."app_failures"
    ADD CONSTRAINT "app_failures_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."ask_unanswered_questions"
    ADD CONSTRAINT "ask_unanswered_questions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."automation_settings"
    ADD CONSTRAINT "automation_settings_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."belt_promotions"
    ADD CONSTRAINT "belt_promotions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."booking_events"
    ADD CONSTRAINT "booking_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."bundle_items"
    ADD CONSTRAINT "bundle_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."class_schedule"
    ADD CONSTRAINT "class_schedule_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."classes"
    ADD CONSTRAINT "classes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."classes"
    ADD CONSTRAINT "classes_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."coach_session_attendance"
    ADD CONSTRAINT "coach_session_attendance_coach_id_schedule_id_session_date_key" UNIQUE ("coach_id", "schedule_id", "session_date");



ALTER TABLE ONLY "public"."coach_session_attendance"
    ADD CONSTRAINT "coach_session_attendance_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."coaches"
    ADD CONSTRAINT "coaches_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."coaches"
    ADD CONSTRAINT "coaches_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."coaches"
    ADD CONSTRAINT "coaches_user_id_key" UNIQUE ("user_id");



ALTER TABLE ONLY "public"."consent_records"
    ADD CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."contact_submissions"
    ADD CONSTRAINT "contact_submissions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."dashboard_default_layout"
    ADD CONSTRAINT "dashboard_default_layout_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."dashboard_layouts"
    ADD CONSTRAINT "dashboard_layouts_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."email_templates"
    ADD CONSTRAINT "email_templates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."faqs"
    ADD CONSTRAINT "faqs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."friendships"
    ADD CONSTRAINT "friendships_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."friendships"
    ADD CONSTRAINT "friendships_requester_id_addressee_id_key" UNIQUE ("requester_id", "addressee_id");



ALTER TABLE ONLY "public"."gallery"
    ADD CONSTRAINT "gallery_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."guardian_relationships"
    ADD CONSTRAINT "guardian_relationships_guardian_account_id_member_id_key" UNIQUE ("guardian_account_id", "member_id");



ALTER TABLE ONLY "public"."guardian_relationships"
    ADD CONSTRAINT "guardian_relationships_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."households"
    ADD CONSTRAINT "households_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."locations"
    ADD CONSTRAINT "locations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."members"
    ADD CONSTRAINT "members_legacy_user_id_key" UNIQUE ("legacy_user_id");



ALTER TABLE ONLY "public"."members"
    ADD CONSTRAINT "members_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."membership_plans"
    ADD CONSTRAINT "membership_plans_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."membership_plans"
    ADD CONSTRAINT "membership_plans_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."notification_dispatch_log"
    ADD CONSTRAINT "notification_dispatch_log_pkey" PRIMARY KEY ("kind", "ref");



ALTER TABLE ONLY "public"."notification_templates"
    ADD CONSTRAINT "notification_templates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."package_requests"
    ADD CONSTRAINT "package_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."page_content"
    ADD CONSTRAINT "page_content_page_slug_section_key_key" UNIQUE ("page_slug", "section_key");



ALTER TABLE ONLY "public"."page_content"
    ADD CONSTRAINT "page_content_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payment_history"
    ADD CONSTRAINT "payment_history_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payment_invoices"
    ADD CONSTRAINT "payment_invoices_invoice_number_key" UNIQUE ("invoice_number");



ALTER TABLE ONLY "public"."payment_invoices"
    ADD CONSTRAINT "payment_invoices_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."payment_proof_edits"
    ADD CONSTRAINT "payment_proof_edits_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_variants"
    ADD CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("subscription_id");



ALTER TABLE ONLY "public"."rate_limit_log"
    ADD CONSTRAINT "rate_limit_log_pkey" PRIMARY KEY ("key", "window_start");



ALTER TABLE ONLY "public"."registrations"
    ADD CONSTRAINT "registrations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."report_email_recipients"
    ADD CONSTRAINT "report_email_recipients_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."schedule_overrides"
    ADD CONSTRAINT "schedule_overrides_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."session_photos"
    ADD CONSTRAINT "session_photos_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."session_photos"
    ADD CONSTRAINT "session_photos_storage_path_key" UNIQUE ("storage_path");



ALTER TABLE ONLY "public"."shop_order_events"
    ADD CONSTRAINT "shop_order_events_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."shop_order_lines"
    ADD CONSTRAINT "shop_order_lines_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."shop_orders"
    ADD CONSTRAINT "shop_orders_legacy_merch_order_id_key" UNIQUE ("legacy_merch_order_id");



ALTER TABLE ONLY "public"."shop_orders"
    ADD CONSTRAINT "shop_orders_order_number_key" UNIQUE ("order_number");



ALTER TABLE ONLY "public"."shop_orders"
    ADD CONSTRAINT "shop_orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."shop_settings"
    ADD CONSTRAINT "shop_settings_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."shop_stock_requests"
    ADD CONSTRAINT "shop_stock_requests_one_per_variant" UNIQUE ("user_id", "variant_id");



ALTER TABLE ONLY "public"."shop_stock_requests"
    ADD CONSTRAINT "shop_stock_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."site_settings"
    ADD CONSTRAINT "site_settings_pkey" PRIMARY KEY ("setting_key");



ALTER TABLE ONLY "public"."size_guide_rows"
    ADD CONSTRAINT "size_guide_rows_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."special_classes"
    ADD CONSTRAINT "special_classes_one_per_session" UNIQUE ("schedule_id", "session_date");



ALTER TABLE ONLY "public"."special_classes"
    ADD CONSTRAINT "special_classes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."testimonials"
    ADD CONSTRAINT "testimonials_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_memberships"
    ADD CONSTRAINT "user_memberships_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_user_id_role_key" UNIQUE ("user_id", "role");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_pkey" PRIMARY KEY ("id");



CREATE UNIQUE INDEX "announcements_special_class_id_key" ON "public"."announcements" USING "btree" ("special_class_id");



CREATE INDEX "app_failures_occurred_at_idx" ON "public"."app_failures" USING "btree" ("occurred_at");



CREATE INDEX "app_failures_user_occurred_at_idx" ON "public"."app_failures" USING "btree" ("user_id", "occurred_at");



CREATE INDEX "app_failures_what_occurred_at_idx" ON "public"."app_failures" USING "btree" ("what", "occurred_at");



CREATE INDEX "ask_unanswered_questions_asked_at_idx" ON "public"."ask_unanswered_questions" USING "btree" ("asked_at");



CREATE INDEX "bundle_items_bundle_idx" ON "public"."bundle_items" USING "btree" ("bundle_id", "display_order");



CREATE INDEX "bundle_items_fixed_variant_idx" ON "public"."bundle_items" USING "btree" ("fixed_variant_id");



CREATE INDEX "bundle_items_product_idx" ON "public"."bundle_items" USING "btree" ("product_id");



CREATE INDEX "idx_activity_logs_created_at" ON "public"."activity_logs" USING "btree" ("created_at");



CREATE INDEX "idx_activity_logs_user_id" ON "public"."activity_logs" USING "btree" ("user_id");



CREATE INDEX "idx_admin_managed_accounts_created_by" ON "public"."admin_managed_accounts" USING "btree" ("created_by");



CREATE INDEX "idx_admin_users_created_by" ON "public"."admin_users" USING "btree" ("created_by");



CREATE INDEX "idx_announcements_admin_list" ON "public"."announcements" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_announcements_created_by" ON "public"."announcements" USING "btree" ("created_by");



CREATE INDEX "idx_announcements_public_live" ON "public"."announcements" USING "btree" ("starts_at", "expires_at", "display_order" DESC, "created_at" DESC) WHERE (("is_active" = true) AND ("archived_at" IS NULL));



CREATE INDEX "idx_belt_promotions_member_id" ON "public"."belt_promotions" USING "btree" ("member_id");



CREATE INDEX "idx_belt_promotions_promotion_date" ON "public"."belt_promotions" USING "btree" ("promotion_date" DESC);



CREATE INDEX "idx_belt_promotions_user_id" ON "public"."belt_promotions" USING "btree" ("user_id");



CREATE INDEX "idx_booking_events_actor_id" ON "public"."booking_events" USING "btree" ("actor_id");



CREATE INDEX "idx_booking_events_booking_id" ON "public"."booking_events" USING "btree" ("booking_id");



CREATE UNIQUE INDEX "idx_bookings_active_unique" ON "public"."bookings" USING "btree" ("user_id", "schedule_id", "booking_date") WHERE ("status" <> 'cancelled'::"text");



CREATE UNIQUE INDEX "idx_bookings_active_unique_member" ON "public"."bookings" USING "btree" ("member_id", "schedule_id", "booking_date") WHERE (("status" <> 'cancelled'::"text") AND ("member_id" IS NOT NULL));



CREATE INDEX "idx_bookings_class_id" ON "public"."bookings" USING "btree" ("class_id");



CREATE INDEX "idx_bookings_coach_id" ON "public"."bookings" USING "btree" ("coach_id");



CREATE INDEX "idx_bookings_date" ON "public"."bookings" USING "btree" ("booking_date");



CREATE INDEX "idx_bookings_member_id" ON "public"."bookings" USING "btree" ("member_id");



CREATE INDEX "idx_bookings_schedule_date" ON "public"."bookings" USING "btree" ("schedule_id", "booking_date");



CREATE INDEX "idx_bookings_schedule_id" ON "public"."bookings" USING "btree" ("schedule_id");



CREATE INDEX "idx_bookings_status" ON "public"."bookings" USING "btree" ("status");



CREATE INDEX "idx_bookings_user_id" ON "public"."bookings" USING "btree" ("user_id");



CREATE INDEX "idx_class_schedule_class_id" ON "public"."class_schedule" USING "btree" ("class_id");



CREATE INDEX "idx_class_schedule_coach_id" ON "public"."class_schedule" USING "btree" ("coach_id");



CREATE INDEX "idx_class_schedule_day" ON "public"."class_schedule" USING "btree" ("day_of_week");



CREATE INDEX "idx_class_schedule_specific_date" ON "public"."class_schedule" USING "btree" ("specific_date") WHERE ("specific_date" IS NOT NULL);



CREATE INDEX "idx_classes_active" ON "public"."classes" USING "btree" ("is_active");



CREATE INDEX "idx_classes_slug" ON "public"."classes" USING "btree" ("slug");



CREATE INDEX "idx_classes_type" ON "public"."classes" USING "btree" ("class_type");



CREATE INDEX "idx_coach_attendance_class" ON "public"."coach_session_attendance" USING "btree" ("class_id");



CREATE INDEX "idx_coach_attendance_coach" ON "public"."coach_session_attendance" USING "btree" ("coach_id", "session_date" DESC);



CREATE INDEX "idx_coach_attendance_date" ON "public"."coach_session_attendance" USING "btree" ("session_date" DESC);



CREATE INDEX "idx_coach_attendance_schedule" ON "public"."coach_session_attendance" USING "btree" ("schedule_id");



CREATE INDEX "idx_coaches_active" ON "public"."coaches" USING "btree" ("is_active");



CREATE INDEX "idx_coaches_slug" ON "public"."coaches" USING "btree" ("slug");



CREATE INDEX "idx_consent_member_type" ON "public"."consent_records" USING "btree" ("member_id", "consent_type");



CREATE INDEX "idx_consent_records_granted_by_account_id" ON "public"."consent_records" USING "btree" ("granted_by_account_id");



CREATE INDEX "idx_contact_submissions_created_at" ON "public"."contact_submissions" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_contact_submissions_email" ON "public"."contact_submissions" USING "btree" ("email");



CREATE INDEX "idx_contact_submissions_replied_by" ON "public"."contact_submissions" USING "btree" ("replied_by");



CREATE INDEX "idx_contact_submissions_status" ON "public"."contact_submissions" USING "btree" ("status");



CREATE INDEX "idx_faqs_active" ON "public"."faqs" USING "btree" ("is_active");



CREATE INDEX "idx_faqs_category" ON "public"."faqs" USING "btree" ("category");



CREATE INDEX "idx_friendships_addressee" ON "public"."friendships" USING "btree" ("addressee_id");



CREATE INDEX "idx_friendships_requester" ON "public"."friendships" USING "btree" ("requester_id");



CREATE INDEX "idx_friendships_status" ON "public"."friendships" USING "btree" ("status");



CREATE INDEX "idx_gallery_active" ON "public"."gallery" USING "btree" ("is_active");



CREATE INDEX "idx_gallery_category" ON "public"."gallery" USING "btree" ("category");



CREATE INDEX "idx_gallery_uploaded_by" ON "public"."gallery" USING "btree" ("uploaded_by");



CREATE INDEX "idx_guardian_account" ON "public"."guardian_relationships" USING "btree" ("guardian_account_id");



CREATE INDEX "idx_guardian_member" ON "public"."guardian_relationships" USING "btree" ("member_id");



CREATE INDEX "idx_guardian_relationships_reviewed_by" ON "public"."guardian_relationships" USING "btree" ("reviewed_by");



CREATE INDEX "idx_households_primary_account_id" ON "public"."households" USING "btree" ("primary_account_id");



CREATE INDEX "idx_members_account_id" ON "public"."members" USING "btree" ("account_id");



CREATE INDEX "idx_members_household_id" ON "public"."members" USING "btree" ("household_id");



CREATE INDEX "idx_members_joined_at" ON "public"."members" USING "btree" ("joined_at");



CREATE INDEX "idx_notifications_created_at" ON "public"."notifications" USING "btree" ("created_at");



CREATE INDEX "idx_notifications_user_created" ON "public"."notifications" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "idx_notifications_user_id" ON "public"."notifications" USING "btree" ("user_id");



CREATE INDEX "idx_payment_history_beneficiary_member" ON "public"."payment_history" USING "btree" ("beneficiary_member_id");



CREATE INDEX "idx_payment_history_date" ON "public"."payment_history" USING "btree" ("payment_date");



CREATE INDEX "idx_payment_history_membership_id" ON "public"."payment_history" USING "btree" ("membership_id");



CREATE INDEX "idx_payment_history_membership_plan_id" ON "public"."payment_history" USING "btree" ("membership_plan_id");



CREATE INDEX "idx_payment_history_payer_account_id" ON "public"."payment_history" USING "btree" ("payer_account_id");



CREATE INDEX "idx_payment_history_uploaded_by" ON "public"."payment_history" USING "btree" ("uploaded_by");



CREATE INDEX "idx_payment_history_user_id" ON "public"."payment_history" USING "btree" ("user_id");



CREATE INDEX "idx_payment_proof_edits_payment_id" ON "public"."payment_proof_edits" USING "btree" ("payment_id");



CREATE INDEX "idx_rate_limit_log_key_window" ON "public"."rate_limit_log" USING "btree" ("key", "window_start" DESC);



CREATE INDEX "idx_registrations_package_id" ON "public"."registrations" USING "btree" ("package_id");



CREATE INDEX "idx_registrations_payment_id" ON "public"."registrations" USING "btree" ("payment_id");



CREATE INDEX "idx_registrations_user_id" ON "public"."registrations" USING "btree" ("user_id");



CREATE INDEX "idx_schedule_overrides_class_id" ON "public"."schedule_overrides" USING "btree" ("class_id");



CREATE INDEX "idx_schedule_overrides_coach_id" ON "public"."schedule_overrides" USING "btree" ("coach_id");



CREATE INDEX "idx_schedule_overrides_override_date" ON "public"."schedule_overrides" USING "btree" ("override_date");



CREATE INDEX "idx_schedule_overrides_schedule_id" ON "public"."schedule_overrides" USING "btree" ("schedule_id");



CREATE INDEX "idx_testimonials_active" ON "public"."testimonials" USING "btree" ("is_active");



CREATE INDEX "idx_testimonials_class_type" ON "public"."testimonials" USING "btree" ("class_type");



CREATE INDEX "idx_testimonials_featured" ON "public"."testimonials" USING "btree" ("is_featured");



CREATE INDEX "idx_testimonials_source" ON "public"."testimonials" USING "btree" ("source");



CREATE INDEX "idx_user_memberships_activated_by" ON "public"."user_memberships" USING "btree" ("activated_by");



CREATE INDEX "idx_user_memberships_member_id" ON "public"."user_memberships" USING "btree" ("member_id");



CREATE INDEX "idx_user_memberships_plan_id" ON "public"."user_memberships" USING "btree" ("plan_id");



CREATE INDEX "idx_user_memberships_status" ON "public"."user_memberships" USING "btree" ("status");



CREATE INDEX "idx_user_memberships_user_id" ON "public"."user_memberships" USING "btree" ("user_id");



CREATE INDEX "idx_users_belt_rank" ON "public"."users" USING "btree" ("belt_rank");



CREATE INDEX "idx_users_email" ON "public"."users" USING "btree" ("email");



CREATE INDEX "idx_users_joined_at" ON "public"."users" USING "btree" ("joined_at");



CREATE INDEX "notifications_sent_by_idx" ON "public"."notifications" USING "btree" ("sent_by") WHERE ("sent_by" IS NOT NULL);



CREATE UNIQUE INDEX "package_requests_one_pending" ON "public"."package_requests" USING "btree" ("user_id", COALESCE("beneficiary_member_id", '00000000-0000-0000-0000-000000000000'::"uuid"), COALESCE("membership_plan_id", '00000000-0000-0000-0000-000000000000'::"uuid"), COALESCE("program_interest", ''::"text")) WHERE ("status" = 'pending'::"text");



CREATE INDEX "package_requests_status_idx" ON "public"."package_requests" USING "btree" ("status");



CREATE INDEX "package_requests_user_id_idx" ON "public"."package_requests" USING "btree" ("user_id");



CREATE INDEX "payment_history_invoice_id_idx" ON "public"."payment_history" USING "btree" ("invoice_id");



CREATE INDEX "payment_invoices_beneficiary_idx" ON "public"."payment_invoices" USING "btree" ("beneficiary_member_id");



CREATE INDEX "payment_invoices_cancelled_by_idx" ON "public"."payment_invoices" USING "btree" ("cancelled_by");



CREATE INDEX "payment_invoices_created_by_idx" ON "public"."payment_invoices" USING "btree" ("created_by");



CREATE INDEX "payment_invoices_membership_idx" ON "public"."payment_invoices" USING "btree" ("membership_id");



CREATE UNIQUE INDEX "payment_invoices_one_open" ON "public"."payment_invoices" USING "btree" ("user_id", COALESCE("beneficiary_member_id", '00000000-0000-0000-0000-000000000000'::"uuid"), "membership_plan_id") WHERE ("status" = ANY (ARRAY['unpaid'::"text", 'waiting_verification'::"text", 'denied'::"text"]));



CREATE INDEX "payment_invoices_plan_idx" ON "public"."payment_invoices" USING "btree" ("membership_plan_id");



CREATE INDEX "payment_invoices_status_idx" ON "public"."payment_invoices" USING "btree" ("status");



CREATE INDEX "payment_invoices_user_id_idx" ON "public"."payment_invoices" USING "btree" ("user_id");



CREATE UNIQUE INDEX "product_variants_one_per_option" ON "public"."product_variants" USING "btree" ("product_id", "lower"(COALESCE("size", ''::"text")), "lower"(COALESCE("colour", ''::"text")));



CREATE INDEX "product_variants_product_idx" ON "public"."product_variants" USING "btree" ("product_id", "display_order");



CREATE INDEX "push_subscriptions_user_id_idx" ON "public"."push_subscriptions" USING "btree" ("user_id");



CREATE UNIQUE INDEX "report_email_recipients_email_key" ON "public"."report_email_recipients" USING "btree" ("lower"("email"));



CREATE UNIQUE INDEX "schedule_overrides_schedule_date_key" ON "public"."schedule_overrides" USING "btree" ("schedule_id", "override_date");



CREATE INDEX "session_photos_class_idx" ON "public"."session_photos" USING "btree" ("class_id", "session_date");



CREATE INDEX "session_photos_gallery_idx" ON "public"."session_photos" USING "btree" ("gallery_id");



CREATE INDEX "session_photos_session_idx" ON "public"."session_photos" USING "btree" ("session_date", "schedule_id");



CREATE INDEX "session_photos_uploaded_by_idx" ON "public"."session_photos" USING "btree" ("uploaded_by");



CREATE INDEX "shop_order_events_actor_idx" ON "public"."shop_order_events" USING "btree" ("actor_id");



CREATE INDEX "shop_order_events_order_idx" ON "public"."shop_order_events" USING "btree" ("order_id", "created_at");



CREATE INDEX "shop_order_lines_order_idx" ON "public"."shop_order_lines" USING "btree" ("order_id");



CREATE INDEX "shop_order_lines_parent_idx" ON "public"."shop_order_lines" USING "btree" ("parent_line_id");



CREATE INDEX "shop_order_lines_product_idx" ON "public"."shop_order_lines" USING "btree" ("product_id");



CREATE INDEX "shop_order_lines_variant_idx" ON "public"."shop_order_lines" USING "btree" ("variant_id");



CREATE INDEX "shop_orders_cancelled_by_idx" ON "public"."shop_orders" USING "btree" ("cancelled_by");



CREATE INDEX "shop_orders_created_by_idx" ON "public"."shop_orders" USING "btree" ("created_by");



CREATE INDEX "shop_orders_expiry_idx" ON "public"."shop_orders" USING "btree" ("expires_on") WHERE (("status" = ANY (ARRAY['awaiting_payment'::"text", 'reserved'::"text"])) AND ("expires_on" IS NOT NULL));



CREATE INDEX "shop_orders_handed_over_by_idx" ON "public"."shop_orders" USING "btree" ("handed_over_by");



CREATE INDEX "shop_orders_status_idx" ON "public"."shop_orders" USING "btree" ("status", "created_at" DESC);



CREATE INDEX "shop_orders_user_idx" ON "public"."shop_orders" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "shop_orders_verified_by_idx" ON "public"."shop_orders" USING "btree" ("verified_by");



CREATE INDEX "shop_stock_requests_open_idx" ON "public"."shop_stock_requests" USING "btree" ("variant_id") WHERE ("notified_at" IS NULL);



CREATE INDEX "shop_stock_requests_variant_idx" ON "public"."shop_stock_requests" USING "btree" ("variant_id");



CREATE INDEX "special_classes_schedule_id_idx" ON "public"."special_classes" USING "btree" ("schedule_id");



CREATE INDEX "special_classes_session_date_idx" ON "public"."special_classes" USING "btree" ("session_date");



CREATE UNIQUE INDEX "users_phone_unique" ON "public"."users" USING "btree" ("public"."phone_key"("phone")) WHERE ("public"."phone_key"("phone") IS NOT NULL);



CREATE OR REPLACE TRIGGER "guard_payment_history_user_insert" BEFORE INSERT ON "public"."payment_history" FOR EACH ROW EXECUTE FUNCTION "public"."guard_payment_history_user_insert"();



CREATE OR REPLACE TRIGGER "trg_admin_notify_booking_cancelled" AFTER UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_admin_notify_booking_cancelled"();



CREATE OR REPLACE TRIGGER "trg_admin_notify_booking_created" AFTER INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_admin_notify_booking_created"();



CREATE OR REPLACE TRIGGER "trg_admin_notify_membership_activated" AFTER INSERT ON "public"."payment_history" FOR EACH ROW WHEN (("new"."membership_id" IS NOT NULL)) EXECUTE FUNCTION "public"."fn_admin_notify_membership_activated"();



CREATE OR REPLACE TRIGGER "trg_admin_notify_new_coach" AFTER INSERT OR UPDATE OF "user_id" ON "public"."coaches" FOR EACH ROW EXECUTE FUNCTION "public"."fn_admin_notify_new_coach"();



CREATE CONSTRAINT TRIGGER "trg_admin_notify_new_user" AFTER INSERT ON "public"."users" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."fn_admin_notify_new_user"();



CREATE OR REPLACE TRIGGER "trg_apply_notification_prefs" BEFORE INSERT ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."fn_apply_notification_prefs"();



CREATE CONSTRAINT TRIGGER "trg_assert_member_matches_user" AFTER INSERT OR UPDATE OF "user_id", "member_id" ON "public"."belt_promotions" NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION "public"."fn_assert_member_matches_user"();



CREATE CONSTRAINT TRIGGER "trg_assert_member_matches_user" AFTER INSERT OR UPDATE OF "user_id", "member_id" ON "public"."bookings" NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION "public"."fn_assert_member_matches_user"();



CREATE CONSTRAINT TRIGGER "trg_assert_member_matches_user" AFTER INSERT OR UPDATE OF "user_id", "member_id" ON "public"."user_memberships" NOT DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION "public"."fn_assert_member_matches_user"();



CREATE OR REPLACE TRIGGER "trg_assign_white_belt_on_first_attendance" AFTER INSERT OR UPDATE OF "status" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."assign_white_belt_on_first_attendance"();



CREATE OR REPLACE TRIGGER "trg_block_minor_friendships" BEFORE INSERT ON "public"."friendships" FOR EACH ROW EXECUTE FUNCTION "public"."fn_block_minor_friendships"();



CREATE OR REPLACE TRIGGER "trg_cancel_bookings_on_one_time_cancel" AFTER UPDATE OF "is_cancelled" ON "public"."class_schedule" FOR EACH ROW WHEN ((("new"."specific_date" IS NOT NULL) AND COALESCE("new"."is_cancelled", false) AND (NOT COALESCE("old"."is_cancelled", false)))) EXECUTE FUNCTION "public"."fn_cancel_bookings_on_one_time_cancel"();



CREATE OR REPLACE TRIGGER "trg_cancel_bookings_on_override_cancel" AFTER INSERT ON "public"."schedule_overrides" FOR EACH ROW WHEN ((("new"."schedule_id" IS NOT NULL) AND (COALESCE("new"."is_cancelled", false) OR ("new"."override_type" = 'cancelled'::"text")))) EXECUTE FUNCTION "public"."fn_cancel_bookings_on_override_cancel"();



CREATE OR REPLACE TRIGGER "trg_cancel_bookings_on_override_cancel_upd" AFTER UPDATE OF "is_cancelled", "override_type" ON "public"."schedule_overrides" FOR EACH ROW WHEN ((("new"."schedule_id" IS NOT NULL) AND (COALESCE("new"."is_cancelled", false) OR ("new"."override_type" = 'cancelled'::"text")) AND (NOT (COALESCE("old"."is_cancelled", false) OR ("old"."override_type" = 'cancelled'::"text"))))) EXECUTE FUNCTION "public"."fn_cancel_bookings_on_override_cancel"();



CREATE OR REPLACE TRIGGER "trg_cancel_bookings_on_schedule_delete" BEFORE DELETE ON "public"."class_schedule" FOR EACH ROW EXECUTE FUNCTION "public"."fn_cancel_bookings_on_schedule_delete"();



CREATE OR REPLACE TRIGGER "trg_check_bundle_item" BEFORE INSERT OR UPDATE ON "public"."bundle_items" FOR EACH ROW EXECUTE FUNCTION "public"."fn_check_bundle_item"();



CREATE OR REPLACE TRIGGER "trg_check_product_variant" BEFORE INSERT OR UPDATE OF "product_id", "size", "colour" ON "public"."product_variants" FOR EACH ROW EXECUTE FUNCTION "public"."fn_check_product_variant"();



CREATE OR REPLACE TRIGGER "trg_create_self_member" AFTER INSERT ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."create_self_member_for_user"();



CREATE OR REPLACE TRIGGER "trg_dashboard_default_layout_updated_at" BEFORE UPDATE ON "public"."dashboard_default_layout" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "trg_dashboard_layouts_updated_at" BEFORE UPDATE ON "public"."dashboard_layouts" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "trg_enforce_daily_pass_quota" BEFORE INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_enforce_daily_pass_quota"();



CREATE OR REPLACE TRIGGER "trg_enforce_member_booking_rules" BEFORE INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_enforce_member_booking_rules"();



CREATE OR REPLACE TRIGGER "trg_enforce_trial_quota" BEFORE INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_enforce_trial_quota"();



CREATE OR REPLACE TRIGGER "trg_fill_invoice_snapshots" BEFORE INSERT ON "public"."payment_invoices" FOR EACH ROW EXECUTE FUNCTION "public"."fn_fill_invoice_snapshots"();



CREATE OR REPLACE TRIGGER "trg_freeze_coach_snapshot_on_schedule_change" BEFORE UPDATE ON "public"."class_schedule" FOR EACH ROW EXECUTE FUNCTION "public"."fn_freeze_coach_snapshot_on_schedule_change"();



CREATE OR REPLACE TRIGGER "trg_gallery_resequence_after_delete" AFTER DELETE ON "public"."gallery" FOR EACH STATEMENT EXECUTE FUNCTION "public"."resequence_gallery_display_order"();



CREATE OR REPLACE TRIGGER "trg_gallery_resequence_after_insert" AFTER INSERT ON "public"."gallery" FOR EACH STATEMENT EXECUTE FUNCTION "public"."resequence_gallery_display_order"();



CREATE OR REPLACE TRIGGER "trg_gallery_resequence_after_update_order" AFTER UPDATE OF "display_order" ON "public"."gallery" FOR EACH STATEMENT EXECUTE FUNCTION "public"."resequence_gallery_display_order"();



CREATE OR REPLACE TRIGGER "trg_guard_belt_rank_changes" BEFORE UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."guard_belt_rank_changes"();



CREATE OR REPLACE TRIGGER "trg_guard_booking_user_update" BEFORE UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."guard_booking_user_update"();



CREATE OR REPLACE TRIGGER "trg_guard_coach_delete" BEFORE DELETE ON "public"."coaches" FOR EACH ROW EXECUTE FUNCTION "public"."fn_guard_coach_delete"();



CREATE OR REPLACE TRIGGER "trg_guard_friend_request_prefs" BEFORE INSERT ON "public"."friendships" FOR EACH ROW EXECUTE FUNCTION "public"."fn_guard_friend_request_prefs"();



CREATE OR REPLACE TRIGGER "trg_guard_notification_sent_by_insert" BEFORE INSERT ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."fn_guard_notification_sent_by"();



CREATE OR REPLACE TRIGGER "trg_guard_notification_sent_by_update" BEFORE UPDATE OF "sent_by" ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."fn_guard_notification_sent_by"();



CREATE OR REPLACE TRIGGER "trg_guard_paid_invoice_payment_delete" BEFORE DELETE ON "public"."payment_history" FOR EACH ROW EXECUTE FUNCTION "public"."guard_paid_invoice_payment_delete"();



CREATE OR REPLACE TRIGGER "trg_guard_plan_delete_open_invoices" BEFORE DELETE ON "public"."membership_plans" FOR EACH ROW EXECUTE FUNCTION "public"."guard_plan_delete_open_invoices"();



CREATE OR REPLACE TRIGGER "trg_guard_show_help_tools_write" BEFORE INSERT OR UPDATE ON "public"."site_settings" FOR EACH ROW EXECUTE FUNCTION "public"."guard_show_help_tools_write"();



CREATE OR REPLACE TRIGGER "trg_guard_user_is_active" BEFORE UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."guard_user_is_active_changes"();



CREATE OR REPLACE TRIGGER "trg_guardian_link_defaults" BEFORE INSERT ON "public"."guardian_relationships" FOR EACH ROW EXECUTE FUNCTION "public"."fn_guardian_link_defaults"();



CREATE OR REPLACE TRIGGER "trg_guardian_updated_at" BEFORE UPDATE ON "public"."guardian_relationships" FOR EACH ROW EXECUTE FUNCTION "public"."tg_set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_households_updated_at" BEFORE UPDATE ON "public"."households" FOR EACH ROW EXECUTE FUNCTION "public"."tg_set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_invoice_package_fits_age" BEFORE INSERT ON "public"."payment_invoices" FOR EACH ROW EXECUTE FUNCTION "public"."fn_invoice_package_fits_age"();



CREATE OR REPLACE TRIGGER "trg_managed_accounts_updated_at" BEFORE UPDATE ON "public"."admin_managed_accounts" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "trg_members_updated_at" BEFORE UPDATE ON "public"."members" FOR EACH ROW EXECUTE FUNCTION "public"."tg_set_updated_at"();



CREATE OR REPLACE TRIGGER "trg_normalize_one_time_slot" BEFORE INSERT OR UPDATE ON "public"."class_schedule" FOR EACH ROW EXECUTE FUNCTION "public"."fn_normalize_one_time_slot"();



CREATE OR REPLACE TRIGGER "trg_normalize_profile_answers" BEFORE INSERT OR UPDATE OF "referral_source", "residence_area" ON "public"."members" FOR EACH ROW EXECUTE FUNCTION "public"."fn_normalize_profile_answers"();



CREATE OR REPLACE TRIGGER "trg_normalize_profile_answers" BEFORE INSERT OR UPDATE OF "referral_source", "residence_area" ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."fn_normalize_profile_answers"();



CREATE OR REPLACE TRIGGER "trg_normalize_user_belt_rank" BEFORE INSERT OR UPDATE OF "belt_rank", "declared_belt", "first_time_bjj" ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."normalize_user_belt_rank"();



CREATE OR REPLACE TRIGGER "trg_notify_belt_promotion" AFTER INSERT ON "public"."belt_promotions" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_belt_promotion"();



CREATE OR REPLACE TRIGGER "trg_notify_booking_cancelled" AFTER UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."notify_booking_cancelled"();



CREATE OR REPLACE TRIGGER "trg_notify_booking_confirmed" AFTER INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."notify_booking_confirmed"();



CREATE OR REPLACE TRIGGER "trg_notify_friend_request" AFTER INSERT OR UPDATE OF "status" ON "public"."friendships" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_friend_request"();



CREATE OR REPLACE TRIGGER "trg_notify_friends_booked" AFTER INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_friends_booked"();



CREATE OR REPLACE TRIGGER "trg_notify_guardian_link_decided" AFTER UPDATE OF "verification_status" ON "public"."guardian_relationships" FOR EACH ROW WHEN ((("new"."verification_status" IS DISTINCT FROM "old"."verification_status") AND ("new"."verification_status" = ANY (ARRAY['verified'::"text", 'rejected'::"text"])))) EXECUTE FUNCTION "public"."fn_notify_guardian_link_decided"();



CREATE OR REPLACE TRIGGER "trg_notify_guardian_link_pending" AFTER INSERT ON "public"."guardian_relationships" FOR EACH ROW WHEN ((("new"."verification_status" = 'pending'::"text") AND ("new"."guardian_account_id" = "auth"."uid"()))) EXECUTE FUNCTION "public"."fn_notify_guardian_link_pending"();



CREATE OR REPLACE TRIGGER "trg_notify_guardian_link_requested" AFTER INSERT ON "public"."guardian_relationships" FOR EACH ROW WHEN ((("new"."verification_status" = 'pending'::"text") AND ("new"."guardian_account_id" = "auth"."uid"()))) EXECUTE FUNCTION "public"."fn_notify_guardian_link_requested"();



CREATE OR REPLACE TRIGGER "trg_notify_membership_activated" AFTER INSERT ON "public"."user_memberships" FOR EACH ROW EXECUTE FUNCTION "public"."notify_membership_activated"();



CREATE OR REPLACE TRIGGER "trg_notify_membership_expiring" AFTER UPDATE ON "public"."user_memberships" FOR EACH ROW EXECUTE FUNCTION "public"."notify_membership_expiring"();



CREATE OR REPLACE TRIGGER "trg_notify_on_override_change" AFTER INSERT OR UPDATE ON "public"."schedule_overrides" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_on_override_change"();



CREATE OR REPLACE TRIGGER "trg_notify_on_schedule_change" AFTER UPDATE ON "public"."class_schedule" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_on_schedule_change"();



CREATE OR REPLACE TRIGGER "trg_notify_pass_used_up" AFTER INSERT OR UPDATE OF "status" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_pass_used_up"();



CREATE OR REPLACE TRIGGER "trg_notify_payment_recorded" AFTER INSERT ON "public"."payment_history" FOR EACH ROW WHEN (("new"."status" IS DISTINCT FROM 'pending'::"text")) EXECUTE FUNCTION "public"."notify_payment_recorded"();



CREATE OR REPLACE TRIGGER "trg_notify_payment_submission" AFTER INSERT ON "public"."payment_history" FOR EACH ROW WHEN ((("new"."uploaded_by" IS NOT NULL) AND ("new"."status" = 'pending'::"text") AND ("new"."membership_id" IS NULL))) EXECUTE FUNCTION "public"."fn_notify_payment_submission"();



CREATE OR REPLACE TRIGGER "trg_notify_shop_back_in_stock" AFTER UPDATE OF "stock", "is_active" ON "public"."product_variants" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_shop_back_in_stock"();



CREATE OR REPLACE TRIGGER "trg_notify_shop_order_event" AFTER INSERT ON "public"."shop_order_events" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_shop_order_event"();



CREATE OR REPLACE TRIGGER "trg_notify_shop_product" AFTER INSERT OR UPDATE OF "is_active", "sale_percent", "sale_ends_at" ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_shop_product"();



CREATE OR REPLACE TRIGGER "trg_notify_special_class" AFTER INSERT ON "public"."special_classes" FOR EACH ROW EXECUTE FUNCTION "public"."fn_notify_special_class"();



CREATE CONSTRAINT TRIGGER "trg_notify_welcome_member" AFTER INSERT ON "public"."users" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."notify_welcome_member"();



CREATE OR REPLACE TRIGGER "trg_populate_booking_snapshots" BEFORE INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_populate_booking_snapshots"();



CREATE OR REPLACE TRIGGER "trg_prevent_user_belt_modification" BEFORE UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."fn_prevent_user_belt_modification"();



CREATE OR REPLACE TRIGGER "trg_prune_special_classes_on_slot_move" AFTER UPDATE OF "day_of_week" ON "public"."class_schedule" FOR EACH ROW EXECUTE FUNCTION "public"."fn_prune_special_classes_on_slot_move"();



CREATE OR REPLACE TRIGGER "trg_queue_notification_email" AFTER INSERT ON "public"."notifications" FOR EACH ROW WHEN (("new"."email_kind" IS NOT NULL)) EXECUTE FUNCTION "public"."fn_queue_notification_email"();



CREATE OR REPLACE TRIGGER "trg_queue_push_notification" AFTER INSERT ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."fn_queue_push_for_notification"();



CREATE CONSTRAINT TRIGGER "trg_queue_welcome_email" AFTER INSERT ON "public"."users" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION "public"."fn_queue_welcome_email"();



CREATE OR REPLACE TRIGGER "trg_read_settled_invoice_notifications" AFTER UPDATE OF "status" ON "public"."payment_invoices" FOR EACH ROW WHEN (("old"."status" IS DISTINCT FROM "new"."status")) EXECUTE FUNCTION "public"."fn_read_settled_invoice_notifications"();



CREATE OR REPLACE TRIGGER "trg_sanitize_portal_prefs" BEFORE INSERT OR UPDATE OF "notification_prefs", "privacy_prefs" ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."fn_sanitize_portal_prefs"();



CREATE OR REPLACE TRIGGER "trg_set_membership_category_from_age" BEFORE INSERT OR UPDATE ON "public"."user_memberships" FOR EACH ROW EXECUTE FUNCTION "public"."set_user_membership_category_from_age"();



CREATE OR REPLACE TRIGGER "trg_set_notification_link" BEFORE INSERT ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."fn_set_notification_link"();



CREATE OR REPLACE TRIGGER "trg_special_class_announcement" AFTER INSERT OR UPDATE ON "public"."special_classes" FOR EACH ROW EXECUTE FUNCTION "public"."fn_special_class_announcement"();



CREATE OR REPLACE TRIGGER "trg_special_class_announcement_override" AFTER INSERT OR DELETE OR UPDATE ON "public"."schedule_overrides" FOR EACH ROW EXECUTE FUNCTION "public"."fn_special_class_announcement_from_override"();



CREATE OR REPLACE TRIGGER "trg_special_class_announcement_slot" AFTER UPDATE OF "start_time", "end_time", "is_active", "is_cancelled", "coach_id", "extra_coach_ids" ON "public"."class_schedule" FOR EACH ROW WHEN ((("old"."start_time" IS DISTINCT FROM "new"."start_time") OR ("old"."end_time" IS DISTINCT FROM "new"."end_time") OR ("old"."is_active" IS DISTINCT FROM "new"."is_active") OR ("old"."is_cancelled" IS DISTINCT FROM "new"."is_cancelled") OR ("old"."coach_id" IS DISTINCT FROM "new"."coach_id") OR ("old"."extra_coach_ids" IS DISTINCT FROM "new"."extra_coach_ids"))) EXECUTE FUNCTION "public"."fn_special_class_announcement_from_slot"();



CREATE OR REPLACE TRIGGER "trg_special_class_name_snapshot" BEFORE INSERT ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_special_class_name_snapshot"();



CREATE OR REPLACE TRIGGER "trg_special_class_name_snapshot" BEFORE INSERT ON "public"."coach_session_attendance" FOR EACH ROW EXECUTE FUNCTION "public"."fn_special_class_name_snapshot"();



CREATE OR REPLACE TRIGGER "trg_special_classes_updated_at" BEFORE UPDATE ON "public"."special_classes" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "trg_sync_coach_login_access" AFTER INSERT OR UPDATE OF "is_active", "user_id" ON "public"."coaches" FOR EACH ROW EXECUTE FUNCTION "public"."fn_sync_coach_login_access"();



CREATE OR REPLACE TRIGGER "trg_sync_coach_role" AFTER INSERT OR DELETE OR UPDATE OF "user_id" ON "public"."coaches" FOR EACH ROW EXECUTE FUNCTION "public"."fn_sync_coach_role"();



CREATE OR REPLACE TRIGGER "trg_sync_daily_pass_remaining" AFTER INSERT OR DELETE OR UPDATE OF "status" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_sync_daily_pass_remaining"();



CREATE OR REPLACE TRIGGER "trg_sync_member_id" BEFORE INSERT OR UPDATE ON "public"."belt_promotions" FOR EACH ROW EXECUTE FUNCTION "public"."sync_member_id_from_user"();



CREATE OR REPLACE TRIGGER "trg_sync_member_id" BEFORE INSERT OR UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."sync_member_id_from_user"();



CREATE OR REPLACE TRIGGER "trg_sync_member_id" BEFORE INSERT OR UPDATE ON "public"."user_memberships" FOR EACH ROW EXECUTE FUNCTION "public"."sync_member_id_from_user"();



CREATE OR REPLACE TRIGGER "trg_sync_payment_member_refs" BEFORE INSERT OR UPDATE ON "public"."payment_history" FOR EACH ROW EXECUTE FUNCTION "public"."sync_payment_member_refs"();



CREATE OR REPLACE TRIGGER "trg_sync_self_member_details" AFTER INSERT OR UPDATE OF "weight_kg", "height_cm", "institution", "residence_area", "previous_academy", "referral_source", "program_interest" ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."fn_sync_self_member_details"();



CREATE OR REPLACE TRIGGER "trg_sync_trial_remaining" AFTER INSERT OR DELETE OR UPDATE OF "status" ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."fn_sync_trial_remaining"();



CREATE OR REPLACE TRIGGER "trg_testimonials_google_review_rules" BEFORE INSERT OR UPDATE OF "source", "is_published", "screenshot_url" ON "public"."testimonials" FOR EACH ROW EXECUTE FUNCTION "public"."fn_testimonials_google_review_rules"();



CREATE OR REPLACE TRIGGER "trg_validate_special_class" BEFORE INSERT OR UPDATE ON "public"."special_classes" FOR EACH ROW EXECUTE FUNCTION "public"."fn_validate_special_class"();



CREATE OR REPLACE TRIGGER "update_announcements_updated_at" BEFORE UPDATE ON "public"."announcements" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_automation_settings_updated_at" BEFORE UPDATE ON "public"."automation_settings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_bookings_updated_at" BEFORE UPDATE ON "public"."bookings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_class_schedule_updated_at" BEFORE UPDATE ON "public"."class_schedule" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_classes_updated_at" BEFORE UPDATE ON "public"."classes" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_coaches_updated_at" BEFORE UPDATE ON "public"."coaches" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_contact_submissions_updated_at" BEFORE UPDATE ON "public"."contact_submissions" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_faqs_updated_at" BEFORE UPDATE ON "public"."faqs" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_locations_updated_at" BEFORE UPDATE ON "public"."locations" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_membership_plans_updated_at" BEFORE UPDATE ON "public"."membership_plans" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_notification_templates_updated_at" BEFORE UPDATE ON "public"."notification_templates" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_page_content_updated_at" BEFORE UPDATE ON "public"."page_content" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_payment_invoices_updated_at" BEFORE UPDATE ON "public"."payment_invoices" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_product_variants_updated_at" BEFORE UPDATE ON "public"."product_variants" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_shop_orders_updated_at" BEFORE UPDATE ON "public"."shop_orders" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_shop_settings_updated_at" BEFORE UPDATE ON "public"."shop_settings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_site_settings_updated_at" BEFORE UPDATE ON "public"."site_settings" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_testimonials_updated_at" BEFORE UPDATE ON "public"."testimonials" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_user_memberships_updated_at" BEFORE UPDATE ON "public"."user_memberships" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



CREATE OR REPLACE TRIGGER "update_users_updated_at" BEFORE UPDATE ON "public"."users" FOR EACH ROW EXECUTE FUNCTION "public"."update_updated_at_column"();



ALTER TABLE ONLY "public"."activity_logs"
    ADD CONSTRAINT "activity_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."admin_managed_accounts"
    ADD CONSTRAINT "admin_managed_accounts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."admin_managed_accounts"
    ADD CONSTRAINT "admin_managed_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."admin_quick_actions"
    ADD CONSTRAINT "admin_quick_actions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."admin_users"
    ADD CONSTRAINT "admin_users_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."admin_users"
    ADD CONSTRAINT "admin_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."announcements"
    ADD CONSTRAINT "announcements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."announcements"
    ADD CONSTRAINT "announcements_special_class_id_fkey" FOREIGN KEY ("special_class_id") REFERENCES "public"."special_classes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."app_failures"
    ADD CONSTRAINT "app_failures_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."belt_promotions"
    ADD CONSTRAINT "belt_promotions_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."booking_events"
    ADD CONSTRAINT "booking_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."booking_events"
    ADD CONSTRAINT "booking_events_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "public"."class_schedule"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."bookings"
    ADD CONSTRAINT "bookings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bundle_items"
    ADD CONSTRAINT "bundle_items_bundle_id_fkey" FOREIGN KEY ("bundle_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bundle_items"
    ADD CONSTRAINT "bundle_items_fixed_variant_id_fkey" FOREIGN KEY ("fixed_variant_id") REFERENCES "public"."product_variants"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."bundle_items"
    ADD CONSTRAINT "bundle_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."class_schedule"
    ADD CONSTRAINT "class_schedule_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."class_schedule"
    ADD CONSTRAINT "class_schedule_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."coach_session_attendance"
    ADD CONSTRAINT "coach_session_attendance_checked_out_by_fkey" FOREIGN KEY ("checked_out_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."coach_session_attendance"
    ADD CONSTRAINT "coach_session_attendance_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."coach_session_attendance"
    ADD CONSTRAINT "coach_session_attendance_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."coach_session_attendance"
    ADD CONSTRAINT "coach_session_attendance_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."coach_session_attendance"
    ADD CONSTRAINT "coach_session_attendance_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "public"."class_schedule"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."coach_session_attendance"
    ADD CONSTRAINT "coach_session_attendance_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."coaches"
    ADD CONSTRAINT "coaches_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."consent_records"
    ADD CONSTRAINT "consent_records_granted_by_account_id_fkey" FOREIGN KEY ("granted_by_account_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."consent_records"
    ADD CONSTRAINT "consent_records_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."contact_submissions"
    ADD CONSTRAINT "contact_submissions_replied_by_fkey" FOREIGN KEY ("replied_by") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."dashboard_default_layout"
    ADD CONSTRAINT "dashboard_default_layout_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."dashboard_layouts"
    ADD CONSTRAINT "dashboard_layouts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friendships"
    ADD CONSTRAINT "friendships_addressee_id_fkey" FOREIGN KEY ("addressee_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."friendships"
    ADD CONSTRAINT "friendships_requester_id_fkey" FOREIGN KEY ("requester_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."gallery"
    ADD CONSTRAINT "gallery_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."guardian_relationships"
    ADD CONSTRAINT "guardian_relationships_guardian_account_id_fkey" FOREIGN KEY ("guardian_account_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."guardian_relationships"
    ADD CONSTRAINT "guardian_relationships_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."guardian_relationships"
    ADD CONSTRAINT "guardian_relationships_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."households"
    ADD CONSTRAINT "households_primary_account_id_fkey" FOREIGN KEY ("primary_account_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."members"
    ADD CONSTRAINT "members_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."members"
    ADD CONSTRAINT "members_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "public"."households"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."members"
    ADD CONSTRAINT "members_legacy_user_id_fkey" FOREIGN KEY ("legacy_user_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_sent_by_fkey" FOREIGN KEY ("sent_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."package_requests"
    ADD CONSTRAINT "package_requests_beneficiary_member_id_fkey" FOREIGN KEY ("beneficiary_member_id") REFERENCES "public"."members"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."package_requests"
    ADD CONSTRAINT "package_requests_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."package_requests"
    ADD CONSTRAINT "package_requests_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "public"."payment_invoices"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."package_requests"
    ADD CONSTRAINT "package_requests_membership_plan_id_fkey" FOREIGN KEY ("membership_plan_id") REFERENCES "public"."membership_plans"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."package_requests"
    ADD CONSTRAINT "package_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."payment_history"
    ADD CONSTRAINT "payment_history_beneficiary_member_id_fkey" FOREIGN KEY ("beneficiary_member_id") REFERENCES "public"."members"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."payment_history"
    ADD CONSTRAINT "payment_history_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "public"."payment_invoices"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."payment_history"
    ADD CONSTRAINT "payment_history_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "public"."user_memberships"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."payment_history"
    ADD CONSTRAINT "payment_history_membership_plan_id_fkey" FOREIGN KEY ("membership_plan_id") REFERENCES "public"."membership_plans"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."payment_history"
    ADD CONSTRAINT "payment_history_payer_account_id_fkey" FOREIGN KEY ("payer_account_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."payment_history"
    ADD CONSTRAINT "payment_history_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."payment_history"
    ADD CONSTRAINT "payment_history_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."payment_invoices"
    ADD CONSTRAINT "payment_invoices_beneficiary_member_id_fkey" FOREIGN KEY ("beneficiary_member_id") REFERENCES "public"."members"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."payment_invoices"
    ADD CONSTRAINT "payment_invoices_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."payment_invoices"
    ADD CONSTRAINT "payment_invoices_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."payment_invoices"
    ADD CONSTRAINT "payment_invoices_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "public"."user_memberships"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."payment_invoices"
    ADD CONSTRAINT "payment_invoices_membership_plan_id_fkey" FOREIGN KEY ("membership_plan_id") REFERENCES "public"."membership_plans"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."payment_invoices"
    ADD CONSTRAINT "payment_invoices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."payment_proof_edits"
    ADD CONSTRAINT "payment_proof_edits_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."payment_history"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_variants"
    ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."registrations"
    ADD CONSTRAINT "registrations_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "public"."membership_plans"("id");



ALTER TABLE ONLY "public"."registrations"
    ADD CONSTRAINT "registrations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "public"."payment_history"("id");



ALTER TABLE ONLY "public"."registrations"
    ADD CONSTRAINT "registrations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."schedule_overrides"
    ADD CONSTRAINT "schedule_overrides_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."schedule_overrides"
    ADD CONSTRAINT "schedule_overrides_coach_id_fkey" FOREIGN KEY ("coach_id") REFERENCES "public"."coaches"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."schedule_overrides"
    ADD CONSTRAINT "schedule_overrides_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "public"."class_schedule"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."session_photos"
    ADD CONSTRAINT "session_photos_class_id_fkey" FOREIGN KEY ("class_id") REFERENCES "public"."classes"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."session_photos"
    ADD CONSTRAINT "session_photos_gallery_id_fkey" FOREIGN KEY ("gallery_id") REFERENCES "public"."gallery"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."session_photos"
    ADD CONSTRAINT "session_photos_removed_by_fkey" FOREIGN KEY ("removed_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."session_photos"
    ADD CONSTRAINT "session_photos_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "public"."class_schedule"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."session_photos"
    ADD CONSTRAINT "session_photos_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shop_order_events"
    ADD CONSTRAINT "shop_order_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shop_order_events"
    ADD CONSTRAINT "shop_order_events_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."shop_orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."shop_order_lines"
    ADD CONSTRAINT "shop_order_lines_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."shop_orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."shop_order_lines"
    ADD CONSTRAINT "shop_order_lines_parent_line_id_fkey" FOREIGN KEY ("parent_line_id") REFERENCES "public"."shop_order_lines"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."shop_order_lines"
    ADD CONSTRAINT "shop_order_lines_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."shop_order_lines"
    ADD CONSTRAINT "shop_order_lines_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."shop_orders"
    ADD CONSTRAINT "shop_orders_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shop_orders"
    ADD CONSTRAINT "shop_orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shop_orders"
    ADD CONSTRAINT "shop_orders_handed_over_by_fkey" FOREIGN KEY ("handed_over_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shop_orders"
    ADD CONSTRAINT "shop_orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."shop_orders"
    ADD CONSTRAINT "shop_orders_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shop_settings"
    ADD CONSTRAINT "shop_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shop_stock_requests"
    ADD CONSTRAINT "shop_stock_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."shop_stock_requests"
    ADD CONSTRAINT "shop_stock_requests_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."special_classes"
    ADD CONSTRAINT "special_classes_schedule_id_fkey" FOREIGN KEY ("schedule_id") REFERENCES "public"."class_schedule"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."user_memberships"
    ADD CONSTRAINT "user_memberships_activated_by_fkey" FOREIGN KEY ("activated_by") REFERENCES "public"."users"("id");



ALTER TABLE ONLY "public"."user_memberships"
    ADD CONSTRAINT "user_memberships_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "public"."members"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."user_memberships"
    ADD CONSTRAINT "user_memberships_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "public"."membership_plans"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."user_memberships"
    ADD CONSTRAINT "user_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."user_roles"
    ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."users"
    ADD CONSTRAINT "users_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "Admin delete announcements" ON "public"."announcements" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete attendance" ON "public"."coach_session_attendance" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin delete belt promotions" ON "public"."belt_promotions" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete bundle_items" ON "public"."bundle_items" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin delete classes" ON "public"."classes" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete coaches" ON "public"."coaches" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete content" ON "public"."page_content" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete faqs" ON "public"."faqs" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin delete gallery" ON "public"."gallery" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete locations" ON "public"."locations" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete managed accounts" ON "public"."admin_managed_accounts" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete membership plans" ON "public"."membership_plans" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin delete overrides" ON "public"."schedule_overrides" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete product_variants" ON "public"."product_variants" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin delete products" ON "public"."products" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete roles" ON "public"."user_roles" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete schedule" ON "public"."class_schedule" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin delete settings" ON "public"."site_settings" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin delete size guide rows" ON "public"."size_guide_rows" FOR DELETE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."user_roles"
  WHERE (("user_roles"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("user_roles"."role" = 'admin'::"public"."app_role")))));



CREATE POLICY "Admin delete special classes" ON "public"."special_classes" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin delete testimonials" ON "public"."testimonials" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert announcements" ON "public"."announcements" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert belt promotions" ON "public"."belt_promotions" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert bundle_items" ON "public"."bundle_items" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin insert classes" ON "public"."classes" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert coaches" ON "public"."coaches" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert content" ON "public"."page_content" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert faqs" ON "public"."faqs" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin insert gallery" ON "public"."gallery" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert locations" ON "public"."locations" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert managed accounts" ON "public"."admin_managed_accounts" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert membership plans" ON "public"."membership_plans" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin insert overrides" ON "public"."schedule_overrides" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert payment_invoices" ON "public"."payment_invoices" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin insert product_variants" ON "public"."product_variants" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin insert products" ON "public"."products" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert roles" ON "public"."user_roles" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert schedule" ON "public"."class_schedule" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin insert settings" ON "public"."site_settings" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin insert size guide rows" ON "public"."size_guide_rows" FOR INSERT TO "authenticated" WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."user_roles"
  WHERE (("user_roles"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("user_roles"."role" = 'admin'::"public"."app_role")))));



CREATE POLICY "Admin insert special classes" ON "public"."special_classes" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin select attendance" ON "public"."coach_session_attendance" FOR SELECT TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin select product_variants" ON "public"."product_variants" FOR SELECT TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin update announcements" ON "public"."announcements" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update belt promotions" ON "public"."belt_promotions" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update bundle_items" ON "public"."bundle_items" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin update classes" ON "public"."classes" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update coaches" ON "public"."coaches" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update content" ON "public"."page_content" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update faqs" ON "public"."faqs" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin update gallery" ON "public"."gallery" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update locations" ON "public"."locations" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update managed accounts" ON "public"."admin_managed_accounts" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update membership plans" ON "public"."membership_plans" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin update overrides" ON "public"."schedule_overrides" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update payment_invoices" ON "public"."payment_invoices" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin update product_variants" ON "public"."product_variants" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin update products" ON "public"."products" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update roles" ON "public"."user_roles" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update schedule" ON "public"."class_schedule" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin update settings" ON "public"."site_settings" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin update shop_settings" ON "public"."shop_settings" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin update size guide rows" ON "public"."size_guide_rows" FOR UPDATE TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."user_roles"
  WHERE (("user_roles"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("user_roles"."role" = 'admin'::"public"."app_role"))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM "public"."user_roles"
  WHERE (("user_roles"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("user_roles"."role" = 'admin'::"public"."app_role")))));



CREATE POLICY "Admin update special classes" ON "public"."special_classes" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin update testimonials" ON "public"."testimonials" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admin view all faqs" ON "public"."faqs" FOR SELECT TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admin view all membership plans" ON "public"."membership_plans" FOR SELECT TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admins can select booking events" ON "public"."booking_events" FOR SELECT USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admins can update submissions" ON "public"."contact_submissions" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admins can view activity logs" ON "public"."activity_logs" FOR SELECT USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admins can view admin users" ON "public"."admin_users" FOR SELECT USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admins can view all submissions" ON "public"."contact_submissions" FOR SELECT TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admins delete bookings" ON "public"."bookings" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admins insert the default dashboard layout" ON "public"."dashboard_default_layout" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admins manage automation settings" ON "public"."automation_settings" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admins manage email templates" ON "public"."email_templates" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admins manage notification templates" ON "public"."notification_templates" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Admins manage report email recipients" ON "public"."report_email_recipients" TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admins read app failures" ON "public"."app_failures" FOR SELECT TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admins read unanswered Ask questions" ON "public"."ask_unanswered_questions" FOR SELECT TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Admins update the default dashboard layout" ON "public"."dashboard_default_layout" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Anyone can view overrides" ON "public"."schedule_overrides" FOR SELECT USING (true);



CREATE POLICY "Anyone can view settings" ON "public"."site_settings" FOR SELECT USING (true);



CREATE POLICY "Coach select own attendance" ON "public"."coach_session_attendance" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Delete admin memberships" ON "public"."user_memberships" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Delete admin payments" ON "public"."payment_history" FOR DELETE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Delete admin proof edits" ON "public"."payment_proof_edits" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Delete admin registrations" ON "public"."registrations" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Delete own or admin friendships" ON "public"."friendships" FOR DELETE TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "requester_id") OR (( SELECT "auth"."uid"() AS "uid") = "addressee_id")));



CREATE POLICY "Insert admin memberships" ON "public"."user_memberships" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Insert admin payments" ON "public"."payment_history" FOR INSERT TO "authenticated" WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Insert admin proof edits" ON "public"."payment_proof_edits" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Insert own or admin activity logs" ON "public"."activity_logs" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR (( SELECT "auth"."uid"() AS "uid") = "user_id")));



CREATE POLICY "Insert own or admin friendships" ON "public"."friendships" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "requester_id")));



CREATE POLICY "Insert own or admin notifications" ON "public"."notifications" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR ("user_id" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Insert own or admin registrations" ON "public"."registrations" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "user_id")));



CREATE POLICY "Insert own, managed, or admin bookings" ON "public"."bookings" FOR INSERT TO "authenticated" WITH CHECK (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR ("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."can_manage_member"("member_id")));



CREATE POLICY "Insert own-booking or admin booking events" ON "public"."booking_events" FOR INSERT TO "authenticated" WITH CHECK (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR ("booking_id" IN ( SELECT "bookings"."id"
   FROM "public"."bookings"
  WHERE ("bookings"."user_id" = ( SELECT "auth"."uid"() AS "uid"))))));



CREATE POLICY "Insert testimonial (admin or rate-limited user)" ON "public"."testimonials" FOR INSERT TO "authenticated" WITH CHECK ("public"."testimonial_insert_allowed"());



CREATE POLICY "Member removes own stock request" ON "public"."shop_stock_requests" FOR DELETE TO "authenticated" USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Member requests a sold-out variant" ON "public"."shop_stock_requests" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND (EXISTS ( SELECT 1
   FROM "public"."product_variants" "v"
  WHERE (("v"."id" = "shop_stock_requests"."variant_id") AND "v"."is_active" AND ("v"."stock" = 0))))));



CREATE POLICY "Members read own package requests" ON "public"."package_requests" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Moderator insert activity_logs" ON "public"."activity_logs" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'activity_logs'::"text"));



CREATE POLICY "Moderator insert announcements" ON "public"."announcements" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'announcements'::"text"));



CREATE POLICY "Moderator insert automation_settings" ON "public"."automation_settings" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'automation_settings'::"text"));



CREATE POLICY "Moderator insert belt_promotions" ON "public"."belt_promotions" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'belt_promotions'::"text"));



CREATE POLICY "Moderator insert booking_events" ON "public"."booking_events" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'booking_events'::"text"));



CREATE POLICY "Moderator insert bookings" ON "public"."bookings" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'bookings'::"text"));



CREATE POLICY "Moderator insert bundle_items" ON "public"."bundle_items" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'bundle_items'::"text"));



CREATE POLICY "Moderator insert class_schedule" ON "public"."class_schedule" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'class_schedule'::"text"));



CREATE POLICY "Moderator insert classes" ON "public"."classes" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'classes'::"text"));



CREATE POLICY "Moderator insert coaches" ON "public"."coaches" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'coaches'::"text"));



CREATE POLICY "Moderator insert consent_records" ON "public"."consent_records" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'consent_records'::"text"));



CREATE POLICY "Moderator insert email_templates" ON "public"."email_templates" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'email_templates'::"text"));



CREATE POLICY "Moderator insert faqs" ON "public"."faqs" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'faqs'::"text"));



CREATE POLICY "Moderator insert gallery" ON "public"."gallery" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'gallery'::"text"));



CREATE POLICY "Moderator insert guardian_relationships" ON "public"."guardian_relationships" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'guardian_relationships'::"text"));



CREATE POLICY "Moderator insert households" ON "public"."households" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'households'::"text"));



CREATE POLICY "Moderator insert members" ON "public"."members" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'members'::"text"));



CREATE POLICY "Moderator insert membership_plans" ON "public"."membership_plans" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'membership_plans'::"text"));



CREATE POLICY "Moderator insert notification_templates" ON "public"."notification_templates" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'notification_templates'::"text"));



CREATE POLICY "Moderator insert notifications" ON "public"."notifications" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'notifications'::"text"));



CREATE POLICY "Moderator insert page_content" ON "public"."page_content" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'page_content'::"text"));



CREATE POLICY "Moderator insert payment_history" ON "public"."payment_history" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'payment_history'::"text"));



CREATE POLICY "Moderator insert product_variants" ON "public"."product_variants" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'product_variants'::"text"));



CREATE POLICY "Moderator insert products" ON "public"."products" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'products'::"text"));



CREATE POLICY "Moderator insert registrations" ON "public"."registrations" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'registrations'::"text"));



CREATE POLICY "Moderator insert schedule_overrides" ON "public"."schedule_overrides" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'schedule_overrides'::"text"));



CREATE POLICY "Moderator insert site_settings" ON "public"."site_settings" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'site_settings'::"text"));



CREATE POLICY "Moderator insert size_guide_rows" ON "public"."size_guide_rows" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'size_guide_rows'::"text"));



CREATE POLICY "Moderator insert special_classes" ON "public"."special_classes" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'special_classes'::"text"));



CREATE POLICY "Moderator insert testimonials" ON "public"."testimonials" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'testimonials'::"text"));



CREATE POLICY "Moderator insert user_memberships" ON "public"."user_memberships" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'user_memberships'::"text"));



CREATE POLICY "Moderator insert users" ON "public"."users" FOR INSERT TO "authenticated" WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'users'::"text"));



CREATE POLICY "Moderator select activity_logs" ON "public"."activity_logs" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'activity_logs'::"text"));



CREATE POLICY "Moderator select announcements" ON "public"."announcements" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'announcements'::"text"));



CREATE POLICY "Moderator select attendance" ON "public"."coach_session_attendance" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'coach_session_attendance'::"text"));



CREATE POLICY "Moderator select automation_settings" ON "public"."automation_settings" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'automation_settings'::"text"));



CREATE POLICY "Moderator select belt_promotions" ON "public"."belt_promotions" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'belt_promotions'::"text"));



CREATE POLICY "Moderator select booking_events" ON "public"."booking_events" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'booking_events'::"text"));



CREATE POLICY "Moderator select bookings" ON "public"."bookings" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'bookings'::"text"));



CREATE POLICY "Moderator select class_schedule" ON "public"."class_schedule" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'class_schedule'::"text"));



CREATE POLICY "Moderator select classes" ON "public"."classes" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'classes'::"text"));



CREATE POLICY "Moderator select coaches" ON "public"."coaches" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'coaches'::"text"));



CREATE POLICY "Moderator select consent_records" ON "public"."consent_records" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'consent_records'::"text"));



CREATE POLICY "Moderator select email_templates" ON "public"."email_templates" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'email_templates'::"text"));



CREATE POLICY "Moderator select faqs" ON "public"."faqs" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'faqs'::"text"));



CREATE POLICY "Moderator select gallery" ON "public"."gallery" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'gallery'::"text"));



CREATE POLICY "Moderator select guardian_relationships" ON "public"."guardian_relationships" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'guardian_relationships'::"text"));



CREATE POLICY "Moderator select households" ON "public"."households" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'households'::"text"));



CREATE POLICY "Moderator select members" ON "public"."members" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'members'::"text"));



CREATE POLICY "Moderator select membership_plans" ON "public"."membership_plans" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'membership_plans'::"text"));



CREATE POLICY "Moderator select notification_templates" ON "public"."notification_templates" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'notification_templates'::"text"));



CREATE POLICY "Moderator select notifications" ON "public"."notifications" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'notifications'::"text"));



CREATE POLICY "Moderator select page_content" ON "public"."page_content" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'page_content'::"text"));



CREATE POLICY "Moderator select payment_history" ON "public"."payment_history" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'payment_history'::"text"));



CREATE POLICY "Moderator select payment_invoices" ON "public"."payment_invoices" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'payment_invoices'::"text"));



CREATE POLICY "Moderator select product_variants" ON "public"."product_variants" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'product_variants'::"text"));



CREATE POLICY "Moderator select products" ON "public"."products" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'products'::"text"));



CREATE POLICY "Moderator select registrations" ON "public"."registrations" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'registrations'::"text"));



CREATE POLICY "Moderator select schedule_overrides" ON "public"."schedule_overrides" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'schedule_overrides'::"text"));



CREATE POLICY "Moderator select shop_orders" ON "public"."shop_orders" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'shop_orders'::"text"));



CREATE POLICY "Moderator select shop_stock_requests" ON "public"."shop_stock_requests" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'shop_stock_requests'::"text"));



CREATE POLICY "Moderator select site_settings" ON "public"."site_settings" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'site_settings'::"text"));



CREATE POLICY "Moderator select size_guide_rows" ON "public"."size_guide_rows" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'size_guide_rows'::"text"));



CREATE POLICY "Moderator select testimonials" ON "public"."testimonials" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'testimonials'::"text"));



CREATE POLICY "Moderator select user_memberships" ON "public"."user_memberships" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'user_memberships'::"text"));



CREATE POLICY "Moderator select users" ON "public"."users" FOR SELECT TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'users'::"text"));



CREATE POLICY "Moderator update activity_logs" ON "public"."activity_logs" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'activity_logs'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'activity_logs'::"text"));



CREATE POLICY "Moderator update announcements" ON "public"."announcements" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'announcements'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'announcements'::"text"));



CREATE POLICY "Moderator update automation_settings" ON "public"."automation_settings" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'automation_settings'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'automation_settings'::"text"));



CREATE POLICY "Moderator update belt_promotions" ON "public"."belt_promotions" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'belt_promotions'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'belt_promotions'::"text"));



CREATE POLICY "Moderator update booking_events" ON "public"."booking_events" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'booking_events'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'booking_events'::"text"));



CREATE POLICY "Moderator update bookings" ON "public"."bookings" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'bookings'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'bookings'::"text"));



CREATE POLICY "Moderator update bundle_items" ON "public"."bundle_items" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'bundle_items'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'bundle_items'::"text"));



CREATE POLICY "Moderator update class_schedule" ON "public"."class_schedule" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'class_schedule'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'class_schedule'::"text"));



CREATE POLICY "Moderator update classes" ON "public"."classes" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'classes'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'classes'::"text"));



CREATE POLICY "Moderator update coaches" ON "public"."coaches" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'coaches'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'coaches'::"text"));



CREATE POLICY "Moderator update consent_records" ON "public"."consent_records" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'consent_records'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'consent_records'::"text"));



CREATE POLICY "Moderator update email_templates" ON "public"."email_templates" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'email_templates'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'email_templates'::"text"));



CREATE POLICY "Moderator update faqs" ON "public"."faqs" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'faqs'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'faqs'::"text"));



CREATE POLICY "Moderator update gallery" ON "public"."gallery" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'gallery'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'gallery'::"text"));



CREATE POLICY "Moderator update guardian_relationships" ON "public"."guardian_relationships" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'guardian_relationships'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'guardian_relationships'::"text"));



CREATE POLICY "Moderator update households" ON "public"."households" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'households'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'households'::"text"));



CREATE POLICY "Moderator update members" ON "public"."members" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'members'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'members'::"text"));



CREATE POLICY "Moderator update membership_plans" ON "public"."membership_plans" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'membership_plans'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'membership_plans'::"text"));



CREATE POLICY "Moderator update notification_templates" ON "public"."notification_templates" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'notification_templates'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'notification_templates'::"text"));



CREATE POLICY "Moderator update notifications" ON "public"."notifications" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'notifications'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'notifications'::"text"));



CREATE POLICY "Moderator update page_content" ON "public"."page_content" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'page_content'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'page_content'::"text"));



CREATE POLICY "Moderator update payment_history" ON "public"."payment_history" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'payment_history'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'payment_history'::"text"));



CREATE POLICY "Moderator update product_variants" ON "public"."product_variants" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'product_variants'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'product_variants'::"text"));



CREATE POLICY "Moderator update products" ON "public"."products" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'products'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'products'::"text"));



CREATE POLICY "Moderator update registrations" ON "public"."registrations" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'registrations'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'registrations'::"text"));



CREATE POLICY "Moderator update schedule_overrides" ON "public"."schedule_overrides" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'schedule_overrides'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'schedule_overrides'::"text"));



CREATE POLICY "Moderator update shop_settings" ON "public"."shop_settings" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'shop_settings'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'shop_settings'::"text"));



CREATE POLICY "Moderator update site_settings" ON "public"."site_settings" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'site_settings'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'site_settings'::"text"));



CREATE POLICY "Moderator update size_guide_rows" ON "public"."size_guide_rows" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'size_guide_rows'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'size_guide_rows'::"text"));



CREATE POLICY "Moderator update special_classes" ON "public"."special_classes" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'special_classes'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'special_classes'::"text"));



CREATE POLICY "Moderator update testimonials" ON "public"."testimonials" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'testimonials'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'testimonials'::"text"));



CREATE POLICY "Moderator update user_memberships" ON "public"."user_memberships" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'user_memberships'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'user_memberships'::"text"));



CREATE POLICY "Moderator update users" ON "public"."users" FOR UPDATE TO "authenticated" USING ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'users'::"text")) WITH CHECK ("public"."moderator_can_write"(( SELECT "auth"."uid"() AS "uid"), 'users'::"text"));



CREATE POLICY "Only service_role can insert contact submissions via edge funct" ON "public"."contact_submissions" FOR INSERT WITH CHECK (false);



CREATE POLICY "Public can view size guide rows" ON "public"."size_guide_rows" FOR SELECT USING (true);



CREATE POLICY "Public read special classes" ON "public"."special_classes" FOR SELECT TO "authenticated", "anon" USING (true);



CREATE POLICY "Read path table map" ON "public"."admin_path_tables" FOR SELECT TO "authenticated" USING (true);



CREATE POLICY "Select events of a visible shop order" ON "public"."shop_order_events" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."shop_orders" "o"
  WHERE ("o"."id" = "shop_order_events"."order_id"))));



CREATE POLICY "Select lines of a visible shop order" ON "public"."shop_order_lines" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."shop_orders" "o"
  WHERE ("o"."id" = "shop_order_lines"."order_id"))));



CREATE POLICY "Select member, own, or admin belt promotions" ON "public"."belt_promotions" FOR SELECT TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR "public"."can_manage_member"("member_id") OR (( SELECT "auth"."uid"() AS "uid") = "user_id")));



CREATE POLICY "Select own moderator row or admin" ON "public"."admin_managed_accounts" FOR SELECT TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR ((( SELECT "auth"."uid"() AS "uid") = "user_id") AND "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'moderator'::"public"."app_role"))));



CREATE POLICY "Select own or admin friendships" ON "public"."friendships" FOR SELECT TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "requester_id") OR (( SELECT "auth"."uid"() AS "uid") = "addressee_id")));



CREATE POLICY "Select own or admin notifications" ON "public"."notifications" FOR SELECT TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "user_id")));



CREATE POLICY "Select own or admin proof edits" ON "public"."payment_proof_edits" FOR SELECT TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (EXISTS ( SELECT 1
   FROM "public"."payment_history" "ph"
  WHERE (("ph"."id" = "payment_proof_edits"."payment_id") AND ("ph"."user_id" = ( SELECT "auth"."uid"() AS "uid")))))));



CREATE POLICY "Select own or admin registrations" ON "public"."registrations" FOR SELECT TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "user_id")));



CREATE POLICY "Select own or admin roles" ON "public"."user_roles" FOR SELECT TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "user_id")));



CREATE POLICY "Select own or admin shop orders" ON "public"."shop_orders" FOR SELECT TO "authenticated" USING (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR ("user_id" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Select own or admin stock requests" ON "public"."shop_stock_requests" FOR SELECT TO "authenticated" USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Select own, managed, or admin bookings" ON "public"."bookings" FOR SELECT TO "authenticated" USING (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR ("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."can_manage_member"("member_id")));



CREATE POLICY "Select own, managed, or admin invoices" ON "public"."payment_invoices" FOR SELECT TO "authenticated" USING (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR ("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."can_manage_member"("beneficiary_member_id")));



CREATE POLICY "Select own, managed, or admin memberships" ON "public"."user_memberships" FOR SELECT TO "authenticated" USING (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR "public"."can_manage_member"("member_id") OR ("user_id" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Select own, managed, or admin payments" ON "public"."payment_history" FOR SELECT TO "authenticated" USING (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR "public"."can_manage_member"("beneficiary_member_id") OR ("user_id" = ( SELECT "auth"."uid"() AS "uid"))));



CREATE POLICY "Staff insert own dashboard layout" ON "public"."dashboard_layouts" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'moderator'::"public"."app_role"))));



CREATE POLICY "Staff insert own quick actions" ON "public"."admin_quick_actions" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'moderator'::"public"."app_role"))));



CREATE POLICY "Staff read own dashboard layout" ON "public"."dashboard_layouts" FOR SELECT TO "authenticated" USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'moderator'::"public"."app_role"))));



CREATE POLICY "Staff read package requests" ON "public"."package_requests" FOR SELECT TO "authenticated" USING ("public"."can_write_admin_table"(( SELECT "auth"."uid"() AS "uid"), 'payment_invoices'::"text"));



CREATE POLICY "Staff read the default dashboard layout" ON "public"."dashboard_default_layout" FOR SELECT TO "authenticated" USING (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'moderator'::"public"."app_role")));



CREATE POLICY "Staff select own quick actions" ON "public"."admin_quick_actions" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Staff update own dashboard layout" ON "public"."dashboard_layouts" FOR UPDATE TO "authenticated" USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'moderator'::"public"."app_role")))) WITH CHECK ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'moderator'::"public"."app_role"))));



CREATE POLICY "Staff update own quick actions" ON "public"."admin_quick_actions" FOR UPDATE TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'moderator'::"public"."app_role"))));



CREATE POLICY "Update admin memberships" ON "public"."user_memberships" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Update admin payments" ON "public"."payment_history" FOR UPDATE TO "authenticated" USING ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid"))) WITH CHECK ("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "Update admin proof edits" ON "public"."payment_proof_edits" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Update admin registrations" ON "public"."registrations" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "Update own or admin friendships" ON "public"."friendships" FOR UPDATE TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "addressee_id") OR (( SELECT "auth"."uid"() AS "uid") = "requester_id"))) WITH CHECK (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "addressee_id") OR (( SELECT "auth"."uid"() AS "uid") = "requester_id")));



CREATE POLICY "Update own or admin notifications" ON "public"."notifications" FOR UPDATE TO "authenticated" USING (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "user_id"))) WITH CHECK (("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role") OR (( SELECT "auth"."uid"() AS "uid") = "user_id")));



CREATE POLICY "Update own profile or admin updates all" ON "public"."users" FOR UPDATE USING (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR (( SELECT "auth"."uid"() AS "uid") = "id"))) WITH CHECK (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR (( SELECT "auth"."uid"() AS "uid") = "id")));



CREATE POLICY "Update own, managed, or admin bookings" ON "public"."bookings" FOR UPDATE TO "authenticated" USING (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR ("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."can_manage_member"("member_id"))) WITH CHECK (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR ("user_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."can_manage_member"("member_id")));



CREATE POLICY "Users read own push devices" ON "public"."push_subscriptions" FOR SELECT TO "authenticated" USING (("user_id" = ( SELECT "auth"."uid"() AS "uid")));



CREATE POLICY "View active membership plans" ON "public"."membership_plans" FOR SELECT USING (("is_active" = true));



CREATE POLICY "View active or admin announcements" ON "public"."announcements" FOR SELECT USING (((("is_active" = true) AND ("archived_at" IS NULL) AND (("starts_at" IS NULL) OR ("starts_at" <= "now"())) AND (("expires_at" IS NULL) OR ("expires_at" > "now"()))) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "View active or admin classes" ON "public"."classes" FOR SELECT USING ((("is_active" = true) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "View active or admin coaches" ON "public"."coaches" FOR SELECT USING ((("is_active" = true) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "View active or admin locations" ON "public"."locations" FOR SELECT USING ((("is_active" = true) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "View active or admin products" ON "public"."products" FOR SELECT USING ((("is_active" = true) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "View active or admin schedule" ON "public"."class_schedule" FOR SELECT USING ((("is_active" = true) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "View active product variants" ON "public"."product_variants" FOR SELECT TO "authenticated", "anon" USING (("is_active" AND (EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE ("p"."id" = "product_variants"."product_id")))));



CREATE POLICY "View bundle items" ON "public"."bundle_items" FOR SELECT TO "authenticated", "anon" USING ((EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE ("p"."id" = "bundle_items"."bundle_id"))));



CREATE POLICY "View own profile or admin views all" ON "public"."users" FOR SELECT USING (("public"."is_admin_account"(( SELECT "auth"."uid"() AS "uid")) OR (( SELECT "auth"."uid"() AS "uid") = "id")));



CREATE POLICY "View public faqs" ON "public"."faqs" FOR SELECT USING ((("is_active" = true) OR ("is_published" = true)));



CREATE POLICY "View public or admin gallery" ON "public"."gallery" FOR SELECT USING ((("is_active" = true) OR ("is_published" = true) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "View public or admin testimonials" ON "public"."testimonials" FOR SELECT USING ((("is_active" = true) OR ("is_published" = true) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "View published or admin content" ON "public"."page_content" FOR SELECT USING ((("is_published" = true) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "View session photos" ON "public"."session_photos" FOR SELECT TO "authenticated" USING ((("removed_at" IS NULL) AND "public"."can_view_session_photos"("schedule_id", "session_date", "uploaded_by")));



CREATE POLICY "View shop settings" ON "public"."shop_settings" FOR SELECT TO "authenticated", "anon" USING (true);



ALTER TABLE "public"."activity_logs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."admin_managed_accounts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."admin_path_tables" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."admin_quick_actions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."admin_users" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."announcements" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."app_failures" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."ask_unanswered_questions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."automation_settings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."belt_promotions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."booking_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."bookings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."bundle_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."class_schedule" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."classes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."coach_session_attendance" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."coaches" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "consent_insert" ON "public"."consent_records" FOR INSERT WITH CHECK (("public"."can_manage_member"("member_id") OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



ALTER TABLE "public"."consent_records" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "consent_select" ON "public"."consent_records" FOR SELECT USING (("public"."can_manage_member"("member_id") OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "consent_update_admin" ON "public"."consent_records" FOR UPDATE USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



ALTER TABLE "public"."contact_submissions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."dashboard_default_layout" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."dashboard_layouts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."email_templates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."faqs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."friendships" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."gallery" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "guardian_admin_delete" ON "public"."guardian_relationships" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "guardian_admin_insert" ON "public"."guardian_relationships" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "guardian_admin_update" ON "public"."guardian_relationships" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



ALTER TABLE "public"."guardian_relationships" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "guardian_select" ON "public"."guardian_relationships" FOR SELECT USING ((("guardian_account_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



ALTER TABLE "public"."households" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "households_admin_delete" ON "public"."households" FOR DELETE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "households_admin_insert" ON "public"."households" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "households_admin_update" ON "public"."households" FOR UPDATE TO "authenticated" USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")) WITH CHECK ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "households_select" ON "public"."households" FOR SELECT USING ((("primary_account_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



ALTER TABLE "public"."locations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "members_delete" ON "public"."members" FOR DELETE USING ("public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"));



CREATE POLICY "members_insert" ON "public"."members" FOR INSERT WITH CHECK ((("account_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "members_select" ON "public"."members" FOR SELECT USING (("public"."can_manage_member"("id") OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



CREATE POLICY "members_update" ON "public"."members" FOR UPDATE USING ((("account_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role"))) WITH CHECK ((("account_id" = ( SELECT "auth"."uid"() AS "uid")) OR "public"."has_role"(( SELECT "auth"."uid"() AS "uid"), 'admin'::"public"."app_role")));



ALTER TABLE "public"."membership_plans" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."notification_dispatch_log" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."notification_templates" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."package_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."page_content" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payment_history" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payment_invoices" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."payment_proof_edits" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."product_variants" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."push_subscriptions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."rate_limit_log" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."registrations" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."report_email_recipients" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."schedule_overrides" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."session_photos" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."shop_order_events" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."shop_order_lines" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."shop_orders" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."shop_settings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."shop_stock_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."site_settings" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."size_guide_rows" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."special_classes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."testimonials" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_memberships" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."user_roles" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."users" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."bookings";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."class_schedule";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."notifications";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."payment_history";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."payment_invoices";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."schedule_overrides";



ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."special_classes";









GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";











































































































































































REVOKE ALL ON FUNCTION "public"."accept_membership_terms"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."accept_membership_terms"() TO "service_role";
GRANT ALL ON FUNCTION "public"."accept_membership_terms"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."account_membership_status"("p_account_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."account_membership_status"("p_account_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."add_child_as_guardian"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_relationship_type" "text", "p_consent_types" "text"[], "p_policy_version" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."add_child_as_guardian"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_relationship_type" "text", "p_consent_types" "text"[], "p_policy_version" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."add_child_as_guardian"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_relationship_type" "text", "p_consent_types" "text"[], "p_policy_version" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."add_session_photos"("p_schedule_id" "uuid", "p_session_date" "date", "p_paths" "text"[], "p_caption" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."add_session_photos"("p_schedule_id" "uuid", "p_session_date" "date", "p_paths" "text"[], "p_caption" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."add_session_photos"("p_schedule_id" "uuid", "p_session_date" "date", "p_paths" "text"[], "p_caption" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_add_child"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_guardian_account_id" "uuid", "p_relationship_type" "text", "p_consent_types" "text"[], "p_policy_version" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_add_child"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_guardian_account_id" "uuid", "p_relationship_type" "text", "p_consent_types" "text"[], "p_policy_version" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_add_child"("p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_guardian_account_id" "uuid", "p_relationship_type" "text", "p_consent_types" "text"[], "p_policy_version" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_book_sessions"("p_schedule_id" "uuid", "p_start_date" "date", "p_week_count" integer, "p_user_ids" "uuid"[], "p_member_ids" "uuid"[], "p_capacity_override" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_book_sessions"("p_schedule_id" "uuid", "p_start_date" "date", "p_week_count" integer, "p_user_ids" "uuid"[], "p_member_ids" "uuid"[], "p_capacity_override" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_book_sessions"("p_schedule_id" "uuid", "p_start_date" "date", "p_week_count" integer, "p_user_ids" "uuid"[], "p_member_ids" "uuid"[], "p_capacity_override" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_booking_refusal"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_booking_refusal"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_coach_check_in"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_coach_check_in"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_coach_check_in"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_coach_check_out"("p_attendance_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_coach_check_out"("p_attendance_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_coach_check_out"("p_attendance_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_convert_child_to_account"("p_member_id" "uuid", "p_account_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_convert_child_to_account"("p_member_id" "uuid", "p_account_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_convert_child_to_account"("p_member_id" "uuid", "p_account_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_decide_guardian_link"("p_relationship_id" "uuid", "p_status" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_decide_guardian_link"("p_relationship_id" "uuid", "p_status" "text", "p_reason" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_decide_guardian_link"("p_relationship_id" "uuid", "p_status" "text", "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_delete_coach"("p_coach_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_delete_coach"("p_coach_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_delete_coach"("p_coach_id" "uuid") TO "authenticated";



GRANT ALL ON FUNCTION "public"."jakarta_today"() TO "service_role";
GRANT ALL ON FUNCTION "public"."jakarta_today"() TO "anon";
GRANT ALL ON FUNCTION "public"."jakarta_today"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_grant_member_membership"("p_member_id" "uuid", "p_plan_id" "uuid", "p_start_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_grant_member_membership"("p_member_id" "uuid", "p_plan_id" "uuid", "p_start_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_grant_member_membership"("p_member_id" "uuid", "p_plan_id" "uuid", "p_start_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_member_attention"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_member_attention"() TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_member_attention"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_minor_accounts"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_minor_accounts"() TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_minor_accounts"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_promote_account_belt"("p_user_id" "uuid", "p_from_belt" "text", "p_from_stripes" integer, "p_belt_rank" "text", "p_belt_stripes" integer, "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_promote_account_belt"("p_user_id" "uuid", "p_from_belt" "text", "p_from_stripes" integer, "p_belt_rank" "text", "p_belt_stripes" integer, "p_notes" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_promote_account_belt"("p_user_id" "uuid", "p_from_belt" "text", "p_from_stripes" integer, "p_belt_rank" "text", "p_belt_stripes" integer, "p_notes" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_record_payment"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_payment_method" "text", "p_paid_at" "date", "p_proof_url" "text", "p_notes" "text", "p_invoice_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_record_payment"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_payment_method" "text", "p_paid_at" "date", "p_proof_url" "text", "p_notes" "text", "p_invoice_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_record_payment"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_payment_method" "text", "p_paid_at" "date", "p_proof_url" "text", "p_notes" "text", "p_invoice_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_resend_booking_confirmation"("p_booking_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_resend_booking_confirmation"("p_booking_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_resend_booking_confirmation"("p_booking_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_restore_tables"("p_tables" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_restore_tables"("p_tables" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_restore_tables"("p_tables" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_send_class_reminder"("p_schedule_id" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_send_class_reminder"("p_schedule_id" "uuid", "p_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_send_class_reminder"("p_schedule_id" "uuid", "p_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_set_booking_status"("p_booking_ids" "uuid"[], "p_status" "text", "p_only_from" "text", "p_note" "text", "p_reason" "text", "p_late_cancel" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_set_booking_status"("p_booking_ids" "uuid"[], "p_status" "text", "p_only_from" "text", "p_note" "text", "p_reason" "text", "p_late_cancel" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_set_booking_status"("p_booking_ids" "uuid"[], "p_status" "text", "p_only_from" "text", "p_note" "text", "p_reason" "text", "p_late_cancel" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_set_member_belt"("p_member_id" "uuid", "p_belt_rank" "text", "p_belt_stripes" integer, "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_set_member_belt"("p_member_id" "uuid", "p_belt_rank" "text", "p_belt_stripes" integer, "p_notes" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_set_member_belt"("p_member_id" "uuid", "p_belt_rank" "text", "p_belt_stripes" integer, "p_notes" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_shop_order_notes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_shop_order_notes"() TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_shop_order_notes"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_why_cant_book"("p_user_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_why_cant_book"("p_user_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_why_cant_book"("p_user_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_why_cant_book_child"("p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_why_cant_book_child"("p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_why_cant_book_child"("p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_why_cant_check_in"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_why_cant_check_in"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_why_cant_check_in"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."admin_why_no_notifications"("p_user_id" "uuid", "p_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_why_no_notifications"("p_user_id" "uuid", "p_member_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."admin_why_no_notifications"("p_user_id" "uuid", "p_member_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."announce_new_member"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."announce_new_member"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."apply_member_details"("p_member_id" "uuid", "p_details" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."apply_member_details"("p_member_id" "uuid", "p_details" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."approve_package_request"("p_request_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."approve_package_request"("p_request_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."approve_package_request"("p_request_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."are_friends"("p_a" "uuid", "p_b" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."are_friends"("p_a" "uuid", "p_b" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."are_friends"("p_a" "uuid", "p_b" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."assign_white_belt_on_first_attendance"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."assign_white_belt_on_first_attendance"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."belt_color_key"("p_belt" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."belt_color_key"("p_belt" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."belt_color_key"("p_belt" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."belt_display_label"("p_belt" "text", "p_stripes" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."belt_display_label"("p_belt" "text", "p_stripes" integer) TO "service_role";
GRANT ALL ON FUNCTION "public"."belt_display_label"("p_belt" "text", "p_stripes" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."belt_rank_position"("p_belt" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."belt_rank_position"("p_belt" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."belt_rank_position"("p_belt" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."booking_age_misfits_class"("p_dob" "date", "p_class_id" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."booking_age_misfits_class"("p_dob" "date", "p_class_id" "uuid", "p_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."booking_daily_pass_used"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."booking_daily_pass_used"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."booking_package_excludes_class"("p_user_id" "uuid", "p_member_id" "uuid", "p_class_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."booking_package_excludes_class"("p_user_id" "uuid", "p_member_id" "uuid", "p_class_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."booking_package_excludes_class"("p_user_id" "uuid", "p_member_id" "uuid", "p_class_id" "uuid", "p_booking_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."booking_package_excludes_class"("p_user_id" "uuid", "p_member_id" "uuid", "p_class_id" "uuid", "p_booking_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."booking_session_window"("p_schedule_id" "uuid", "p_booking_date" "date", "p_time_snapshot" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."booking_session_window"("p_schedule_id" "uuid", "p_booking_date" "date", "p_time_snapshot" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."booking_trial_used_up"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."booking_trial_used_up"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."booking_write_is_privileged"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."booking_write_is_privileged"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_book_class_category"("_class_id" "uuid", "_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_book_class_category"("_class_id" "uuid", "_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_book_class_category"("_class_id" "uuid", "_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_manage_member"("p_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_manage_member"("p_member_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."can_manage_member"("p_member_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."can_view_session_photos"("p_schedule_id" "uuid", "p_date" "date", "p_uploaded_by" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_view_session_photos"("p_schedule_id" "uuid", "p_date" "date", "p_uploaded_by" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."can_view_session_photos"("p_schedule_id" "uuid", "p_date" "date", "p_uploaded_by" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."can_write_admin_table"("p_user_id" "uuid", "p_table" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_write_admin_table"("p_user_id" "uuid", "p_table" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."can_write_admin_table"("p_user_id" "uuid", "p_table" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."cancel_payment_invoice"("p_invoice_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cancel_payment_invoice"("p_invoice_id" "uuid", "p_reason" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."cancel_payment_invoice"("p_invoice_id" "uuid", "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."cancel_session_bookings"("p_schedule_id" "uuid", "p_dates" "date"[], "p_class_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cancel_session_bookings"("p_schedule_id" "uuid", "p_dates" "date"[], "p_class_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."cancel_shop_order"("p_order_id" "uuid", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cancel_shop_order"("p_order_id" "uuid", "p_note" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."cancel_shop_order"("p_order_id" "uuid", "p_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."check_and_increment_rate_limit"("p_key" "text", "p_max_requests" integer, "p_window_seconds" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_and_increment_rate_limit"("p_key" "text", "p_max_requests" integer, "p_window_seconds" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."check_booking_category"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."check_booking_category"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."child_lacks_verified_guardian"("p_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."child_lacks_verified_guardian"("p_member_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."class_capacity_limits_enabled"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."coach_check_in"("p_schedule_id" "uuid", "p_session_date" "date", "p_photo_path" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."coach_check_in"("p_schedule_id" "uuid", "p_session_date" "date", "p_photo_path" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."coach_check_in"("p_schedule_id" "uuid", "p_session_date" "date", "p_photo_path" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."coach_check_out"("p_attendance_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."coach_check_out"("p_attendance_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."coach_check_out"("p_attendance_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."coach_deletion_blockers"("p_coach_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."coach_deletion_blockers"("p_coach_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."coach_deletion_blockers"("p_coach_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."coach_history_counts"("p_coach_id" "uuid", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."coach_history_counts"("p_coach_id" "uuid", "p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."coach_session_participants"("p_schedule_id" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."coach_session_participants"("p_schedule_id" "uuid", "p_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."coach_session_participants"("p_schedule_id" "uuid", "p_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."coach_session_roster"("p_schedule_id" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."coach_session_roster"("p_schedule_id" "uuid", "p_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."coach_session_roster"("p_schedule_id" "uuid", "p_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."coach_session_window"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_self" boolean, OUT "start_at" timestamp with time zone, OUT "end_at" timestamp with time zone, OUT "class_id" "uuid", OUT "class_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."coach_session_window"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_self" boolean, OUT "start_at" timestamp with time zone, OUT "end_at" timestamp with time zone, OUT "class_id" "uuid", OUT "class_name" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."coach_teaches_session"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."coach_teaches_session"("p_coach_id" "uuid", "p_schedule_id" "uuid", "p_date" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."complete_child_registration"("p_member_id" "uuid", "p_details" "jsonb", "p_accept_terms" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."complete_child_registration"("p_member_id" "uuid", "p_details" "jsonb", "p_accept_terms" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."complete_child_registration"("p_member_id" "uuid", "p_details" "jsonb", "p_accept_terms" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."complete_registration"("p_plan_id" "uuid", "p_program" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."complete_registration"("p_plan_id" "uuid", "p_program" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."complete_registration"("p_plan_id" "uuid", "p_program" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."count_cancellable_schedule_bookings"("p_schedule_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."count_cancellable_schedule_bookings"("p_schedule_ids" "uuid"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."count_cancellable_schedule_bookings"("p_schedule_ids" "uuid"[]) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."count_cancellable_session_bookings"("p_schedule_id" "uuid", "p_dates" "date"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."count_cancellable_session_bookings"("p_schedule_id" "uuid", "p_dates" "date"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."count_cancellable_session_bookings"("p_schedule_id" "uuid", "p_dates" "date"[]) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."create_payment_invoice"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_payment_invoice"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."create_payment_invoice"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."create_self_member_for_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_self_member_for_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."current_coach_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."current_coach_id"() TO "service_role";
GRANT ALL ON FUNCTION "public"."current_coach_id"() TO "authenticated";



GRANT ALL ON FUNCTION "public"."current_terms_version"() TO "service_role";
GRANT ALL ON FUNCTION "public"."current_terms_version"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."decline_package_request"("p_request_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."decline_package_request"("p_request_id" "uuid", "p_reason" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."decline_package_request"("p_request_id" "uuid", "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."deny_invoice_payment"("p_payment_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."deny_invoice_payment"("p_payment_id" "uuid", "p_reason" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."deny_invoice_payment"("p_payment_id" "uuid", "p_reason" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."deny_shop_order_payment"("p_order_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."deny_shop_order_payment"("p_order_id" "uuid", "p_reason" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."deny_shop_order_payment"("p_order_id" "uuid", "p_reason" "text") TO "authenticated";



GRANT ALL ON FUNCTION "public"."effective_class_capacity"("p_capacity" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."expire_past_memberships"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."expire_past_memberships"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."expire_shop_orders"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."expire_shop_orders"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."extend_shop_order"("p_order_id" "uuid", "p_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."extend_shop_order"("p_order_id" "uuid", "p_days" integer) TO "service_role";
GRANT ALL ON FUNCTION "public"."extend_shop_order"("p_order_id" "uuid", "p_days" integer) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."fn_admin_notify_booking_cancelled"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_admin_notify_booking_cancelled"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_admin_notify_booking_cancelled"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_admin_notify_booking_created"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_admin_notify_booking_created"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_admin_notify_booking_created"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_admin_notify_membership_activated"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_admin_notify_new_coach"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_admin_notify_new_coach"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_admin_notify_new_member"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_admin_notify_new_member"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_admin_notify_new_member"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_admin_notify_new_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_admin_notify_payment_proof"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_admin_notify_payment_proof"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_admin_notify_payment_proof"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_apply_notification_prefs"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_assert_member_matches_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_assert_member_matches_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_block_minor_friendships"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_cancel_bookings_on_one_time_cancel"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_cancel_bookings_on_one_time_cancel"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_cancel_bookings_on_override_cancel"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_cancel_bookings_on_override_cancel"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_cancel_bookings_on_schedule_delete"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_cancel_bookings_on_schedule_delete"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_check_bundle_item"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_check_product_variant"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_enforce_daily_pass_quota"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_enforce_daily_pass_quota"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_enforce_member_booking_rules"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_enforce_member_booking_rules"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_enforce_trial_quota"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_enforce_trial_quota"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_fill_invoice_snapshots"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_fill_invoice_snapshots"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_freeze_coach_snapshot_on_schedule_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_freeze_coach_snapshot_on_schedule_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_freeze_coach_snapshot_on_schedule_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_guard_coach_delete"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_guard_coach_delete"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_guard_friend_request_prefs"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_guard_notification_sent_by"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_guard_notification_sent_by"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_guardian_link_defaults"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_invoice_package_fits_age"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_invoice_package_fits_age"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_normalize_one_time_slot"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_normalize_one_time_slot"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_normalize_profile_answers"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_notify_all_admins"("p_title" "text", "p_message" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_notify_all_admins"("p_title" "text", "p_message" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_notify_belt_promotion"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_notify_belt_promotion"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_notify_expiring_memberships"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_notify_expiring_memberships"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_notify_friend_request"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_notify_friends_booked"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_notify_guardian_link_decided"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_notify_guardian_link_pending"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_notify_guardian_link_requested"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_notify_on_override_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_notify_on_override_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_notify_on_override_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_notify_on_schedule_change"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_notify_on_schedule_change"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_notify_on_schedule_change"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_notify_pass_used_up"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_notify_pass_used_up"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_notify_payment_submission"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_notify_shop_back_in_stock"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_notify_shop_back_in_stock"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_notify_shop_order_event"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_notify_shop_order_event"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_notify_shop_product"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_notify_shop_product"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_notify_special_class"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_populate_booking_snapshots"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_populate_booking_snapshots"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_populate_booking_snapshots"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_prevent_user_belt_modification"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_prevent_user_belt_modification"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."fn_prevent_user_belt_modification"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_prune_special_classes_on_slot_move"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_prune_special_classes_on_slot_move"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_queue_notification_email"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_queue_push_for_notification"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_queue_push_for_notification"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_queue_welcome_email"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_read_settled_invoice_notifications"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_sanitize_portal_prefs"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_set_notification_link"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_set_notification_link"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_special_class_announcement"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_special_class_announcement"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_special_class_announcement_from_override"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_special_class_announcement_from_override"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_special_class_announcement_from_slot"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_special_class_announcement_from_slot"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_special_class_name_snapshot"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_sync_coach_login_access"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_sync_coach_login_access"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_sync_coach_role"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_sync_coach_role"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_sync_daily_pass_remaining"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_sync_self_member_details"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_sync_self_member_details"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_sync_trial_remaining"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_testimonials_google_review_rules"() TO "service_role";



GRANT ALL ON FUNCTION "public"."fn_training_format_from_class_type"("p" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."fn_validate_special_class"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."fn_validate_special_class"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_class_bookers"("p_class_id" "uuid", "p_booking_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_class_bookers"("p_class_id" "uuid", "p_booking_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."get_class_bookers"("p_class_id" "uuid", "p_booking_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_class_report_metrics"("date_from" "date", "date_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_class_report_metrics"("date_from" "date", "date_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_class_report_metrics"("date_from" "date", "date_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_coach_account_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_coach_account_ids"() TO "service_role";
GRANT ALL ON FUNCTION "public"."get_coach_account_ids"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_coach_attendance_metrics"("p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_coach_attendance_metrics"("p_from" "date", "p_to" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."get_coach_attendance_metrics"("p_from" "date", "p_to" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_coach_breakdown_metrics"("date_from" "date", "date_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_coach_breakdown_metrics"("date_from" "date", "date_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_coach_breakdown_metrics"("date_from" "date", "date_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_friend_training"("p_user_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_friend_training"("p_user_ids" "uuid"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."get_friend_training"("p_user_ids" "uuid"[]) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_member_family"("p_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_member_family"("p_member_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."get_member_family"("p_member_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_members_report_metrics"("date_from" "date", "date_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_members_report_metrics"("date_from" "date", "date_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_members_report_metrics"("date_from" "date", "date_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_my_family"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_my_family"() TO "service_role";
GRANT ALL ON FUNCTION "public"."get_my_family"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_profile_visibility"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_profile_visibility"("p_user_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."get_profile_visibility"("p_user_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_public_profiles"("p_ids" "uuid"[], "p_search" "text", "p_exclude" "uuid", "p_limit" integer, "p_members_only" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_public_profiles"("p_ids" "uuid"[], "p_search" "text", "p_exclude" "uuid", "p_limit" integer, "p_members_only" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."get_public_profiles"("p_ids" "uuid"[], "p_search" "text", "p_exclude" "uuid", "p_limit" integer, "p_members_only" boolean) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_revenue_report_metrics"("date_from" "date", "date_to" "date", "bucket" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_revenue_report_metrics"("date_from" "date", "date_to" "date", "bucket" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_revenue_report_metrics"("date_from" "date", "date_to" "date", "bucket" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_schedule_booking_counts"("p_from" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_schedule_booking_counts"("p_from" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_schedule_booking_counts"("p_from" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."get_schedule_booking_counts"("p_from" "date") TO "anon";



REVOKE ALL ON FUNCTION "public"."get_session_bookers"("p_schedule_id" "uuid", "p_booking_date" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_session_bookers"("p_schedule_id" "uuid", "p_booking_date" "date") TO "service_role";
GRANT ALL ON FUNCTION "public"."get_session_bookers"("p_schedule_id" "uuid", "p_booking_date" "date") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."get_staff_account_ids"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_staff_account_ids"() TO "service_role";
GRANT ALL ON FUNCTION "public"."get_staff_account_ids"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."grant_admin"("p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."grant_admin"("p_email" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_belt_rank_changes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_belt_rank_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_belt_rank_changes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_booking_user_update"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_booking_user_update"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_paid_invoice_payment_delete"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_payment_history_user_insert"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_payment_history_user_insert"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_plan_delete_open_invoices"() TO "service_role";



GRANT ALL ON FUNCTION "public"."guard_show_help_tools_write"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_user_is_active_changes"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_user_is_active_changes"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_user_is_active_changes"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guardian_link_reject_impact"("p_relationship_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guardian_link_reject_impact"("p_relationship_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."guardian_link_reject_impact"("p_relationship_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_role"("_user_id" "uuid", "_role" "public"."app_role") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_role"("_user_id" "uuid", "_role" "public"."app_role") TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_role"("_user_id" "uuid", "_role" "public"."app_role") TO "service_role";
GRANT ALL ON FUNCTION "public"."has_role"("_user_id" "uuid", "_role" "public"."app_role") TO "anon";



REVOKE ALL ON FUNCTION "public"."incomplete_registrations"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."incomplete_registrations"() TO "service_role";
GRANT ALL ON FUNCTION "public"."incomplete_registrations"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."insert_package_request"("p_user_id" "uuid", "p_child" "uuid", "p_plan_id" "uuid", "p_program" "text", "p_note" "text", "p_source" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."insert_package_request"("p_user_id" "uuid", "p_child" "uuid", "p_plan_id" "uuid", "p_program" "text", "p_note" "text", "p_source" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."invoice_apply_membership"("p_invoice_id" "uuid", "p_actor" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."invoice_apply_membership"("p_invoice_id" "uuid", "p_actor" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."invoice_for_member_suffix"("p_beneficiary_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."invoice_for_member_suffix"("p_beneficiary_member_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."invoice_notify_member"("p_user_id" "uuid", "p_key" "text", "p_vars" "jsonb", "p_link" "text", "p_email" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."invoice_notify_member"("p_user_id" "uuid", "p_key" "text", "p_vars" "jsonb", "p_link" "text", "p_email" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."invoice_record_registration"("p_invoice_id" "uuid", "p_payment_id" "uuid", "p_is_daily" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."invoice_record_registration"("p_invoice_id" "uuid", "p_payment_id" "uuid", "p_is_daily" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."invoice_validate_target"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."invoice_validate_target"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_active_coach"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_active_coach"("p_user_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."is_active_coach"("p_user_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_admin_account"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_admin_account"("p_user_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."is_admin_account"("p_user_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_automation_enabled"("automation_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_automation_enabled"("automation_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_automation_enabled"("automation_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_coach_provisioned_account"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_coach_provisioned_account"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_email_registered"("p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_email_registered"("p_email" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."is_email_registered"("p_email" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."is_email_registered"("p_email" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_member_account"("p_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_member_account"("p_user" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."is_member_account"("p_user" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_open_session"("p_schedule_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_open_session"("p_schedule_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."is_open_session"("p_schedule_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."is_self_registered_account"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_self_registered_account"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."log_app_failure"("p_surface" "text", "p_kind" "text", "p_what" "text", "p_path" "text", "p_reason" "text", "p_detail" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."log_app_failure"("p_surface" "text", "p_kind" "text", "p_what" "text", "p_path" "text", "p_reason" "text", "p_detail" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."log_app_failure"("p_surface" "text", "p_kind" "text", "p_what" "text", "p_path" "text", "p_reason" "text", "p_detail" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."log_ask_unanswered"("p_question" "text", "p_page_path" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."log_ask_unanswered"("p_question" "text", "p_page_path" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."log_ask_unanswered"("p_question" "text", "p_page_path" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."mark_app_failure_recovered"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_app_failure_recovered"("p_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."mark_app_failure_recovered"("p_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."mark_shop_order_picked_up"("p_order_id" "uuid", "p_paid_method" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_shop_order_picked_up"("p_order_id" "uuid", "p_paid_method" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."mark_shop_order_picked_up"("p_order_id" "uuid", "p_paid_method" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."mark_shop_order_ready"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_shop_order_ready"("p_order_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."mark_shop_order_ready"("p_order_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."member_agreements"("p_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."member_agreements"("p_member_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."member_agreements"("p_member_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."member_booking_rule_checks"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date", "p_coach_self" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."member_booking_rule_checks"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date", "p_coach_self" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."member_check_in_rule_checks"("p_schedule_id" "uuid", "p_booking_date" "date", "p_time_snapshot" "text", "p_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."member_check_in_rule_checks"("p_schedule_id" "uuid", "p_booking_date" "date", "p_time_snapshot" "text", "p_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."member_media_opt_out"("p_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."member_media_opt_out"("p_member_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."member_recipient_accounts"("p_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."member_recipient_accounts"("p_member_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."member_unstarted_booking_ids"("p_member_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."member_unstarted_booking_ids"("p_member_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."members_awaiting_payment"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."members_awaiting_payment"() TO "service_role";
GRANT ALL ON FUNCTION "public"."members_awaiting_payment"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."membership_has_successor"("p_membership_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."membership_has_successor"("p_membership_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."moderator_can_write"("p_user_id" "uuid", "p_table" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."moderator_can_write"("p_user_id" "uuid", "p_table" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."moderator_can_write"("p_user_id" "uuid", "p_table" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."monthly_recap_figures"("p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."monthly_recap_figures"("p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."my_self_member_id"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_self_member_id"() TO "service_role";
GRANT ALL ON FUNCTION "public"."my_self_member_id"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."my_training_waiver"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_training_waiver"() TO "service_role";
GRANT ALL ON FUNCTION "public"."my_training_waiver"() TO "authenticated";



GRANT ALL ON FUNCTION "public"."normalize_user_belt_rank"() TO "anon";
GRANT ALL ON FUNCTION "public"."normalize_user_belt_rank"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."normalize_user_belt_rank"() TO "service_role";



GRANT ALL ON FUNCTION "public"."notification_category_for"("p_title" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."notification_default_link"("p_user_id" "uuid", "p_title" "text", "p_message" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notification_default_link"("p_user_id" "uuid", "p_title" "text", "p_message" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."notification_pref_on"("p_user" "uuid", "p_category" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notification_pref_on"("p_user" "uuid", "p_category" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."notification_pref_on"("p_user" "uuid", "p_category" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."notify_booking_cancelled"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_booking_cancelled"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_booking_confirmed"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_booking_confirmed"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_membership_activated"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_membership_activated"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_membership_ended"("p_membership_id" "uuid", "p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_membership_ended"("p_membership_id" "uuid", "p_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_membership_expiring"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_membership_expiring"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_payment_recorded"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_payment_recorded"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_unprocessed_check_ins"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_unprocessed_check_ins"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_welcome_member"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_welcome_member"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."package_request_context"("p_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."package_request_context"("p_ids" "uuid"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."package_request_context"("p_ids" "uuid"[]) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."payment_child_beneficiaries"("p_payment_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."payment_child_beneficiaries"("p_payment_ids" "uuid"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."payment_child_beneficiaries"("p_payment_ids" "uuid"[]) TO "authenticated";



GRANT ALL ON FUNCTION "public"."phone_key"("p_phone" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."place_shop_order"("p_lines" "jsonb", "p_checkout_method" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."place_shop_order"("p_lines" "jsonb", "p_checkout_method" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."place_shop_order"("p_lines" "jsonb", "p_checkout_method" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."plan_audience_problem"("p_user_id" "uuid", "p_child" "uuid", "p_plan_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."plan_audience_problem"("p_user_id" "uuid", "p_child" "uuid", "p_plan_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."privacy_allows"("p_owner" "uuid", "p_viewer" "uuid", "p_item" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."privacy_allows"("p_owner" "uuid", "p_viewer" "uuid", "p_item" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."privacy_allows"("p_owner" "uuid", "p_viewer" "uuid", "p_item" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."privacy_setting"("p_user" "uuid", "p_item" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."privacy_setting"("p_user" "uuid", "p_item" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."privacy_setting"("p_user" "uuid", "p_item" "text") TO "authenticated";



GRANT ALL ON FUNCTION "public"."profile_answer_key"("p_value" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."profile_area"("p_value" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."profile_number"("p_value" "text", "p_min" numeric, "p_max" numeric) TO "service_role";



GRANT ALL ON FUNCTION "public"."profile_program"("p_value" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."profile_referral"("p_value" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."profile_referral_channels"() TO "service_role";



GRANT ALL ON FUNCTION "public"."profile_referral_value"("p_channel" "text", "p_detail" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."profile_residence_areas"() TO "service_role";



GRANT ALL ON FUNCTION "public"."profile_text"("p_value" "text", "p_max" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."publish_session_photos"("p_ids" "uuid"[], "p_urls" "text"[], "p_title" "text", "p_category" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."publish_session_photos"("p_ids" "uuid"[], "p_urls" "text"[], "p_title" "text", "p_category" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."publish_session_photos"("p_ids" "uuid"[], "p_urls" "text"[], "p_title" "text", "p_category" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."purge_old_app_failures"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_old_app_failures"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."purge_old_ask_unanswered_questions"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_old_ask_unanswered_questions"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."purge_old_notifications"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."purge_old_notifications"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."queue_monthly_recap_email"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."queue_monthly_recap_email"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_membership_agreement"("p_member_id" "uuid", "p_account_id" "uuid", "p_version" "text", "p_method" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_membership_agreement"("p_member_id" "uuid", "p_account_id" "uuid", "p_version" "text", "p_method" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_shop_desk_sale"("p_user_id" "uuid", "p_walk_in_name" "text", "p_lines" "jsonb", "p_paid_method" "text", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_shop_desk_sale"("p_user_id" "uuid", "p_walk_in_name" "text", "p_lines" "jsonb", "p_paid_method" "text", "p_note" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."record_shop_desk_sale"("p_user_id" "uuid", "p_walk_in_name" "text", "p_lines" "jsonb", "p_paid_method" "text", "p_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."register_push_subscription"("p_subscription_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."register_push_subscription"("p_subscription_id" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."register_push_subscription"("p_subscription_id" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."remove_session_photo"("p_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."remove_session_photo"("p_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."remove_session_photo"("p_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."render_automation"("p_key" "text", "p_vars" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."render_automation"("p_key" "text", "p_vars" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."render_automation"("p_key" "text", "p_vars" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."request_package"("p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_program" "text", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."request_package"("p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_program" "text", "p_note" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."request_package"("p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_program" "text", "p_note" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."request_shop_stock_notice"("p_variant_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."request_shop_stock_notice"("p_variant_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."request_shop_stock_notice"("p_variant_id" "uuid") TO "authenticated";



GRANT ALL ON FUNCTION "public"."resequence_gallery_display_order"() TO "anon";
GRANT ALL ON FUNCTION "public"."resequence_gallery_display_order"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."resequence_gallery_display_order"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."rls_auto_enable"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_schedule_moves"("p_moves" "jsonb", "p_delete_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_schedule_moves"("p_moves" "jsonb", "p_delete_ids" "uuid"[]) TO "service_role";
GRANT ALL ON FUNCTION "public"."save_schedule_moves"("p_moves" "jsonb", "p_delete_ids" "uuid"[]) TO "authenticated";



REVOKE ALL ON FUNCTION "public"."save_session_override"("p_dates" "date"[], "p_session" "jsonb", "p_schedule_id" "uuid", "p_added_override_id" "uuid", "p_replace" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_session_override"("p_dates" "date"[], "p_session" "jsonb", "p_schedule_id" "uuid", "p_added_override_id" "uuid", "p_replace" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."save_session_override"("p_dates" "date"[], "p_session" "jsonb", "p_schedule_id" "uuid", "p_added_override_id" "uuid", "p_replace" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."save_shop_product"("p_product_id" "uuid", "p_product" "jsonb", "p_variants" "jsonb", "p_items" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_shop_product"("p_product_id" "uuid", "p_product" "jsonb", "p_variants" "jsonb", "p_items" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."save_shop_product"("p_product_id" "uuid", "p_product" "jsonb", "p_variants" "jsonb", "p_items" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."save_special_class"("p_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_session" "jsonb", "p_details" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_special_class"("p_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_session" "jsonb", "p_details" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."save_special_class"("p_id" "uuid", "p_schedule_id" "uuid", "p_session_date" "date", "p_session" "jsonb", "p_details" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."schedule_cancellable_booking_ids"("p_schedule_ids" "uuid"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."schedule_cancellable_booking_ids"("p_schedule_ids" "uuid"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."send_class_reminders"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."send_class_reminders"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."send_streak_reminders"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."send_streak_reminders"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."send_training_reminders"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."send_training_reminders"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."session_cancellable_booking_ids"("p_schedule_id" "uuid", "p_dates" "date"[]) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."session_cancellable_booking_ids"("p_schedule_id" "uuid", "p_dates" "date"[]) TO "service_role";



REVOKE ALL ON FUNCTION "public"."set_dashboard_default_layout"("p_cards" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_dashboard_default_layout"("p_cards" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."set_dashboard_default_layout"("p_cards" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."set_media_consent"("p_member_id" "uuid", "p_allow" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."set_media_consent"("p_member_id" "uuid", "p_allow" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."set_media_consent"("p_member_id" "uuid", "p_allow" boolean) TO "authenticated";



GRANT ALL ON FUNCTION "public"."set_user_membership_category_from_age"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."shop_add_order_lines"("p_order_id" "uuid", "p_lines" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_add_order_lines"("p_order_id" "uuid", "p_lines" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."shop_broadcast"("p_key" "text", "p_vars" "jsonb", "p_link" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_broadcast"("p_key" "text", "p_vars" "jsonb", "p_link" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."shop_can_buy"("p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_can_buy"("p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."shop_next_order_number"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_next_order_number"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."shop_notify_low_stock"("p_variant_id" "uuid", "p_left" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_notify_low_stock"("p_variant_id" "uuid", "p_left" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."shop_notify_staff"("p_title" "text", "p_message" "text", "p_link" "text", "p_table" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_notify_staff"("p_title" "text", "p_message" "text", "p_link" "text", "p_table" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."shop_order_link"("p_order_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."shop_price_now"("p_base" numeric, "p_sale_percent" integer, "p_sale_ends_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."shop_release_stock"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_release_stock"("p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."shop_take_stock"("p_variant_id" "uuid", "p_qty" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_take_stock"("p_variant_id" "uuid", "p_qty" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."shop_try_uuid"("p_value" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."shop_try_uuid"("p_value" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."shop_variant_label"("p_size" "text", "p_colour" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."sign_training_waiver"("p_full_name" "text", "p_phone" "text", "p_emergency_name" "text", "p_emergency_phone" "text", "p_medical_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sign_training_waiver"("p_full_name" "text", "p_phone" "text", "p_emergency_name" "text", "p_emergency_phone" "text", "p_medical_notes" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."sign_training_waiver"("p_full_name" "text", "p_phone" "text", "p_emergency_name" "text", "p_emergency_phone" "text", "p_medical_notes" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."submit_invoice_payment"("p_invoice_id" "uuid", "p_proof_url" "text", "p_proof_path" "text", "p_payment_method" "text", "p_paid_at" "date", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."submit_invoice_payment"("p_invoice_id" "uuid", "p_proof_url" "text", "p_proof_path" "text", "p_payment_method" "text", "p_paid_at" "date", "p_notes" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."submit_invoice_payment"("p_invoice_id" "uuid", "p_proof_url" "text", "p_proof_path" "text", "p_payment_method" "text", "p_paid_at" "date", "p_notes" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."submit_shop_order_proof"("p_order_id" "uuid", "p_proof_path" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."submit_shop_order_proof"("p_order_id" "uuid", "p_proof_path" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."submit_shop_order_proof"("p_order_id" "uuid", "p_proof_path" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."sync_member_id_from_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_member_id_from_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_payment_member_refs"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_payment_member_refs"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."sync_special_class_announcement"("p_special_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."sync_special_class_announcement"("p_special_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."testimonial_insert_allowed"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."testimonial_insert_allowed"() TO "service_role";
GRANT ALL ON FUNCTION "public"."testimonial_insert_allowed"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."tg_set_updated_at"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."tg_set_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."touch_managed_admin_last_login"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."touch_managed_admin_last_login"() TO "service_role";
GRANT ALL ON FUNCTION "public"."touch_managed_admin_last_login"() TO "authenticated";



REVOKE ALL ON FUNCTION "public"."unregister_push_subscription"("p_subscription_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."unregister_push_subscription"("p_subscription_id" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."unregister_push_subscription"("p_subscription_id" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."update_member_details"("p_member_id" "uuid", "p_details" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_member_details"("p_member_id" "uuid", "p_details" "jsonb") TO "service_role";
GRANT ALL ON FUNCTION "public"."update_member_details"("p_member_id" "uuid", "p_details" "jsonb") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."update_member_profile"("p_member_id" "uuid", "p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_emergency_contact_name" "text", "p_emergency_contact_phone" "text", "p_medical_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_member_profile"("p_member_id" "uuid", "p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_emergency_contact_name" "text", "p_emergency_contact_phone" "text", "p_medical_notes" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."update_member_profile"("p_member_id" "uuid", "p_full_name" "text", "p_date_of_birth" "date", "p_gender" "text", "p_emergency_contact_name" "text", "p_emergency_contact_phone" "text", "p_medical_notes" "text") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."update_updated_at_column"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_updated_at_column"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."verify_invoice_payment"("p_payment_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."verify_invoice_payment"("p_payment_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."verify_invoice_payment"("p_payment_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."verify_shop_order_payment"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."verify_shop_order_payment"("p_order_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."verify_shop_order_payment"("p_order_id" "uuid") TO "authenticated";



REVOKE ALL ON FUNCTION "public"."withdraw_package_request"("p_request_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."withdraw_package_request"("p_request_id" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."withdraw_package_request"("p_request_id" "uuid") TO "authenticated";
























GRANT ALL ON TABLE "public"."activity_logs" TO "anon";
GRANT ALL ON TABLE "public"."activity_logs" TO "authenticated";
GRANT ALL ON TABLE "public"."activity_logs" TO "service_role";



GRANT ALL ON TABLE "public"."admin_managed_accounts" TO "anon";
GRANT ALL ON TABLE "public"."admin_managed_accounts" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_managed_accounts" TO "service_role";



GRANT ALL ON SEQUENCE "public"."admin_managed_accounts_sequence_number_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."admin_managed_accounts_sequence_number_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."admin_managed_accounts_sequence_number_seq" TO "service_role";



GRANT ALL ON TABLE "public"."admin_path_tables" TO "anon";
GRANT ALL ON TABLE "public"."admin_path_tables" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_path_tables" TO "service_role";



GRANT ALL ON TABLE "public"."admin_quick_actions" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_quick_actions" TO "service_role";



GRANT ALL ON TABLE "public"."admin_users" TO "anon";
GRANT ALL ON TABLE "public"."admin_users" TO "authenticated";
GRANT ALL ON TABLE "public"."admin_users" TO "service_role";



GRANT ALL ON TABLE "public"."announcements" TO "anon";
GRANT ALL ON TABLE "public"."announcements" TO "authenticated";
GRANT ALL ON TABLE "public"."announcements" TO "service_role";



GRANT ALL ON TABLE "public"."app_failures" TO "service_role";
GRANT SELECT ON TABLE "public"."app_failures" TO "authenticated";



GRANT ALL ON TABLE "public"."ask_unanswered_questions" TO "authenticated";
GRANT ALL ON TABLE "public"."ask_unanswered_questions" TO "service_role";



GRANT ALL ON TABLE "public"."automation_settings" TO "anon";
GRANT ALL ON TABLE "public"."automation_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."automation_settings" TO "service_role";



GRANT ALL ON TABLE "public"."belt_promotions" TO "anon";
GRANT ALL ON TABLE "public"."belt_promotions" TO "authenticated";
GRANT ALL ON TABLE "public"."belt_promotions" TO "service_role";



GRANT ALL ON TABLE "public"."booking_events" TO "anon";
GRANT ALL ON TABLE "public"."booking_events" TO "authenticated";
GRANT ALL ON TABLE "public"."booking_events" TO "service_role";



GRANT ALL ON TABLE "public"."bookings" TO "anon";
GRANT ALL ON TABLE "public"."bookings" TO "authenticated";
GRANT ALL ON TABLE "public"."bookings" TO "service_role";



GRANT ALL ON TABLE "public"."bundle_items" TO "anon";
GRANT ALL ON TABLE "public"."bundle_items" TO "authenticated";
GRANT ALL ON TABLE "public"."bundle_items" TO "service_role";



GRANT ALL ON TABLE "public"."class_schedule" TO "anon";
GRANT ALL ON TABLE "public"."class_schedule" TO "authenticated";
GRANT ALL ON TABLE "public"."class_schedule" TO "service_role";



GRANT ALL ON TABLE "public"."classes" TO "anon";
GRANT ALL ON TABLE "public"."classes" TO "authenticated";
GRANT ALL ON TABLE "public"."classes" TO "service_role";



GRANT ALL ON TABLE "public"."coach_session_attendance" TO "anon";
GRANT ALL ON TABLE "public"."coach_session_attendance" TO "authenticated";
GRANT ALL ON TABLE "public"."coach_session_attendance" TO "service_role";



GRANT ALL ON TABLE "public"."coaches" TO "anon";
GRANT ALL ON TABLE "public"."coaches" TO "authenticated";
GRANT ALL ON TABLE "public"."coaches" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("id") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("name") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("name") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("slug") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("slug") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("title") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("title") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("profile_image") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("profile_image") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("belt_rank") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("belt_rank") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("bio") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("bio") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("full_bio") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("full_bio") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("credentials") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("credentials") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("achievements") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("achievements") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("teaching_philosophy") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("teaching_philosophy") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("is_active") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("is_active") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("order") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("order") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("created_at") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("updated_at") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("updated_at") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("experience_years") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("experience_years") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("full_name") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("full_name") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("photo_url") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("photo_url") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("specializations") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("specializations") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("certifications") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("certifications") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("social_handle") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("social_handle") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("social_url") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("social_url") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("lineage_chain") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("lineage_chain") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("metrics_years_teaching") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("metrics_years_teaching") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("metrics_promoted_students") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("metrics_promoted_students") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("metrics_competition_medals") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("metrics_competition_medals") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("photo_focus_x") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("photo_focus_x") ON TABLE "public"."coaches" TO "authenticated";



GRANT SELECT("photo_focus_y") ON TABLE "public"."coaches" TO "anon";
GRANT SELECT("photo_focus_y") ON TABLE "public"."coaches" TO "authenticated";



GRANT ALL ON TABLE "public"."coaches_public" TO "anon";
GRANT ALL ON TABLE "public"."coaches_public" TO "authenticated";
GRANT ALL ON TABLE "public"."coaches_public" TO "service_role";



GRANT ALL ON TABLE "public"."consent_records" TO "anon";
GRANT ALL ON TABLE "public"."consent_records" TO "authenticated";
GRANT ALL ON TABLE "public"."consent_records" TO "service_role";



GRANT ALL ON TABLE "public"."contact_submissions" TO "anon";
GRANT ALL ON TABLE "public"."contact_submissions" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_submissions" TO "service_role";



GRANT ALL ON TABLE "public"."dashboard_default_layout" TO "authenticated";
GRANT ALL ON TABLE "public"."dashboard_default_layout" TO "service_role";



GRANT ALL ON TABLE "public"."dashboard_layouts" TO "authenticated";
GRANT ALL ON TABLE "public"."dashboard_layouts" TO "service_role";



GRANT ALL ON TABLE "public"."email_templates" TO "anon";
GRANT ALL ON TABLE "public"."email_templates" TO "authenticated";
GRANT ALL ON TABLE "public"."email_templates" TO "service_role";



GRANT ALL ON TABLE "public"."faqs" TO "anon";
GRANT ALL ON TABLE "public"."faqs" TO "authenticated";
GRANT ALL ON TABLE "public"."faqs" TO "service_role";



GRANT ALL ON TABLE "public"."friendships" TO "anon";
GRANT ALL ON TABLE "public"."friendships" TO "authenticated";
GRANT ALL ON TABLE "public"."friendships" TO "service_role";



GRANT ALL ON TABLE "public"."gallery" TO "anon";
GRANT ALL ON TABLE "public"."gallery" TO "authenticated";
GRANT ALL ON TABLE "public"."gallery" TO "service_role";



GRANT ALL ON TABLE "public"."guardian_relationships" TO "anon";
GRANT ALL ON TABLE "public"."guardian_relationships" TO "authenticated";
GRANT ALL ON TABLE "public"."guardian_relationships" TO "service_role";



GRANT ALL ON TABLE "public"."households" TO "anon";
GRANT ALL ON TABLE "public"."households" TO "authenticated";
GRANT ALL ON TABLE "public"."households" TO "service_role";



GRANT ALL ON TABLE "public"."locations" TO "anon";
GRANT ALL ON TABLE "public"."locations" TO "authenticated";
GRANT ALL ON TABLE "public"."locations" TO "service_role";



GRANT ALL ON TABLE "public"."members" TO "anon";
GRANT ALL ON TABLE "public"."members" TO "authenticated";
GRANT ALL ON TABLE "public"."members" TO "service_role";



GRANT ALL ON TABLE "public"."membership_plans" TO "anon";
GRANT ALL ON TABLE "public"."membership_plans" TO "authenticated";
GRANT ALL ON TABLE "public"."membership_plans" TO "service_role";



GRANT ALL ON TABLE "public"."notification_dispatch_log" TO "anon";
GRANT ALL ON TABLE "public"."notification_dispatch_log" TO "authenticated";
GRANT ALL ON TABLE "public"."notification_dispatch_log" TO "service_role";



GRANT ALL ON TABLE "public"."notification_templates" TO "anon";
GRANT ALL ON TABLE "public"."notification_templates" TO "authenticated";
GRANT ALL ON TABLE "public"."notification_templates" TO "service_role";



GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";



GRANT ALL ON TABLE "public"."package_requests" TO "anon";
GRANT ALL ON TABLE "public"."package_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."package_requests" TO "service_role";



GRANT ALL ON TABLE "public"."page_content" TO "anon";
GRANT ALL ON TABLE "public"."page_content" TO "authenticated";
GRANT ALL ON TABLE "public"."page_content" TO "service_role";



GRANT ALL ON TABLE "public"."payment_history" TO "anon";
GRANT ALL ON TABLE "public"."payment_history" TO "authenticated";
GRANT ALL ON TABLE "public"."payment_history" TO "service_role";



GRANT ALL ON SEQUENCE "public"."payment_invoice_number_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."payment_invoice_number_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."payment_invoice_number_seq" TO "service_role";



GRANT ALL ON TABLE "public"."payment_invoices" TO "authenticated";
GRANT ALL ON TABLE "public"."payment_invoices" TO "service_role";



GRANT ALL ON TABLE "public"."payment_proof_edits" TO "anon";
GRANT ALL ON TABLE "public"."payment_proof_edits" TO "authenticated";
GRANT ALL ON TABLE "public"."payment_proof_edits" TO "service_role";



GRANT ALL ON TABLE "public"."product_variants" TO "anon";
GRANT ALL ON TABLE "public"."product_variants" TO "authenticated";
GRANT ALL ON TABLE "public"."product_variants" TO "service_role";



GRANT ALL ON TABLE "public"."products" TO "anon";
GRANT ALL ON TABLE "public"."products" TO "authenticated";
GRANT ALL ON TABLE "public"."products" TO "service_role";



GRANT ALL ON TABLE "public"."public_coaches" TO "anon";
GRANT ALL ON TABLE "public"."public_coaches" TO "authenticated";
GRANT ALL ON TABLE "public"."public_coaches" TO "service_role";



GRANT ALL ON TABLE "public"."users" TO "anon";
GRANT ALL ON TABLE "public"."users" TO "authenticated";
GRANT ALL ON TABLE "public"."users" TO "service_role";



GRANT ALL ON TABLE "public"."public_user_profiles" TO "anon";
GRANT ALL ON TABLE "public"."public_user_profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."public_user_profiles" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT ALL ON TABLE "public"."push_subscriptions" TO "service_role";



GRANT ALL ON TABLE "public"."rate_limit_log" TO "anon";
GRANT ALL ON TABLE "public"."rate_limit_log" TO "authenticated";
GRANT ALL ON TABLE "public"."rate_limit_log" TO "service_role";



GRANT ALL ON TABLE "public"."registrations" TO "anon";
GRANT ALL ON TABLE "public"."registrations" TO "authenticated";
GRANT ALL ON TABLE "public"."registrations" TO "service_role";



GRANT ALL ON TABLE "public"."report_email_recipients" TO "anon";
GRANT ALL ON TABLE "public"."report_email_recipients" TO "authenticated";
GRANT ALL ON TABLE "public"."report_email_recipients" TO "service_role";



GRANT ALL ON TABLE "public"."rls_security_policies" TO "anon";
GRANT ALL ON TABLE "public"."rls_security_policies" TO "authenticated";
GRANT ALL ON TABLE "public"."rls_security_policies" TO "service_role";



GRANT ALL ON TABLE "public"."schedule_overrides" TO "anon";
GRANT ALL ON TABLE "public"."schedule_overrides" TO "authenticated";
GRANT ALL ON TABLE "public"."schedule_overrides" TO "service_role";



GRANT ALL ON TABLE "public"."session_photos" TO "anon";
GRANT ALL ON TABLE "public"."session_photos" TO "authenticated";
GRANT ALL ON TABLE "public"."session_photos" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."shop_order_events" TO "authenticated";
GRANT ALL ON TABLE "public"."shop_order_events" TO "service_role";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."shop_order_lines" TO "authenticated";
GRANT ALL ON TABLE "public"."shop_order_lines" TO "service_role";



GRANT ALL ON SEQUENCE "public"."shop_order_number_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."shop_order_number_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."shop_order_number_seq" TO "service_role";



GRANT REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."shop_orders" TO "authenticated";
GRANT ALL ON TABLE "public"."shop_orders" TO "service_role";



GRANT SELECT("id") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("order_number") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("user_id") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("walk_in_name") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("source") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("checkout_method") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("status") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("paid_method") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("total_amount") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("payment_proof_path") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("proof_submitted_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("denied_reason") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("denied_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("verified_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("verified_by") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("paid_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("ready_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("picked_up_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("handed_over_by") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("cancelled_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("cancelled_by") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("cancel_note") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("expired_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("expires_on") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("created_by") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("legacy_merch_order_id") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("created_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT("updated_at") ON TABLE "public"."shop_orders" TO "authenticated";



GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."shop_settings" TO "anon";
GRANT SELECT,REFERENCES,TRIGGER,TRUNCATE,MAINTAIN,UPDATE ON TABLE "public"."shop_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."shop_settings" TO "service_role";



GRANT SELECT,INSERT,REFERENCES,DELETE,TRIGGER,TRUNCATE,MAINTAIN ON TABLE "public"."shop_stock_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."shop_stock_requests" TO "service_role";



GRANT ALL ON TABLE "public"."site_settings" TO "anon";
GRANT ALL ON TABLE "public"."site_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."site_settings" TO "service_role";



GRANT ALL ON TABLE "public"."size_guide_rows" TO "anon";
GRANT ALL ON TABLE "public"."size_guide_rows" TO "authenticated";
GRANT ALL ON TABLE "public"."size_guide_rows" TO "service_role";



GRANT ALL ON TABLE "public"."special_classes" TO "anon";
GRANT ALL ON TABLE "public"."special_classes" TO "authenticated";
GRANT ALL ON TABLE "public"."special_classes" TO "service_role";



GRANT ALL ON TABLE "public"."testimonials" TO "anon";
GRANT ALL ON TABLE "public"."testimonials" TO "authenticated";
GRANT ALL ON TABLE "public"."testimonials" TO "service_role";



GRANT ALL ON TABLE "public"."user_memberships" TO "anon";
GRANT ALL ON TABLE "public"."user_memberships" TO "authenticated";
GRANT ALL ON TABLE "public"."user_memberships" TO "service_role";



GRANT ALL ON TABLE "public"."user_roles" TO "anon";
GRANT ALL ON TABLE "public"."user_roles" TO "authenticated";
GRANT ALL ON TABLE "public"."user_roles" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";





































-- Objects outside the dumped schemas (auth, storage, cron): `supabase db dump` leaves these out
-- because Supabase owns those schemas.

-- A new sign-in account gets its public.users row.
CREATE TRIGGER "on_auth_user_created" AFTER INSERT ON "auth"."users" FOR EACH ROW EXECUTE FUNCTION "public"."handle_new_user"();

-- Storage buckets.
INSERT INTO "storage"."buckets" ("id", "name", "public", "file_size_limit", "allowed_mime_types") VALUES
  ('profile-photos',          'profile-photos',          true,   5242880, ARRAY['image/png','image/jpeg','image/jpg','image/webp','image/gif']),
  ('coach-photos',            'coach-photos',            true,   5242880, ARRAY['image/png','image/jpeg','image/jpg','image/webp','image/gif']),
  ('gallery-photos',          'gallery-photos',          true,   5242880, ARRAY['image/png','image/jpeg','image/jpg','image/webp','image/gif']),
  ('page-images',             'page-images',             true,   5242880, ARRAY['image/png','image/jpeg','image/jpg','image/webp','image/gif']),
  ('merch-images',            'merch-images',            true,   5242880, ARRAY['image/png','image/jpeg','image/jpg','image/webp','image/gif']),
  ('payment-proofs',          'payment-proofs',          false, 10485760, ARRAY['image/png','image/jpeg','image/jpg','image/webp','application/pdf']),
  ('coach-attendance-photos', 'coach-attendance-photos', false,  5242880, ARRAY['image/jpeg','image/png','image/webp']),
  ('merch-payment-proofs',    'merch-payment-proofs',    false, 10485760, ARRAY['image/jpeg','image/jpg','image/png','image/webp','application/pdf']),
  ('session-photos',          'session-photos',          false,  5242880, ARRAY['image/jpeg','image/jpg','image/png','image/webp'])
ON CONFLICT ("id") DO NOTHING;

-- Storage policies.
CREATE POLICY "Admin deletes attendance photos" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'coach-attendance-photos'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admin reads attendance photos" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'coach-attendance-photos'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can delete coach photos" ON storage.objects AS PERMISSIVE FOR DELETE TO authenticated USING (((bucket_id = 'coach-photos'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can manage all profile photos" ON storage.objects AS PERMISSIVE FOR ALL TO authenticated USING (((bucket_id = 'profile-photos'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can manage gallery photos" ON storage.objects AS PERMISSIVE FOR ALL TO authenticated USING (((bucket_id = 'gallery-photos'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can manage merch images" ON storage.objects AS PERMISSIVE FOR ALL TO authenticated USING (((bucket_id = 'merch-images'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can manage page images" ON storage.objects AS PERMISSIVE FOR ALL TO authenticated USING (((bucket_id = 'page-images'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can manage payment proofs" ON storage.objects AS PERMISSIVE FOR ALL TO authenticated USING (((bucket_id = 'payment-proofs'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can update coach photos" ON storage.objects AS PERMISSIVE FOR UPDATE TO authenticated USING (((bucket_id = 'coach-photos'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can upload coach photos" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'coach-photos'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can upload gallery photos" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'gallery-photos'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can upload payment proofs" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'payment-proofs'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins can view payment proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'payment-proofs'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Admins manage merch payment proofs" ON storage.objects AS PERMISSIVE FOR ALL TO authenticated USING (((bucket_id = 'merch-payment-proofs'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid)))) WITH CHECK (((bucket_id = 'merch-payment-proofs'::text) AND public.is_admin_account(( SELECT auth.uid() AS uid))));
CREATE POLICY "Coach or staff uploads session photos" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'session-photos'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) AND (public.is_active_coach(( SELECT auth.uid() AS uid)) OR public.can_write_admin_table(( SELECT auth.uid() AS uid), 'session_photos'::text))));
CREATE POLICY "Coach reads own attendance photo" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'coach-attendance-photos'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
CREATE POLICY "Coach uploads own attendance photo" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'coach-attendance-photos'::text) AND public.is_active_coach(( SELECT auth.uid() AS uid)) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
CREATE POLICY "Members upload own merch payment proofs" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'merch-payment-proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
CREATE POLICY "Members upload own payment proofs" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'payment-proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
CREATE POLICY "Members view own merch payment proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'merch-payment-proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
CREATE POLICY "Members view own payment proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'payment-proofs'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));
CREATE POLICY "Moderator reads attendance photos" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'coach-attendance-photos'::text) AND public.moderator_can_write(( SELECT auth.uid() AS uid), 'coach_session_attendance'::text)));
CREATE POLICY "Moderator uploads gallery photos" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'gallery-photos'::text) AND public.moderator_can_write(( SELECT auth.uid() AS uid), 'gallery'::text)));
CREATE POLICY "Moderator uploads special class images" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'page-images'::text) AND ((storage.foldername(name))[1] = 'special-classes'::text) AND public.moderator_can_write(( SELECT auth.uid() AS uid), 'special_classes'::text)));
CREATE POLICY "Moderator uploads testimonial screenshots" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'page-images'::text) AND ((storage.foldername(name))[1] = 'testimonials'::text) AND public.moderator_can_write(( SELECT auth.uid() AS uid), 'testimonials'::text)));
CREATE POLICY "Moderators view merch payment proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'merch-payment-proofs'::text) AND public.moderator_can_write(( SELECT auth.uid() AS uid), 'merch_orders'::text)));
CREATE POLICY "Moderators view payment proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'payment-proofs'::text) AND public.moderator_can_write(( SELECT auth.uid() AS uid), 'payment_history'::text)));
CREATE POLICY "Moderators view shop payment proofs" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'merch-payment-proofs'::text) AND public.moderator_can_write(( SELECT auth.uid() AS uid), 'shop_orders'::text)));
CREATE POLICY "Session photo copies into gallery" ON storage.objects AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'gallery-photos'::text) AND ((storage.foldername(name))[1] = 'sessions'::text) AND (public.is_active_coach(( SELECT auth.uid() AS uid)) OR public.can_write_admin_table(( SELECT auth.uid() AS uid), 'session_photos'::text))));
CREATE POLICY "Users can delete own profile photo" ON storage.objects AS PERMISSIVE FOR DELETE TO public USING (((bucket_id = 'profile-photos'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
CREATE POLICY "Users can update own profile photo" ON storage.objects AS PERMISSIVE FOR UPDATE TO public USING (((bucket_id = 'profile-photos'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
CREATE POLICY "Users can upload own profile photo" ON storage.objects AS PERMISSIVE FOR INSERT TO public WITH CHECK (((bucket_id = 'profile-photos'::text) AND ((auth.uid())::text = (storage.foldername(name))[1])));
CREATE POLICY "View session photo files" ON storage.objects AS PERMISSIVE FOR SELECT TO authenticated USING (((bucket_id = 'session-photos'::text) AND (((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text) OR public.is_admin_account(( SELECT auth.uid() AS uid)) OR public.moderator_can_write(( SELECT auth.uid() AS uid), 'session_photos'::text) OR (EXISTS ( SELECT 1
   FROM public.session_photos sp
  WHERE ((sp.storage_path = objects.name) AND public.can_view_session_photos(sp.schedule_id, sp.session_date, sp.uploaded_by)))))));

-- Scheduled jobs (pg_cron), times in UTC.
SELECT cron.schedule('expire-past-memberships',            '5 0 * * *',    'SELECT public.expire_past_memberships()');
SELECT cron.schedule('expire-shop-orders',                 '10 17 * * *',  'SELECT public.expire_shop_orders()');
SELECT cron.schedule('notify-expiring-memberships',        '15 0 * * *',   'SELECT public.fn_notify_expiring_memberships()');
SELECT cron.schedule('notify-unprocessed-check-ins',       '0 0 * * *',    'SELECT public.notify_unprocessed_check_ins()');
SELECT cron.schedule('purge-old-app-failures',             '55 0 * * *',   'SELECT public.purge_old_app_failures()');
SELECT cron.schedule('purge-old-ask-unanswered-questions', '50 0 * * *',   'SELECT public.purge_old_ask_unanswered_questions()');
SELECT cron.schedule('purge-old-notifications',            '45 0 * * *',   'SELECT public.purge_old_notifications()');
SELECT cron.schedule('send-class-reminders',               '*/10 * * * *', 'SELECT public.send_class_reminders()');
SELECT cron.schedule('send-monthly-recap',                 '0 0 1 * *',    'SELECT public.queue_monthly_recap_email()');
SELECT cron.schedule('send-streak-reminders',              '0 2 * * 6',    'SELECT public.send_streak_reminders()');
SELECT cron.schedule('send-training-reminders',            '0 10 * * 4',   'SELECT public.send_training_reminders()');
