-- Every entry is category 'members', written by the database, kept forever:
-- 1. Registration completed: complete_registration writes one entry per account, the first time it
--   finishes a sign-up (the same moment its 'registration_completed' dispatch row is new, which is
--   what announces the member). By = the member. The record-backed Registration row (the account
--   created at step 2) stays and now reads "Account Created".
-- 2. Membership expired notice: notify_membership_ended(id, 'membership_expired') writes an entry
--   when it sends the notice: who, which package, the end date; a child's names the child and the
--   guardians it went to. By = System (the expire-memberships cron has no session).
-- 3. Skipped notice: when the notice is not sent because membership_has_successor,
--   an entry "Skipped - already renewed", once per membership. Not logged: Membership expiring
--   (7/3/1 days), Last Session Booked, a pass used up.
-- 4. A skipped notice left no record, so it has no history.

-- Writers

-- One "Registration completed" entry for an account, never a second. p_at is for history, p_package the
-- package asked for on the form (a live call only).
CREATE OR REPLACE FUNCTION public.log_registration_completed(
  p_user_id uuid,
  p_at timestamptz DEFAULT now(),
  p_package text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name text;
BEGIN
  SELECT coalesce(nullif(btrim(u.full_name), ''), split_part(u.email, '@', 1), 'Member') INTO v_name
  FROM public.users u WHERE u.id = p_user_id;
  IF v_name IS NULL
     OR EXISTS (SELECT 1 FROM public.activity_logs l WHERE l.action = 'registration_completed' AND l.entity_id = p_user_id) THEN
    RETURN;
  END IF;

  INSERT INTO public.activity_logs (user_id, actor_id, action, entity_type, entity_id, category, created_at, details)
  VALUES (
    p_user_id,
    p_user_id,
    'registration_completed',
    'users',
    p_user_id,
    'members',
    coalesce(p_at, now()),
    jsonb_strip_nulls(jsonb_build_object(
      'message', format('Registration completed for %s', v_name)
                 || CASE WHEN p_package IS NOT NULL THEN format(' · asked for %s', p_package) ELSE '' END,
      'package_requested', p_package
    ))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_registration_completed(uuid, timestamptz, text) FROM PUBLIC, anon, authenticated;

-- One entry for a membership's expired notice: sent (p_recipients = the accounts it went to) or skipped
-- because the member already renewed. Staff and coach accounts are never shown as members, so an adult
-- plan of a non-member account is not logged. By = whoever runs it: the cron = System.
CREATE OR REPLACE FUNCTION public.log_membership_expired_notice(
  p_membership_id uuid,
  p_skipped boolean,
  p_recipients uuid[] DEFAULT NULL,
  p_at timestamptz DEFAULT now()
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  m        record;
  v_action text := CASE WHEN p_skipped THEN 'membership_expired_notice_skipped' ELSE 'membership_expired_notice' END;
  v_name   text;
  v_child  text;
  v_to     text;
  v_plan   text;
  v_ended  text;
  v_names  jsonb;
BEGIN
  SELECT um.id, um.user_id, um.member_id, um.end_date, mp.name AS plan_name
    INTO m
    FROM public.user_memberships um
    LEFT JOIN public.membership_plans mp ON mp.id = um.plan_id
   WHERE um.id = p_membership_id;
  IF NOT FOUND
     OR EXISTS (SELECT 1 FROM public.activity_logs l WHERE l.action = v_action AND l.entity_id = p_membership_id) THEN
    RETURN;
  END IF;

  v_plan := coalesce(nullif(btrim(m.plan_name), ''), 'Membership');
  v_ended := CASE WHEN m.end_date IS NULL THEN 'ended' ELSE 'ended ' || public.activity_log_session_date(m.end_date) END;

  IF m.user_id IS NOT NULL THEN
    IF NOT public.is_member_account(m.user_id) THEN
      RETURN;
    END IF;
    SELECT coalesce(nullif(btrim(u.full_name), ''), 'Member') INTO v_name FROM public.users u WHERE u.id = m.user_id;
  ELSE
    SELECT coalesce(nullif(btrim(mb.full_name), ''), 'Member') INTO v_child FROM public.members mb WHERE mb.id = m.member_id;
    v_child := coalesce(v_child, 'Member');
  END IF;

  SELECT jsonb_agg(coalesce(nullif(btrim(u.full_name), ''), 'Member') ORDER BY u.full_name),
         string_agg(coalesce(nullif(btrim(u.full_name), ''), 'Member'), ', ' ORDER BY u.full_name)
    INTO v_names, v_to
    FROM public.users u
   WHERE u.id = ANY (coalesce(p_recipients, ARRAY[]::uuid[]));

  INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, category, created_at, details)
  VALUES (
    m.user_id,
    v_action,
    'user_memberships',
    p_membership_id,
    'members',
    coalesce(p_at, now()),
    jsonb_strip_nulls(jsonb_build_object(
      'message', CASE
        WHEN p_skipped THEN
          format('Skipped — already renewed: no Membership expired notice for %s, %s %s',
                 coalesce(v_name, v_child), v_plan, v_ended)
        WHEN v_child IS NOT NULL THEN
          format('Membership expired notice for %s sent to %s: %s %s',
                 v_child, coalesce(v_to, 'their guardian'), v_plan, v_ended)
        ELSE
          format('Membership expired notice sent to %s: %s %s', v_name, v_plan, v_ended)
      END,
      'membership_id', p_membership_id,
      'plan_name', m.plan_name,
      'end_date', m.end_date,
      'member_id', m.member_id,
      'member_name', v_child,
      'sent_to', CASE WHEN v_child IS NOT NULL AND NOT p_skipped THEN v_names END
    ))
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_membership_expired_notice(uuid, boolean, uuid[], timestamptz) FROM PUBLIC, anon, authenticated;

-- 1. Registration completed

-- complete_registration: unchanged from the baseline except the entry after the dispatch row.
CREATE OR REPLACE FUNCTION public.complete_registration(p_plan_id uuid DEFAULT NULL::uuid, p_program text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_request text := 'none';
  v_message text;
  v_package text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to finish your registration.';
  END IF;

  -- The package chosen on the form. A refusal (inactive plan, other age group, already asked)
  -- never stops the registration - the member can ask again from Membership.
  IF p_plan_id IS NOT NULL OR public.profile_program(p_program) = 'private' THEN
    BEGIN
      PERFORM public.insert_package_request(v_uid, NULL, p_plan_id, p_program, NULL, 'signup');
      v_request := 'filed';
    EXCEPTION WHEN OTHERS THEN
      v_request := 'refused';
      v_message := SQLERRM;
    END;
  END IF;

  INSERT INTO public.notification_dispatch_log (kind, ref)
  VALUES ('registration_completed', v_uid::text)
  ON CONFLICT DO NOTHING;

  -- The first completion only: the dispatch row is new.
  IF FOUND THEN
    IF v_request = 'filed' THEN
      SELECT mp.name INTO v_package FROM public.membership_plans mp WHERE mp.id = p_plan_id;
      v_package := coalesce(v_package, 'a package');
    END IF;
    PERFORM public.log_registration_completed(v_uid, now(), v_package);
  END IF;

  PERFORM public.announce_new_member(v_uid);

  RETURN jsonb_build_object('package_request', v_request, 'message', v_message);
END;
$$;

-- 2–3. Membership expired notice, sent or skipped

-- notify_membership_ended: unchanged from the baseline except that the "already sent" and the "already
-- renewed" checks are apart, so a skip because of a renewal is logged, and a sent expired notice is logged
-- with the accounts it went to.
CREATE OR REPLACE FUNCTION public.notify_membership_ended(p_membership_id uuid, p_key text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  m        record;
  v        jsonb;
  v_suffix text := '';
  v_sent   integer := 0;
  v_to     uuid[];
BEGIN
  IF p_key NOT IN ('membership_expired', 'pass_used_up') THEN
    RETURN 0;
  END IF;

  SELECT um.id, um.user_id, um.member_id, um.end_date, mp.name AS plan_name
    INTO m
    FROM public.user_memberships um
    LEFT JOIN public.membership_plans mp ON mp.id = um.plan_id
   WHERE um.id = p_membership_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  -- Once per membership; and a pass already announced as used up is not announced again when
  -- its end date passes the next morning.
  IF EXISTS (SELECT 1 FROM public.notification_dispatch_log l
              WHERE l.ref = p_membership_id::text
                AND (l.kind = p_key OR (p_key = 'membership_expired' AND l.kind = 'pass_used_up'))) THEN
    RETURN 0;
  END IF;

  -- Already renewed: no notice. The expired one says so in the Activity Log.
  IF public.membership_has_successor(p_membership_id) THEN
    IF p_key = 'membership_expired' THEN
      PERFORM public.log_membership_expired_notice(p_membership_id, true);
    END IF;
    RETURN 0;
  END IF;

  -- A child's plan (no account of its own) is named in the guardian's notice.
  IF m.user_id IS NULL AND m.member_id IS NOT NULL THEN
    SELECT COALESCE(' for ' || mb.full_name, '') INTO v_suffix
      FROM public.members mb WHERE mb.id = m.member_id;
  END IF;

  v := public.render_automation(p_key, jsonb_build_object(
         'plan', COALESCE(m.plan_name, 'membership'),
         'end_date', COALESCE(to_char(m.end_date, 'Mon DD, YYYY'), ''),
         'for_member', COALESCE(v_suffix, '')));
  IF NOT COALESCE((v->>'enabled')::boolean, false) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.notification_dispatch_log (kind, ref)
  VALUES (p_key, p_membership_id::text)
  ON CONFLICT DO NOTHING;

  IF m.user_id IS NOT NULL THEN
    IF public.is_member_account(m.user_id) THEN
      INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
      VALUES (m.user_id, v->>'title', v->>'message', '/user/membership/plans', 'payments', p_key);
      v_sent := 1;
      v_to := ARRAY[m.user_id];
    END IF;
  ELSIF m.member_id IS NOT NULL THEN
    WITH sent AS (
      INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
      SELECT ra.account_id, v->>'title', v->>'message', '/user/membership/plans', 'payments', p_key
        FROM public.member_recipient_accounts(m.member_id) ra
      RETURNING user_id
    )
    SELECT count(*)::integer, array_agg(user_id) INTO v_sent, v_to FROM sent;
  END IF;

  IF p_key = 'membership_expired' AND v_sent > 0 THEN
    PERFORM public.log_membership_expired_notice(p_membership_id, false, v_to);
  END IF;

  RETURN v_sent;
END;
$$;

-- 4. History, once

-- Completed registrations: the 'registration_completed' dispatch row complete_registration() writes is the
-- completion time (the same row incomplete_registrations() reads). By = the member. The package asked for
-- is not on record, so the history entry does not name it.
-- An earlier backfill wrote that row for every account that existed then, all with the one
-- sent_at of its transaction: those are not completions. A real one is alone at its instant (one account
-- per complete_registration call), so a sent_at shared by several rows is the backfill and is left out.
DO $history$
DECLARE
  v_r record;
BEGIN
  FOR v_r IN
    SELECT u.id, l.sent_at
    FROM (
      SELECT d.ref, d.sent_at, count(*) OVER (PARTITION BY d.sent_at) AS same_instant
      FROM public.notification_dispatch_log d
      WHERE d.kind = 'registration_completed'
    ) l
    JOIN public.users u ON u.id::text = l.ref
    WHERE l.same_instant = 1
  LOOP
    PERFORM public.log_registration_completed(v_r.id, v_r.sent_at);
  END LOOP;
END;
$history$;

-- Membership expired notices: one per 'membership_expired' dispatch row, at its time. The notice itself is
-- purged after 14 days, so the accounts it went to are read as they are today: the member, or the child's
-- verified guardians. A row whose notice could not have reached anyone (no member account, no guardian)
-- is left out, as the live writer does.
DO $history$
DECLARE
  v_r  record;
  v_to uuid[];
BEGIN
  FOR v_r IN
    SELECT um.id, um.user_id, um.member_id, l.sent_at
    FROM public.notification_dispatch_log l
    JOIN public.user_memberships um ON um.id::text = l.ref
    WHERE l.kind = 'membership_expired'
  LOOP
    IF v_r.user_id IS NOT NULL THEN
      v_to := ARRAY[v_r.user_id];
    ELSE
      SELECT array_agg(ra.account_id) INTO v_to FROM public.member_recipient_accounts(v_r.member_id) ra;
    END IF;
    CONTINUE WHEN v_to IS NULL;
    PERFORM public.log_membership_expired_notice(v_r.id, false, v_to, v_r.sent_at);
  END LOOP;
END;
$history$;
