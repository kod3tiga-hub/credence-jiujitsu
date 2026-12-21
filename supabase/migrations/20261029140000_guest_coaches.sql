-- Guest coaches for Class Takeovers:
-- 1. guest_coaches - a name only. Never a coaches row, never a login, never on the public Coaches page,
--   never in Coach Attendance. Admins add, rename and remove; a moderator holding Coaches adds and
--   renames; a moderator holding Schedule adds (the "+ Guest" chip). DELETE is admin-only.
-- 2. A rename follows the guest's UPCOMING special classes (coach_display); past ones keep the old name.
--   A remove is refused while an upcoming special class still uses the name. Triggers, so every path
--   obeys (the Coaches tab, the SQL editor, a later function).
-- 3. set_session_takeover - one This Week session on one date, in one transaction: optionally its
--   session values (the coach, through save_session_override), then a guest takeover set (a special
--   class labelled "Class Takeover", announced by the existing triggers) or removed (admin only).
-- 4. save_schedule_moves carries an optional coach list, so an Every Week coach drop joins the pending
--   moves and is saved with them.

-- 1. The list

-- How two names are compared: case, outer spaces and repeated inner spaces do not count.
CREATE OR REPLACE FUNCTION public.guest_coach_key(p_name text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT lower(regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g'));
$$;

CREATE TABLE IF NOT EXISTS public.guest_coaches (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid DEFAULT auth.uid() REFERENCES public.users(id) ON DELETE SET NULL
);

COMMENT ON TABLE public.guest_coaches IS
  'Guest coaches: a name only, for a class takeover. Not a coach: no coaches row, no login, never public, never in Coach Attendance. Renamed: upcoming special classes follow. Removed: refused while an upcoming special class uses the name.';

CREATE UNIQUE INDEX IF NOT EXISTS guest_coaches_name_key ON public.guest_coaches (public.guest_coach_key(name));

-- A moderator's grant by page (moderator_can_write() answers by table): renaming is the Coaches page's,
-- adding is also the Schedule page's.
CREATE OR REPLACE FUNCTION public.moderator_holds_admin_path(p_user_id uuid, p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.admin_managed_accounts a
     WHERE a.user_id = p_user_id
       AND a.is_active
       AND jsonb_typeof(a.permissions) = 'array'
       AND a.permissions ? p_path
       AND public.has_role(p_user_id, 'moderator'::app_role)
  );
$$;

REVOKE ALL ON FUNCTION public.moderator_holds_admin_path(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.moderator_holds_admin_path(uuid, text) TO authenticated, service_role;

ALTER TABLE public.guest_coaches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.guest_coaches FROM anon;

DROP POLICY IF EXISTS "Admins read guest_coaches" ON public.guest_coaches;
CREATE POLICY "Admins read guest_coaches" ON public.guest_coaches
  FOR SELECT TO authenticated
  USING (public.is_admin_account((SELECT auth.uid())));

DROP POLICY IF EXISTS "Admins insert guest_coaches" ON public.guest_coaches;
CREATE POLICY "Admins insert guest_coaches" ON public.guest_coaches
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_account((SELECT auth.uid())));

DROP POLICY IF EXISTS "Admins update guest_coaches" ON public.guest_coaches;
CREATE POLICY "Admins update guest_coaches" ON public.guest_coaches
  FOR UPDATE TO authenticated
  USING (public.is_admin_account((SELECT auth.uid())))
  WITH CHECK (public.is_admin_account((SELECT auth.uid())));

-- DELETE is never granted to a moderator.
DROP POLICY IF EXISTS "Admins delete guest_coaches" ON public.guest_coaches;
CREATE POLICY "Admins delete guest_coaches" ON public.guest_coaches
  FOR DELETE TO authenticated
  USING (public.is_admin_account((SELECT auth.uid())));

-- Coaches and Schedule both write this table (admin_path_tables below): both read and add.
DROP POLICY IF EXISTS "Moderator select guest_coaches" ON public.guest_coaches;
CREATE POLICY "Moderator select guest_coaches" ON public.guest_coaches
  FOR SELECT TO authenticated
  USING (public.moderator_can_write((SELECT auth.uid()), 'guest_coaches'::text));

DROP POLICY IF EXISTS "Moderator insert guest_coaches" ON public.guest_coaches;
CREATE POLICY "Moderator insert guest_coaches" ON public.guest_coaches
  FOR INSERT TO authenticated
  WITH CHECK (public.moderator_can_write((SELECT auth.uid()), 'guest_coaches'::text));

-- Renaming changes upcoming takeovers, so it is the Coaches page's alone.
DROP POLICY IF EXISTS "Moderator update guest_coaches" ON public.guest_coaches;
CREATE POLICY "Moderator update guest_coaches" ON public.guest_coaches
  FOR UPDATE TO authenticated
  USING (public.moderator_holds_admin_path((SELECT auth.uid()), '/admin/coaches'))
  WITH CHECK (public.moderator_holds_admin_path((SELECT auth.uid()), '/admin/coaches'));

INSERT INTO public.admin_path_tables (admin_path, table_name) VALUES
  ('/admin/coaches', 'guest_coaches'),
  ('/admin/classes/schedule', 'guest_coaches')
ON CONFLICT DO NOTHING;

-- 2. Rename and remove rules

-- The special classes that still lie ahead and name this guest (by coach_display).
CREATE OR REPLACE FUNCTION public.upcoming_guest_specials(p_name text)
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT sc.id
    FROM public.special_classes sc
   WHERE public.guest_coach_key(sc.coach_display) = public.guest_coach_key(p_name)
     AND sc.session_date >= public.jakarta_today()
     AND coalesce(
           (SELECT w.starts_at FROM public.booking_session_window(sc.schedule_id, sc.session_date, NULL) w),
           (sc.session_date + time '23:59') AT TIME ZONE 'Asia/Jakarta'
         ) > now();
$$;

REVOKE ALL ON FUNCTION public.upcoming_guest_specials(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.upcoming_guest_specials(text) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_guest_coach_before_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.name := regexp_replace(btrim(NEW.name), '\s+', ' ', 'g');
  IF NEW.name = '' THEN
    RAISE EXCEPTION 'Type the guest coach''s name.' USING ERRCODE = 'check_violation';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.guest_coaches g
     WHERE public.guest_coach_key(g.name) = public.guest_coach_key(NEW.name)
       AND g.id <> NEW.id
  ) THEN
    RAISE EXCEPTION '% is already on the guest coach list.', NEW.name USING ERRCODE = 'unique_violation';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guest_coach_before_write ON public.guest_coaches;
CREATE TRIGGER trg_guest_coach_before_write
  BEFORE INSERT OR UPDATE OF name ON public.guest_coaches
  FOR EACH ROW EXECUTE FUNCTION public.fn_guest_coach_before_write();

-- A rename reaches the guest's upcoming special classes (their announcement and the bookings' coach
-- follow through the special_classes triggers). Past ones keep the name they ran under.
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
  UPDATE public.special_classes
     SET coach_display = NEW.name
   WHERE id IN (SELECT public.upcoming_guest_specials(OLD.name));
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_guest_coach_renamed ON public.guest_coaches;
CREATE TRIGGER trg_guest_coach_renamed
  AFTER UPDATE OF name ON public.guest_coaches
  FOR EACH ROW EXECUTE FUNCTION public.fn_guest_coach_renamed();

CREATE OR REPLACE FUNCTION public.fn_guest_coach_before_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF EXISTS (SELECT public.upcoming_guest_specials(OLD.name)) THEN
    RAISE EXCEPTION '% has an upcoming takeover. Remove the takeover first.', OLD.name
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_guest_coach_before_delete ON public.guest_coaches;
CREATE TRIGGER trg_guest_coach_before_delete
  BEFORE DELETE ON public.guest_coaches
  FOR EACH ROW EXECUTE FUNCTION public.fn_guest_coach_before_delete();

REVOKE ALL ON FUNCTION public.fn_guest_coach_before_write() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_guest_coach_renamed() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_guest_coach_before_delete() FROM PUBLIC, anon, authenticated;

-- 3. One session, one date: coach and takeover together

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
  v_title   text;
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

  IF v_special.id IS NOT NULL THEN
    RETURN public.save_special_class(
      v_special.id, p_schedule_id, p_date, '{}'::jsonb,
      jsonb_build_object(
        'label', v_special.label, 'title', v_special.title, 'coach_display', v_guest,
        'description', v_special.description, 'highlights', to_jsonb(coalesce(v_special.highlights, '{}')),
        'price_label', v_special.price_label, 'price_note', v_special.price_note,
        'poster_url', v_special.poster_url));
  END IF;

  -- A new takeover is named after the class that session runs that date.
  SELECT c.name INTO v_title
    FROM public.classes c
   WHERE c.id = coalesce(
           (SELECT o.class_id FROM public.schedule_overrides o
             WHERE o.schedule_id = p_schedule_id AND o.override_date = p_date
             ORDER BY o.created_at DESC LIMIT 1),
           v_slot.class_id);

  RETURN public.save_special_class(
    NULL, p_schedule_id, p_date, '{}'::jsonb,
    jsonb_build_object('label', 'Class Takeover', 'title', coalesce(v_title, 'Class Takeover'), 'coach_display', v_guest));
END;
$$;

COMMENT ON FUNCTION public.set_session_takeover(uuid, date, text, jsonb, boolean) IS
  'one weekly session on one date, in one transaction. p_session (optional) = that date''s session values through save_session_override; p_guest_name = a Class Takeover by that guest (special class, announced; the guest joins guest_coaches); p_remove = remove the takeover (admin only).';

REVOKE ALL ON FUNCTION public.set_session_takeover(uuid, date, text, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_session_takeover(uuid, date, text, jsonb, boolean) TO authenticated, service_role;

-- 4. Every Week: a coach drop is saved with the moves

CREATE OR REPLACE FUNCTION public.save_schedule_moves(p_moves jsonb, p_delete_ids uuid[] DEFAULT '{}'::uuid[])
RETURNS void
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_move    jsonb;
  v_rows    integer;
  v_expect  integer;
  v_coaches uuid[];
BEGIN
  FOR v_move IN SELECT * FROM jsonb_array_elements(COALESCE(p_moves, '[]'::jsonb)) LOOP
    -- `coach_ids` is optional: present = the slot's coaches become exactly these (first = primary).
    v_coaches := CASE WHEN v_move ? 'coach_ids'
                      THEN ARRAY(SELECT t.value::uuid
                                   FROM jsonb_array_elements_text(v_move->'coach_ids') WITH ORDINALITY AS t(value, n)
                                  ORDER BY t.n)
                 END;
    UPDATE public.class_schedule
       SET day_of_week     = (v_move->>'day_of_week')::integer,
           start_time      = (v_move->>'start_time')::time,
           end_time        = (v_move->>'end_time')::time,
           coach_id        = CASE WHEN v_coaches IS NULL THEN coach_id ELSE v_coaches[1] END,
           extra_coach_ids = CASE WHEN v_coaches IS NULL THEN extra_coach_ids ELSE coalesce(v_coaches[2:], '{}') END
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
