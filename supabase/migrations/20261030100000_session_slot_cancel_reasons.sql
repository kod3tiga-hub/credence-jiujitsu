-- Reasons for cancelled sessions and deleted slots. booking_cancel_reasons (name kept) holds one list
-- per context: booking | session | slot | invoice | shop_order | payment_proof; kind only for booking.
-- A date cancelled or a slot deleted from now on needs a reason (trg_*_cancel_reason,
-- trg_cancel_bookings_on_schedule_delete), so a direct client write cannot skip it; started sessions and
-- rows written by another trigger are left alone. The cancelled bookings, the member notices, the staff
-- summaries and the Activity Log carry the reason. A date a Backup Restore puts back as cancelled gets
-- "Restored from a backup", since an old backup file has no reason to give.

-- 1. One reason table, a list per context

ALTER TABLE public.booking_cancel_reasons DROP CONSTRAINT IF EXISTS booking_cancel_reasons_context_check;
ALTER TABLE public.booking_cancel_reasons ADD CONSTRAINT booking_cancel_reasons_context_check
  CHECK (context IN ('booking', 'session', 'slot', 'invoice', 'shop_order', 'payment_proof'));

ALTER TABLE public.booking_cancel_reasons ALTER COLUMN kind DROP NOT NULL;
ALTER TABLE public.booking_cancel_reasons DROP CONSTRAINT IF EXISTS booking_cancel_reasons_kind_check;
ALTER TABLE public.booking_cancel_reasons ADD CONSTRAINT booking_cancel_reasons_kind_check
  CHECK (kind IS NULL OR kind IN ('member_request', 'academy'));
ALTER TABLE public.booking_cancel_reasons DROP CONSTRAINT IF EXISTS booking_cancel_reasons_kind_context_check;
ALTER TABLE public.booking_cancel_reasons ADD CONSTRAINT booking_cancel_reasons_kind_context_check
  CHECK ((context = 'booking') = (kind IS NOT NULL));

COMMENT ON TABLE public.booking_cancel_reasons IS
  'The reasons staff pick when they cancel: one list per context — booking (with kind member_request | academy), session (a date cancelled), slot (a slot deleted), invoice, shop_order, payment_proof. Admins add, rename, reorder and hide; never deleted. A record keeps a copy of the text.';

-- The starting lists, in this order. Seeded before the log trigger below learns the new
-- contexts, so the seed writes no Activity Log entry.
INSERT INTO public.booking_cancel_reasons (context, label, sort_order)
SELECT v.context, v.label, v.sort_order
FROM (VALUES
  ('session', 'Coach unavailable',             1),
  ('session', 'Public holiday',                2),
  ('session', 'Academy event or tournament',   3),
  ('session', 'Venue unavailable',             4),
  ('slot',    'Schedule change',               1),
  ('slot',    'Class moved to another time',   2),
  ('slot',    'Coach no longer available',     3),
  ('slot',    'Class discontinued',            4)
) AS v(context, label, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.booking_cancel_reasons r WHERE r.context = v.context);

-- A moderator reads the list their grant covers; nobody but an admin changes one.
DROP POLICY IF EXISTS "Moderator select booking_cancel_reasons" ON public.booking_cancel_reasons;
CREATE POLICY "Moderator select booking_cancel_reasons" ON public.booking_cancel_reasons
  FOR SELECT TO authenticated USING (
    CASE context
      WHEN 'booking' THEN public.moderator_can_write((select auth.uid()), 'bookings')
      WHEN 'session' THEN public.moderator_can_write((select auth.uid()), 'schedule_overrides')
                       OR public.moderator_can_write((select auth.uid()), 'class_schedule')
      WHEN 'slot'    THEN public.moderator_can_write((select auth.uid()), 'schedule_overrides')
                       OR public.moderator_can_write((select auth.uid()), 'class_schedule')
      ELSE false
    END
  );

-- A list as one line, in order: "Can't attend (Member asked) · …" for bookings, "Public holiday ·
-- Venue unavailable (hidden)" for a list without kinds.
CREATE OR REPLACE FUNCTION public.booking_cancel_reasons_log_text(p_rows jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT string_agg(
           (r ->> 'label')
             || coalesce(' (' || nullif(concat_ws(', ',
                  public.booking_cancel_kind_label(r ->> 'kind'),
                  CASE WHEN (r ->> 'is_hidden')::boolean THEN 'hidden' END), '') || ')', ''),
           ' · ' ORDER BY (r ->> 'sort_order')::int, r ->> 'label')
  FROM jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) r;
$$;

-- What a list is called in the Activity Log. The booking list keeps its original name.
CREATE OR REPLACE FUNCTION public.cancel_reasons_log_subject(p_context text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_context
    WHEN 'booking'       THEN 'Cancel reasons'
    WHEN 'session'       THEN 'Cancel reasons — Session'
    WHEN 'slot'          THEN 'Cancel reasons — Slot'
    WHEN 'invoice'       THEN 'Cancel reasons — Invoice'
    WHEN 'shop_order'    THEN 'Cancel reasons — Shop order'
    WHEN 'payment_proof' THEN 'Cancel reasons — Payment proof'
  END;
$$;

-- One settings_changed entry per save per list: Before / After of
-- that whole list. The booking list keeps entity_type booking_cancel_reasons.
CREATE OR REPLACE FUNCTION public.fn_activity_log_booking_cancel_reasons()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_contexts text[];
  v_context  text;
  v_before   jsonb;
  v_after    jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_contexts := ARRAY(SELECT DISTINCT n.context FROM new_rows n);
  ELSE
    v_contexts := ARRAY(SELECT n.context FROM new_rows n UNION SELECT o.context FROM old_rows o);
  END IF;

  FOREACH v_context IN ARRAY v_contexts LOOP
    SELECT jsonb_agg(to_jsonb(r)) INTO v_after
      FROM public.booking_cancel_reasons r WHERE r.context = v_context;

    IF TG_OP = 'INSERT' THEN
      SELECT jsonb_agg(to_jsonb(r)) INTO v_before
        FROM public.booking_cancel_reasons r
       WHERE r.context = v_context AND r.id NOT IN (SELECT n.id FROM new_rows n);
    ELSE
      SELECT jsonb_agg(x.row) INTO v_before
        FROM (SELECT to_jsonb(r) AS row FROM public.booking_cancel_reasons r
               WHERE r.context = v_context AND r.id NOT IN (SELECT n.id FROM new_rows n)
              UNION ALL
              SELECT to_jsonb(o) FROM old_rows o WHERE o.context = v_context) x;
    END IF;

    PERFORM public.write_settings_log(
      CASE WHEN v_context = 'booking' THEN 'booking_cancel_reasons' ELSE 'cancel_reasons_' || v_context END,
      public.cancel_reasons_log_subject(v_context),
      jsonb_build_object('reasons', coalesce(public.booking_cancel_reasons_log_text(v_before), '')),
      jsonb_build_object('reasons', coalesce(public.booking_cancel_reasons_log_text(v_after), '')));
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_activity_log_booking_cancel_reasons() FROM PUBLIC, anon, authenticated;

-- The reason a cancel was given: a listed one of that context (its text is copied), or Other. NULL when
-- none was given - the caller decides whether one is needed. Refuses a hidden or unknown reason.
CREATE OR REPLACE FUNCTION public.pick_cancel_reason(
  p_context   text,
  p_reason_id uuid,
  p_reason    text,
  p_note      text,
  OUT reason  text,
  OUT note    text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  note := nullif(btrim(coalesce(p_note, '')), '');
  IF p_reason_id IS NOT NULL THEN
    SELECT r.label INTO reason
      FROM public.booking_cancel_reasons r
     WHERE r.id = p_reason_id AND r.context = p_context AND NOT r.is_hidden;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That reason is no longer on the list. Pick another reason.' USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    reason := nullif(btrim(coalesce(p_reason, '')), '');
  END IF;
  IF char_length(coalesce(reason, '')) > 80 THEN
    RAISE EXCEPTION 'Keep the reason to 80 characters.' USING ERRCODE = 'check_violation';
  END IF;
  IF char_length(coalesce(note, '')) > 500 THEN
    RAISE EXCEPTION 'Keep the note to 500 characters.' USING ERRCODE = 'check_violation';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.pick_cancel_reason(text, uuid, text, text) IS
  'The reason of a staff cancel: a listed reason of that context (its label) or Other (typed text), and the optional note. NULL reason when none was given; refuses a hidden or unknown reason.';

REVOKE ALL ON FUNCTION public.pick_cancel_reason(text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pick_cancel_reason(text, uuid, text, text) TO authenticated, service_role;

-- 2. Where the reason lives

ALTER TABLE public.schedule_overrides
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS cancel_note   text,
  ADD COLUMN IF NOT EXISTS cancelled_by  uuid;

ALTER TABLE public.schedule_overrides DROP CONSTRAINT IF EXISTS schedule_overrides_cancel_reason_check;
ALTER TABLE public.schedule_overrides ADD CONSTRAINT schedule_overrides_cancel_reason_check
  CHECK (cancel_reason IS NULL OR char_length(cancel_reason) <= 80);
ALTER TABLE public.schedule_overrides DROP CONSTRAINT IF EXISTS schedule_overrides_cancel_note_check;
ALTER TABLE public.schedule_overrides ADD CONSTRAINT schedule_overrides_cancel_note_check
  CHECK (cancel_note IS NULL OR char_length(cancel_note) <= 500);

COMMENT ON COLUMN public.schedule_overrides.cancel_reason IS
  'Why the date was cancelled: a copy of the picked reason (session list) or Other. Required when a date is cancelled from now on; cleared when it is restored.';
COMMENT ON COLUMN public.schedule_overrides.cancel_note IS 'Optional extra note of the cancel.';
COMMENT ON COLUMN public.schedule_overrides.cancelled_by IS 'Who cancelled the date.';

ALTER TABLE public.class_schedule
  ADD COLUMN IF NOT EXISTS cancel_note  text,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid;

-- cancellation_reason existed unused since the baseline; NOT VALID leaves any old row as it is.
ALTER TABLE public.class_schedule DROP CONSTRAINT IF EXISTS class_schedule_cancellation_reason_check;
ALTER TABLE public.class_schedule ADD CONSTRAINT class_schedule_cancellation_reason_check
  CHECK (cancellation_reason IS NULL OR char_length(cancellation_reason) <= 80) NOT VALID;
ALTER TABLE public.class_schedule DROP CONSTRAINT IF EXISTS class_schedule_cancel_note_check;
ALTER TABLE public.class_schedule ADD CONSTRAINT class_schedule_cancel_note_check
  CHECK (cancel_note IS NULL OR char_length(cancel_note) <= 500);

COMMENT ON COLUMN public.class_schedule.cancellation_reason IS
  'Why a one-date class was switched off: a copy of the picked reason (session list) or Other. Required when one is switched off from now on; cleared when it runs again. Weekly slots do not use it.';
COMMENT ON COLUMN public.class_schedule.cancel_note IS 'Optional extra note of a one-date class switched off.';
COMMENT ON COLUMN public.class_schedule.cancelled_by IS 'Who switched the one-date class off.';

-- A date cancelled from now on needs a reason. Still cancelled = it keeps the reason it was
-- cancelled with; running again = no reason. A row another trigger writes (the past-data freeze) and a
-- session that has started are left alone: they are history, not a cancel.
CREATE OR REPLACE FUNCTION public.fn_session_cancel_reason()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_off     boolean := coalesce(NEW.is_cancelled, false) OR NEW.override_type = 'cancelled';
  v_was_off boolean := TG_OP = 'UPDATE' AND (coalesce(OLD.is_cancelled, false) OR OLD.override_type = 'cancelled');
BEGIN
  IF NOT v_off THEN
    NEW.cancel_reason := NULL;
    NEW.cancel_note   := NULL;
    NEW.cancelled_by  := NULL;
    RETURN NEW;
  END IF;

  NEW.cancel_reason := nullif(btrim(coalesce(NEW.cancel_reason, '')), '');
  NEW.cancel_note   := nullif(btrim(coalesce(NEW.cancel_note, '')), '');
  IF v_was_off THEN
    IF NEW.cancel_reason IS NULL THEN
      NEW.cancel_reason := OLD.cancel_reason;
      NEW.cancel_note   := OLD.cancel_note;
      NEW.cancelled_by  := OLD.cancelled_by;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.cancel_reason IS NULL AND current_setting('credence.restoring', true) = 'on' THEN
    NEW.cancel_reason := 'Restored from a backup';
  END IF;
  IF NEW.cancel_reason IS NULL
     AND pg_trigger_depth() = 1
     AND ((NEW.override_date + coalesce(NEW.start_time, '00:00'::time)) AT TIME ZONE 'Asia/Jakarta') > now() THEN
    RAISE EXCEPTION 'Pick a reason for cancelling this date.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.cancelled_by := coalesce(auth.uid(), NEW.cancelled_by);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_session_cancel_reason ON public.schedule_overrides;
CREATE TRIGGER trg_session_cancel_reason
  BEFORE INSERT OR UPDATE ON public.schedule_overrides
  FOR EACH ROW EXECUTE FUNCTION public.fn_session_cancel_reason();

-- The same for a one-date class switched off. A new one-date class saved switched off holds no booking,
-- so only the switch itself asks for a reason; weekly slots are deactivated, not cancelled.
CREATE OR REPLACE FUNCTION public.fn_one_time_cancel_reason()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF NEW.specific_date IS NULL THEN
    RETURN NEW;
  END IF;
  IF NOT coalesce(NEW.is_cancelled, false) THEN
    NEW.cancellation_reason := NULL;
    NEW.cancel_note         := NULL;
    NEW.cancelled_by        := NULL;
    RETURN NEW;
  END IF;

  NEW.cancellation_reason := nullif(btrim(coalesce(NEW.cancellation_reason, '')), '');
  NEW.cancel_note         := nullif(btrim(coalesce(NEW.cancel_note, '')), '');
  IF TG_OP = 'UPDATE' AND coalesce(OLD.is_cancelled, false) THEN
    IF NEW.cancellation_reason IS NULL THEN
      NEW.cancellation_reason := OLD.cancellation_reason;
      NEW.cancel_note         := OLD.cancel_note;
      NEW.cancelled_by        := OLD.cancelled_by;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.cancellation_reason IS NULL AND current_setting('credence.restoring', true) = 'on' THEN
    NEW.cancellation_reason := 'Restored from a backup';
  END IF;
  IF TG_OP = 'UPDATE'
     AND NEW.cancellation_reason IS NULL
     AND pg_trigger_depth() = 1
     AND ((NEW.specific_date + NEW.start_time) AT TIME ZONE 'Asia/Jakarta') > now() THEN
    RAISE EXCEPTION 'Pick a reason for cancelling this date.' USING ERRCODE = 'check_violation';
  END IF;
  NEW.cancelled_by := coalesce(auth.uid(), NEW.cancelled_by);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_one_time_cancel_reason ON public.class_schedule;
CREATE TRIGGER trg_one_time_cancel_reason
  BEFORE INSERT OR UPDATE ON public.class_schedule
  FOR EACH ROW EXECUTE FUNCTION public.fn_one_time_cancel_reason();

-- Shared: who did it, who is told

-- "Rina (Moderator)", "Andi (Admin)", "Someone" when nobody is signed in (SQL editor, cron).
CREATE OR REPLACE FUNCTION public.staff_actor_label(p_actor uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT coalesce(nullif(btrim((SELECT coalesce(u.full_name, u.email) FROM public.users u WHERE u.id = p_actor)), ''), 'Someone')
         || CASE
              WHEN p_actor IS NULL THEN ''
              WHEN public.is_admin_account(p_actor) THEN ' (Admin)'
              WHEN public.has_role(p_actor, 'moderator'::app_role) THEN ' (Moderator)'
              ELSE ''
            END;
$$;

REVOKE ALL ON FUNCTION public.staff_actor_label(uuid) FROM PUBLIC, anon, authenticated;

-- A schedule cancel's summary: admins and active moderators whose grant covers Schedule or
-- Bookings, never the person who did it (not fn_notify_all_admins).
CREATE OR REPLACE FUNCTION public.notify_schedule_staff(p_title text, p_message text, p_link text, p_actor uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
  INSERT INTO public.notifications (user_id, title, message, link_to)
  SELECT r.user_id, p_title, p_message, p_link
    FROM (SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
          UNION
          SELECT ama.user_id FROM public.admin_managed_accounts ama WHERE ama.is_active) r
   WHERE (public.can_write_admin_table(r.user_id, 'class_schedule')
          OR public.can_write_admin_table(r.user_id, 'schedule_overrides')
          OR public.can_write_admin_table(r.user_id, 'bookings'))
     AND r.user_id IS DISTINCT FROM p_actor;
$$;

REVOKE ALL ON FUNCTION public.notify_schedule_staff(text, text, text, uuid) FROM PUBLIC, anon, authenticated;

-- The reason as the member and the summary read it: "Public holiday - the studio is closed".
CREATE OR REPLACE FUNCTION public.cancel_reason_with_note(p_reason text, p_note text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path TO 'public', 'pg_temp'
AS $$
  SELECT rtrim(btrim(coalesce(p_reason, '')), '.')
         || coalesce(' — ' || rtrim(nullif(btrim(coalesce(p_note, '')), ''), '.'), '');
$$;

-- 3. A session cancelled for a date

-- The academy cancels, so the booking carries the reason, kind academy and the note. One argument list: the old one is dropped.
DROP FUNCTION IF EXISTS public.cancel_session_bookings(uuid, date[], text);

CREATE OR REPLACE FUNCTION public.cancel_session_bookings(
  p_schedule_id uuid,
  p_dates       date[],
  p_class_name  text,
  p_reason      text DEFAULT NULL,
  p_note        text DEFAULT NULL,
  p_actor       uuid DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor     uuid := coalesce(p_actor, auth.uid());
  v_reason    text := coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Class cancelled for this date');
  v_note      text := nullif(btrim(coalesce(p_note, '')), '');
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
             cancel_reason = v_reason,
             cancel_kind   = 'academy',
             cancel_note   = v_note
       WHERE b.id = ANY (v_ids)
         AND b.status = 'confirmed'
      RETURNING b.id, b.user_id, b.booked_by
    ), events AS (
      INSERT INTO public.booking_events (booking_id, actor_id, event_type, from_status, to_status, note)
      SELECT c.id, a.actor_id, 'cancelled', 'confirmed', 'cancelled',
             v_reason || coalesce(' · ' || v_note, '')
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

  -- The member (a child's booking reaches its account and verified guardians). The template has no
  -- category (always sent) and pops up; it links to the booking.
  BEGIN
    INSERT INTO public.notifications (user_id, title, message, link_to, automation_key, item_kind, item_id, item_date)
    SELECT DISTINCT rcp.account_id, m.v->>'title', m.v->>'message', '/user/bookings/' || b.id,
           'booking_session_cancelled', 'session', p_schedule_id, b.booking_date
    FROM public.bookings b
    CROSS JOIN LATERAL (
      SELECT public.render_automation('booking_session_cancelled', jsonb_build_object(
               'class',  COALESCE(b.class_name_snapshot, p_class_name, 'class'),
               'date',   to_char(b.booking_date, 'Mon DD, YYYY'),
               'reason', public.cancel_reason_with_note(v_reason, v_note))) AS v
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

  -- Staff: one summary - who, what, why, how many.
  BEGIN
    SELECT cs.start_time INTO v_start FROM public.class_schedule cs WHERE cs.id = p_schedule_id;
    PERFORM public.notify_schedule_staff(
      'Session Cancelled',
      format('%s cancelled %s · %s · Reason: %s · %s cancelled',
             public.staff_actor_label(v_actor),
             COALESCE(p_class_name, 'a class'),
             concat_ws(' ',
               (SELECT string_agg(to_char(d, 'DD Mon YYYY'), ', ' ORDER BY d) FROM unnest(p_dates) d),
               to_char(v_start, 'HH24:MI')),
             public.cancel_reason_with_note(v_reason, v_note),
             public.count_words(v_count, 'booking')),
      '/admin/bookings?date=' || (SELECT min(d) FROM unnest(p_dates) d)::text
        || '&schedule_id=' || p_schedule_id::text || '&view=by_class',
      v_actor);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Session cancel: admin notification failed: %', SQLERRM;
  END;

  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_session_bookings(uuid, date[], text, text, text, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.fn_cancel_bookings_on_override_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  PERFORM public.cancel_session_bookings(
    NEW.schedule_id,
    ARRAY[NEW.override_date],
    (SELECT c.name FROM public.class_schedule cs JOIN public.classes c ON c.id = cs.class_id
      WHERE cs.id = NEW.schedule_id),
    NEW.cancel_reason,
    NEW.cancel_note,
    NEW.cancelled_by);
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_cancel_bookings_on_one_time_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  PERFORM public.cancel_session_bookings(
    NEW.id,
    ARRAY[NEW.specific_date],
    COALESCE((SELECT c.name FROM public.classes c WHERE c.id = NEW.class_id),
             (SELECT sc.title FROM public.special_classes sc WHERE sc.schedule_id = NEW.id LIMIT 1)),
    NEW.cancellation_reason,
    NEW.cancel_note,
    NEW.cancelled_by);
  RETURN NEW;
END;
$$;

-- CANCEL THIS DATE (This Week's eye, Bookings → This date only, a one-date class's eye): one session on
-- one date, with its reason. A weekly slot gets a cancelling override (or its override for that date is
-- switched off); a one-date class is switched off itself; p_override_id names an override to switch off
-- (an old 'added' one-date class has no slot). Returns the bookings it cancelled.
CREATE OR REPLACE FUNCTION public.cancel_session_date(
  p_schedule_id uuid,
  p_date        date,
  p_reason_id   uuid DEFAULT NULL,
  p_reason      text DEFAULT NULL,
  p_note        text DEFAULT NULL,
  p_override_id uuid DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_pick     record;
  v_slot     public.class_schedule%ROWTYPE;
  v_override uuid;
  v_start    time;
  v_count    integer := 0;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'schedule_overrides') THEN
    RAISE EXCEPTION 'Not permitted: admin access, or a sub-admin grant covering the schedule, is required'
      USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT * INTO v_pick FROM public.pick_cancel_reason('session', p_reason_id, p_reason, p_note);
  IF v_pick.reason IS NULL THEN
    RAISE EXCEPTION 'Pick a reason for cancelling this date.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_schedule_id IS NOT NULL THEN
    SELECT * INTO v_slot FROM public.class_schedule WHERE id = p_schedule_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'This class is no longer on the schedule.' USING ERRCODE = 'no_data_found';
    END IF;
  END IF;

  v_override := p_override_id;
  IF v_override IS NULL AND p_schedule_id IS NOT NULL AND v_slot.specific_date IS NULL THEN
    SELECT id INTO v_override FROM public.schedule_overrides
     WHERE schedule_id = p_schedule_id AND override_date = p_date
     ORDER BY created_at DESC LIMIT 1;
  END IF;

  SELECT coalesce((SELECT o.start_time FROM public.schedule_overrides o WHERE o.id = v_override), v_slot.start_time)
    INTO v_start;
  IF ((p_date + coalesce(v_start, '00:00'::time)) AT TIME ZONE 'Asia/Jakarta') <= now() THEN
    RAISE EXCEPTION 'This session has already started, so it can no longer be changed.' USING ERRCODE = 'check_violation';
  END IF;

  IF p_schedule_id IS NOT NULL THEN
    v_count := public.count_cancellable_session_bookings(p_schedule_id, ARRAY[p_date]);
  END IF;

  IF v_override IS NOT NULL THEN
    UPDATE public.schedule_overrides
       SET is_cancelled = true, cancel_reason = v_pick.reason, cancel_note = v_pick.note
     WHERE id = v_override;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'This date''s change no longer exists. Reload the schedule.' USING ERRCODE = 'no_data_found';
    END IF;
  ELSIF v_slot.specific_date IS NOT NULL THEN
    UPDATE public.class_schedule
       SET is_cancelled = true, cancellation_reason = v_pick.reason, cancel_note = v_pick.note
     WHERE id = p_schedule_id;
  ELSE
    INSERT INTO public.schedule_overrides
      (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
       room, is_cancelled, training_format, override_type, cancel_reason, cancel_note)
    VALUES
      (v_slot.id, p_date, v_slot.class_id, v_slot.coach_id, coalesce(v_slot.extra_coach_ids, '{}'),
       v_slot.start_time, v_slot.end_time, v_slot.room, true, v_slot.training_format, 'cancelled',
       v_pick.reason, v_pick.note);
  END IF;

  RETURN v_count;
END;
$$;

COMMENT ON FUNCTION public.cancel_session_date(uuid, date, uuid, text, text, uuid) IS
  'CANCEL THIS DATE: cancels one session on one date with a reason from the session list (or Other) and an optional note; its bookings are cancelled by the triggers and carry the reason. Returns the bookings counted as cancellable. SECURITY INVOKER: RLS applies.';

REVOKE ALL ON FUNCTION public.cancel_session_date(uuid, date, uuid, text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_session_date(uuid, date, uuid, text, text, uuid) TO authenticated, service_role;

-- save_session_override (as in 20261029150000) + the reason: a session cancelled on its dates (Active
-- unchecked) and the classes REPLACE CLASS cancels carry it. p_move = a This Week move to another day:
-- the old date is cancelled as "Moved to another day" without asking, and only while nobody is booked
-- on it.
DROP FUNCTION IF EXISTS public.save_session_override(date[], jsonb, uuid, uuid, jsonb);

CREATE OR REPLACE FUNCTION public.save_session_override(
  p_dates             date[],
  p_session           jsonb,
  p_schedule_id       uuid DEFAULT NULL,
  p_added_override_id uuid DEFAULT NULL,
  p_replace           jsonb DEFAULT '[]'::jsonb,
  p_reason_id         uuid DEFAULT NULL,
  p_reason            text DEFAULT NULL,
  p_note              text DEFAULT NULL,
  p_move              boolean DEFAULT false
) RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_class     uuid    := nullif(p_session->>'class_id', '')::uuid;
  v_coach_ids uuid[]  := ARRAY(SELECT jsonb_array_elements_text(coalesce(p_session->'coach_ids', '[]'::jsonb))::uuid);
  v_start     time    := nullif(p_session->>'start_time', '')::time;
  v_end       time    := nullif(p_session->>'end_time', '')::time;
  v_room      text    := nullif(btrim(coalesce(p_session->>'room', '')), '');
  v_cancelled boolean := coalesce((p_session->>'is_cancelled')::boolean, false);
  v_format    text    := nullif(p_session->>'training_format', '');
  v_pick      record;
  v_reason    text;
  v_note      text;
  v_item      jsonb;
  v_date      date;
  v_existing  uuid;
  v_current   uuid;
  v_booked    int;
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

  -- The reason. A cancel without one is refused by trg_session_cancel_reason /
  -- trg_one_time_cancel_reason, so a date that was already cancelled keeps its own.
  IF p_move THEN
    v_reason := 'Moved to another day';
  ELSE
    SELECT * INTO v_pick FROM public.pick_cancel_reason('session', p_reason_id, p_reason, p_note);
    v_reason := v_pick.reason;
    v_note := v_pick.note;
  END IF;

  -- a date's class changes only while nobody is booked on it (a cancellation is not a
  -- class change: it cancels the bookings, and asks first).
  IF p_schedule_id IS NOT NULL AND NOT v_cancelled THEN
    FOREACH v_date IN ARRAY p_dates LOOP
      SELECT coalesce(o.class_id, cs.class_id) INTO v_current
        FROM public.class_schedule cs
        LEFT JOIN LATERAL (
          SELECT ov.class_id FROM public.schedule_overrides ov
           WHERE ov.schedule_id = cs.id AND ov.override_date = v_date
           ORDER BY ov.created_at DESC LIMIT 1
        ) o ON true
       WHERE cs.id = p_schedule_id;
      CONTINUE WHEN v_current IS NOT DISTINCT FROM v_class;
      IF EXISTS (SELECT 1 FROM public.special_classes WHERE schedule_id = p_schedule_id AND session_date = v_date) THEN
        RAISE EXCEPTION 'This is a special class. Edit it to change the class.' USING ERRCODE = 'check_violation';
      END IF;
      v_booked := public.count_cancellable_session_bookings(p_schedule_id, ARRAY[v_date]);
      IF v_booked > 0 THEN
        RAISE EXCEPTION '% booked this session. Cancel this date or pick another session.', public.count_words(v_booked, 'member')
          USING ERRCODE = 'check_violation';
      END IF;
    END LOOP;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(coalesce(p_replace, '[]'::jsonb)) LOOP
    -- A move to another day cancels nobody's booking.
    IF p_move THEN
      v_booked := public.count_cancellable_session_bookings(
        coalesce(nullif(v_item->>'schedule_id', '')::uuid,
                 (SELECT o.schedule_id FROM public.schedule_overrides o WHERE o.id = nullif(v_item->>'override_id', '')::uuid)),
        ARRAY[(v_item->>'date')::date]);
      IF coalesce(v_booked, 0) > 0 THEN
        RAISE EXCEPTION '% booked this session. Cancel this date first, or move it within its day.', public.count_words(v_booked, 'member')
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    IF nullif(v_item->>'override_id', '') IS NOT NULL THEN
      UPDATE public.schedule_overrides
         SET override_type = 'cancelled', is_cancelled = true, cancel_reason = v_reason, cancel_note = v_note
       WHERE id = (v_item->>'override_id')::uuid;
    ELSE
      INSERT INTO public.schedule_overrides
        (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
         room, is_cancelled, training_format, override_type, cancel_reason, cancel_note)
      SELECT cs.id, (v_item->>'date')::date, cs.class_id, cs.coach_id, coalesce(cs.extra_coach_ids, '{}'),
             cs.start_time, cs.end_time, cs.room, true, cs.training_format, 'cancelled', v_reason, v_note
        FROM public.class_schedule cs
       WHERE cs.id = (v_item->>'schedule_id')::uuid;
    END IF;
  END LOOP;

  IF p_move THEN
    v_reason := NULL;  -- the moved session itself runs
    v_note := NULL;
  END IF;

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
               is_cancelled = v_cancelled, training_format = v_format, override_type = 'modified',
               cancel_reason = v_reason, cancel_note = v_note
         WHERE id = v_existing;
      ELSE
        INSERT INTO public.schedule_overrides
          (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
           room, is_cancelled, training_format, override_type, cancel_reason, cancel_note)
        VALUES
          (p_schedule_id, v_date, v_class, v_coach_ids[1], coalesce(v_coach_ids[2:], '{}'), v_start, v_end,
           v_room, v_cancelled, v_format, 'modified', v_reason, v_note);
      END IF;
    END LOOP;

  ELSIF p_added_override_id IS NOT NULL THEN
    FOR v_i IN 1 .. array_length(p_dates, 1) LOOP
      IF v_i = 1 THEN
        UPDATE public.schedule_overrides
           SET override_date = p_dates[1], class_id = v_class, coach_id = v_coach_ids[1],
               extra_coach_ids = coalesce(v_coach_ids[2:], '{}'),
               start_time = v_start, end_time = v_end, room = v_room,
               is_cancelled = v_cancelled, training_format = v_format, override_type = 'added',
               cancel_reason = v_reason, cancel_note = v_note
         WHERE id = p_added_override_id;
        IF NOT FOUND THEN
          RAISE EXCEPTION 'The class being edited no longer exists.' USING ERRCODE = 'no_data_found';
        END IF;
      ELSE
        INSERT INTO public.schedule_overrides
          (schedule_id, override_date, class_id, coach_id, extra_coach_ids, start_time, end_time,
           room, is_cancelled, training_format, override_type, cancel_reason, cancel_note)
        VALUES
          (NULL, p_dates[v_i], v_class, v_coach_ids[1], coalesce(v_coach_ids[2:], '{}'), v_start, v_end,
           v_room, v_cancelled, v_format, 'added', v_reason, v_note);
      END IF;
    END LOOP;

  ELSE
    INSERT INTO public.class_schedule
      (class_id, coach_id, extra_coach_ids, specific_date, day_of_week, start_time, end_time,
       room, is_cancelled, is_recurring, training_format, cancellation_reason, cancel_note)
    VALUES
      (v_class, v_coach_ids[1], coalesce(v_coach_ids[2:], '{}'), p_dates[1], extract(dow FROM p_dates[1])::int,
       v_start, v_end, v_room, v_cancelled, false, v_format, v_reason, v_note);
  END IF;
END;
$$;

COMMENT ON FUNCTION public.save_session_override(date[], jsonb, uuid, uuid, jsonb, uuid, text, text, boolean) IS
  'This Week save (one transaction): the classes REPLACE CLASS cancels, then the session on its dates. A cancel carries a reason from the session list or Other; p_move records a move to another day as "Moved to another day" and is refused while anyone is booked on the old date. SECURITY INVOKER.';

REVOKE ALL ON FUNCTION public.save_session_override(date[], jsonb, uuid, uuid, jsonb, uuid, text, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_session_override(date[], jsonb, uuid, uuid, jsonb, uuid, text, text, boolean) TO authenticated, service_role;

-- 4. A slot deleted

-- Deleting a slot cancels its upcoming bookings. It needs a reason when it cancels at
-- least one: the delete RPCs set it for the transaction (credence.slot_delete_reason / _note);
-- without one the delete is refused, so a direct client delete cannot skip it.
CREATE OR REPLACE FUNCTION public.fn_cancel_bookings_on_schedule_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor     uuid := auth.uid();
  v_reason    text := nullif(btrim(coalesce(current_setting('credence.slot_delete_reason', true), '')), '');
  v_note      text := nullif(btrim(coalesce(current_setting('credence.slot_delete_note', true), '')), '');
  v_ids       uuid[];
  v_cancelled uuid[];
  v_count     integer;
  v_class     text;
  v_when      text;
  v_first     date;
BEGIN
  SELECT array_agg(id) INTO v_ids
  FROM public.schedule_cancellable_booking_ids(ARRAY[OLD.id]) AS id;

  IF v_ids IS NULL THEN
    RETURN OLD;
  END IF;

  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'Pick a reason: deleting this slot cancels %.', public.count_words(cardinality(v_ids), 'upcoming booking')
      USING ERRCODE = 'check_violation';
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
             cancel_reason = v_reason,
             cancel_kind   = 'academy',
             cancel_note   = v_note,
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
             v_reason || coalesce(' · ' || v_note, '')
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

  -- The member (a child's booking goes to its account and verified guardians, as
  -- notify_booking_cancelled does): the reason, no category, a pop-up. A notification failure never
  -- blocks the delete.
  BEGIN
    INSERT INTO public.notifications (user_id, title, message, link_to, automation_key, item_kind, item_id, item_date)
    SELECT DISTINCT rcp.account_id, m.v->>'title', m.v->>'message', '/user/bookings/' || b.id,
           'booking_schedule_removed', 'session', OLD.id, b.booking_date
    FROM public.bookings b
    CROSS JOIN LATERAL (
      SELECT public.render_automation('booking_schedule_removed', jsonb_build_object(
               'class',  COALESCE(b.class_name_snapshot,
                                  (SELECT c.name FROM public.classes c WHERE c.id = OLD.class_id),
                                  'class'),
               'date',   to_char(b.booking_date, 'Mon DD, YYYY'),
               'reason', public.cancel_reason_with_note(v_reason, v_note))) AS v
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

  -- Staff: one summary for the slot - who, what, why, how many; opens Bookings on the first date.
  BEGIN
    v_class := COALESCE(
      (SELECT c.name FROM public.classes c WHERE c.id = OLD.class_id),
      (SELECT b.class_name_snapshot FROM public.bookings b WHERE b.id = v_cancelled[1]),
      'a class');
    v_when := CASE
      WHEN OLD.specific_date IS NOT NULL THEN to_char(OLD.specific_date, 'DD Mon YYYY')
      ELSE (ARRAY['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'])[OLD.day_of_week + 1]
    END;
    SELECT min(b.booking_date) INTO v_first FROM public.bookings b WHERE b.id = ANY (v_cancelled);
    PERFORM public.notify_schedule_staff(
      'Schedule Deleted',
      format('%s deleted %s · %s · Reason: %s · %s cancelled',
             public.staff_actor_label(v_actor),
             v_class,
             concat_ws(' ', v_when, to_char(OLD.start_time, 'HH24:MI')),
             public.cancel_reason_with_note(v_reason, v_note),
             public.count_words(v_count, 'upcoming booking')),
      '/admin/bookings?date=' || v_first::text || '&view=by_class',
      v_actor);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'Schedule delete: admin notification failed: %', SQLERRM;
  END;

  RETURN OLD;
END;
$$;

-- Deletes schedule slots with the reason the delete trigger needs when bookings are cancelled (a listed
-- slot reason or Other, optional note). Returns how many were deleted. SECURITY INVOKER: deleting a
-- slot stays admin-only (RLS), so a moderator deletes nothing.
CREATE OR REPLACE FUNCTION public.admin_delete_schedule_slots(
  p_ids       uuid[],
  p_reason_id uuid DEFAULT NULL,
  p_reason    text DEFAULT NULL,
  p_note      text DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_pick record;
  v_rows integer;
BEGIN
  SELECT * INTO v_pick FROM public.pick_cancel_reason('slot', p_reason_id, p_reason, p_note);

  PERFORM set_config('credence.slot_delete_reason', coalesce(v_pick.reason, ''), true);
  PERFORM set_config('credence.slot_delete_note', coalesce(v_pick.note, ''), true);
  BEGIN
    DELETE FROM public.class_schedule WHERE id = ANY (coalesce(p_ids, '{}'));
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('credence.slot_delete_reason', '', true);
    PERFORM set_config('credence.slot_delete_note', '', true);
    RAISE;
  END;
  PERFORM set_config('credence.slot_delete_reason', '', true);
  PERFORM set_config('credence.slot_delete_note', '', true);
  RETURN v_rows;
END;
$$;

COMMENT ON FUNCTION public.admin_delete_schedule_slots(uuid[], uuid, text, text) IS
  'Deletes schedule slots. A delete that cancels upcoming bookings needs a reason from the slot list (or Other); the bookings, the members'' notice, the staff summary and the Activity Log carry it. Returns the slots deleted. SECURITY INVOKER: admin-only by RLS.';

REVOKE ALL ON FUNCTION public.admin_delete_schedule_slots(uuid[], uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_schedule_slots(uuid[], uuid, text, text) TO authenticated, service_role;

-- save_schedule_moves (as in 20261029150000) with each replaced slot's reason: p_deletes is
-- [{id, reason_id?, reason?, note?}] (REPLACE SLOT comes with *Schedule change* picked).
DROP FUNCTION IF EXISTS public.save_schedule_moves(jsonb, uuid[]);

CREATE OR REPLACE FUNCTION public.save_schedule_moves(p_moves jsonb, p_deletes jsonb DEFAULT '[]'::jsonb)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_move    jsonb;
  v_rows    integer;
  v_deleted integer := 0;
  v_expect  integer;
  v_coaches uuid[];
  v_class   uuid;
  v_booked  integer;
BEGIN
  FOR v_move IN SELECT * FROM jsonb_array_elements(COALESCE(p_moves, '[]'::jsonb)) LOOP
    -- `coach_ids` is optional: present = the slot's coaches become exactly these (first = primary).
    v_coaches := CASE WHEN v_move ? 'coach_ids'
                      THEN ARRAY(SELECT t.value::uuid
                                   FROM jsonb_array_elements_text(v_move->'coach_ids') WITH ORDINALITY AS t(value, n)
                                  ORDER BY t.n)
                 END;
    -- `class_id` is optional too: refused while the slot has an upcoming live booking.
    v_class := CASE WHEN v_move ? 'class_id' THEN nullif(v_move->>'class_id', '')::uuid END;
    IF v_move ? 'class_id' AND EXISTS (
      SELECT 1 FROM public.class_schedule
       WHERE id = (v_move->>'id')::uuid AND class_id IS DISTINCT FROM v_class
    ) THEN
      IF v_class IS NULL THEN
        RAISE EXCEPTION 'Please select a class.' USING ERRCODE = 'check_violation';
      END IF;
      -- The counting function is SECURITY DEFINER: under this INVOKER function a moderator sees no bookings.
      v_booked := public.count_cancellable_schedule_bookings(ARRAY[(v_move->>'id')::uuid]);
      IF v_booked > 0 THEN
        RAISE EXCEPTION '% on this slot. Cancel them or add the class in another slot.', public.count_words(v_booked, 'upcoming booking')
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;

    UPDATE public.class_schedule
       SET day_of_week     = (v_move->>'day_of_week')::integer,
           start_time      = (v_move->>'start_time')::time,
           end_time        = (v_move->>'end_time')::time,
           coach_id        = CASE WHEN v_coaches IS NULL THEN coach_id ELSE v_coaches[1] END,
           extra_coach_ids = CASE WHEN v_coaches IS NULL THEN extra_coach_ids ELSE coalesce(v_coaches[2:], '{}') END,
           class_id        = CASE WHEN v_move ? 'class_id' THEN v_class ELSE class_id END
     WHERE id = (v_move->>'id')::uuid;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      RAISE EXCEPTION 'Schedule slot % could not be updated', v_move->>'id' USING ERRCODE = '42501';
    END IF;
  END LOOP;

  SELECT count(DISTINCT d->>'id') INTO v_expect FROM jsonb_array_elements(COALESCE(p_deletes, '[]'::jsonb)) d;
  FOR v_move IN SELECT * FROM jsonb_array_elements(COALESCE(p_deletes, '[]'::jsonb)) LOOP
    v_deleted := v_deleted + public.admin_delete_schedule_slots(
      ARRAY[(v_move->>'id')::uuid],
      nullif(v_move->>'reason_id', '')::uuid,
      v_move->>'reason',
      v_move->>'note');
  END LOOP;
  IF v_deleted <> v_expect THEN
    RAISE EXCEPTION 'Only % of % replaced slots could be deleted', v_deleted, v_expect USING ERRCODE = '42501';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.save_schedule_moves(jsonb, jsonb) IS
  'Saves the Schedule Manager''s pending moves and deletes the slots they replace, in one transaction; each replaced slot carries its reason. SECURITY INVOKER.';

REVOKE ALL ON FUNCTION public.save_schedule_moves(jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_schedule_moves(jsonb, jsonb) TO authenticated, service_role;

-- DELETE CLASS: its slots go with it (ON DELETE CASCADE), and their upcoming bookings are cancelled -
-- with the reason picked once for all of them. Returns 1 when the class was deleted. SECURITY INVOKER:
-- admin-only by RLS.
CREATE OR REPLACE FUNCTION public.admin_delete_class(
  p_class_id  uuid,
  p_reason_id uuid DEFAULT NULL,
  p_reason    text DEFAULT NULL,
  p_note      text DEFAULT NULL
) RETURNS integer
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_pick record;
  v_rows integer;
BEGIN
  SELECT * INTO v_pick FROM public.pick_cancel_reason('slot', p_reason_id, p_reason, p_note);

  PERFORM set_config('credence.slot_delete_reason', coalesce(v_pick.reason, ''), true);
  PERFORM set_config('credence.slot_delete_note', coalesce(v_pick.note, ''), true);
  BEGIN
    DELETE FROM public.classes WHERE id = p_class_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
  EXCEPTION WHEN OTHERS THEN
    PERFORM set_config('credence.slot_delete_reason', '', true);
    PERFORM set_config('credence.slot_delete_note', '', true);
    RAISE;
  END;
  PERFORM set_config('credence.slot_delete_reason', '', true);
  PERFORM set_config('credence.slot_delete_note', '', true);
  RETURN v_rows;
END;
$$;

COMMENT ON FUNCTION public.admin_delete_class(uuid, uuid, text, text) IS
  'DELETE CLASS: deletes the class and, by cascade, its slots; a reason from the slot list (or Other) is needed when that cancels upcoming bookings. Returns 1 when deleted. SECURITY INVOKER: admin-only by RLS.';

REVOKE ALL ON FUNCTION public.admin_delete_class(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_class(uuid, uuid, text, text) TO authenticated, service_role;

-- 5. The academy's cancel keeps its reason

-- A cancel by the academy is never late. The session and slot cancels write their reason, kind and note
-- themselves; only the guardian refusal still clears what a re-booked row kept.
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
    IF current_setting('credence.booking_cancel_source', true) = 'guardian_rejected' THEN
      NEW.cancel_kind := NULL;
      NEW.cancel_note := NULL;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.fn_system_cancel_not_late() IS
  'A cancel by the academy (session cancelled, schedule deleted, guardian link refused) is not late. The session and slot cancels carry their own reason, kind academy and note; a guardian refusal clears the kind and note a re-booked row kept.';

-- 6. Member notices: the reason, always sent

UPDATE public.automation_settings
   SET message = 'Your booking for {{class}} on {{date}} has been cancelled because the class will not run that day. Reason: {{reason}}. You can book another class anytime from the schedule.'
 WHERE key = 'booking_session_cancelled'
   AND message = 'Your booking for {{class}} on {{date}} has been cancelled because the class will not run that day. You can book another class anytime from the schedule.';

UPDATE public.automation_settings
   SET message = 'Your booking for {{class}} on {{date}} has been cancelled because the class was removed from the schedule. Reason: {{reason}}. You can rebook anytime from the schedule.'
 WHERE key = 'booking_schedule_removed'
   AND message = 'Your booking for {{class}} on {{date}} has been cancelled because the class was removed from the schedule. You can rebook anytime from the schedule.';

-- No category, so a member's Schedule changes switch never drops them.
UPDATE public.automation_settings
   SET category = NULL
 WHERE key IN ('booking_session_cancelled', 'booking_schedule_removed');

-- 7. Activity Log: the reason on the Schedule rows

-- As in 20261029210000, plus " · Reason: …" on a cancelled date and the reason in the details.
CREATE OR REPLACE FUNCTION public.fn_activity_log_override()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  v_why       text;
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
  -- Why a date is cancelled: only a write that leaves it cancelled has one.
  v_why := CASE WHEN TG_OP <> 'DELETE' AND NEW.cancel_reason IS NOT NULL
                THEN ' · Reason: ' || public.cancel_reason_with_note(NEW.cancel_reason, NEW.cancel_note) END;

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
    IF v_action = 'one_time_class_cancelled' THEN
      v_message := v_message || coalesce(v_why, '');
    END IF;
    PERFORM public.write_schedule_log(v_action, 'schedule_overrides', v_row.id, v_message, jsonb_build_object(
      'session_date', v_row.override_date, 'subject', public.schedule_log_class_name(v_class),
      'reason', CASE WHEN v_action = 'one_time_class_cancelled' THEN NEW.cancel_reason END,
      'note', CASE WHEN v_action = 'one_time_class_cancelled' THEN NEW.cancel_note END,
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
  IF v_action = 'session_cancelled' THEN
    v_message := v_message || coalesce(v_why, '');
  END IF;

  PERFORM public.write_schedule_log(v_action, 'schedule_overrides', v_row.id, v_message, jsonb_build_object(
    'schedule_id', v_row.schedule_id, 'session_date', v_row.override_date,
    'subject', public.schedule_log_class_name(v_class),
    'bookings_cancelled', v_cancelled,
    'reason', CASE WHEN v_action = 'session_cancelled' THEN NEW.cancel_reason END,
    'note', CASE WHEN v_action = 'session_cancelled' THEN NEW.cancel_note END,
    'before', v_changes -> 'before', 'after', v_changes -> 'after'));
  RETURN NULL;
END;
$function$;

-- As in 20261029210000, plus the reason when a one-date class (or a special class's session) is
-- switched off.
CREATE OR REPLACE FUNCTION public.fn_activity_log_slot()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  -- Why it was switched off.
  IF v_action LIKE '%_cancelled' AND NOT v_weekly AND NEW.cancellation_reason IS NOT NULL THEN
    v_message := v_message || ' · Reason: ' || public.cancel_reason_with_note(NEW.cancellation_reason, NEW.cancel_note);
  END IF;

  PERFORM public.write_schedule_log(v_action, 'class_schedule', NEW.id, v_message, jsonb_build_object(
    'schedule_id', NEW.id, 'session_date', NEW.specific_date,
    'subject', coalesce(v_special.title, public.schedule_log_class_name(NEW.class_id)),
    'bookings_cancelled', v_cancelled,
    'reason', CASE WHEN v_action LIKE '%_cancelled' AND NOT v_weekly THEN NEW.cancellation_reason END,
    'note', CASE WHEN v_action LIKE '%_cancelled' AND NOT v_weekly THEN NEW.cancel_note END,
    'before', v_changes -> 'before', 'after', v_changes -> 'after'));
  RETURN NULL;
END;
$function$;

-- As in 20261029210000, plus the reason the delete was given (set by the delete RPCs).
CREATE OR REPLACE FUNCTION public.fn_activity_log_slot_delete()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_special   public.special_classes;
  v_cancelled integer;
  v_kind      text;
  v_message   text;
  v_reason    text := nullif(btrim(coalesce(current_setting('credence.slot_delete_reason', true), '')), '');
  v_note      text := nullif(btrim(coalesce(current_setting('credence.slot_delete_note', true), '')), '');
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
         ELSE 'no upcoming bookings' END)
    || CASE WHEN v_reason IS NOT NULL THEN ' · Reason: ' || public.cancel_reason_with_note(v_reason, v_note) ELSE '' END;

  PERFORM public.write_schedule_log(v_kind, 'class_schedule', OLD.id, v_message, jsonb_build_object(
    'schedule_id', OLD.id, 'session_date', OLD.specific_date,
    'subject', coalesce(v_special.title, public.schedule_log_class_name(OLD.class_id)),
    'bookings_cancelled', v_cancelled,
    'reason', v_reason, 'note', v_note,
    'before', public.schedule_log_slot_state(OLD), 'after', '{}'::jsonb));
  RETURN OLD;
END;
$function$;

-- 9. Backup Restore marks its transaction

-- As in the baseline, plus credence.restoring (a cancelled date put back gets a fixed reason).
CREATE OR REPLACE FUNCTION public.admin_restore_tables(p_tables jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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

  -- a date this restore puts back as cancelled gets the fixed reason "Restored from a
  -- backup" (trg_session_cancel_reason / trg_one_time_cancel_reason), so an old file is not refused.
  PERFORM set_config('credence.restoring', 'on', true);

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

  PERFORM set_config('credence.restoring', '', true);
  RETURN v_result;
END;
$function$;
