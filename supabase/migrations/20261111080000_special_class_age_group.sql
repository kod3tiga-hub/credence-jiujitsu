-- Who a special class is for, by age: any = no limit of its own (the class's rule still holds on a
-- takeover or a class session); adults = 16 and over; kids = 4–15. Existing rows become 'any'. A new
-- session of its own with no class is 'adults' unless the admin picks otherwise; a takeover made by a
-- guest drop stays 'any'. The check is booking_special_fit_problem, folded into the class_fit row of
-- member_booking_rule_checks and into admin_booking_refusal (class_not_for_them).

-- 1. The column
ALTER TABLE public.special_classes
  ADD COLUMN IF NOT EXISTS age_group text NOT NULL DEFAULT 'any'
  CONSTRAINT special_classes_age_group_check CHECK (age_group IN ('any', 'adults', 'kids'));

COMMENT ON COLUMN public.special_classes.age_group IS
  'Who may book this special class by age: any (no limit of its own), adults (16+), kids (4–15). Checked by booking_special_fit_problem().';

-- 2. One age-and-gender check, shared by a class and a special class
CREATE OR REPLACE FUNCTION public.booking_age_fit_problem(p_user_id uuid, p_member_id uuid, p_name text, p_min integer, p_max integer, p_gender text, p_date date)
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
  v_name := p_name; v_min := p_min; v_max := p_max; v_gender := COALESCE(p_gender, 'all');
  IF v_min IS NULL AND v_max IS NULL AND v_gender = 'all' THEN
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

COMMENT ON FUNCTION public.booking_age_fit_problem(uuid, uuid, text, integer, integer, text, date) IS
  'The age and gender check behind booking_class_fit_problem() (a class) and booking_special_fit_problem() (a special class''s age group). NULL = fits, else the sentence to show, named after p_name.';
REVOKE ALL ON FUNCTION public.booking_age_fit_problem(uuid, uuid, text, integer, integer, text, date) FROM PUBLIC, anon, authenticated;

-- 3. The class rule keeps its words and now calls the shared check
CREATE OR REPLACE FUNCTION public.booking_class_fit_problem(p_user_id uuid, p_member_id uuid, p_class_id uuid, p_date date)
 RETURNS text
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT public.booking_age_fit_problem(p_user_id, p_member_id, c.name, c.min_age, c.max_age, c.gender_rule, p_date)
    FROM public.classes c
   WHERE c.id = p_class_id;
$function$;
REVOKE ALL ON FUNCTION public.booking_class_fit_problem(uuid, uuid, uuid, date) FROM PUBLIC, anon, authenticated;

-- 4. The special class rule: its age group on that date
-- adults = 16 and over (ADULT_MIN_AGE, src/lib/agePolicy.ts); kids = 4–15 (TODDLER_MIN_AGE to under 16).
CREATE OR REPLACE FUNCTION public.booking_special_fit_problem(p_user_id uuid, p_member_id uuid, p_schedule_id uuid, p_date date)
 RETURNS text
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT public.booking_age_fit_problem(
           p_user_id, p_member_id, sc.title,
           CASE sc.age_group WHEN 'adults' THEN 16 WHEN 'kids' THEN 4 END,
           CASE sc.age_group WHEN 'kids' THEN 15 END,
           'all', p_date)
    FROM public.special_classes sc
   WHERE sc.schedule_id = p_schedule_id
     AND sc.session_date = p_date
     AND sc.age_group <> 'any';
$function$;
COMMENT ON FUNCTION public.booking_special_fit_problem(uuid, uuid, uuid, date) IS
  'May this person book the special class on this session and date, by its age_group? NULL = yes (no special class, or any age), else the sentence. Mirrored by specialFitCheck() in src/lib/classEligibility.ts.';
REVOKE ALL ON FUNCTION public.booking_special_fit_problem(uuid, uuid, uuid, date) FROM PUBLIC, anon, authenticated;

-- 5. The member rules: class_fit also carries the special class's age group
-- Same body as 20261102180000_visit_pass_foundation, plus one line after the class fit.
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
  -- A special class's own age group: on top of the class, or alone on an open session.
  v_fit := COALESCE(v_fit, public.booking_special_fit_problem(p_user_id, p_member_id, p_schedule_id, p_booking_date));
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

-- 6. Staff booking: the same refusal, as class_not_for_them
-- Same body as 20261102180000_visit_pass_foundation, plus the special check before the open-session exit.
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

  -- A special class's own age group, open session or not.
  IF public.booking_special_fit_problem(v_user, v_member, p_schedule_id, v_date) IS NOT NULL THEN
    RETURN 'class_not_for_them';
  END IF;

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

-- 7. save_special_class stores the age group (details.age_group)
-- Same body as 20261029210000_activity_log_schedule, plus age_group.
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
  v_age_group   text := lower(nullif(btrim(coalesce(p_details->>'age_group', '')), ''));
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

  IF v_age_group IS NOT NULL AND v_age_group NOT IN ('any', 'adults', 'kids') THEN
    RAISE EXCEPTION 'Pick who the special class is for: any age, adults or kids.' USING ERRCODE = 'check_violation';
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
       highlights, price_label, price_note, poster_url, age_group)
    VALUES
      (v_schedule_id, p_session_date,
       coalesce(v_label, 'Special Class'), v_title,
       nullif(btrim(coalesce(p_details->>'coach_display', '')), ''),
       nullif(btrim(coalesce(p_details->>'description', '')), ''),
       v_highlights,
       nullif(btrim(coalesce(p_details->>'price_label', '')), ''),
       nullif(btrim(coalesce(p_details->>'price_note', '')), ''),
       nullif(btrim(coalesce(p_details->>'poster_url', '')), ''),
       -- Not sent: a session of its own with no class is for adults; anything else adds no limit.
       coalesce(v_age_group, CASE WHEN p_schedule_id IS NULL AND v_class_id IS NULL THEN 'adults' ELSE 'any' END))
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
           poster_url    = nullif(btrim(coalesce(p_details->>'poster_url', '')), ''),
           age_group     = coalesce(v_age_group, age_group)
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
