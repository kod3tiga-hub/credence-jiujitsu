-- Special class naming: every named session is a **Special Class**;
-- a Class Takeover is one kind of it. A takeover made by dropping a guest coach on a weekly class
-- (or typing a guest coach in the form) is therefore labelled 'Special Class' and titled
-- 'Class Takeover with <guest> (<class>)', so it never reads as the ordinary class.
--
-- 1. takeover_auto_title: the automatic title, at most 80 characters (special_classes_title_len).
--   Its twin in the app is takeoverAutoTitle (src/lib/specialClasses.ts).
-- 2. set_session_takeover: new takeovers get the automatic title; a guest change on a takeover
--   whose title is still automatic (either form) renames it. A title the admin typed is kept.
-- 2b. fn_guest_coach_renamed: a renamed guest renames the automatic titles of their upcoming
--   takeovers too, not only coach_display.
-- 3. sync_special_class_announcement: the bar does not repeat "with <coach>" when the title
--   already names the coach ("Class Takeover with Rafael (All Level) with Rafael").
-- 4. Upcoming takeovers that still carry the old automatic name are renamed once. Past ones are
--   read-only and keep the name they ran under. trg_notify_special_class fires on INSERT only, so
--   nobody is notified again; the announcement trigger re-titles the bar.

-- 1. The automatic title

CREATE OR REPLACE FUNCTION public.takeover_auto_title(p_guest text, p_class text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_guest text := regexp_replace(btrim(coalesce(p_guest, '')), '\s+', ' ', 'g');
  v_class text := nullif(btrim(coalesce(p_class, '')), '');
  v_title text;
BEGIN
  v_title := 'Class Takeover' || CASE WHEN v_guest <> '' THEN ' with ' || v_guest ELSE '' END;
  IF v_class IS NOT NULL AND char_length(v_title || ' (' || v_class || ')') <= 80 THEN
    RETURN v_title || ' (' || v_class || ')';
  END IF;
  RETURN left(v_title, 80);
END;
$$;

COMMENT ON FUNCTION public.takeover_auto_title(text, text) IS
  'the automatic title of a Class Takeover - "Class Takeover with <guest> (<class>)", the class dropped when it would pass 80 characters. Twin: takeoverAutoTitle() in src/lib/specialClasses.ts.';

GRANT EXECUTE ON FUNCTION public.takeover_auto_title(text, text) TO authenticated, service_role;

-- The class a weekly session runs on one date: that date's change, else the slot's class.
CREATE OR REPLACE FUNCTION public.takeover_class_name(p_schedule_id uuid, p_date date)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT c.name
    FROM public.class_schedule s
    JOIN public.classes c ON c.id = coalesce(
           (SELECT o.class_id FROM public.schedule_overrides o
             WHERE o.schedule_id = s.id AND o.override_date = p_date
             ORDER BY o.created_at DESC LIMIT 1),
           s.class_id)
   WHERE s.id = p_schedule_id;
$$;

REVOKE ALL ON FUNCTION public.takeover_class_name(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.takeover_class_name(uuid, date) TO authenticated, service_role;

-- Is this the name a takeover got automatically - this form, or the old one (the class alone under
-- 'Class Takeover')? Only then may the system rename it; a title the admin typed is never touched.
CREATE OR REPLACE FUNCTION public.takeover_title_is_auto(p_label text, p_title text, p_guest text, p_class text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT p_title = public.takeover_auto_title(p_guest, p_class)
      OR (p_label = 'Class Takeover' AND p_title = coalesce(p_class, 'Class Takeover'));
$$;

GRANT EXECUTE ON FUNCTION public.takeover_title_is_auto(text, text, text, text) TO authenticated, service_role;

-- 2. One session, one date: coach and takeover together
-- The body of 20261029140000_guest_coaches.sql, with the naming above.

CREATE OR REPLACE FUNCTION public.set_session_takeover(
  p_schedule_id uuid,
  p_date        date,
  p_guest_name  text    DEFAULT NULL,
  p_session     jsonb   DEFAULT NULL,
  p_remove      boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
-- INVOKER: save_session_override and the special_classes DELETE keep the caller's rights (RLS).
SET search_path = public, pg_temp
AS $$
DECLARE
  v_guest   text := nullif(regexp_replace(btrim(coalesce(p_guest_name, '')), '\s+', ' ', 'g'), '');
  v_slot    record;
  v_special public.special_classes%ROWTYPE;
  v_class   text;
  v_before  text;
  v_auto    boolean;
  v_starts  timestamptz;
BEGIN
  IF v_guest IS NOT NULL AND p_remove THEN
    RAISE EXCEPTION 'Set a guest coach or remove the takeover, not both.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_slot FROM public.class_schedule WHERE id = p_schedule_id;
  IF v_slot IS NULL THEN
    RAISE EXCEPTION 'That class session does not exist.' USING ERRCODE = 'no_data_found';
  END IF;
  IF v_slot.specific_date IS NOT NULL THEN
    RAISE EXCEPTION 'A class takeover is for a weekly class. Edit this class to change its coach.'
      USING ERRCODE = 'check_violation';
  END IF;

  -- Read-only from the session's start, as every other change.
  SELECT w.starts_at INTO v_starts FROM public.booking_session_window(p_schedule_id, p_date, NULL) w;
  IF coalesce(v_starts, (p_date + time '23:59') AT TIME ZONE 'Asia/Jakarta') <= now() THEN
    RAISE EXCEPTION 'This session has already started, so it can no longer change.'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT * INTO v_special FROM public.special_classes
   WHERE schedule_id = p_schedule_id AND session_date = p_date;

  IF p_remove AND v_special.id IS NOT NULL THEN
    -- DELETE is never granted to a moderator (the RLS would skip the row without a word).
    IF NOT public.is_admin_account(auth.uid()) THEN
      RAISE EXCEPTION 'Only an admin can remove a class takeover.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    DELETE FROM public.special_classes WHERE id = v_special.id;
    v_special := NULL;
  END IF;

  -- The class before p_session, so a takeover named after it is still recognised as automatic.
  v_before := public.takeover_class_name(p_schedule_id, p_date);

  IF p_session IS NOT NULL THEN
    PERFORM public.save_session_override(ARRAY[p_date], p_session, p_schedule_id);
  END IF;

  IF v_guest IS NULL THEN
    RETURN v_special.id;
  END IF;

  -- The guest joins the list the first time a name is used.
  IF NOT EXISTS (SELECT 1 FROM public.guest_coaches g WHERE public.guest_coach_key(g.name) = public.guest_coach_key(v_guest)) THEN
    INSERT INTO public.guest_coaches (name) VALUES (v_guest);
  END IF;

  -- The class that session runs that date (after p_session, so a class change counts).
  v_class := public.takeover_class_name(p_schedule_id, p_date);

  IF v_special.id IS NOT NULL THEN
    -- Still the automatic name? Then it follows the new guest; a title the admin typed is kept.
    v_auto := public.takeover_title_is_auto(v_special.label, v_special.title, v_special.coach_display, v_before)
              OR public.takeover_title_is_auto(v_special.label, v_special.title, v_special.coach_display, v_class);
    RETURN public.save_special_class(
      v_special.id, p_schedule_id, p_date, '{}'::jsonb,
      jsonb_build_object(
        'label', CASE WHEN v_auto THEN 'Special Class' ELSE v_special.label END,
        'title', CASE WHEN v_auto THEN public.takeover_auto_title(v_guest, v_class) ELSE v_special.title END,
        'coach_display', v_guest,
        'description', v_special.description, 'highlights', to_jsonb(coalesce(v_special.highlights, '{}')),
        'price_label', v_special.price_label, 'price_note', v_special.price_note,
        'poster_url', v_special.poster_url));
  END IF;

  RETURN public.save_special_class(
    NULL, p_schedule_id, p_date, '{}'::jsonb,
    jsonb_build_object('label', 'Special Class', 'title', public.takeover_auto_title(v_guest, v_class), 'coach_display', v_guest));
END;
$$;

COMMENT ON FUNCTION public.set_session_takeover(uuid, date, text, jsonb, boolean) IS
  'one weekly session on one date, in one transaction. p_session (optional) = that date''s session values through save_session_override; p_guest_name = a Class Takeover by that guest (a special class labelled Special Class, titled by takeover_auto_title, announced; the guest joins guest_coaches); p_remove = remove the takeover (admin only).';

-- 2b. A renamed guest renames their automatic titles
-- The body of 20261029140000_guest_coaches.sql, plus the title.

CREATE OR REPLACE FUNCTION public.fn_guest_coach_renamed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF public.guest_coach_key(OLD.name) = public.guest_coach_key(NEW.name) AND OLD.name = NEW.name THEN
    RETURN NULL;
  END IF;
  -- In SET, sc.* is the row before the update: the old guest name.
  UPDATE public.special_classes sc
     SET coach_display = NEW.name,
         title = CASE
                   WHEN public.takeover_title_is_auto(sc.label, sc.title, sc.coach_display,
                                                      public.takeover_class_name(sc.schedule_id, sc.session_date))
                   THEN public.takeover_auto_title(NEW.name, public.takeover_class_name(sc.schedule_id, sc.session_date))
                   ELSE sc.title
                 END,
         label = CASE
                   WHEN public.takeover_title_is_auto(sc.label, sc.title, sc.coach_display,
                                                      public.takeover_class_name(sc.schedule_id, sc.session_date))
                   THEN 'Special Class'
                   ELSE sc.label
                 END
   WHERE sc.id IN (SELECT public.upcoming_guest_specials(OLD.name));
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_guest_coach_renamed() FROM PUBLIC, anon, authenticated;

-- 3. The announcement does not name the coach twice
-- The body of 20261030180000_news_events_admin.sql; only v_title changes.

CREATE OR REPLACE FUNCTION public.sync_special_class_announcement(p_special_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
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
             -- A title that already names the coach ("Class Takeover with Rafael (All Level)") is not repeated.
             || CASE WHEN v_coach IS NOT NULL AND strpos(lower(r.title), lower(v_coach)) = 0
                     THEN ' with ' || v_coach ELSE '' END
             || ' · ' || to_char(r.session_date, 'Dy DD Mon')
             || coalesce(', ' || to_char(r.start_time, 'HH24:MI') || ' WIB', '');

  IF v_ends <= now() OR NOT r.runs THEN
    UPDATE public.news_items
       SET bar_ends_at = least(v_ends, now())
     WHERE special_class_id = r.id
       AND (bar_starts_at IS NULL OR bar_starts_at < least(v_ends, now()));
    RETURN;
  END IF;

  INSERT INTO public.news_items
    (kind, title, summary, audience, status, in_bar, bar_ends_at, bar_label, special_class_id)
  VALUES
    ('announcement', left(v_title, 200), left(coalesce(nullif(btrim(r.description), ''), r.title), 500),
     'public', 'published', true, v_ends, 'Special Class', r.id)
  ON CONFLICT (special_class_id) DO UPDATE
     SET title       = EXCLUDED.title,
         summary     = EXCLUDED.summary,
         bar_ends_at = EXCLUDED.bar_ends_at;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_special_class_announcement(uuid) FROM PUBLIC, anon, authenticated;

-- 4. Upcoming takeovers still named the old way
-- A takeover of a weekly class with a guest coach, labelled 'Class Takeover' and titled after the
-- class that date, whose session has not started. The schedule activity log stays quiet: this is a
-- rename by the system, not a staff change.

SELECT set_config('credence.activity_log_quiet', 'on', true);

UPDATE public.special_classes sc
   SET label = 'Special Class',
       title = public.takeover_auto_title(sc.coach_display, public.takeover_class_name(sc.schedule_id, sc.session_date))
  FROM public.class_schedule s
 WHERE s.id = sc.schedule_id
   AND s.specific_date IS NULL
   AND sc.label = 'Class Takeover'
   AND nullif(btrim(coalesce(sc.coach_display, '')), '') IS NOT NULL
   AND sc.title = coalesce(public.takeover_class_name(sc.schedule_id, sc.session_date), 'Class Takeover')
   AND sc.id IN (SELECT public.upcoming_guest_specials(sc.coach_display));

SELECT set_config('credence.activity_log_quiet', '', true);
