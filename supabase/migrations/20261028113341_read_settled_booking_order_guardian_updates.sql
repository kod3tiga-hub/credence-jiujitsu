-- Booking and guardian-link notices link to a general page (`/user/schedule`, `/user/family`), so
-- nothing could tell which item one was about. They now record it in three new columns:
--  item_kind = 'session'       item_id = class_schedule id   item_date = the session date
--  item_kind = 'guardian_link' item_id = guardian_relationships id
-- `link_to` is unchanged, so the pop-up button still leads to the same place. Shop orders need no
-- column: their notices already name the order in `link_to` (`shop_order_link`).
-- Old notices have no item and stay as they are.
--
-- What then counts as read (only `is_read` changes; notifications are never deleted):
--  * Outcome, session: "Class Restored" ↔ "Class Cancelled" for the same person, session and date
--    (trg_read_replaced_session_notifications). Two plain changes (new time, then new coach) both stay.
--  * Outcome, guardian: the link verified → its "Guardian not verified" (fn_notify_guardian_link_decided).
--  * Outcome / dealt with, order: cancelled, expired or collected → its "Ready for pickup"; the order
--    moving on after a denied proof → its "Payment not accepted" (trg_read_settled_order_notifications).
--  * Dealt with, session: every session notice once its date has passed (Jakarta), by the daily
--    pg_cron job read-past-session-notifications at 00:01 WIB.
--
-- The producers below are copied from the baseline; only their notifications INSERT changes.

ALTER TABLE public.notifications
  ADD COLUMN item_kind text,
  ADD COLUMN item_id   uuid,
  ADD COLUMN item_date date,
  ADD CONSTRAINT notifications_item_check CHECK (
       (item_kind IS NULL AND item_id IS NULL AND item_date IS NULL)
    OR (item_kind = 'session' AND item_id IS NOT NULL AND item_date IS NOT NULL)
    OR (item_kind = 'guardian_link' AND item_id IS NOT NULL AND item_date IS NULL));

COMMENT ON COLUMN public.notifications.item_kind IS
  'What the notice is about, when its link_to is a general page: ''session'' (item_id = class_schedule id, item_date = session date) or ''guardian_link'' (item_id = guardian_relationships id). Lets an outcome or the date passing mark it read.';
COMMENT ON COLUMN public.notifications.item_id IS 'See item_kind. No foreign key: a notice outlives a deleted slot.';
COMMENT ON COLUMN public.notifications.item_date IS 'See item_kind. For a recurring change, the last booked date it touched for that person.';

CREATE INDEX idx_notifications_item ON public.notifications (item_id, item_date) WHERE item_kind IS NOT NULL;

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

  -- The notice names its session and date (item_*), so an outcome or the date passing can read it.
  INSERT INTO notifications (user_id, title, message, item_kind, item_id, item_date)
  SELECT DISTINCT recip.account_id, v_title, v_message, 'session', NEW.schedule_id, NEW.override_date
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

  -- One notice per person, naming the slot and the last booked date it touches (item_*): a
  -- recurring change is dealt with once every session it changed for that person has passed.
  INSERT INTO notifications (user_id, title, message, item_kind, item_id, item_date)
  SELECT recip.account_id, v_title, v_message, 'session', NEW.id, max(b.booking_date)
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
    )
  GROUP BY recip.account_id;

  RETURN NEW;
END;
$$;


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
    INSERT INTO public.notifications (user_id, title, message, automation_key, category, item_kind, item_id, item_date)
    SELECT DISTINCT rcp.account_id, m.v->>'title', m.v->>'message',
           'booking_session_cancelled', 'schedule_changes', 'session', p_schedule_id, b.booking_date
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
    INSERT INTO public.notifications (user_id, title, message, item_kind, item_id, item_date)
    SELECT DISTINCT rcp.account_id, m.v->>'title', m.v->>'message', 'session', OLD.id, b.booking_date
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
        -- item_*: the session and date, when the booking is on a slot.
        IF NEW.user_id IS NOT NULL THEN
          INSERT INTO public.notifications (user_id, title, message, item_kind, item_id, item_date)
          VALUES (NEW.user_id, v->>'title', v->>'message',
                  CASE WHEN NEW.schedule_id IS NOT NULL THEN 'session' END, NEW.schedule_id,
                  CASE WHEN NEW.schedule_id IS NOT NULL THEN NEW.booking_date END);
        ELSIF NEW.member_id IS NOT NULL THEN
          INSERT INTO public.notifications (user_id, title, message, item_kind, item_id, item_date)
          SELECT r.account_id, v->>'title', v->>'message',
                 CASE WHEN NEW.schedule_id IS NOT NULL THEN 'session' END, NEW.schedule_id,
                 CASE WHEN NEW.schedule_id IS NOT NULL THEN NEW.booking_date END
          FROM public.member_recipient_accounts(NEW.member_id) r;
        END IF;
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END; $$;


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
        INSERT INTO public.notifications (user_id, title, message, link_to, automation_key, item_kind, item_id)
        VALUES (NEW.guardian_account_id, v->>'title', v->>'message', '/user/family', v_key, 'guardian_link', NEW.id);
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; -- a notice must never undo the verification
  END;

  -- Outcome: once the link is verified, its earlier "Guardian not verified" is read - even when
  -- the guardian_verified template is switched off and no new notice is sent.
  IF NEW.verification_status = 'verified' THEN
    BEGIN
      UPDATE public.notifications n
         SET is_read = true
       WHERE n.user_id = NEW.guardian_account_id
         AND n.item_kind = 'guardian_link'
         AND n.item_id = NEW.id
         AND n.automation_key = 'guardian_rejected'
         AND NOT COALESCE(n.is_read, false);
    EXCEPTION WHEN OTHERS THEN NULL;
    END;
  END IF;
  RETURN NEW;
END; $$;


-- Outcome for a session: a later "Class Restored" reads the person's unread "Class Cancelled" for that
-- session and date, and a later cancellation reads the "Class Restored". A cancellation is read the
-- way the portal tags it (notificationTag(): the two templates, else the fixed SQL title).
CREATE OR REPLACE FUNCTION public.fn_read_replaced_session_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_restored  boolean := NEW.automation_key IS NULL AND lower(btrim(COALESCE(NEW.title, ''))) = 'class restored';
  v_cancelled boolean := COALESCE(NEW.automation_key IN ('booking_session_cancelled', 'booking_schedule_removed'), false)
                      OR (NEW.automation_key IS NULL AND lower(btrim(COALESCE(NEW.title, ''))) = 'class cancelled');
BEGIN
  IF NOT (v_restored OR v_cancelled) THEN
    RETURN NULL;
  END IF;
  UPDATE public.notifications n
     SET is_read = true
   WHERE n.user_id = NEW.user_id
     AND n.id <> NEW.id
     AND n.item_kind = 'session'
     AND n.item_id = NEW.item_id
     AND n.item_date = NEW.item_date
     AND NOT COALESCE(n.is_read, false)
     AND CASE WHEN v_restored
              THEN n.automation_key IN ('booking_session_cancelled', 'booking_schedule_removed')
                OR (n.automation_key IS NULL AND lower(btrim(n.title)) = 'class cancelled')
              ELSE n.automation_key IS NULL AND lower(btrim(n.title)) = 'class restored'
         END;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_read_replaced_session_notifications: % (%)', SQLERRM, SQLSTATE;
  RETURN NULL; -- reading an old notice must never stop the new one
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_read_replaced_session_notifications() FROM PUBLIC, anon, authenticated;
GRANT ALL ON FUNCTION public.fn_read_replaced_session_notifications() TO service_role;

CREATE TRIGGER trg_read_replaced_session_notifications
AFTER INSERT ON public.notifications
FOR EACH ROW
WHEN (NEW.item_kind = 'session')
EXECUTE FUNCTION public.fn_read_replaced_session_notifications();

-- Orders (matched on link_to = shop_order_link(), as invoices are on their link):
--  "Ready for pickup" (shop_payment_verified / shop_order_ready) once the order is cancelled, expired
--  or collected - also when the buyer cancelled, which sends no notice of its own;
--  "Payment not accepted" (shop_payment_denied) once the order moves on: a new proof, paid, made
--  ready, collected, cancelled or expired.
CREATE OR REPLACE FUNCTION public.fn_read_settled_order_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  UPDATE public.notifications n
     SET is_read = true
   WHERE n.link_to = public.shop_order_link(NEW.order_id)
     AND NOT COALESCE(n.is_read, false)
     AND ((n.automation_key IN ('shop_payment_verified', 'shop_order_ready')
           AND NEW.event IN ('cancelled', 'expired', 'picked_up'))
       OR (n.automation_key = 'shop_payment_denied'
           AND NEW.event IN ('proof_submitted', 'verified', 'ready', 'picked_up', 'cancelled', 'expired')));
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_read_settled_order_notifications: % (%)', SQLERRM, SQLSTATE;
  RETURN NULL; -- a notice must never undo an order step
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_read_settled_order_notifications() FROM PUBLIC, anon, authenticated;
GRANT ALL ON FUNCTION public.fn_read_settled_order_notifications() TO service_role;

CREATE TRIGGER trg_read_settled_order_notifications
AFTER INSERT ON public.shop_order_events
FOR EACH ROW
WHEN (NEW.event IN ('proof_submitted', 'verified', 'ready', 'picked_up', 'cancelled', 'expired'))
EXECUTE FUNCTION public.fn_read_settled_order_notifications();

-- Already dealt with: a session notice (cancelled, restored, changed, booking cancelled) once its
-- date has passed in Jakarta. Returns how many it read.
CREATE OR REPLACE FUNCTION public.read_past_session_notifications()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.notifications n
     SET is_read = true
   WHERE n.item_kind = 'session'
     AND n.item_date < public.jakarta_today()
     AND NOT COALESCE(n.is_read, false);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$function$;

REVOKE ALL ON FUNCTION public.read_past_session_notifications() FROM PUBLIC, anon, authenticated;
GRANT ALL ON FUNCTION public.read_past_session_notifications() TO service_role;

-- 17:01 UTC = 00:01 WIB, the first minute of the new Jakarta day.
SELECT cron.schedule('read-past-session-notifications', '1 17 * * *', 'SELECT public.read_past_session_notifications()');
