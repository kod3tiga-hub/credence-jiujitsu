-- Staff cancel reasons. booking_cancel_reasons: the reasons a staff cancel picks from, each with its kind
-- 'member_request' (*Member asked*) or 'academy' (*Academy decision*); admins add, rename, reorder and
-- hide, nobody deletes (no policy, no grant). bookings.cancel_kind / cancel_note: a staff cancel writes
-- them, a member's own cancel and the academy's system cancels clear them; cancel_reason keeps a copy of
-- the text, so a rename or hide never changes history. admin_cancel_bookings is the one staff cancel: a
-- reason is required; Member asked within 4 hours of the start is late, Academy decision never.

-- 1. The reason list

CREATE TABLE IF NOT EXISTS public.booking_cancel_reasons (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  context    text NOT NULL DEFAULT 'booking' CONSTRAINT booking_cancel_reasons_context_check CHECK (context IN ('booking')),
  label      text NOT NULL CONSTRAINT booking_cancel_reasons_label_check CHECK (char_length(btrim(label)) BETWEEN 1 AND 80),
  kind       text NOT NULL CONSTRAINT booking_cancel_reasons_kind_check CHECK (kind IN ('member_request', 'academy')),
  sort_order integer NOT NULL DEFAULT 0,
  is_hidden  boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.booking_cancel_reasons IS
  'Reasons a staff cancel picks from. kind = member_request (Member asked) | academy (Academy decision). Admins add, rename, reorder and hide; never deleted. A cancelled booking keeps a copy of the text (bookings.cancel_reason).';

CREATE UNIQUE INDEX IF NOT EXISTS booking_cancel_reasons_label_key
  ON public.booking_cancel_reasons (context, lower(btrim(label)));

DROP TRIGGER IF EXISTS update_booking_cancel_reasons_updated_at ON public.booking_cancel_reasons;
CREATE TRIGGER update_booking_cancel_reasons_updated_at
  BEFORE UPDATE ON public.booking_cancel_reasons
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.booking_cancel_reasons ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read booking cancel reasons" ON public.booking_cancel_reasons;
CREATE POLICY "Admins read booking cancel reasons" ON public.booking_cancel_reasons
  FOR SELECT TO authenticated USING (public.is_admin_account((select auth.uid())));

DROP POLICY IF EXISTS "Moderator select booking_cancel_reasons" ON public.booking_cancel_reasons;
CREATE POLICY "Moderator select booking_cancel_reasons" ON public.booking_cancel_reasons
  FOR SELECT TO authenticated USING (public.moderator_can_write((select auth.uid()), 'bookings'));

DROP POLICY IF EXISTS "Admins add booking cancel reasons" ON public.booking_cancel_reasons;
CREATE POLICY "Admins add booking cancel reasons" ON public.booking_cancel_reasons
  FOR INSERT TO authenticated WITH CHECK (public.is_admin_account((select auth.uid())));

DROP POLICY IF EXISTS "Admins change booking cancel reasons" ON public.booking_cancel_reasons;
CREATE POLICY "Admins change booking cancel reasons" ON public.booking_cancel_reasons
  FOR UPDATE TO authenticated
  USING (public.is_admin_account((select auth.uid())))
  WITH CHECK (public.is_admin_account((select auth.uid())));

-- Hide, never delete: no DELETE policy and no DELETE grant.
REVOKE ALL ON public.booking_cancel_reasons FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.booking_cancel_reasons TO authenticated;
GRANT ALL ON public.booking_cancel_reasons TO service_role;

-- The starting list, in this order.
INSERT INTO public.booking_cancel_reasons (label, kind, sort_order)
SELECT v.label, v.kind, v.sort_order
FROM (VALUES
  ('Can''t attend',                'member_request', 1),
  ('Sick or injured',              'member_request', 2),
  ('Booked the wrong class',       'member_request', 3),
  ('Coach unavailable',            'academy',        4),
  ('Class full',                   'academy',        5),
  ('Booked by mistake (staff)',    'academy',        6),
  ('Class rules (age / package)',  'academy',        7)
) AS v(label, kind, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.booking_cancel_reasons r WHERE r.context = 'booking');

-- 2. The kind and note of a staff cancel

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS cancel_kind text,
  ADD COLUMN IF NOT EXISTS cancel_note text;

ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_cancel_kind_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_cancel_kind_check
  CHECK (cancel_kind IS NULL OR cancel_kind IN ('member_request', 'academy'));
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_cancel_note_check;
ALTER TABLE public.bookings ADD CONSTRAINT bookings_cancel_note_check
  CHECK (cancel_note IS NULL OR char_length(cancel_note) <= 500);

COMMENT ON COLUMN public.bookings.cancel_kind IS
  'Kind of the last staff cancel: member_request (Member asked) | academy (Academy decision). NULL for a member''s own cancel, a system cancel and cancels. Read only with status = cancelled.';
COMMENT ON COLUMN public.bookings.cancel_note IS
  'Optional extra note of the last staff cancel; the member sees it after the reason.';

-- A member's new booking starts with no cancel trace (as in 20261029100000, plus the two new columns).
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

  IF TG_OP = 'INSERT' THEN
    NEW.cancelled_at        := NULL;
    NEW.cancelled_by        := NULL;
    NEW.cancel_reason       := NULL;
    NEW.cancel_kind         := NULL;
    NEW.cancel_note         := NULL;
    NEW.late_cancel         := false;
    NEW.member_cancel_count := 0;
  END IF;

  RETURN NEW;
END;
$$;

-- guard_booking_user_update: kind and note are staff-managed; a member's own cancel clears them
-- (as in 20261029100000, plus the two new columns).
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
  NEW.cancel_kind    := OLD.cancel_kind;
  NEW.cancel_note    := OLD.cancel_note;
  NEW.cancelled_at   := OLD.cancelled_at;
  NEW.checked_in_at  := OLD.checked_in_at;
  NEW.is_manual      := OLD.is_manual;
  NEW.booked_by      := OLD.booked_by;
  NEW.member_cancel_count      := OLD.member_cancel_count;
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
        -- Their own cancel: it replaces the trace of an earlier one and counts toward the limit.
        NEW.cancelled_at        := now();
        NEW.cancelled_by        := auth.uid();
        NEW.cancel_reason       := NULL;
        NEW.cancel_kind         := NULL;
        NEW.cancel_note         := NULL;
        NEW.late_cancel         := false;
        NEW.member_cancel_count := OLD.member_cancel_count + 1;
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
    ELSIF OLD.status = 'cancelled' AND NEW.status = 'confirmed' THEN
      -- Booking it again: the re-book triggers that follow run the member rules, the cancel
      -- limit and the quotas, and write the booker, the time and fresh snapshots.
      NULL;
    ELSE
      -- Marking absent, reversing a check-in, turning a no-show back: staff only.
      NEW.status := OLD.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- A system cancel (session cancelled, slot deleted, guardian link refused) is the academy's, never late,
-- and has no kind or note of a staff cancel (as in 20261029120000, plus the two new columns).
CREATE OR REPLACE FUNCTION public.fn_system_cancel_not_late()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.status = 'cancelled'
     AND OLD.status IS DISTINCT FROM 'cancelled'
     AND current_setting('credence.booking_cancel_source', true) IN ('schedule_deleted', 'session_cancelled', 'guardian_rejected') THEN
    NEW.late_cancel := false;
    NEW.cancel_kind := NULL;
    NEW.cancel_note := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.fn_system_cancel_not_late() IS
  'A cancel by the academy (session cancelled, schedule deleted, guardian link refused) is not late and has no staff cancel kind or note: clears what a re-booked row kept from an earlier cancel.';

-- 3. The staff cancel

-- Status changes other than a cancel (check in, mark absent, undo). A cancel needs a reason, so it has
-- its own function below.
DROP FUNCTION IF EXISTS public.admin_set_booking_status(uuid[], text, text, text, text, boolean);

CREATE OR REPLACE FUNCTION public.admin_set_booking_status(
  p_booking_ids uuid[],
  p_status      text,
  p_only_from   text DEFAULT NULL,
  p_note        text DEFAULT NULL
) RETURNS SETOF uuid
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'bookings') THEN
    RAISE EXCEPTION 'Not permitted: admin access, or a sub-admin grant covering bookings, is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_status = 'cancelled' THEN
    RAISE EXCEPTION 'A cancel needs a reason: use admin_cancel_bookings.' USING ERRCODE = 'check_violation';
  END IF;
  IF p_status NOT IN ('attended', 'no_show', 'confirmed') THEN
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
           checked_in_at = CASE WHEN p_status = 'attended' THEN now() ELSE NULL END
      FROM target t
     WHERE b.id = t.id
    RETURNING b.id, t.from_status
  ),
  logged AS (
    INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
    SELECT c.id,
           auth.uid(),
           CASE p_status
             WHEN 'attended' THEN 'checked_in'
             WHEN 'no_show'  THEN 'marked_absent'
             ELSE 'undo'
           END,
           c.from_status,
           p_status,
           coalesce(
             p_note,
             CASE p_status
               WHEN 'attended' THEN 'Checked in by admin'
               WHEN 'no_show'  THEN 'Marked absent by admin'
               ELSE 'Status reverted by admin'
             END
           )
      FROM changed c
    RETURNING booking_id
  )
  SELECT booking_id FROM logged;
END;
$$;

COMMENT ON FUNCTION public.admin_set_booking_status(uuid[], text, text, text) IS
  'Staff status change other than a cancel (check in, mark absent, undo): the status and its booking_events row in one statement. SECURITY INVOKER: RLS and guard_booking_user_update apply. A cancel goes through admin_cancel_bookings.';

REVOKE ALL ON FUNCTION public.admin_set_booking_status(uuid[], text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_booking_status(uuid[], text, text, text) TO authenticated, service_role;

-- How a kind reads in the history and the admin notice.
CREATE OR REPLACE FUNCTION public.booking_cancel_kind_label(p_kind text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_kind WHEN 'member_request' THEN 'Member asked' WHEN 'academy' THEN 'Academy decision' END;
$$;

-- The staff cancel: a listed reason (p_reason_id) or Other (p_reason + p_kind), an
-- optional note. Late only for Member asked within 4 hours of the start.
CREATE OR REPLACE FUNCTION public.admin_cancel_bookings(
  p_booking_ids uuid[],
  p_reason_id   uuid DEFAULT NULL,
  p_reason      text DEFAULT NULL,
  p_kind        text DEFAULT NULL,
  p_note        text DEFAULT NULL
) RETURNS SETOF uuid
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_reason text;
  v_kind   text;
  v_note   text := nullif(btrim(coalesce(p_note, '')), '');
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'bookings') THEN
    RAISE EXCEPTION 'Not permitted: admin access, or a sub-admin grant covering bookings, is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF p_reason_id IS NOT NULL THEN
    SELECT r.label, r.kind INTO v_reason, v_kind
      FROM public.booking_cancel_reasons r
     WHERE r.id = p_reason_id AND r.context = 'booking' AND NOT r.is_hidden;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That reason is no longer on the list. Pick another reason.' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    v_reason := nullif(btrim(coalesce(p_reason, '')), '');
    v_kind   := p_kind;
  END IF;

  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Pick a reason for the cancel.' USING ERRCODE = 'check_violation';
  END IF;
  IF v_kind IS NULL OR v_kind NOT IN ('member_request', 'academy') THEN
    RAISE EXCEPTION 'Choose whether the member asked or the academy decided.' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(v_reason) > 80 THEN
    RAISE EXCEPTION 'Keep the reason to 80 characters.' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(coalesce(v_note, '')) > 500 THEN
    RAISE EXCEPTION 'Keep the note to 500 characters.' USING ERRCODE = 'check_violation';
  END IF;

  RETURN QUERY
  WITH target AS (
    SELECT b.id, b.status AS from_status, b.schedule_id, b.booking_date, b.class_time_snapshot
      FROM public.bookings b
     WHERE b.id = ANY (p_booking_ids)
       AND b.status IS DISTINCT FROM 'cancelled'
     FOR UPDATE
  ),
  changed AS (
    UPDATE public.bookings b
       SET status        = 'cancelled',
           cancelled_at  = now(),
           cancelled_by  = auth.uid(),
           cancel_reason = v_reason,
           cancel_kind   = v_kind,
           cancel_note   = v_note,
           late_cancel   = v_kind = 'member_request' AND coalesce((
                             SELECT w.starts_at - now() <= interval '4 hours'
                               FROM public.booking_session_window(t.schedule_id, t.booking_date, t.class_time_snapshot) w
                           ), false)
      FROM target t
     WHERE b.id = t.id
    RETURNING b.id, t.from_status
  ),
  logged AS (
    INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
    SELECT c.id, auth.uid(), 'cancelled', c.from_status, 'cancelled',
           v_reason || ' · ' || public.booking_cancel_kind_label(v_kind) || coalesce(' · ' || v_note, '')
      FROM changed c
    RETURNING booking_id
  )
  SELECT booking_id FROM logged;
END;
$$;

COMMENT ON FUNCTION public.admin_cancel_bookings(uuid[], uuid, text, text, text) IS
  'The staff cancel: a listed reason or Other (text + kind) is required, an extra note optional; the reason text is copied onto the booking. Late = Member asked within 4 hours of the start; Academy decision is never late. Writes booking_events in the same statement. SECURITY INVOKER: RLS and the booking guards apply.';

REVOKE ALL ON FUNCTION public.admin_cancel_bookings(uuid[], uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_cancel_bookings(uuid[], uuid, text, text, text) TO authenticated, service_role;

-- 4. Member notices

INSERT INTO public.automation_settings (key, enabled, title, message, category)
VALUES
  ('booking_cancelled_by_academy', true, 'Booking Cancelled by the Academy',
   'The academy cancelled {{whose}} booking for {{class}} on {{date}}. Reason: {{reason}}. You can book another session from the schedule.',
   NULL),
  ('booking_cancelled_on_request', true, 'Booking Cancelled',
   'As you asked, the academy cancelled {{whose}} booking for {{class}} on {{date}}.',
   NULL)
ON CONFLICT (key) DO NOTHING;

-- A notice that names its template takes that template's category - NULL = always delivered. Only a
-- notice without a key is matched on its title (the older producers); otherwise booking_cancelled_on_request
-- ("Booking Cancelled") would be filed under Booking confirmations and dropped by that switch.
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

  IF NEW.category IS NULL THEN
    IF NEW.automation_key IS NOT NULL AND v_key IS NOT NULL THEN
      NEW.category := v_category;
    ELSE
      NEW.category := COALESCE(v_category, public.notification_category_for(NEW.title));
    END IF;
  END IF;
  NEW.automation_key := v_key;

  IF NEW.category IS NOT NULL AND NOT public.notification_pref_on(NEW.user_id, NEW.category) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;

-- The member's notice. A staff cancel (cancel_kind set) sends booking_cancelled_by_academy or
-- booking_cancelled_on_request: "the academy", never the staff member's name; the reason and the
-- note; never "late". A member's own cancel sends booking_cancelled.
CREATE OR REPLACE FUNCTION "public"."notify_booking_cancelled"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_class_name text;
  v_key        text;
  v_child      text;
  v_reason     text;
  v_link       text;
  v jsonb;
BEGIN
  -- A slot deletion (booking_schedule_removed) or a session cancelled for a date
  -- (booking_session_cancelled) sends its own message; a guardian rejection sends guardian_rejected.
  IF current_setting('credence.booking_cancel_source', true) IN ('schedule_deleted', 'session_cancelled', 'guardian_rejected') THEN
    RETURN NEW;
  END IF;
  BEGIN
    IF NEW.status = 'cancelled' AND (OLD.status IS DISTINCT FROM 'cancelled') THEN
      v_key := CASE NEW.cancel_kind
                 WHEN 'academy'        THEN 'booking_cancelled_by_academy'
                 WHEN 'member_request' THEN 'booking_cancelled_on_request'
                 ELSE 'booking_cancelled'
               END;
      IF public.is_automation_enabled(v_key) THEN
        SELECT name INTO v_class_name FROM public.classes WHERE id = NEW.class_id;
        IF NEW.cancel_kind IS NULL THEN
          v := public.render_automation(v_key, jsonb_build_object(
                 'class', COALESCE(v_class_name, 'class'),
                 'date',  to_char(NEW.booking_date, 'Mon DD, YYYY')));
        ELSE
          IF NEW.user_id IS NULL AND NEW.member_id IS NOT NULL THEN
            SELECT split_part(btrim(COALESCE(m.full_name, '')), ' ', 1) INTO v_child FROM public.members m WHERE m.id = NEW.member_id;
          END IF;
          -- the template puts its own full stop after {{reason}}; the note follows the reason
          v_reason := rtrim(btrim(COALESCE(NEW.cancel_reason, '')), '.')
                      || COALESCE(' — ' || rtrim(nullif(btrim(COALESCE(NEW.cancel_note, '')), ''), '.'), '');
          v := public.render_automation(v_key, jsonb_build_object(
                 'class',  COALESCE(v_class_name, NEW.class_name_snapshot, 'class'),
                 'date',   to_char(NEW.booking_date, 'Mon DD, YYYY'),
                 'whose',  CASE WHEN nullif(v_child, '') IS NOT NULL THEN v_child || '''s' ELSE 'your' END,
                 'reason', v_reason));
          v_link := '/user/bookings/' || NEW.id;
        END IF;
        IF (v->>'enabled')::boolean THEN
          -- item_*: the session and date, when the booking is on a slot.
          IF NEW.user_id IS NOT NULL THEN
            INSERT INTO public.notifications (user_id, title, message, link_to, automation_key, item_kind, item_id, item_date)
            VALUES (NEW.user_id, v->>'title', v->>'message', v_link,
                    CASE WHEN NEW.cancel_kind IS NOT NULL THEN v_key END,
                    CASE WHEN NEW.schedule_id IS NOT NULL THEN 'session' END, NEW.schedule_id,
                    CASE WHEN NEW.schedule_id IS NOT NULL THEN NEW.booking_date END);
          ELSIF NEW.member_id IS NOT NULL THEN
            INSERT INTO public.notifications (user_id, title, message, link_to, automation_key, item_kind, item_id, item_date)
            SELECT r.account_id, v->>'title', v->>'message', v_link,
                   CASE WHEN NEW.cancel_kind IS NOT NULL THEN v_key END,
                   CASE WHEN NEW.schedule_id IS NOT NULL THEN 'session' END, NEW.schedule_id,
                   CASE WHEN NEW.schedule_id IS NOT NULL THEN NEW.booking_date END
            FROM public.member_recipient_accounts(NEW.member_id) r;
          END IF;
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END; $$;

-- 5. Admin notice

-- "Rina (Moderator) cancelled Budi's booking · Adults Gi · 30 Oct 2026 · Reason: Coach
-- unavailable"; "Budi cancelled their own booking · …"; a child: "Kiki's booking (child of Andi
-- Wijaya)". To admins and active moderators whose grant covers Bookings, never the person who cancelled.
CREATE OR REPLACE FUNCTION "public"."fn_admin_notify_booking_cancelled"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_actor      uuid := COALESCE(NEW.cancelled_by, auth.uid());
  v_actor_name text;
  v_member     text;
  v_guardians  text;
  v_whose      text;
  v_who        text;
  v_class      text;
  v_title      text;
  v_message    text;
  v_link       text;
BEGIN
  IF NEW.status <> 'cancelled' OR OLD.status = 'cancelled' THEN
    RETURN NEW;
  END IF;
  -- A slot deletion or a session cancelled for a date sends admins one summary instead; a
  -- guardian rejection is the staff member's own action.
  IF current_setting('credence.booking_cancel_source', true) IN ('schedule_deleted', 'session_cancelled', 'guardian_rejected') THEN
    RETURN NEW;
  END IF;

  BEGIN
    IF NEW.user_id IS NOT NULL THEN
      SELECT COALESCE(u.full_name, u.email) INTO v_member FROM public.users u WHERE u.id = NEW.user_id;
    ELSIF NEW.member_id IS NOT NULL THEN
      SELECT m.full_name INTO v_member FROM public.members m WHERE m.id = NEW.member_id;
      SELECT string_agg(COALESCE(u.full_name, u.email), ' & ' ORDER BY COALESCE(u.full_name, u.email))
        INTO v_guardians
        FROM public.guardian_relationships g
        JOIN public.users u ON u.id = g.guardian_account_id
       WHERE g.member_id = NEW.member_id AND g.verification_status = 'verified';
    END IF;
    v_member := COALESCE(nullif(btrim(v_member), ''), 'Someone');
    v_whose  := v_member || '''s booking' || COALESCE(' (child of ' || v_guardians || ')', '');

    IF v_actor IS NOT NULL THEN
      SELECT COALESCE(u.full_name, u.email) INTO v_actor_name FROM public.users u WHERE u.id = v_actor;
    END IF;
    v_actor_name := COALESCE(nullif(btrim(v_actor_name), ''), 'Someone');

    v_who := CASE
      WHEN v_actor IS NULL THEN v_whose || ' was cancelled'
      WHEN NEW.user_id IS NOT NULL AND v_actor = NEW.user_id THEN v_member || ' cancelled their own booking'
      WHEN public.is_admin_account(v_actor) THEN v_actor_name || ' (Admin) cancelled ' || v_whose
      WHEN public.can_write_admin_table(v_actor, 'bookings') THEN v_actor_name || ' (Moderator) cancelled ' || v_whose
      ELSE v_actor_name || ' cancelled ' || v_whose
    END;

    SELECT c.name INTO v_class FROM public.classes c WHERE c.id = NEW.class_id;
    v_class := COALESCE(NEW.class_name_snapshot, v_class, 'a class');

    v_message := v_who || ' · ' || v_class || ' · ' || to_char(NEW.booking_date::date, 'DD Mon YYYY')
      || CASE WHEN nullif(btrim(COALESCE(NEW.cancel_reason, '')), '') IS NOT NULL
              THEN ' · Reason: ' || btrim(NEW.cancel_reason)
                   || COALESCE(' — ' || nullif(btrim(COALESCE(NEW.cancel_note, '')), ''), '')
              ELSE '' END
      || CASE WHEN NEW.late_cancel THEN '. The member''s notice does not say late.' ELSE '' END;
    v_title := CASE WHEN NEW.late_cancel THEN 'Late Cancellation' ELSE 'Booking Cancelled' END;

    v_link := '/admin/bookings?date=' || NEW.booking_date::text
              || CASE WHEN NEW.schedule_id IS NOT NULL THEN '&schedule_id=' || NEW.schedule_id::text ELSE '' END
              || '&view=by_class';

    INSERT INTO public.notifications (user_id, title, message, link_to)
    SELECT r.user_id, v_title, v_message, v_link
      FROM (SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
            UNION
            SELECT ama.user_id FROM public.admin_managed_accounts ama WHERE ama.is_active) r
     WHERE public.can_write_admin_table(r.user_id, 'bookings')
       AND r.user_id IS DISTINCT FROM v_actor;
  EXCEPTION WHEN OTHERS THEN NULL; -- a notice must never undo the cancel
  END;
  RETURN NEW;
END; $$;

-- 6. Activity Log: the reason list

-- The list as one line, in order: "Can't attend (Member asked) · … · Class full (Academy decision, hidden)".
CREATE OR REPLACE FUNCTION public.booking_cancel_reasons_log_text(p_rows jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT string_agg(
           (r ->> 'label') || ' (' || public.booking_cancel_kind_label(r ->> 'kind')
             || CASE WHEN (r ->> 'is_hidden')::boolean THEN ', hidden' ELSE '' END || ')',
           ' · ' ORDER BY (r ->> 'sort_order')::int, r ->> 'label')
  FROM jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r;
$$;

-- One settings_changed entry per save: Before / After of the whole
-- list. A save that inserts and updates in one transaction stays one entry (write_settings_log).
CREATE OR REPLACE FUNCTION public.fn_activity_log_booking_cancel_reasons()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_before jsonb;
  v_after  jsonb;
BEGIN
  SELECT jsonb_agg(to_jsonb(r)) INTO v_after
    FROM public.booking_cancel_reasons r WHERE r.context = 'booking';

  IF TG_OP = 'INSERT' THEN
    SELECT jsonb_agg(to_jsonb(r)) INTO v_before
      FROM public.booking_cancel_reasons r
     WHERE r.context = 'booking' AND r.id NOT IN (SELECT n.id FROM new_rows n);
  ELSE
    SELECT jsonb_agg(x.row) INTO v_before
      FROM (SELECT to_jsonb(r) AS row FROM public.booking_cancel_reasons r
             WHERE r.context = 'booking' AND r.id NOT IN (SELECT n.id FROM new_rows n)
            UNION ALL
            SELECT to_jsonb(o) FROM old_rows o WHERE o.context = 'booking') x;
  END IF;

  PERFORM public.write_settings_log(
    'booking_cancel_reasons', 'Cancel reasons',
    jsonb_build_object('reasons', coalesce(public.booking_cancel_reasons_log_text(v_before), '')),
    jsonb_build_object('reasons', coalesce(public.booking_cancel_reasons_log_text(v_after), '')));
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_activity_log_booking_cancel_reasons() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_activity_log_booking_cancel_reasons_insert ON public.booking_cancel_reasons;
CREATE TRIGGER trg_activity_log_booking_cancel_reasons_insert
  AFTER INSERT ON public.booking_cancel_reasons
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_activity_log_booking_cancel_reasons();

DROP TRIGGER IF EXISTS trg_activity_log_booking_cancel_reasons_update ON public.booking_cancel_reasons;
CREATE TRIGGER trg_activity_log_booking_cancel_reasons_update
  AFTER UPDATE ON public.booking_cancel_reasons
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_activity_log_booking_cancel_reasons();
