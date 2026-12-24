-- what staff and coaches see of "Ready to train", and where a reminder leads.
--
-- 1. staff_training_overview  - one row per person who still has something missing (staff and active
--   coaches only). Members → "Not ready to train" filter, the "Belt not set" mark on the coach roster,
--   Bookings and Book Members, and Member Detail's missing list all read it. A person with no row has
--   nothing missing. Staff and coach accounts are never listed (`is_member_account`); an active coach
--   has no gaps anyway (`training_gaps`).
-- 2. staff_fill_training_details  - staff fill the stage-2 fields (emergency contact, medical info,
--   belt and experience) for a member or a child in one write, and the Activity Log records which parts.
--   The values themselves are never written to the log (medical data).
-- 3. set_child_consent  - Finish Your Profile and Family give or withdraw a child's Photo / Public
--   recognition / Marketing consent (a guardian or staff). The same rule as set_media_consent: a row is
--   kept either way, so "answered" is told from "never asked".
-- 4. send_training_belt_reminder  - same body as 20261031200000, but the notification opens the belt
--   form (`/user/complete/bjj`, a child's with `?for=<member id>`).
--
-- Safe to run twice (CREATE OR REPLACE).

-- 1. Who is not ready, who has no belt

CREATE OR REPLACE FUNCTION public.staff_training_overview()
RETURNS TABLE(member_id uuid, account_id uuid, ready boolean, belt_missing boolean, items text[])
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT m.id,
         public.member_self_account(m.id),
         NOT COALESCE(t.blocked, false),
         COALESCE(t.belt_missing, false),
         t.items
    FROM public.members m
   CROSS JOIN LATERAL (
         SELECT array_agg(g.item ORDER BY g.item_order) AS items,
                bool_or(g.blocking) AS blocked,
                bool_or(g.item = 'belt') AS belt_missing
           FROM public.training_gaps(m.id) g) t
   WHERE t.items IS NOT NULL
     AND (public.is_admin_account((SELECT auth.uid()))
          OR public.has_role((SELECT auth.uid()), 'moderator')
          OR public.is_active_coach((SELECT auth.uid())))
     AND (m.member_type = 'child' OR public.is_member_account(public.member_self_account(m.id)));
$$;
REVOKE ALL ON FUNCTION public.staff_training_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_training_overview() TO authenticated;

-- 2. Staff fill the stage-2 fields
-- Keys (all optional, only the keys sent change): emergency_contact_name, emergency_contact_phone,
-- medical_notes, declared_belt, first_time_bjj. An adult's emergency contact and belt live on their
-- `users` row, their medical notes on their `members` row; a child's are all on the `members` row.

CREATE OR REPLACE FUNCTION public.staff_fill_training_details(p_member_id uuid, p_details jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid     uuid := auth.uid();
  d         jsonb := COALESCE(p_details, '{}'::jsonb);
  v_account uuid := public.member_self_account(p_member_id);
  v_name    text;
  v_parts   text[] := ARRAY[]::text[];
BEGIN
  IF v_uid IS NULL OR NOT public.can_write_admin_table(v_uid, 'users') THEN
    RAISE EXCEPTION 'Only staff who may open Members can do this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT m.full_name INTO v_name FROM public.members m WHERE m.id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose who this is for.' USING ERRCODE = 'check_violation';
  END IF;

  IF d ? 'emergency_contact_name' OR d ? 'emergency_contact_phone' THEN
    v_parts := array_append(v_parts, 'emergency contact');
  END IF;
  IF d ? 'medical_notes' THEN
    v_parts := array_append(v_parts, 'medical info');
  END IF;
  IF d ? 'declared_belt' OR d ? 'first_time_bjj' THEN
    v_parts := array_append(v_parts, 'belt and experience');
  END IF;
  IF cardinality(v_parts) = 0 THEN
    RETURN;
  END IF;

  IF v_account IS NULL THEN
    -- A child (or an adult without an account): everything is on the members row.
    PERFORM public.apply_member_details(p_member_id, d);
  ELSE
    UPDATE public.users u SET
      emergency_contact_name  = CASE WHEN d ? 'emergency_contact_name'
                                     THEN NULLIF(btrim(left(d ->> 'emergency_contact_name', 100)), '') ELSE u.emergency_contact_name END,
      emergency_contact_phone = CASE WHEN d ? 'emergency_contact_phone'
                                     THEN NULLIF(btrim(left(d ->> 'emergency_contact_phone', 30)), '') ELSE u.emergency_contact_phone END,
      declared_belt           = CASE WHEN d ? 'declared_belt' THEN NULLIF(lower(btrim(d ->> 'declared_belt')), '') ELSE u.declared_belt END,
      first_time_bjj          = CASE WHEN jsonb_typeof(d -> 'first_time_bjj') = 'boolean' THEN (d ->> 'first_time_bjj')::boolean ELSE u.first_time_bjj END
     WHERE u.id = v_account;
    IF d ? 'medical_notes' THEN
      PERFORM public.apply_member_details(p_member_id, jsonb_build_object('medical_notes', d ->> 'medical_notes'));
    END IF;
  END IF;

  INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, category, details)
  VALUES (v_uid, 'training_details_filled_by_staff', 'members', p_member_id, 'members',
          jsonb_build_object(
            'message', format('Filled in %s for %s', array_to_string(v_parts, ', '), COALESCE(v_name, 'a member')),
            'member', v_name,
            'fields', to_jsonb(v_parts)));
END;
$$;
REVOKE ALL ON FUNCTION public.staff_fill_training_details(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_fill_training_details(uuid, jsonb) TO authenticated;

-- 3. A child's optional consents

CREATE OR REPLACE FUNCTION public.set_child_consent(p_member_id uuid, p_type text, p_allow boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_type NOT IN ('photo', 'public_recognition', 'marketing') THEN
    RAISE EXCEPTION 'Not a choice you can change here.' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT (public.can_manage_member(p_member_id) OR public.can_write_admin_table(auth.uid(), 'users')) THEN
    RAISE EXCEPTION 'Not permitted';
  END IF;
  IF p_allow THEN
    INSERT INTO public.consent_records (member_id, granted_by_account_id, consent_type, policy_version, verification_method)
    SELECT p_member_id, auth.uid(), p_type, public.current_terms_version(), 'member_portal'
     WHERE NOT EXISTS (SELECT 1 FROM public.consent_records c
                        WHERE c.member_id = p_member_id AND c.consent_type = p_type AND c.withdrawn_at IS NULL);
  ELSE
    UPDATE public.consent_records SET withdrawn_at = now()
     WHERE member_id = p_member_id AND consent_type = p_type AND withdrawn_at IS NULL;
    IF NOT FOUND AND NOT EXISTS (SELECT 1 FROM public.consent_records c WHERE c.member_id = p_member_id AND c.consent_type = p_type) THEN
      INSERT INTO public.consent_records (member_id, granted_by_account_id, consent_type, policy_version, verification_method, withdrawn_at)
      VALUES (p_member_id, auth.uid(), p_type, public.current_terms_version(), 'member_portal', now());
    END IF;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.set_child_consent(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_child_consent(uuid, text, boolean) TO authenticated;

-- 4. A reminder opens the form

CREATE OR REPLACE FUNCTION public.send_training_belt_reminder(p_member_id uuid, p_key text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_account uuid := public.member_self_account(p_member_id);
  v_first   text;
  v         jsonb;
  v_sent    integer := 0;
BEGIN
  INSERT INTO public.notification_dispatch_log (kind, ref) VALUES (p_key, p_member_id::text)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  SELECT split_part(btrim(m.full_name), ' ', 1) INTO v_first FROM public.members m WHERE m.id = p_member_id;
  v := public.render_automation(p_key, jsonb_build_object(
    'whose', CASE WHEN v_account IS NOT NULL THEN 'your' ELSE v_first || '''s' END,
    'whose_title', CASE WHEN v_account IS NOT NULL THEN 'Your' ELSE v_first || '''s' END));
  IF NOT COALESCE((v ->> 'enabled')::boolean, false) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
  SELECT r.account_id, v ->> 'title', v ->> 'message',
         CASE WHEN v_account IS NOT NULL THEN '/user/complete/bjj' ELSE '/user/complete/bjj?for=' || p_member_id::text END,
         p_key
    FROM (SELECT v_account AS account_id WHERE v_account IS NOT NULL AND public.is_member_account(v_account)
          UNION
          SELECT g.guardian_account_id FROM public.guardian_relationships g
           WHERE v_account IS NULL AND g.member_id = p_member_id AND g.verification_status = 'verified') r;
  GET DIAGNOSTICS v_sent = ROW_COUNT;
  RETURN v_sent;
END;
$$;
REVOKE ALL ON FUNCTION public.send_training_belt_reminder(uuid, text) FROM PUBLIC, anon, authenticated;
