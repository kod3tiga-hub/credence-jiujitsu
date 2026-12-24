-- kids belts follow the IBJJF kids system, and a belt must fit the person.
--
-- * 13 kids belts with the official names: White, Grey/White, Grey, Grey/Black, Yellow/White, Yellow,
--  Yellow/Black, Orange/White, Orange, Orange/Black, Green/White, Green, Green/Black. A bar belt is
--  stored as `<colour>_<bar>` (`grey_white`). The solid colours that already existed are the solid
--  IBJJF belts (Grey stays Grey): NO row is changed.
-- * belt_color_key reads `grey_white` as Grey/White, never as the White it contains. New helpers:
--  belt_base_color (grey_white → grey), belt_name ('Grey/White'), belt_fit_refusal (does a belt fit
--  a person on a date).
-- * IBJJF minimum ages: Grey family 4, Yellow 7, Orange 10, Green 13. Adult belts (Blue, Purple, Brown,
--  Black) from 16; a kids belt (not White) is for under 16. White fits anyone.
-- * One trigger on users and members runs belt_fit_refusal whenever belt_rank is inserted or changes, so
--  every path is covered - the admin belt functions, fn_apply_declared_belt, apply_member_details
--  (complete_child_registration, update_member_details), admin_add_child, add_child_as_guardian, the
--  importers - and raises a sentence an admin can read. It runs only when the belt changes, so no
--  existing row is touched or made un-editable.
-- * Date of birth is required for every child (admin_add_child, add_child_as_guardian); gender too
--  while under 18. An adult's gender stays optional.
-- * Competitions and news drafts read a bar belt as its plain colour (belt_base_color).
-- * A kids belt to an adult White belt (turning 16) is a promotion (fn_notify_belt_promotion).

-- Belt helpers
CREATE OR REPLACE FUNCTION public.belt_color_key(p_belt text) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  -- rank order
  v_order text[] := ARRAY['white', 'grey_white', 'grey', 'grey_black', 'yellow_white', 'yellow', 'yellow_black',
                          'orange_white', 'orange', 'orange_black', 'green_white', 'green', 'green_black',
                          'blue', 'purple', 'brown', 'black'];
  -- partial matching: bar belts first, White last, so "grey_white" is never read as "white"
  v_match text[] := ARRAY['grey_white', 'grey_black', 'yellow_white', 'yellow_black', 'orange_white', 'orange_black',
                          'green_white', 'green_black', 'grey', 'yellow', 'orange', 'green',
                          'blue', 'purple', 'brown', 'black', 'white'];
  r text := lower(btrim(coalesce(p_belt, '')));
  -- "Grey/White", "grey-white", "grey white belt" → "grey_white"
  b text := regexp_replace(regexp_replace(r, '[\s/-]+', '_', 'g'), '_belt$', '');
  k text;
BEGIN
  IF r IN ('', 'no_belt', 'none') THEN
    RETURN NULL;
  END IF;
  IF b = ANY (v_order) THEN
    RETURN b;
  END IF;
  FOREACH k IN ARRAY v_match LOOP
    IF left(b, length(k) + 1) = k || '_' THEN RETURN k; END IF;
  END LOOP;
  FOREACH k IN ARRAY v_match LOOP
    IF position(k IN b) > 0 THEN RETURN k; END IF;
  END LOOP;
  RETURN 'white';
END;
$$;

-- The plain colour of a belt: grey_white, grey and grey_black are all 'grey'.
CREATE OR REPLACE FUNCTION public.belt_base_color(p_belt text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT regexp_replace(public.belt_color_key(p_belt), '_(white|black)$', '');
$$;

-- The official name: 'Grey/White', 'Blue'.
CREATE OR REPLACE FUNCTION public.belt_name(p_belt text) RETURNS text
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT initcap(replace(public.belt_color_key(p_belt), '_', '/'));
$$;

CREATE OR REPLACE FUNCTION public.belt_display_label(p_belt text, p_stripes integer) RETURNS text
    LANGUAGE plpgsql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  k text := public.belt_color_key(p_belt);
  s integer := coalesce(p_stripes, 0);
BEGIN
  IF k IS NULL THEN
    RETURN 'No Belt Yet';
  END IF;
  RETURN public.belt_name(k) || ' Belt'
    || CASE WHEN s > 0 THEN ' · ' || s || CASE WHEN s = 1 THEN ' Stripe' ELSE ' Stripes' END ELSE '' END;
END;
$$;

-- Rank order, for fn_notify_belt_promotion (White 1, the 12 other kids belts 2–13, adult belts 14–17).
CREATE OR REPLACE FUNCTION public.belt_rank_position(p_belt text) RETURNS integer
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
  SELECT coalesce(array_position(
    ARRAY['white', 'grey_white', 'grey', 'grey_black', 'yellow_white', 'yellow', 'yellow_black',
          'orange_white', 'orange', 'orange_black', 'green_white', 'green', 'green_black',
          'blue', 'purple', 'brown', 'black'],
    public.belt_color_key(p_belt)), 0);
$$;

-- The one rule: does this belt fit this person on this date? NULL = it fits, else the sentence.
-- Mirrors beltFitRefusal in src/lib/beltUtils.ts.
--  * White fits anyone.
--  * An adult belt (Blue, Purple, Brown, Black) needs age 16.
--  * A kids belt needs the IBJJF minimum age (Grey 4, Yellow 7, Orange 10, Green 13) and is for under 16;
--    a 16-year-old keeps the one they hold (the trigger only looks at a belt that changes) and the
--    next promotion goes to an adult belt.
--  * With no date of birth: a child (p_is_child) can hold White only; an adult is not checked.
CREATE OR REPLACE FUNCTION public.belt_fit_refusal(
  p_belt     text,
  p_dob      date,
  p_name     text    DEFAULT NULL,
  p_is_child boolean DEFAULT false,
  p_on       date    DEFAULT NULL
) RETURNS text
    LANGUAGE plpgsql STABLE
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  k     text := public.belt_color_key(p_belt);
  v_who text := coalesce(nullif(btrim(p_name), ''), 'This person');
  v_age integer;
  v_min integer;
BEGIN
  IF k IS NULL OR k = 'white' THEN
    RETURN NULL;
  END IF;
  IF p_dob IS NULL THEN
    IF p_is_child THEN
      RETURN 'Add the date of birth of ' || v_who || ' first: a belt is checked against age.';
    END IF;
    RETURN NULL;
  END IF;

  v_age := extract(year FROM age(coalesce(p_on, public.jakarta_today()), p_dob))::integer;
  v_min := CASE WHEN k IN ('blue', 'purple', 'brown', 'black') THEN 16
                WHEN k LIKE 'grey%' THEN 4
                WHEN k LIKE 'yellow%' THEN 7
                WHEN k LIKE 'orange%' THEN 10
                ELSE 13 END;

  IF k NOT IN ('blue', 'purple', 'brown', 'black') AND v_age >= 16 THEN
    RETURN v_who || ' is ' || v_age || '. Kids belts are for under 16: choose an adult belt.';
  END IF;
  IF k IN ('blue', 'purple', 'brown', 'black') AND v_age < 16 THEN
    RETURN v_who || ' is ' || v_age || '. Blue, Purple, Brown and Black belts start at age 16.';
  END IF;
  IF v_age < v_min THEN
    RETURN v_who || ' is ' || v_age || '. ' || initcap(public.belt_base_color(k)) || ' belts start at age ' || v_min || '.';
  END IF;
  RETURN NULL;
END;
$$;

ALTER FUNCTION public.belt_fit_refusal(text, date, text, boolean, date) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.belt_fit_refusal(text, date, text, boolean, date) FROM PUBLIC, anon;
GRANT ALL ON FUNCTION public.belt_fit_refusal(text, date, text, boolean, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.belt_base_color(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.belt_base_color(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.belt_name(text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.belt_name(text) TO authenticated, service_role;

-- Every belt write calls it: a BEFORE trigger on users and members, when belt_rank is inserted or
-- changes. It sorts after trg_users_declared_belt / trg_members_declared_belt, so it sees the belt
-- fn_apply_declared_belt copied from the declared belt.
CREATE OR REPLACE FUNCTION public.fn_check_belt_fits_person() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_refusal text;
  v_child   boolean := false;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.belt_rank IS NOT DISTINCT FROM OLD.belt_rank THEN
    RETURN NEW;
  END IF;
  IF NEW.belt_rank IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'members' THEN
    v_child := NEW.member_type = 'child';
  END IF;

  -- members.belt_rank has no CHECK (a CHECK would also re-test every old row on every update).
  IF TG_TABLE_NAME = 'members'
     AND lower(btrim(NEW.belt_rank)) NOT IN ('white', 'grey_white', 'grey', 'grey_black', 'yellow_white', 'yellow',
                                             'yellow_black', 'orange_white', 'orange', 'orange_black', 'green_white',
                                             'green', 'green_black', 'blue', 'purple', 'brown', 'black', 'coral', 'red') THEN
    RAISE EXCEPTION 'That is not a belt we use.' USING ERRCODE = 'check_violation';
  END IF;

  v_refusal := public.belt_fit_refusal(NEW.belt_rank, NEW.date_of_birth, NEW.full_name, v_child);
  IF v_refusal IS NOT NULL THEN
    RAISE EXCEPTION '%', v_refusal USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION public.fn_check_belt_fits_person() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.fn_check_belt_fits_person() FROM PUBLIC, anon;
GRANT ALL ON FUNCTION public.fn_check_belt_fits_person() TO authenticated, service_role;

-- No column list on purpose: "UPDATE OF belt_rank" looks only at the statement's own SET list, and the
-- belt often changes inside fn_apply_declared_belt when only declared_belt is updated.
CREATE OR REPLACE TRIGGER trg_users_declared_belt_fits
  BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.fn_check_belt_fits_person();

CREATE OR REPLACE TRIGGER trg_members_declared_belt_fits
  BEFORE INSERT OR UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.fn_check_belt_fits_person();

-- The two CHECKs that list the belts: the 13 kids belts and the adult belts (+ coral, red for coaches).
-- Every existing value is still in the new list, so adding them re-tests nothing that can fail.
ALTER TABLE public.users DROP CONSTRAINT users_belt_rank_check;
ALTER TABLE public.users ADD CONSTRAINT users_belt_rank_check CHECK (belt_rank = ANY (ARRAY[
  'white', 'grey_white', 'grey', 'grey_black', 'yellow_white', 'yellow', 'yellow_black',
  'orange_white', 'orange', 'orange_black', 'green_white', 'green', 'green_black',
  'blue', 'purple', 'brown', 'black', 'coral', 'red']));

ALTER TABLE public.coaches DROP CONSTRAINT coaches_belt_rank_check;
ALTER TABLE public.coaches ADD CONSTRAINT coaches_belt_rank_check CHECK (belt_rank = ANY (ARRAY[
  'white', 'grey_white', 'grey', 'grey_black', 'yellow_white', 'yellow', 'yellow_black',
  'orange_white', 'orange', 'orange_black', 'green_white', 'green', 'green_black',
  'blue', 'purple', 'brown', 'black', 'coral', 'red']));

-- Callers of the belt helpers, redefined (CREATE OR REPLACE keeps owner and grants)

-- A division belt is a plain colour: a bar belt counts as its colour.
CREATE OR REPLACE FUNCTION public.fn_competition_division_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.format := CASE WHEN lower(replace(btrim(coalesce(NEW.format, '')), '-', '')) IN ('nogi', 'no gi') THEN 'nogi'
                     WHEN lower(btrim(coalesce(NEW.format, ''))) = 'gi' THEN 'gi'
                     ELSE NEW.format END;
  IF NEW.format IS NULL OR NEW.format NOT IN ('gi', 'nogi') THEN
    RAISE EXCEPTION 'Pick Gi or No-Gi.';
  END IF;
  NEW.belt := CASE WHEN lower(btrim(coalesce(NEW.belt, ''))) IN ('', 'any', 'all', 'all belts') THEN 'any'
                   ELSE coalesce(public.belt_base_color(NEW.belt), 'any') END;
  NEW.age_group := btrim(coalesce(NEW.age_group, ''));
  NEW.weight_class := btrim(coalesce(NEW.weight_class, ''));
  IF NEW.age_group = '' THEN
    RAISE EXCEPTION 'Enter the age group (for example Adult or Master 1).';
  END IF;
  IF NEW.weight_class = '' THEN
    RAISE EXCEPTION 'Enter the weight class (for example -76 kg or Absolute).';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.competition_divisions d
     WHERE d.competition_id = NEW.competition_id AND d.id <> NEW.id AND d.approval <> 'merged'
       AND d.format = NEW.format AND d.belt = NEW.belt
       AND lower(d.age_group) = lower(NEW.age_group) AND lower(d.weight_class) = lower(NEW.weight_class))
     AND NEW.approval <> 'merged' THEN
    RAISE EXCEPTION 'This division is already on the list.';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
  ELSE
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.member_claim_competition_entries(p_competition_id uuid, p_member_id uuid,
                                                                  p_division_ids uuid[] DEFAULT '{}',
                                                                  p_new_division jsonb DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_comp   public.competitions%ROWTYPE;
  v_ids    uuid[] := coalesce(p_division_ids, '{}');
  v_new    uuid;
  v_id     uuid;
  v_n      integer := 0;
  v_one    integer;
  v_name   text;
BEGIN
  IF NOT public.can_join_competitions(v_actor) THEN
    RAISE EXCEPTION 'Only members and coaches can say they compete.';
  END IF;
  IF p_member_id IS NULL OR NOT public.can_manage_member(p_member_id) THEN
    RAISE EXCEPTION 'You can only enter yourself, or a child whose guardian link is verified.';
  END IF;
  SELECT * INTO v_comp FROM public.competitions WHERE id = p_competition_id;
  IF NOT FOUND OR v_comp.approval = 'merged'
     OR (v_comp.approval = 'pending' AND v_comp.created_by IS DISTINCT FROM v_actor) THEN
    RAISE EXCEPTION 'That competition was not found.';
  END IF;

  IF p_new_division IS NOT NULL AND jsonb_typeof(p_new_division) = 'object' THEN
    -- The same division typed again is the one already on the list.
    SELECT d.id INTO v_new
      FROM public.competition_divisions d
     WHERE d.competition_id = p_competition_id AND d.approval <> 'merged'
       AND d.format = CASE WHEN lower(replace(btrim(coalesce(p_new_division ->> 'format', '')), '-', '')) IN ('nogi', 'no gi') THEN 'nogi' ELSE lower(btrim(coalesce(p_new_division ->> 'format', ''))) END
       AND d.belt = CASE WHEN lower(btrim(coalesce(p_new_division ->> 'belt', ''))) IN ('', 'any', 'all', 'all belts') THEN 'any'
                         ELSE coalesce(public.belt_base_color(p_new_division ->> 'belt'), 'any') END
       AND lower(d.age_group) = lower(btrim(coalesce(p_new_division ->> 'age_group', '')))
       AND lower(d.weight_class) = lower(btrim(coalesce(p_new_division ->> 'weight_class', '')));
    IF v_new IS NULL THEN
      INSERT INTO public.competition_divisions (competition_id, format, belt, age_group, weight_class, origin, approval, created_by)
      VALUES (p_competition_id, p_new_division ->> 'format', p_new_division ->> 'belt', p_new_division ->> 'age_group',
              p_new_division ->> 'weight_class', 'member', 'pending', v_actor)
      RETURNING id INTO v_new;
    END IF;
    v_ids := v_ids || v_new;
  END IF;

  IF cardinality(v_ids) = 0 THEN
    RAISE EXCEPTION 'Pick at least one division.';
  END IF;

  FOREACH v_id IN ARRAY v_ids LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.competition_divisions d
       WHERE d.id = v_id AND d.competition_id = p_competition_id
         AND (d.approval = 'approved' OR (d.approval = 'pending' AND d.created_by = v_actor))) THEN
      RAISE EXCEPTION 'That division was not found.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.competition_entries e
                WHERE e.division_id = v_id AND e.member_id = p_member_id AND e.status = 'declined') THEN
      RAISE EXCEPTION 'The academy declined this entry. Contact the academy if it is a mistake.';
    END IF;
    INSERT INTO public.competition_entries (competition_id, division_id, member_id, status, added_by)
    VALUES (p_competition_id, v_id, p_member_id, 'waiting', v_actor)
    ON CONFLICT (division_id, member_id) DO NOTHING;
    GET DIAGNOSTICS v_one = ROW_COUNT;
    v_n := v_n + v_one;
  END LOOP;

  IF v_n > 0 OR v_new IS NOT NULL THEN
    SELECT CASE WHEN m.account_id = v_actor THEN 'says they compete in'
                ELSE 'says ' || split_part(btrim(m.full_name), ' ', 1) || ' competes in' END
      INTO v_name FROM public.members m WHERE m.id = p_member_id;
    PERFORM public.news_notify_staff_claim(v_name, p_competition_id);
  END IF;
  RETURN v_n;
END;
$$;

-- News drafts name the plain colour of a bar belt; "promoted" still compares the full belt.
CREATE OR REPLACE FUNCTION public.news_belt_label(p_belt text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN public.belt_color_key(p_belt) IS NULL THEN 'No belt' ELSE initcap(public.belt_base_color(p_belt)) || ' belt' END;
$$;

CREATE OR REPLACE FUNCTION public.news_draft_promotions(p_date date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_order   CONSTANT text[] := ARRAY['white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black'];
  v_people  integer;
  v_lines   text;
  v_members uuid[];
  v_label   text := to_char(p_date, 'FMDD FMMonth YYYY');
BEGIN
  IF p_date IS NULL OR p_date > public.jakarta_today() THEN
    RAISE EXCEPTION 'Pick a day that has already happened.';
  END IF;

  WITH promoted AS (
    SELECT p.mid, public.belt_base_color(p.to_belt) AS to_belt, p.to_stripes,
           public.belt_color_key(p.to_belt) IS DISTINCT FROM public.belt_color_key(p.from_belt) AS belt_changed
      FROM (SELECT public.news_promotion_member(bp.member_id, bp.user_id) AS mid, bp.to_belt, bp.from_belt, bp.to_stripes
              FROM public.belt_promotions bp
             WHERE bp.promotion_date = p_date) p
     WHERE p.mid IS NOT NULL AND public.news_draft_person_ok(p.mid)
  ), grouped AS (
    -- A belt change is one line per belt; a stripe or degree is one line per count on that belt.
    SELECT t.to_belt, t.belt_changed,
           CASE WHEN t.belt_changed THEN 0 ELSE t.to_stripes END AS stripes_key,
           count(*) AS n
      FROM promoted t
     WHERE t.to_belt IS NOT NULL
     GROUP BY 1, 2, 3
  )
  SELECT (SELECT count(DISTINCT mid) FROM promoted),
         (SELECT array_agg(DISTINCT mid) FROM promoted),
         (SELECT string_agg('<li>' || g.n || CASE WHEN g.belt_changed THEN ' promoted to ' || initcap(g.to_belt) || ' belt'
                                                 ELSE ' reached ' || g.stripes_key
                                                      || CASE WHEN g.to_belt = 'black' THEN CASE WHEN g.stripes_key = 1 THEN ' degree' ELSE ' degrees' END
                                                              ELSE CASE WHEN g.stripes_key = 1 THEN ' stripe' ELSE ' stripes' END END
                                                      || ' on ' || initcap(g.to_belt) || ' belt' END || '</li>',
                            '' ORDER BY array_position(c_order, g.to_belt), g.belt_changed DESC, g.stripes_key)
            FROM grouped g)
    INTO v_people, v_members, v_lines;
  IF coalesce(v_people, 0) = 0 THEN
    RAISE EXCEPTION 'Nobody was promoted on that day.';
  END IF;

  RETURN jsonb_build_object(
    'title', 'Belt promotions · ' || v_label,
    'summary', 'Congratulations to the ' || v_people || CASE WHEN v_people = 1 THEN ' member' ELSE ' members' END
               || ' promoted on ' || v_label || '.',
    'body', '<p>Congratulations to the ' || v_people || CASE WHEN v_people = 1 THEN ' member' ELSE ' members' END
            || ' promoted on <strong>' || v_label || '</strong>.</p>'
            || coalesce('<ul>' || v_lines || '</ul>', '')
            || '<p>Every belt is earned one class at a time. Well done, and keep training.</p>',
    'audience', 'members',
    'cover_image_url', NULL,
    'competition_id', NULL,
    'member_ids', to_jsonb(coalesce(v_members, ARRAY[]::uuid[])));
END;
$$;

CREATE OR REPLACE FUNCTION public.news_draft_month(p_month date)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c_order  CONSTANT text[] := ARRAY['white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black'];
  v_start  date := date_trunc('month', p_month)::date;
  v_end    date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
  v_label  text := to_char(date_trunc('month', p_month), 'FMMonth YYYY');
  v_stats  jsonb;
  v_medals text;
  v_promos text;
  v_events text;
  v_members uuid[];
BEGIN
  IF p_month IS NULL OR v_start > public.jakarta_today() THEN
    RAISE EXCEPTION 'Pick a month that has already begun.';
  END IF;
  v_stats := public.news_month_stats(v_start);
  IF (v_stats ->> 'medals')::int + (v_stats ->> 'promotions')::int + (v_stats ->> 'events')::int = 0 THEN
    RAISE EXCEPTION 'Nothing to report for that month yet.';
  END IF;

  SELECT string_agg('<li><strong>' || public.news_html_escape(x.name) || '</strong>: '
                    || array_to_string(ARRAY[
                         CASE WHEN x.g > 0 THEN x.g || ' gold' END,
                         CASE WHEN x.s > 0 THEN x.s || ' silver' END,
                         CASE WHEN x.b > 0 THEN x.b || ' bronze' END], ', ') || '</li>',
                    '' ORDER BY x.on_day, x.name)
    INTO v_medals
    FROM (SELECT c.name, coalesce(c.ends_on, c.starts_on) AS on_day,
                 count(*) FILTER (WHERE en.result = 'gold') AS g, count(*) FILTER (WHERE en.result = 'silver') AS s,
                 count(*) FILTER (WHERE en.result = 'bronze') AS b
            FROM public.competition_entries en
            JOIN public.competitions c ON c.id = en.competition_id
           WHERE c.approval = 'approved' AND coalesce(c.ends_on, c.starts_on) BETWEEN v_start AND v_end
             AND en.status = 'confirmed' AND en.result_status = 'confirmed' AND en.result IN ('gold', 'silver', 'bronze')
           GROUP BY c.id, c.name, c.ends_on, c.starts_on) x;

  SELECT string_agg('<li>' || y.n || CASE WHEN y.belt_changed THEN ' promoted to ' || initcap(y.to_belt) || ' belt'
                                         ELSE ' earned a stripe or degree on ' || initcap(y.to_belt) || ' belt' END || '</li>',
                    '' ORDER BY array_position(c_order, y.to_belt), y.belt_changed DESC)
    INTO v_promos
    FROM (SELECT public.belt_base_color(bp.to_belt) AS to_belt,
                 public.belt_color_key(bp.to_belt) IS DISTINCT FROM public.belt_color_key(bp.from_belt) AS belt_changed,
                 count(*) AS n
            FROM public.belt_promotions bp
           WHERE bp.promotion_date BETWEEN v_start AND v_end
             AND public.news_promotion_member(bp.member_id, bp.user_id) IS NOT NULL
             AND public.news_draft_person_ok(public.news_promotion_member(bp.member_id, bp.user_id))
             AND public.belt_color_key(bp.to_belt) IS NOT NULL
           GROUP BY 1, 2) y;

  SELECT string_agg('<li>' || public.news_html_escape(z.title) || ' — ' || to_char(z.on_day, 'FMDD FMMonth') || '</li>',
                    '' ORDER BY z.on_day, z.title)
    INTO v_events
    FROM (SELECT sc.title, sc.session_date AS on_day FROM public.special_classes sc
           WHERE sc.session_date BETWEEN v_start AND v_end
          UNION ALL
          SELECT i.title, (i.starts_at AT TIME ZONE 'Asia/Jakarta')::date FROM public.news_items i
           WHERE i.kind = 'event' AND public.news_is_live(i.status, i.publish_at)
             AND (i.starts_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN v_start AND v_end) z;

  -- The people to feature: medallists and the promoted (the creator keeps only those with photo consent).
  SELECT array_agg(DISTINCT p.mid) INTO v_members
    FROM (SELECT en.member_id AS mid
            FROM public.competition_entries en
            JOIN public.competitions c ON c.id = en.competition_id
           WHERE c.approval = 'approved' AND coalesce(c.ends_on, c.starts_on) BETWEEN v_start AND v_end
             AND en.status = 'confirmed' AND en.result_status = 'confirmed' AND en.result IN ('gold', 'silver', 'bronze')
          UNION
          SELECT public.news_promotion_member(bp.member_id, bp.user_id)
            FROM public.belt_promotions bp
           WHERE bp.promotion_date BETWEEN v_start AND v_end
             AND public.news_promotion_member(bp.member_id, bp.user_id) IS NOT NULL
             AND public.news_draft_person_ok(public.news_promotion_member(bp.member_id, bp.user_id))) p;

  RETURN jsonb_build_object(
    'title', left(v_label || ' at Credence', 200),
    'summary', left('The month in medals, belt promotions and events at Credence — ' || v_label || '.', 500),
    'body', '<p>A look back at <strong>' || v_label || '</strong> at Credence.</p>'
            || coalesce('<h2>Medals</h2><ul>' || v_medals || '</ul>', '')
            || coalesce('<h2>Belt promotions</h2><ul>' || v_promos || '</ul>', '')
            || coalesce('<h2>Events and special classes</h2><ul>' || v_events || '</ul>', '')
            || '<p>Thank you for training with us.</p>',
    'audience', 'members',
    'cover_image_url', NULL,
    'competition_id', NULL,
    'member_ids', to_jsonb(coalesce(v_members, ARRAY[]::uuid[])));
END;
$$;

-- A kids belt to an adult White belt (turning 16) is a promotion although White ranks first.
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
  ELSIF v_to > v_from OR (v_to = 1 AND v_from BETWEEN 2 AND 13) THEN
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

-- Date of birth is required for every child; gender too while under 18.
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

  IF p_date_of_birth IS NULL THEN
    RAISE EXCEPTION 'Date of birth is required';
  END IF;

  v_is_child := date_part('year', age(public.jakarta_today(), p_date_of_birth)) < 18;
  IF v_is_child AND nullif(btrim(coalesce(p_gender, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Gender is required for a child';
  END IF;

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

  IF p_date_of_birth IS NULL THEN
    RAISE EXCEPTION 'Date of birth is required';
  END IF;

  v_is_child := date_part('year', age(public.jakarta_today(), p_date_of_birth)) < 18;
  IF v_is_child AND nullif(btrim(coalesce(p_gender, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Gender is required for a child';
  END IF;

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

-- A member's declared belt may be any of the 17 belts; the trigger above checks it against age.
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
                         ('white','grey_white','grey','grey_black','yellow_white','yellow','yellow_black',
                          'orange_white','orange','orange_black','green_white','green','green_black',
                          'blue','purple','brown','black')
                         THEN lower(d ->> 'declared_belt') ELSE m.declared_belt END,
    first_time_bjj   = CASE WHEN jsonb_typeof(d -> 'first_time_bjj') = 'boolean'
                         THEN (d ->> 'first_time_bjj')::boolean ELSE m.first_time_bjj END,
    updated_at       = now()
  WHERE m.id = p_member_id;
END;
$$;

COMMENT ON FUNCTION public.belt_fit_refusal(text, date, text, boolean, date) IS
  'NULL when the belt fits the person on that date, else the sentence an admin reads. IBJJF minimum ages (Grey 4, Yellow 7, Orange 10, Green 13), adult belts from 16, a kids belt only under 16, White always. Same words as beltFitRefusal in src/lib/beltUtils.ts.';
