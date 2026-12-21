-- Who can join a class: classes.min_age / max_age (each optional, empty = no limit) and
-- classes.gender_rule (all / female / male), set in Class Manager. ONE rule, booking_class_fit_problem,
-- checks the age on the class date and the gender: a row ('class_fit') of member_booking_rule_checks for
-- every member path, and what admin_booking_refusal asks for staff booking. Open Mat takes every age.
-- A missing date of birth refuses a class with an AGE LIMIT for a child member (no login) and for any
-- class with an upper age; an own account has to be 18 at every door that creates one, so it passes a
-- class that only has a lower age (16+) without a date of birth. A missing gender refuses a Girls- or
-- Boys-only class. Under 4 fits no class that has an age limit.

-- 1. The columns
ALTER TABLE public.classes
  ADD COLUMN IF NOT EXISTS min_age smallint,
  ADD COLUMN IF NOT EXISTS max_age smallint,
  ADD COLUMN IF NOT EXISTS gender_rule text NOT NULL DEFAULT 'all';

ALTER TABLE public.classes DROP CONSTRAINT IF EXISTS classes_gender_rule_check;
ALTER TABLE public.classes
  ADD CONSTRAINT classes_gender_rule_check CHECK (gender_rule IN ('all', 'female', 'male'));
ALTER TABLE public.classes DROP CONSTRAINT IF EXISTS classes_age_range_check;
ALTER TABLE public.classes
  ADD CONSTRAINT classes_age_range_check CHECK (
    (min_age IS NULL OR min_age BETWEEN 0 AND 120)
    AND (max_age IS NULL OR max_age BETWEEN 0 AND 120)
    AND (min_age IS NULL OR max_age IS NULL OR min_age <= max_age)
  );

COMMENT ON COLUMN public.classes.min_age IS
  'Youngest age that may book this class, on the class date. NULL = no lower limit. Read by booking_class_fit_problem().';
COMMENT ON COLUMN public.classes.max_age IS
  'Oldest age that may book this class, on the class date. NULL = no upper limit. Read by booking_class_fit_problem().';
COMMENT ON COLUMN public.classes.gender_rule IS
  'Who may book this class by gender: all, female (Girls only) or male (Boys only). Read by booking_class_fit_problem().';

-- 2. Starting values (adjusted later in Class Manager)
UPDATE public.classes SET min_age = 4,  max_age = 5                          WHERE slug = 'toddlers';
UPDATE public.classes SET min_age = 6,  max_age = 15                         WHERE slug = 'kids';
UPDATE public.classes SET min_age = 12, max_age = 15                         WHERE slug = 'teens';
UPDATE public.classes SET min_age = 6,  max_age = 15, gender_rule = 'female' WHERE slug = 'girls-class';
-- Open Mat (slug open-mat) stays open to every age and gender.
-- Any other class keeps what the old rule gave it: a kids class under 16, an adult class 16 and over.
UPDATE public.classes SET max_age = 15
 WHERE lower(btrim(category)) = 'kids' AND min_age IS NULL AND max_age IS NULL AND gender_rule = 'all';
UPDATE public.classes SET min_age = 16
 WHERE lower(btrim(category)) = 'adults' AND min_age IS NULL AND max_age IS NULL AND gender_rule = 'all';

-- 3. The words: "girls aged 6–15", "ages 4–5", "ages 16 and over", "boys"
CREATE OR REPLACE FUNCTION public.class_audience_phrase(p_min integer, p_max integer, p_gender text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE
           WHEN w.who IS NOT NULL AND w.span IS NOT NULL THEN w.who || ' aged ' || w.span
           WHEN w.who IS NOT NULL THEN w.who
           WHEN w.span IS NOT NULL THEN CASE WHEN p_min IS NOT NULL AND p_min = p_max THEN 'age ' ELSE 'ages ' END || w.span
         END
    FROM (
      SELECT CASE p_gender WHEN 'female' THEN 'girls' WHEN 'male' THEN 'boys' END AS who,
             CASE
               WHEN p_min IS NOT NULL AND p_max IS NOT NULL AND p_min = p_max THEN p_min::text
               WHEN p_min IS NOT NULL AND p_max IS NOT NULL THEN p_min::text || E'–' || p_max::text
               WHEN p_min IS NOT NULL THEN p_min::text || ' and over'
               WHEN p_max IS NOT NULL THEN 'up to ' || p_max::text
             END AS span
    ) w;
$function$;

COMMENT ON FUNCTION public.class_audience_phrase(integer, integer, text) IS
  'Who a class is for, in words: "girls aged 6–15", "ages 4–5", "ages 16 and over". The app''s classJoinPhrase() (src/lib/classEligibility.ts) writes the same text.';

REVOKE ALL ON FUNCTION public.class_audience_phrase(integer, integer, text) FROM PUBLIC, anon, authenticated;

-- 4. The one rule: may this person book this class on this date?
-- NULL = yes, else the sentence to show. p_user_id: an account; p_member_id: a child member (or an
-- account's own member). Age and gender are read from users first, then members. The message names the child ("Rafi is 7."); an account is "You are 7.".
CREATE OR REPLACE FUNCTION public.booking_class_fit_problem(p_user_id uuid, p_member_id uuid, p_class_id uuid, p_date date)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_name        text;
  v_min         integer;
  v_max         integer;
  v_gender      text;
  v_user        uuid := p_user_id;
  v_account     uuid;
  v_member_dob  date;
  v_member_sex  text;
  v_member_name text;
  v_child       boolean := false;
  v_dob         date;
  v_sex         text;
  v_age         integer;
  v_phrase      text;
  v_who         text;
BEGIN
  IF p_class_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT c.name, c.min_age, c.max_age, c.gender_rule
    INTO v_name, v_min, v_max, v_gender
    FROM public.classes c
   WHERE c.id = p_class_id;
  IF NOT FOUND OR (v_min IS NULL AND v_max IS NULL AND v_gender = 'all') THEN
    RETURN NULL;
  END IF;

  IF p_member_id IS NOT NULL THEN
    SELECT m.account_id, m.date_of_birth, m.gender, m.full_name
      INTO v_account, v_member_dob, v_member_sex, v_member_name
      FROM public.members m WHERE m.id = p_member_id;
    v_child := v_account IS NULL;
    -- A child has no login: their own birth date and gender decide, even if a guardian's id came along.
    v_user  := CASE WHEN v_child THEN NULL ELSE COALESCE(v_user, v_account) END;
  ELSIF v_user IS NOT NULL THEN
    SELECT m.date_of_birth, m.gender
      INTO v_member_dob, v_member_sex
      FROM public.members m WHERE m.account_id = v_user LIMIT 1;
  END IF;

  IF v_user IS NOT NULL THEN
    SELECT u.date_of_birth, u.gender INTO v_dob, v_sex FROM public.users u WHERE u.id = v_user;
  END IF;
  v_dob := COALESCE(v_dob, v_member_dob);
  v_sex := COALESCE(v_sex, v_member_sex);

  v_age    := CASE WHEN v_dob IS NULL THEN NULL ELSE date_part('year', age(p_date, v_dob))::integer END;
  v_phrase := public.class_audience_phrase(v_min, v_max, v_gender);
  v_who    := CASE WHEN v_child THEN NULLIF(split_part(btrim(COALESCE(v_member_name, '')), ' ', 1), '') END;

  -- Age: on the class date. Under 4 fits no class that has a limit of any kind, a gender-only
  -- class included; a missing birth date only matters for a class with an age limit.
  IF v_min IS NOT NULL OR v_max IS NOT NULL OR v_age IS NOT NULL THEN
    IF v_age IS NULL THEN
      IF v_max IS NOT NULL OR v_child THEN
        RETURN format('%s is for %s. Add %s first.', v_name, v_phrase,
                      CASE WHEN v_who IS NULL THEN CASE WHEN v_child THEN 'their date of birth' ELSE 'your date of birth' END
                           ELSE v_who || '''s date of birth' END);
      END IF;
    ELSIF v_age < GREATEST(COALESCE(v_min, 0), 4) OR (v_max IS NOT NULL AND v_age > v_max) THEN
      RETURN format('%s is for %s. %s %s.', v_name, v_phrase,
                    CASE WHEN v_child THEN COALESCE(v_who, 'They') || CASE WHEN v_who IS NULL THEN ' are' ELSE ' is' END ELSE 'You are' END,
                    v_age);
    END IF;
  END IF;

  -- Gender: nobody with none recorded is let into a Girls- or Boys-only class.
  IF v_gender <> 'all' THEN
    IF v_sex IS NULL THEN
      RETURN format('%s is for %s. Add %s first.', v_name, v_phrase,
                    CASE WHEN v_who IS NULL THEN CASE WHEN v_child THEN 'their gender' ELSE 'your gender' END
                         ELSE v_who || '''s gender' END);
    ELSIF v_sex <> v_gender THEN
      RETURN format('%s is for %s.', v_name, v_phrase);
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

COMMENT ON FUNCTION public.booking_class_fit_problem(uuid, uuid, uuid, date) IS
  'The one "who can join" rule: the person''s age on the class date and their gender against the class''s min_age / max_age / gender_rule. NULL = fits, else the message built from the class settings. A row of member_booking_rule_checks and the check behind admin_booking_refusal. Its text is mirrored by classFitProblem in src/lib/classEligibility.ts.';

REVOKE ALL ON FUNCTION public.booking_class_fit_problem(uuid, uuid, uuid, date) FROM PUBLIC, anon, authenticated;

-- 5. The member rules get the row, and Open Mat stops turning a Kids package away
-- Same body as 20261029100000, plus rule 13 class_fit, and plan_audience passes the Open Mat category.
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

  -- Who can join: the class's age and gender settings, for everyone who books it - a
  -- member, a guardian for a child, a coach booking themself. An open session (no class) has none.
  v_fit := CASE WHEN v_class_id IS NULL THEN NULL
                ELSE public.booking_class_fit_problem(p_user_id, p_member_id, v_class_id, p_booking_date) END;
  rule := 'class_fit'; rule_order := 13;
  message := COALESCE(v_fit, 'This class is not open to them.');
  status := CASE WHEN v_slot_found IS NULL THEN 'skip' WHEN v_fit IS NOT NULL THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;
END;
$$;

-- 6. Staff booking asks the same rule
-- Codes: guardian_not_verified · no_package · not_in_package (the package does not list the class, or the
-- birth date is unknown and the package audience does not match) · class_not_for_them (the class settings).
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
  v_misfit      boolean := false;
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
  IF v_covers = 0 THEN
    RETURN 'not_in_package';
  END IF;
  IF v_misfit THEN
    RETURN 'class_not_for_them';
  END IF;
  RETURN NULL;
END;
$$;

-- 7. The child's Why check: the age row is now part of member_booking_rule_checks (class_fit)
CREATE OR REPLACE FUNCTION "public"."admin_why_cant_book_child"("p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") RETURNS TABLE("rule" "text", "rule_order" integer, "status" "text", "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table((SELECT auth.uid()), 'members') THEN
    RAISE EXCEPTION 'Only staff who may open Members can run a Why check.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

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
END;
$$;

-- 8. Book Members counts the new refusal
-- Same body as 20261029100000, plus total_class_fit for class_not_for_them.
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
  v_total_class_fit      int := 0;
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
                              'total_class_fit', 0, 'total_no_package', 0, 'total_guardian', 0,
                              'total_duplicate', 0, 'total_full', 0, 'dates', '[]'::jsonb);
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
        ELSIF v_refusal = 'class_not_for_them' THEN
          v_total_class_fit := v_total_class_fit + 1;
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
    'total_class_fit',      v_total_class_fit,
    'total_no_package',     v_total_no_package,
    'total_guardian',       v_total_guardian,
    'total_duplicate',      v_total_duplicate,
    'total_full',           v_total_full,
    'dates',                v_dates_arr
  );
END;
$$;

-- 9. Drop the old 16-year rule
DROP FUNCTION IF EXISTS public.booking_age_misfits_class(date, uuid, date);
