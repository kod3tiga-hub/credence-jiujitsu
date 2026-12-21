-- 3 days before a visit pass ends, while it still has visits left, its holder (a child's verified
-- guardians) is told: "You have 1 visit left on your Open Mat Pass. It ends on 2 Dec."
--
-- 1. A seeded template `visit_pass_expiring` (editable in Auto Notifications, category 'payments', links to
--   the portal Membership page) with the new field {{visits_left}} ("1 visit" / "2 visits").
-- 2. `fn_notify_expiring_visit_passes` + the pg_cron job `notify-expiring-visit-passes` (00:20 UTC =
--   07:20 WIB), a job beside `notify-expiring-memberships` (00:15 UTC), which it does not change. Once per
--   pass: notification_dispatch_log (`visit_pass_expiring`, membership id).
-- 3. A visit pass does not get the generic "Membership Expiring Soon" (7/3/1 days): it counts credits, not
--   only time, and would otherwise be told twice, or told about a pass with no visits left. Both producers
--   of that notice (the daily job and the trigger on user_memberships) skip visit passes.
--
-- Not logged in the Activity Log (Membership expiring is not either).

-- 1. The template

INSERT INTO public.automation_settings (key, enabled, title, message, category) VALUES
  ('visit_pass_expiring', true, 'Your Visit Pass Ends Soon',
   'You have {{visits_left}} left on {{whose}} {{plan}}. It ends on {{end_date}}.', 'payments')
ON CONFLICT (key) DO NOTHING;

-- 2. The producer

-- One pass: to the account for an adult's pass (never staff or a coach), to the verified guardians for a
-- child's, naming the child. 0 when it was told already, when no visit is left or when the template is off.
CREATE OR REPLACE FUNCTION public.send_visit_pass_expiring(p_membership_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  m       record;
  v       jsonb;
  v_first text;
  v_sent  integer := 0;
BEGIN
  SELECT um.id, um.user_id, um.member_id, um.end_date, um.bookings_remaining, mp.name AS plan_name
    INTO m
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
   WHERE um.id = p_membership_id
     AND um.status = 'active'
     AND mp.plan_type = 'visit_pass'
     AND um.end_date IS NOT NULL
     AND COALESCE(um.bookings_remaining, 0) > 0;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF EXISTS (SELECT 1 FROM public.notification_dispatch_log l
              WHERE l.kind = 'visit_pass_expiring' AND l.ref = p_membership_id::text) THEN
    RETURN 0;
  END IF;

  IF m.user_id IS NULL AND m.member_id IS NOT NULL THEN
    SELECT split_part(btrim(mb.full_name), ' ', 1) INTO v_first FROM public.members mb WHERE mb.id = m.member_id;
  END IF;

  v := public.render_automation('visit_pass_expiring', jsonb_build_object(
         'visits_left', m.bookings_remaining || CASE WHEN m.bookings_remaining = 1 THEN ' visit' ELSE ' visits' END,
         'whose', CASE WHEN m.user_id IS NOT NULL THEN 'your' ELSE COALESCE(v_first, 'your child') || '''s' END,
         'plan', COALESCE(m.plan_name, 'Visit Pass'),
         'end_date', to_char(m.end_date, 'FMDD Mon')));
  IF NOT COALESCE((v->>'enabled')::boolean, false) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.notification_dispatch_log (kind, ref) VALUES ('visit_pass_expiring', p_membership_id::text)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  IF m.user_id IS NOT NULL THEN
    IF public.is_member_account(m.user_id) THEN
      INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
      VALUES (m.user_id, v->>'title', v->>'message', '/user/membership', 'payments', 'visit_pass_expiring');
      v_sent := 1;
    END IF;
  ELSIF m.member_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
    SELECT ra.account_id, v->>'title', v->>'message', '/user/membership', 'payments', 'visit_pass_expiring'
      FROM public.member_recipient_accounts(m.member_id) ra;
    GET DIAGNOSTICS v_sent = ROW_COUNT;
  END IF;

  RETURN v_sent;
END;
$$;
REVOKE ALL ON FUNCTION public.send_visit_pass_expiring(uuid) FROM PUBLIC, anon, authenticated;

-- Daily: every active visit pass that ends in 3 days and has visits left. A failed notice never stops the rest.
CREATE OR REPLACE FUNCTION public.fn_notify_expiring_visit_passes()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r      record;
  v_sent integer := 0;
BEGIN
  FOR r IN
    SELECT um.id
      FROM public.user_memberships um
      JOIN public.membership_plans mp ON mp.id = um.plan_id
     WHERE um.status = 'active'
       AND mp.plan_type = 'visit_pass'
       AND um.end_date = public.jakarta_today() + 3
       AND COALESCE(um.bookings_remaining, 0) > 0
  LOOP
    BEGIN
      v_sent := v_sent + public.send_visit_pass_expiring(r.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'fn_notify_expiring_visit_passes: % (%)', SQLERRM, SQLSTATE;
    END;
  END LOOP;
  RETURN v_sent;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_notify_expiring_visit_passes() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_notify_expiring_visit_passes() TO service_role;

SELECT cron.schedule('notify-expiring-visit-passes', '20 0 * * *', 'SELECT public.fn_notify_expiring_visit_passes()');

-- 3. The generic 7/3/1-day notice skips visit passes

-- Unchanged from the baseline except `mp.plan_type IS DISTINCT FROM 'visit_pass'`.
CREATE OR REPLACE FUNCTION public.fn_notify_expiring_memberships()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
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
       AND mp.plan_type IS DISTINCT FROM 'visit_pass'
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

-- Unchanged from the baseline except the visit-pass check.
CREATE OR REPLACE FUNCTION public.notify_membership_expiring()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_plan_name text; v_plan_type text; v jsonb;
BEGIN
  BEGIN
    IF NEW.status = 'active' AND NEW.end_date <= (public.jakarta_today() + INTERVAL '7 days') AND NEW.end_date >= public.jakarta_today()
       AND public.is_automation_enabled('membership_expiring') THEN
      SELECT name, plan_type INTO v_plan_name, v_plan_type FROM public.membership_plans WHERE id = NEW.plan_id;
      IF v_plan_type IS DISTINCT FROM 'visit_pass' THEN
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
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;
  RETURN NEW;
END; $$;
