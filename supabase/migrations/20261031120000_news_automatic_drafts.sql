-- Automatic News drafts. A draft is never published on its own: every maker writes a News item with
-- status `draft` for an admin to edit and publish. Five makers, each with a default audience:
--  results     Public        a competition whose results are confirmed - medals, and the medals per division
--  promotions  Members only one draft per promotion day from belt_promotions
--  recap       Public        a special class once its session photos are in the Gallery - the photos
--  coach       Public        a new coach, from the coach profile - photo, belt, bio
--  month       Members only the month's medals, promotions and events - no money, no member totals
--
-- The text of a draft names nobody: the people it features are tagged (news_item_tags) and the readers
-- write their names by the privacy rule, so unticking a name in the editor really removes it. Only people
-- whose photo consent is on are tagged; a child is counted in the numbers either way.
-- news_draft_log remembers each suggestion key as drafted or dismissed, so a suggestion is offered once.

-- 1. The log of what was offered

CREATE TABLE IF NOT EXISTS public.news_draft_log (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_key text NOT NULL,
  draft_kind text NOT NULL,
  status     text NOT NULL,
  item_id    uuid REFERENCES public.news_items(id) ON DELETE SET NULL,
  decided_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT news_draft_log_key UNIQUE (source_key),
  CONSTRAINT news_draft_log_kind_check CHECK (draft_kind IN ('results', 'promotions', 'recap', 'coach', 'month')),
  CONSTRAINT news_draft_log_status_check CHECK (status IN ('drafted', 'dismissed')),
  CONSTRAINT news_draft_log_item CHECK ((status = 'drafted') OR item_id IS NULL)
);

COMMENT ON TABLE public.news_draft_log IS
  'Suggested drafts already acted on: one row per suggestion key, drafted (item_id = the draft, NULL once it is deleted) or dismissed. Written only by admin_create_news_draft / admin_dismiss_news_draft.';

ALTER TABLE public.news_draft_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.news_draft_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.news_draft_log TO authenticated;
GRANT ALL ON TABLE public.news_draft_log TO service_role;

-- Read for the Backup & Restore export (admin); every write goes through the RPCs.
DROP POLICY IF EXISTS "Admin select news_draft_log" ON public.news_draft_log;
CREATE POLICY "Admin select news_draft_log" ON public.news_draft_log
  FOR SELECT TO authenticated USING (public.is_admin_account((select auth.uid())));

-- 2. Helpers

CREATE OR REPLACE FUNCTION public.news_html_escape(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT replace(replace(replace(replace(coalesce(p_text, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
$$;

-- Plain text with blank lines between paragraphs → <p>…</p> (a single line break stays a <br>).
CREATE OR REPLACE FUNCTION public.news_html_paragraphs(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(string_agg('<p>' || replace(public.news_html_escape(btrim(t.part)), E'\n', '<br>') || '</p>', '' ORDER BY t.ord), '')
    FROM regexp_split_to_table(replace(coalesce(p_text, ''), E'\r', ''), E'\n\\s*\n') WITH ORDINALITY AS t(part, ord)
   WHERE btrim(t.part) <> '';
$$;

-- "12 October 2026", "12–13 October 2026", "30 Oct - 2 Nov 2026".
CREATE OR REPLACE FUNCTION public.news_date_label(p_from date, p_to date)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_to IS NULL OR p_to = p_from THEN to_char(p_from, 'FMDD FMMonth YYYY')
    WHEN to_char(p_from, 'YYYY-MM') = to_char(p_to, 'YYYY-MM') THEN to_char(p_from, 'FMDD') || '–' || to_char(p_to, 'FMDD FMMonth YYYY')
    WHEN to_char(p_from, 'YYYY') = to_char(p_to, 'YYYY') THEN to_char(p_from, 'FMDD FMMon') || ' – ' || to_char(p_to, 'FMDD FMMon YYYY')
    ELSE to_char(p_from, 'FMDD FMMon YYYY') || ' – ' || to_char(p_to, 'FMDD FMMon YYYY')
  END;
$$;

-- A person a promotion or monthly draft may count: a child, or an adult with a member account - never an
-- admin, moderator or coach account (they are not members; a coach competing is shown by the results draft).
CREATE OR REPLACE FUNCTION public.news_draft_person_ok(p_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.members m
     WHERE m.id = p_member_id AND m.is_active
       AND (m.member_type = 'child' OR public.is_member_account(coalesce(m.account_id, m.legacy_user_id))));
$$;

-- A promotion row's person: its member_id, else the member row of its account.
CREATE OR REPLACE FUNCTION public.news_promotion_member(p_member_id uuid, p_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(p_member_id, (
    SELECT m.id FROM public.members m
     WHERE m.account_id = p_user_id OR m.legacy_user_id = p_user_id
     ORDER BY (m.account_id = p_user_id) DESC
     LIMIT 1));
$$;

-- "Blue belt", "Black belt".
CREATE OR REPLACE FUNCTION public.news_belt_label(p_belt text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN public.belt_color_key(p_belt) IS NULL THEN 'No belt' ELSE initcap(public.belt_color_key(p_belt)) || ' belt' END;
$$;

-- Whether a suggestion key has a known kind and a well-formed reference.
CREATE OR REPLACE FUNCTION public.news_draft_key_ok(p_key text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(
       (split_part(p_key, ':', 1) IN ('results', 'recap', 'coach')
          AND substr(p_key, length(split_part(p_key, ':', 1)) + 2) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
    OR (split_part(p_key, ':', 1) = 'promotions' AND substr(p_key, 12) ~ '^\d{4}-\d{2}-\d{2}$')
    OR (split_part(p_key, ':', 1) = 'month' AND substr(p_key, 7) ~ '^\d{4}-\d{2}$'), false);
$$;

-- 3. The five builders
-- Each returns {title, summary, body, audience, cover_image_url, competition_id, member_ids} or raises a
-- sentence for the admin. They only read; admin_create_news_draft() writes.

-- Competition results (Public): the medals, and the medals per division - only for athletes whose photo
-- consent is on. The tally counts every confirmed result.
CREATE OR REPLACE FUNCTION public.news_draft_results(p_competition_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c         public.competitions%ROWTYPE;
  v_gold    integer;
  v_silver  integer;
  v_bronze  integer;
  v_results integer;
  v_athletes integer;
  v_parts   text[] := ARRAY[]::text[];
  v_medals  text;
  v_lines   text;
  v_where   text;
  v_body    text;
  v_members uuid[];
BEGIN
  SELECT * INTO c FROM public.competitions WHERE id = p_competition_id;
  IF NOT FOUND OR c.approval <> 'approved' THEN
    RAISE EXCEPTION 'That competition is not available.';
  END IF;

  SELECT count(*) FILTER (WHERE e.result = 'gold'), count(*) FILTER (WHERE e.result = 'silver'),
         count(*) FILTER (WHERE e.result = 'bronze'), count(*), array_agg(DISTINCT e.member_id)
    INTO v_gold, v_silver, v_bronze, v_results, v_members
    FROM public.competition_entries e
   WHERE e.competition_id = c.id AND e.status = 'confirmed' AND e.result_status = 'confirmed';
  IF v_results = 0 THEN
    RAISE EXCEPTION 'Confirm at least one result first.';
  END IF;
  v_athletes := public.competition_athlete_count(c.id);

  IF v_gold > 0 THEN v_parts := v_parts || (v_gold || ' gold'); END IF;
  IF v_silver > 0 THEN v_parts := v_parts || (v_silver || ' silver'); END IF;
  IF v_bronze > 0 THEN v_parts := v_parts || (v_bronze || ' bronze'); END IF;
  v_medals := array_to_string(v_parts, ', ');

  SELECT string_agg('<li>' || public.news_html_escape(x.label) || ' — ' || x.result_label
                    || CASE WHEN x.n > 1 THEN ' ×' || x.n ELSE '' END || '</li>', '' ORDER BY x.rk, x.label)
    INTO v_lines
    FROM (SELECT public.competition_division_label(d.format, d.belt, d.age_group, d.weight_class) AS label,
                 public.competition_result_label(e.result) AS result_label,
                 CASE e.result WHEN 'gold' THEN 1 WHEN 'silver' THEN 2 ELSE 3 END AS rk,
                 count(*) AS n
            FROM public.competition_entries e
            JOIN public.competition_divisions d ON d.id = e.division_id
           WHERE e.competition_id = c.id AND e.status = 'confirmed' AND e.result_status = 'confirmed'
             AND e.result IN ('gold', 'silver', 'bronze')
             AND public.member_photo_consent_ok(e.member_id)
           GROUP BY 1, 2, 3) x;

  v_where := public.news_html_escape(c.name) || CASE WHEN c.city IS NOT NULL THEN ' in ' || public.news_html_escape(c.city) ELSE '' END;
  v_body := '<p>Credence athletes competed at <strong>' || v_where || '</strong> on '
            || public.news_date_label(c.starts_on, c.ends_on) || '.</p>'
            || '<p>' || v_athletes || CASE WHEN v_athletes = 1 THEN ' Credence athlete' ELSE ' Credence athletes' END || ' took part'
            || CASE WHEN v_medals <> '' THEN ' and came home with ' || v_medals || CASE WHEN v_gold + v_silver + v_bronze = 1 THEN ' medal.' ELSE ' medals.' END ELSE '.' END
            || '</p>'
            || CASE WHEN v_lines IS NOT NULL THEN '<h2>Medals by division</h2><ul>' || v_lines || '</ul>' ELSE '' END
            || '<p>Congratulations to everyone who stepped on the mat.</p>';

  RETURN jsonb_build_object(
    'title', left(c.name || ' results', 200),
    'summary', left('Credence at ' || c.name || CASE WHEN c.city IS NOT NULL THEN ', ' || c.city ELSE '' END
                    || CASE WHEN v_medals <> '' THEN ': ' || v_medals || '.' ELSE '.' END, 500),
    'body', v_body,
    'audience', 'public',
    'cover_image_url', NULL,
    'competition_id', c.id,
    'member_ids', to_jsonb(coalesce(v_members, ARRAY[]::uuid[])));
END;
$$;

-- Belt promotions of one day (Members only): how many reached which belt or stripe. A child is counted.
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
    SELECT p.mid, public.belt_color_key(p.to_belt) AS to_belt, p.to_stripes,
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

-- The photos of a special class that are in the Gallery (published), oldest first.
CREATE OR REPLACE FUNCTION public.news_special_class_photos(p_special_id uuid)
RETURNS TABLE (image_url text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT g.image_url
    FROM public.special_classes sc
    JOIN public.session_photos sp ON sp.schedule_id = sc.schedule_id AND sp.session_date = sc.session_date
    JOIN public.gallery g ON g.id = sp.gallery_id
   WHERE sc.id = p_special_id AND sp.removed_at IS NULL
     AND coalesce(g.is_active, false) AND coalesce(g.is_published, false)
     AND g.image_url ~* '^https://\S+$'
   ORDER BY sp.created_at, sp.id;
$$;

-- A special class recap (Public): date, coach, what it was, and the published session photos.
CREATE OR REPLACE FUNCTION public.news_draft_recap(p_special_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  sc        public.special_classes%ROWTYPE;
  v_coach   text;
  v_photos  text[];
  v_body    text;
  v_high    text;
BEGIN
  SELECT * INTO sc FROM public.special_classes WHERE id = p_special_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That special class was not found.';
  END IF;
  IF sc.session_date > public.jakarta_today() THEN
    RAISE EXCEPTION 'That class has not taken place yet.';
  END IF;

  SELECT array(SELECT p.image_url FROM public.news_special_class_photos(sc.id) p LIMIT 12) INTO v_photos;
  IF coalesce(cardinality(v_photos), 0) = 0 THEN
    RAISE EXCEPTION 'Publish the session photos to the Gallery first: a recap needs its photos.';
  END IF;

  -- The coach as the class shows it: the name typed on the special class, else that date's coach(es).
  v_coach := nullif(btrim(coalesce(sc.coach_display, '')), '');
  IF v_coach IS NULL THEN
    SELECT string_agg(c.full_name, ' & ' ORDER BY ids.ord)
      INTO v_coach
      FROM public.class_schedule s
      LEFT JOIN LATERAL (
        SELECT ov.coach_id, ov.extra_coach_ids, ov.is_cancelled
          FROM public.schedule_overrides ov
         WHERE ov.schedule_id = s.id AND ov.override_date = sc.session_date
         ORDER BY ov.created_at DESC LIMIT 1) o ON true
      CROSS JOIN LATERAL unnest(CASE WHEN o.coach_id IS NOT NULL
                                     THEN array_prepend(o.coach_id, coalesce(o.extra_coach_ids, '{}'))
                                     ELSE array_prepend(s.coach_id, coalesce(s.extra_coach_ids, '{}')) END)
                         WITH ORDINALITY AS ids(id, ord)
      JOIN public.coaches c ON c.id = ids.id
     WHERE s.id = sc.schedule_id AND nullif(btrim(c.full_name), '') IS NOT NULL;
  END IF;

  SELECT string_agg('<li>' || public.news_html_escape(h) || '</li>', '' ORDER BY ord)
    INTO v_high FROM unnest(sc.highlights) WITH ORDINALITY AS t(h, ord) WHERE btrim(h) <> '';

  v_body := '<p>On <strong>' || to_char(sc.session_date, 'FMDD FMMonth YYYY') || '</strong> we held '
            || public.news_html_escape(coalesce(nullif(btrim(sc.label), ''), 'a special class')) || ': <strong>'
            || public.news_html_escape(sc.title) || '</strong>'
            || CASE WHEN v_coach IS NOT NULL THEN ', led by ' || public.news_html_escape(v_coach) ELSE '' END || '.</p>'
            || public.news_html_paragraphs(sc.description)
            || coalesce('<ul>' || v_high || '</ul>', '')
            || (SELECT string_agg('<p><img src="' || public.news_html_escape(u) || '" alt="Photo from the class"></p>', '' ORDER BY ord)
                  FROM unnest(v_photos) WITH ORDINALITY AS t(u, ord))
            || '<p>Thank you to everyone who trained with us.</p>';

  RETURN jsonb_build_object(
    'title', left(sc.title || ' — recap', 200),
    'summary', left('Photos and highlights from ' || sc.title || ', ' || to_char(sc.session_date, 'FMDD FMMonth YYYY') || '.', 500),
    'body', v_body,
    'audience', 'public',
    'cover_image_url', v_photos[1],
    'competition_id', NULL,
    'member_ids', '[]'::jsonb);
END;
$$;

-- A new coach (Public), from the coach profile that is already on the website: photo, belt, bio. The
-- coach's public name is used as the profile shows it.
CREATE OR REPLACE FUNCTION public.news_draft_coach(p_coach_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  c        public.coaches%ROWTYPE;
  v_name   text;
  v_photo  text;
  v_belt   text;
  v_bio    text;
BEGIN
  SELECT * INTO c FROM public.coaches WHERE id = p_coach_id;
  IF NOT FOUND OR NOT coalesce(c.is_active, false) THEN
    RAISE EXCEPTION 'That coach is not available.';
  END IF;
  v_name := coalesce(nullif(btrim(c.full_name), ''), btrim(c.name));
  v_photo := coalesce(nullif(btrim(c.photo_url), ''), nullif(btrim(c.profile_image), ''));
  IF v_photo IS NOT NULL AND v_photo !~* '^https://\S+$' THEN v_photo := NULL; END IF;
  v_belt := public.news_belt_label(c.belt_rank)
            || CASE WHEN coalesce(c.belt_degree, 0) > 0
                    THEN ', ' || c.belt_degree || CASE WHEN public.belt_color_key(c.belt_rank) = 'black'
                                                       THEN CASE WHEN c.belt_degree = 1 THEN ' degree' ELSE ' degrees' END
                                                       ELSE CASE WHEN c.belt_degree = 1 THEN ' stripe' ELSE ' stripes' END END
                    ELSE '' END;
  v_bio := nullif(btrim(coalesce(c.full_bio, c.bio, '')), '');

  RETURN jsonb_build_object(
    'title', left('Welcome ' || v_name, 200),
    'summary', left(coalesce(nullif(btrim(c.bio), ''), v_name || ' joins the Credence coaching team.'), 500),
    'body', '<p>We are glad to welcome <strong>' || public.news_html_escape(v_name) || '</strong> to the Credence coaching team.</p>'
            || '<p><strong>Belt:</strong> ' || public.news_html_escape(v_belt) || '</p>'
            || public.news_html_paragraphs(left(v_bio, 5000))
            || '<p>Come and say hello at the next class.</p>',
    'audience', 'public',
    'cover_image_url', v_photo,
    'competition_id', NULL,
    'member_ids', '[]'::jsonb);
END;
$$;

-- What a month holds: medals (confirmed results at competitions that ended in it), promotions, events.
CREATE OR REPLACE FUNCTION public.news_month_stats(p_month date)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH m AS (SELECT date_trunc('month', p_month)::date AS s, (date_trunc('month', p_month) + interval '1 month')::date - 1 AS e)
  SELECT jsonb_build_object(
    'medals', (SELECT count(*) FROM public.competition_entries en
                 JOIN public.competitions c ON c.id = en.competition_id, m
                WHERE c.approval = 'approved' AND coalesce(c.ends_on, c.starts_on) BETWEEN m.s AND m.e
                  AND en.status = 'confirmed' AND en.result_status = 'confirmed' AND en.result IN ('gold', 'silver', 'bronze')),
    'promotions', (SELECT count(*) FROM public.belt_promotions bp, m
                    WHERE bp.promotion_date BETWEEN m.s AND m.e
                      AND public.news_promotion_member(bp.member_id, bp.user_id) IS NOT NULL
                      AND public.news_draft_person_ok(public.news_promotion_member(bp.member_id, bp.user_id))),
    'events', (SELECT count(*) FROM public.special_classes sc, m WHERE sc.session_date BETWEEN m.s AND m.e)
            + (SELECT count(*) FROM public.news_items i, m
                WHERE i.kind = 'event' AND public.news_is_live(i.status, i.publish_at)
                  AND (i.starts_at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN m.s AND m.e));
$$;

-- The monthly recap (Members only): medals, promotions and events of the month. No money, no member totals.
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
    FROM (SELECT public.belt_color_key(bp.to_belt) AS to_belt,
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

-- 4. What is worth offering, and the staff RPCs
-- Recent things only, so the strip never lists years of history: results of a competition that ended in
-- the last 60 days, promotion days of the last 30, a special class of the last 45 days with photos in the
-- Gallery, a coach added in the last 30 days, and the last two finished months that have something in them.

CREATE OR REPLACE FUNCTION public.news_draft_candidates()
RETURNS TABLE (source_key text, draft_kind text, title text, detail text, source_date date)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT 'results:' || c.id::text, 'results'::text, (c.name || ' results')::text,
         (s.results || CASE WHEN s.results = 1 THEN ' confirmed result' ELSE ' confirmed results' END
          || CASE WHEN s.medals > 0 THEN ' · ' || s.medals || CASE WHEN s.medals = 1 THEN ' medal' ELSE ' medals' END ELSE '' END)::text,
         coalesce(c.ends_on, c.starts_on)
    FROM public.competitions c
   CROSS JOIN LATERAL (SELECT count(*) AS results, count(*) FILTER (WHERE e.result IN ('gold', 'silver', 'bronze')) AS medals
                         FROM public.competition_entries e
                        WHERE e.competition_id = c.id AND e.status = 'confirmed' AND e.result_status = 'confirmed') s
   WHERE c.approval = 'approved' AND s.results > 0
     AND coalesce(c.ends_on, c.starts_on) BETWEEN public.jakarta_today() - 60 AND public.jakarta_today()
  UNION ALL
  SELECT 'promotions:' || to_char(p.promotion_date, 'YYYY-MM-DD'), 'promotions'::text,
         ('Belt promotions · ' || to_char(p.promotion_date, 'FMDD FMMonth YYYY'))::text,
         (count(*) || CASE WHEN count(*) = 1 THEN ' promotion' ELSE ' promotions' END)::text, p.promotion_date
    FROM (SELECT bp.promotion_date, public.news_promotion_member(bp.member_id, bp.user_id) AS mid
            FROM public.belt_promotions bp
           WHERE bp.promotion_date BETWEEN public.jakarta_today() - 30 AND public.jakarta_today()) p
   WHERE p.mid IS NOT NULL AND public.news_draft_person_ok(p.mid)
   GROUP BY p.promotion_date
  UNION ALL
  SELECT 'recap:' || sc.id::text, 'recap'::text, (sc.title || ' — recap')::text,
         (ph.n || CASE WHEN ph.n = 1 THEN ' photo' ELSE ' photos' END || ' in the Gallery')::text, sc.session_date
    FROM public.special_classes sc
   CROSS JOIN LATERAL (SELECT count(*) AS n FROM public.news_special_class_photos(sc.id)) ph
   WHERE sc.session_date BETWEEN public.jakarta_today() - 45 AND public.jakarta_today() AND ph.n > 0
  UNION ALL
  SELECT 'coach:' || c.id::text, 'coach'::text, ('Welcome ' || coalesce(nullif(btrim(c.full_name), ''), btrim(c.name)))::text,
         ('Added ' || to_char(c.created_at AT TIME ZONE 'Asia/Jakarta', 'FMDD FMMonth YYYY'))::text,
         (c.created_at AT TIME ZONE 'Asia/Jakarta')::date
    FROM public.coaches c
   WHERE coalesce(c.is_active, false) AND c.created_at IS NOT NULL
     AND (c.created_at AT TIME ZONE 'Asia/Jakarta')::date >= public.jakarta_today() - 30
  UNION ALL
  SELECT 'month:' || to_char(mo.s, 'YYYY-MM'), 'month'::text, (to_char(mo.s, 'FMMonth YYYY') || ' at Credence')::text,
         ((st ->> 'medals') || CASE WHEN (st ->> 'medals') = '1' THEN ' medal · ' ELSE ' medals · ' END
          || (st ->> 'promotions') || CASE WHEN (st ->> 'promotions') = '1' THEN ' promotion · ' ELSE ' promotions · ' END
          || (st ->> 'events') || CASE WHEN (st ->> 'events') = '1' THEN ' event' ELSE ' events' END)::text,
         ((mo.s + interval '1 month')::date - 1)
    FROM (SELECT date_trunc('month', public.jakarta_today() - interval '1 month')::date AS s
          UNION ALL
          SELECT date_trunc('month', public.jakarta_today() - interval '2 months')::date) mo
   CROSS JOIN LATERAL (SELECT public.news_month_stats(mo.s) AS st) q
   WHERE (st ->> 'medals')::int + (st ->> 'promotions')::int + (st ->> 'events')::int > 0;
$$;

-- The strip: candidates nobody has acted on, newest first.
CREATE OR REPLACE FUNCTION public.admin_news_draft_suggestions()
RETURNS TABLE (source_key text, draft_kind text, title text, detail text, source_date date)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'news_items') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  RETURN QUERY
    SELECT k.source_key, k.draft_kind, k.title, k.detail, k.source_date
      FROM public.news_draft_candidates() k
     WHERE NOT EXISTS (SELECT 1 FROM public.news_draft_log l WHERE l.source_key = k.source_key)
     ORDER BY k.source_date DESC, k.title;
END;
$$;

-- Which suggestions already became a draft (item_id NULL once the draft was deleted) or were dismissed.
CREATE OR REPLACE FUNCTION public.admin_news_drafts_made()
RETURNS TABLE (source_key text, status text, item_id uuid)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'news_items') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  RETURN QUERY SELECT l.source_key, l.status, l.item_id FROM public.news_draft_log l;
END;
$$;

-- Makes the draft for one suggestion key. A key that already has a live draft returns it (existed = true);
-- a dismissed key, or one whose draft was deleted, is made again - the admin asked. People are tagged only
-- with photo consent on; `left_out` counts those who were not.
CREATE OR REPLACE FUNCTION public.admin_create_news_draft(p_key text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_kind   text := split_part(coalesce(p_key, ''), ':', 1);
  v_ref    text := substr(coalesce(p_key, ''), length(split_part(coalesce(p_key, ''), ':', 1)) + 2);
  v_log    public.news_draft_log%ROWTYPE;
  v_b      jsonb;
  v_item   uuid;
  v_wanted integer;
  v_tagged integer;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'news_items') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  IF NOT public.news_draft_key_ok(p_key) THEN
    RAISE EXCEPTION 'That suggestion is not valid.';
  END IF;

  SELECT * INTO v_log FROM public.news_draft_log WHERE source_key = p_key FOR UPDATE;
  IF FOUND AND v_log.status = 'drafted' AND v_log.item_id IS NOT NULL THEN
    RETURN jsonb_build_object('item_id', v_log.item_id, 'existed', true, 'featured', 0, 'left_out', 0);
  END IF;

  v_b := CASE v_kind
    WHEN 'results'    THEN public.news_draft_results(v_ref::uuid)
    WHEN 'promotions' THEN public.news_draft_promotions(v_ref::date)
    WHEN 'recap'      THEN public.news_draft_recap(v_ref::uuid)
    WHEN 'coach'      THEN public.news_draft_coach(v_ref::uuid)
    WHEN 'month'      THEN public.news_draft_month((v_ref || '-01')::date)
  END;

  -- Always a draft: nothing here publishes.
  INSERT INTO public.news_items (kind, title, summary, body, cover_image_url, audience, status, competition_id)
  VALUES ('news', v_b ->> 'title', v_b ->> 'summary', v_b ->> 'body', v_b ->> 'cover_image_url',
          v_b ->> 'audience', 'draft', (v_b ->> 'competition_id')::uuid)
  RETURNING id INTO v_item;

  SELECT count(DISTINCT x) INTO v_wanted FROM jsonb_array_elements_text(v_b -> 'member_ids') x;
  INSERT INTO public.news_item_tags (item_id, member_id, show_name)
  SELECT v_item, m.id, true
    FROM (SELECT DISTINCT x::uuid AS id FROM jsonb_array_elements_text(v_b -> 'member_ids') x) k
    JOIN public.members m ON m.id = k.id
   WHERE public.member_photo_consent_ok(m.id)
  ON CONFLICT (item_id, member_id) DO NOTHING;
  GET DIAGNOSTICS v_tagged = ROW_COUNT;

  INSERT INTO public.news_draft_log (source_key, draft_kind, status, item_id, decided_by)
  VALUES (p_key, v_kind, 'drafted', v_item, v_actor)
  ON CONFLICT (source_key) DO UPDATE
     SET status = 'drafted', item_id = EXCLUDED.item_id, decided_by = EXCLUDED.decided_by, updated_at = now();

  RETURN jsonb_build_object('item_id', v_item, 'existed', false, 'featured', v_tagged, 'left_out', greatest(v_wanted - v_tagged, 0));
END;
$$;

COMMENT ON FUNCTION public.admin_create_news_draft(text) IS
  'Makes the draft for one suggestion key: results:<competition> · promotions:<date> · recap:<special class> · coach:<coach> · month:<yyyy-mm>. Always a draft; people tagged only with photo consent on.';

-- Dismiss a suggestion so it is not offered again. A suggestion already turned into a draft stays drafted.
CREATE OR REPLACE FUNCTION public.admin_dismiss_news_draft(p_key text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_kind  text := split_part(coalesce(p_key, ''), ':', 1);
  v_title text;
  v_id    uuid;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'news_items') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  IF NOT public.news_draft_key_ok(p_key) THEN
    RAISE EXCEPTION 'That suggestion is not valid.';
  END IF;

  INSERT INTO public.news_draft_log (source_key, draft_kind, status, decided_by)
  VALUES (p_key, v_kind, 'dismissed', v_actor)
  ON CONFLICT (source_key) DO NOTHING
  RETURNING id INTO v_id;

  IF v_id IS NOT NULL THEN
    SELECT k.title INTO v_title FROM public.news_draft_candidates() k WHERE k.source_key = p_key;
    PERFORM public.news_log('news_draft_dismissed', 'news_draft_log', v_id, v_actor, jsonb_build_object(
      'source_key', p_key, 'message', 'Suggested draft “' || coalesce(v_title, p_key) || '” dismissed'));
  END IF;
END;
$$;

-- 5. Grants

REVOKE ALL ON FUNCTION public.news_html_escape(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_html_paragraphs(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_date_label(date, date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_draft_person_ok(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_promotion_member(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_belt_label(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_draft_key_ok(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_draft_results(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_draft_promotions(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_special_class_photos(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_draft_recap(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_draft_coach(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_month_stats(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_draft_month(date) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_draft_candidates() FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.admin_news_draft_suggestions() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_news_draft_suggestions() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_news_drafts_made() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_news_drafts_made() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_create_news_draft(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_create_news_draft(text) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.admin_dismiss_news_draft(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dismiss_news_draft(text) TO authenticated, service_role;
