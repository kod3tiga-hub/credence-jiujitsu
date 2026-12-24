-- 1. waiver_versions: every published version of the Membership T&C + training waiver + privacy,
--    with the moment it was published. current_terms_version now reads the newest row.
-- 2. waiver_signatures + the private bucket `waiver-signatures`: a plain electronic signature
--    (drawn or typed) with its evidence - time, IP, user agent, version, a hash of the exact text
--    shown. Written only by sign_waiver (self, or a child the signer added) and staff_sign_waiver
--    (front desk); nobody updates or deletes a row. Signing records the terms / training_waiver /
--    media consent rows at that version.
-- 3. training_gaps(member): what a person still needs before training - waiver, emergency contact,
--    medical info (before the first check-in) and belt + experience (after the grace of attended
--    classes, a site setting). Someone who existed before a version (or before this gate) has 14
--    days before it blocks. Active coaches have none.
-- 4. Gates: trg_training_gate refuses a check-in on every door (member, guardian, staff, no
--    override); member_booking_rule_checks gains `belt_needed`, raised for member and guardian
--    bookings only (staff bookings skip the member rules); admin_why_cant_check_in gains the three
--    check-in rows, so Ask's Why answers them.
-- 5. complete_registration refuses until the person and every child they added has signed.
-- 6. The belt reminders: three seeded templates and a 15-minute job, about an hour after an
--    attended class, once each per person; a child's go to the guardians and name the child.
--
-- Data: nothing is rewritten. Every existing member has no signature, so they are asked to sign and
-- the check-in gate reaches them 14 days after this file runs; a half-finished sign-up keeps its
-- answers. Safe to run twice.

-- 1. Waiver versions

CREATE TABLE IF NOT EXISTS public.waiver_versions (
  version      text PRIMARY KEY,
  published_at timestamptz NOT NULL DEFAULT now(),
  note         text
);

COMMENT ON TABLE public.waiver_versions IS
  'each published version of the Membership T&C + training waiver + privacy. The newest row is current_terms_version; a new row asks everyone to sign again, and blocks check-in 14 days after published_at for people who existed before it.';

ALTER TABLE public.waiver_versions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Signed-in people read waiver versions" ON public.waiver_versions;
CREATE POLICY "Signed-in people read waiver versions" ON public.waiver_versions
  FOR SELECT TO authenticated USING (true);
REVOKE ALL ON public.waiver_versions FROM anon, authenticated;
GRANT SELECT ON public.waiver_versions TO authenticated;

INSERT INTO public.waiver_versions (version, published_at, note) VALUES
  ('2026-10-06', '2026-10-06 00:00:00+07', 'Membership T&C + training waiver + media consent, accepted with one tick.'),
  ('2026-10-31', now(), 'The same text, now signed. Every member signs once.')
ON CONFLICT (version) DO NOTHING;

-- The newest published row.
CREATE OR REPLACE FUNCTION public.current_terms_version()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT v.version FROM public.waiver_versions v ORDER BY v.published_at DESC, v.version DESC LIMIT 1;
$$;

-- How long someone who existed before a version (or before the gate) may keep training without it.
CREATE OR REPLACE FUNCTION public.training_gate_grace()
RETURNS interval
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$ SELECT interval '14 days' $$;

-- 2. Settings

INSERT INTO public.site_settings (setting_key, setting_value, description, type) VALUES
  ('training_belt_grace_classes', '3',
   'Classes a new member may attend before their belt and experience are needed to book again.', 'number'),
  ('training_gate_started_at', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
   'When the check-in gate started. Members who existed before it have 14 days to add their emergency contact and medical info.', 'text')
ON CONFLICT (setting_key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.training_belt_grace_classes()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT btrim(s.setting_value)::integer
      FROM public.site_settings s
     WHERE s.setting_key = 'training_belt_grace_classes'
       AND btrim(s.setting_value) ~ '^[0-9]{1,3}$'), 3);
$$;

CREATE OR REPLACE FUNCTION public.training_gate_started_at()
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_text text;
BEGIN
  SELECT s.setting_value INTO v_text FROM public.site_settings s WHERE s.setting_key = 'training_gate_started_at';
  RETURN v_text::timestamptz;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;
END;
$$;

-- 3. Signatures

CREATE TABLE IF NOT EXISTS public.waiver_signatures (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id         uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  signer_account_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  waiver_version    text NOT NULL REFERENCES public.waiver_versions(version),
  kind              text NOT NULL CHECK (kind IN ('drawn', 'typed')),
  image_path        text,
  typed_name        text,
  signer_name       text NOT NULL CHECK (length(btrim(signer_name)) BETWEEN 2 AND 100),
  text_hash         text NOT NULL CHECK (text_hash ~ '^[0-9a-f]{64}$'),
  signed_at         timestamptz NOT NULL DEFAULT now(),
  ip_address        text,
  user_agent        text CHECK (user_agent IS NULL OR length(user_agent) <= 500),
  assisted_by       uuid REFERENCES public.users(id) ON DELETE SET NULL,
  CONSTRAINT waiver_signatures_mark CHECK (
    (kind = 'drawn' AND image_path ~ '^waiver-signatures/[0-9a-f-]{36}/.+\.png$' AND typed_name IS NULL)
    OR (kind = 'typed' AND image_path IS NULL AND length(btrim(typed_name)) BETWEEN 2 AND 100)
  )
);

CREATE INDEX IF NOT EXISTS waiver_signatures_member_version_idx ON public.waiver_signatures (member_id, waiver_version);
CREATE INDEX IF NOT EXISTS waiver_signatures_signer_idx ON public.waiver_signatures (signer_account_id);

COMMENT ON TABLE public.waiver_signatures IS
  'a signed waiver per person it covers (a child: signed by their guardian). Written only by sign_waiver / staff_sign_waiver; never updated or deleted. image_path = waiver-signatures/<uploader>/<file>.png in the private bucket.';
COMMENT ON COLUMN public.waiver_signatures.text_hash IS 'SHA-256 (hex) of the exact waiver text shown when signing.';
COMMENT ON COLUMN public.waiver_signatures.assisted_by IS 'The staff account that opened Sign waiver at the front desk; NULL when the person signed on their own device.';

ALTER TABLE public.waiver_signatures ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "People read their own and their children's signatures" ON public.waiver_signatures;
CREATE POLICY "People read their own and their children's signatures" ON public.waiver_signatures
  FOR SELECT TO authenticated
  USING (signer_account_id = (SELECT auth.uid()) OR public.can_manage_member(member_id));
DROP POLICY IF EXISTS "Admin select waiver_signatures" ON public.waiver_signatures;
CREATE POLICY "Admin select waiver_signatures" ON public.waiver_signatures
  FOR SELECT TO authenticated USING (public.is_admin_account((SELECT auth.uid())));
DROP POLICY IF EXISTS "Moderator select waiver_signatures" ON public.waiver_signatures;
CREATE POLICY "Moderator select waiver_signatures" ON public.waiver_signatures
  FOR SELECT TO authenticated USING (public.moderator_can_write((SELECT auth.uid()), 'waiver_signatures'));
REVOKE ALL ON public.waiver_signatures FROM anon, authenticated;
GRANT SELECT ON public.waiver_signatures TO authenticated;

-- Member Detail shows a member's signed waivers: the Members grant reads them.
INSERT INTO public.admin_path_tables (admin_path, table_name) VALUES
  ('/admin/members', 'waiver_signatures')
ON CONFLICT DO NOTHING;

-- The private bucket: PNG only, small. A signer uploads into their own folder; reading goes through
-- short-lived signed URLs for the signer, the member's guardians and staff who may open Members.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('waiver-signatures', 'waiver-signatures', false, 524288, ARRAY['image/png'])
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.can_read_waiver_signature_image(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.waiver_signatures w
     WHERE w.image_path = 'waiver-signatures/' || p_name
       AND (w.signer_account_id = auth.uid()
            OR public.can_manage_member(w.member_id)
            OR public.can_write_admin_table(auth.uid(), 'members')));
$$;
REVOKE ALL ON FUNCTION public.can_read_waiver_signature_image(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_read_waiver_signature_image(text) TO authenticated;

DROP POLICY IF EXISTS "Signers upload waiver signatures" ON storage.objects;
CREATE POLICY "Signers upload waiver signatures" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'waiver-signatures' AND (storage.foldername(name))[1] = ((SELECT auth.uid()))::text);
DROP POLICY IF EXISTS "Read waiver signatures" ON storage.objects;
CREATE POLICY "Read waiver signatures" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'waiver-signatures'
         AND ((storage.foldername(name))[1] = ((SELECT auth.uid()))::text
              OR public.can_read_waiver_signature_image(name)));

-- The client's address, as the API gateway passes it (is_email_registered reads it the same way).
CREATE OR REPLACE FUNCTION public.request_client_ip()
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE v_headers json;
BEGIN
  BEGIN
    v_headers := NULLIF(current_setting('request.headers', true), '')::json;
  EXCEPTION WHEN OTHERS THEN
    v_headers := NULL;
  END;
  RETURN COALESCE(
    NULLIF(btrim(v_headers ->> 'cf-connecting-ip'), ''),
    NULLIF(btrim(v_headers ->> 'x-real-ip'), ''),
    NULLIF(btrim(split_part(v_headers ->> 'x-forwarded-for', ',', 1)), ''));
END;
$$;
REVOKE ALL ON FUNCTION public.request_client_ip() FROM PUBLIC, anon, authenticated;

-- Whether p_signer may sign for p_member: 'self' (their own adult row), 'guardian' (a child they added
-- or guard - a pending link counts, since a sign-up's child is still waiting for the academy), or NULL.
CREATE OR REPLACE FUNCTION public.waiver_signer_role(p_signer uuid, p_member uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN EXISTS (SELECT 1 FROM public.members m
                  WHERE m.id = p_member AND m.member_type = 'adult'
                    AND (m.account_id = p_signer OR m.legacy_user_id = p_signer)) THEN 'self'
    WHEN EXISTS (SELECT 1 FROM public.members m
                   JOIN public.guardian_relationships g ON g.member_id = m.id
                  WHERE m.id = p_member AND m.member_type = 'child'
                    AND g.guardian_account_id = p_signer
                    AND g.verification_status <> 'rejected') THEN 'guardian'
  END;
$$;
REVOKE ALL ON FUNCTION public.waiver_signer_role(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.waiver_signed_current(p_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.waiver_signatures w
                  WHERE w.member_id = p_member_id AND w.waiver_version = public.current_terms_version());
$$;
REVOKE ALL ON FUNCTION public.waiver_signed_current(uuid) FROM PUBLIC, anon, authenticated;

-- The shared writer of sign_waiver() and staff_sign_waiver(): one row per member it covers (the same
-- mark for all), the consent rows at the version, one Activity Log entry. A member who already signed
-- the current version is skipped, so a retried save never signs twice.
CREATE OR REPLACE FUNCTION public.record_waiver_signatures(
  p_signer uuid, p_assisted_by uuid, p_member_ids uuid[], p_kind text, p_signature text,
  p_signer_name text, p_text_hash text, p_user_agent text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_version  text := public.current_terms_version();
  v_uploader uuid := COALESCE(p_assisted_by, p_signer);
  v_member   uuid;
  v_role     text;
  v_ids      uuid[] := '{}';
  v_names    text[] := '{}';
  v_id       uuid;
  v_object   text;
  v_signer   text;
BEGIN
  IF p_member_ids IS NULL OR cardinality(p_member_ids) = 0 THEN
    RAISE EXCEPTION 'Choose who this waiver is for.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_kind NOT IN ('drawn', 'typed') THEN
    RAISE EXCEPTION 'Draw your signature or type your full name.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_signer_name IS NULL OR length(btrim(p_signer_name)) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'Type your full name (2–100 characters).' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_text_hash IS NULL OR p_text_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'The waiver text could not be confirmed. Reload the page and sign again.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_kind = 'drawn' THEN
    v_object := substring(p_signature FROM '^waiver-signatures/(.+)$');
    IF v_object IS NULL OR split_part(v_object, '/', 1) <> v_uploader::text
       OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'waiver-signatures' AND o.name = v_object) THEN
      RAISE EXCEPTION 'Your signature did not upload. Try again.' USING ERRCODE = 'invalid_parameter_value';
    END IF;
  ELSIF p_signature IS NULL OR length(btrim(p_signature)) NOT BETWEEN 2 AND 100 THEN
    RAISE EXCEPTION 'Type your full name (2–100 characters).' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  FOREACH v_member IN ARRAY (SELECT array_agg(DISTINCT x) FROM unnest(p_member_ids) x WHERE x IS NOT NULL) LOOP
    v_role := public.waiver_signer_role(p_signer, v_member);
    IF v_role IS NULL THEN
      RAISE EXCEPTION 'You can sign only for yourself or a child you added.' USING ERRCODE = 'insufficient_privilege';
    END IF;
    v_names := v_names || (SELECT m.full_name FROM public.members m WHERE m.id = v_member);
    CONTINUE WHEN EXISTS (SELECT 1 FROM public.waiver_signatures w
                           WHERE w.member_id = v_member AND w.waiver_version = v_version);

    INSERT INTO public.waiver_signatures (member_id, signer_account_id, waiver_version, kind, image_path, typed_name,
                                          signer_name, text_hash, ip_address, user_agent, assisted_by)
    VALUES (v_member, p_signer, v_version, p_kind,
            CASE WHEN p_kind = 'drawn' THEN p_signature END,
            CASE WHEN p_kind = 'typed' THEN btrim(p_signature) END,
            btrim(p_signer_name), p_text_hash, public.request_client_ip(), left(p_user_agent, 500), p_assisted_by)
    RETURNING id INTO v_id;
    v_ids := v_ids || v_id;

    PERFORM public.record_membership_agreement(v_member, p_signer, v_version,
      CASE WHEN p_assisted_by IS NOT NULL THEN 'assisted_signature'
           WHEN v_role = 'guardian' THEN 'guardian_signature'
           ELSE 'member_signature' END);
  END LOOP;

  IF cardinality(v_ids) > 0 THEN
    SELECT COALESCE(NULLIF(btrim(u.full_name), ''), btrim(p_signer_name)) INTO v_signer FROM public.users u WHERE u.id = p_signer;
    INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, category, details)
    VALUES (
      p_signer,
      CASE WHEN p_assisted_by IS NOT NULL THEN 'waiver_signed_assisted' ELSE 'waiver_signed' END,
      'waiver_signatures',
      v_ids[1],
      'members',
      jsonb_strip_nulls(jsonb_build_object(
        'message', format('%s signed the waiver (version %s) for %s', COALESCE(v_signer, btrim(p_signer_name)), v_version,
                          array_to_string(v_names, ', '))
                   || CASE WHEN p_assisted_by IS NOT NULL THEN ' at the front desk' ELSE '' END,
        'waiver_version', v_version,
        'signature_kind', p_kind,
        'members', to_jsonb(v_names),
        'signatures', cardinality(v_ids)))
    );
  END IF;

  RETURN jsonb_build_object('waiver_version', v_version, 'signed', cardinality(v_ids), 'signature_ids', to_jsonb(v_ids));
END;
$$;
REVOKE ALL ON FUNCTION public.record_waiver_signatures(uuid, uuid, uuid[], text, text, text, text, text) FROM PUBLIC, anon, authenticated;

-- A person signs on their own device: for themself, a child they added, or both in one call ("Me and my
-- child"). Upload a drawn signature first to waiver-signatures/<your account id>/<file>.png.
CREATE OR REPLACE FUNCTION public.sign_waiver(
  p_member_ids uuid[], p_kind text, p_signature text, p_signer_name text, p_text_hash text, p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in to sign the waiver.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN public.record_waiver_signatures(auth.uid(), NULL, p_member_ids, p_kind, p_signature, p_signer_name, p_text_hash, p_user_agent);
END;
$$;
REVOKE ALL ON FUNCTION public.sign_waiver(uuid[], text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.sign_waiver(uuid[], text, text, text, text, text) TO authenticated;

-- Front-desk signing: staff open Sign waiver on Member Detail and hand over the device. The
-- signature is the member's (an adult) or a guardian's (a child): p_signer_account_id names them; staff
-- are recorded as assisted_by. A drawn signature is uploaded into the staff member's own folder.
CREATE OR REPLACE FUNCTION public.staff_sign_waiver(
  p_signer_account_id uuid, p_member_ids uuid[], p_kind text, p_signature text, p_signer_name text,
  p_text_hash text, p_user_agent text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'members') THEN
    RAISE EXCEPTION 'Only staff who may open Members can do this.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_signer_account_id IS NULL THEN
    RAISE EXCEPTION 'Choose who is signing.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  RETURN public.record_waiver_signatures(p_signer_account_id, auth.uid(), p_member_ids, p_kind, p_signature,
                                         p_signer_name, p_text_hash, p_user_agent);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_sign_waiver(uuid, uuid[], text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_sign_waiver(uuid, uuid[], text, text, text, text, text) TO authenticated;

-- 4. Ready to train

-- An adult's belt answer. users.declared_belt / first_time_bjj can't tell: trg_normalize_user_belt_rank
-- fills them (white, false) on every new account. So any write that names them - the sign-up or check-in
-- form, Profile, staff, an import - stamps belt_answered_at. 'trg_belt_answered' sorts before the
-- normalizer, so on INSERT it still sees whether a value was given. A child's members row has no such
-- default: declared_belt / first_time_bjj stay NULL until answered.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS belt_answered_at timestamptz;
COMMENT ON COLUMN public.users.belt_answered_at IS
  'when the belt and experience were first given (declared_belt / first_time_bjj written). NULL = not asked yet; the belt grace counts attended classes until then.';

CREATE OR REPLACE FUNCTION public.fn_stamp_belt_answered()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.declared_belt IS NOT NULL OR NEW.first_time_bjj IS NOT NULL THEN
      NEW.belt_answered_at := COALESCE(NEW.belt_answered_at, now());
    END IF;
  ELSE
    NEW.belt_answered_at := COALESCE(OLD.belt_answered_at, now());
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_stamp_belt_answered() FROM PUBLIC, anon;

CREATE OR REPLACE TRIGGER trg_belt_answered
  BEFORE INSERT OR UPDATE OF declared_belt, first_time_bjj ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.fn_stamp_belt_answered();

-- Existing accounts count as answered (their registration asked it), except a redesigned sign-up that
-- stopped before the belt step (the old order was about → bjj → program: no class chosen = not reached).
UPDATE public.users u
   SET belt_answered_at = COALESCE(u.belt_verified_at, u.created_at, now())
 WHERE u.belt_answered_at IS NULL
   AND u.created_at < COALESCE(public.training_gate_started_at(), now())
   AND NOT EXISTS (
     SELECT 1 FROM auth.users au
      WHERE au.id = u.id
        AND COALESCE(au.raw_user_meta_data ->> 'signup_flow', '') = '2'
        AND u.program_interest IS NULL
        AND NOT EXISTS (SELECT 1 FROM public.notification_dispatch_log l
                         WHERE l.kind = 'registration_completed' AND l.ref = u.id::text));

-- The account a self (adult) member row belongs to; NULL for a child.
CREATE OR REPLACE FUNCTION public.member_self_account(p_member_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE WHEN m.member_type = 'adult' THEN COALESCE(m.legacy_user_id, m.account_id) END
    FROM public.members m WHERE m.id = p_member_id;
$$;
REVOKE ALL ON FUNCTION public.member_self_account(uuid) FROM PUBLIC, anon, authenticated;

-- The member row a booking is for: its member, else the account's own row (my_self_member_id's order).
CREATE OR REPLACE FUNCTION public.booking_person(p_user_id uuid, p_member_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(p_member_id, (
    SELECT m.id FROM public.members m
     WHERE p_user_id IS NOT NULL AND (m.account_id = p_user_id OR m.legacy_user_id = p_user_id)
     ORDER BY (m.member_type = 'adult') DESC, (m.legacy_user_id = p_user_id) DESC, m.created_at
     LIMIT 1));
$$;
REVOKE ALL ON FUNCTION public.booking_person(uuid, uuid) FROM PUBLIC, anon, authenticated;

-- Classes the person attended (their own bookings; a child's by member).
CREATE OR REPLACE FUNCTION public.member_attended_count(p_member_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT count(*)::integer
    FROM public.bookings b
   WHERE b.status = 'attended'
     AND (b.member_id = p_member_id
          OR (b.member_id IS NULL AND b.user_id = public.member_self_account(p_member_id)));
$$;
REVOKE ALL ON FUNCTION public.member_attended_count(uuid) FROM PUBLIC, anon, authenticated;

-- What the person still needs, in order. `blocking` = it refuses now (a check-in for waiver / emergency /
-- medical, a member's new booking for belt); `blocks_from` = when a waiting item starts to refuse (the
-- 14 days of someone who existed before the version or the gate); NULL for belt, which waits on classes.
CREATE OR REPLACE FUNCTION public.training_gaps(p_member_id uuid)
RETURNS TABLE(item text, item_order integer, blocking boolean, blocks_from timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  m           public.members%ROWTYPE;
  u           public.users%ROWTYPE;
  v_account   uuid;
  v_published timestamptz;
  v_gate      timestamptz := public.training_gate_started_at();
  v_from      timestamptz;
  v_belt      boolean;
BEGIN
  SELECT * INTO m FROM public.members WHERE id = p_member_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  v_account := public.member_self_account(p_member_id);
  IF v_account IS NOT NULL THEN
    -- An active coach trains without the member steps.
    IF public.is_active_coach(v_account) THEN
      RETURN;
    END IF;
    SELECT * INTO u FROM public.users WHERE id = v_account;
  END IF;

  IF NOT public.waiver_signed_current(p_member_id) THEN
    SELECT v.published_at INTO v_published FROM public.waiver_versions v WHERE v.version = public.current_terms_version();
    v_from := CASE WHEN m.created_at < v_published THEN v_published + public.training_gate_grace() END;
    item := 'waiver'; item_order := 1; blocks_from := v_from;
    blocking := v_from IS NULL OR now() >= v_from;
    RETURN NEXT;
  END IF;

  v_from := CASE WHEN v_gate IS NOT NULL AND m.created_at < v_gate THEN v_gate + public.training_gate_grace() END;
  IF COALESCE(NULLIF(btrim(u.emergency_contact_name), ''), NULLIF(btrim(m.emergency_contact_name), '')) IS NULL
     OR COALESCE(NULLIF(btrim(u.emergency_contact_phone), ''), NULLIF(btrim(m.emergency_contact_phone), '')) IS NULL THEN
    item := 'emergency'; item_order := 2; blocks_from := v_from;
    blocking := v_from IS NULL OR now() >= v_from;
    RETURN NEXT;
  END IF;
  IF NULLIF(btrim(m.medical_notes), '') IS NULL THEN
    item := 'medical'; item_order := 3; blocks_from := v_from;
    blocking := v_from IS NULL OR now() >= v_from;
    RETURN NEXT;
  END IF;

  -- Belt and experience are known once answered (an adult: belt_answered_at; a child: the members
  -- columns, NULL until answered), or once staff verified or promoted a belt.
  v_belt := CASE WHEN v_account IS NOT NULL THEN u.belt_answered_at IS NOT NULL OR u.belt_verified_at IS NOT NULL
                 ELSE m.declared_belt IS NOT NULL OR m.first_time_bjj IS NOT NULL END
         OR m.belt_verified_at IS NOT NULL
         OR EXISTS (SELECT 1 FROM public.belt_promotions bp
                     WHERE bp.member_id = p_member_id OR (v_account IS NOT NULL AND bp.user_id = v_account));
  IF NOT v_belt THEN
    item := 'belt'; item_order := 4; blocks_from := NULL;
    blocking := public.member_attended_count(p_member_id) >= public.training_belt_grace_classes();
    RETURN NEXT;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.training_gaps(uuid) FROM PUBLIC, anon, authenticated;

-- Ready to train = nothing refuses them now.
CREATE OR REPLACE FUNCTION public.is_training_ready(p_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM public.training_gaps(p_member_id) g WHERE g.blocking);
$$;
REVOKE ALL ON FUNCTION public.is_training_ready(uuid) FROM PUBLIC, anon, authenticated;

-- The words a refusal uses. Kept equal to TRAINING_GATE_MESSAGES in src/lib/trainingGate.ts.
CREATE OR REPLACE FUNCTION public.training_gap_message(p_item text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE p_item
    WHEN 'waiver'    THEN 'Sign the waiver to check in. Ask the front desk if you need help.'
    WHEN 'emergency' THEN 'Add your emergency contact and medical info before your first class.'
    WHEN 'medical'   THEN 'Add your emergency contact and medical info before your first class.'
    WHEN 'belt'      THEN 'Add your belt and experience to book more classes.'
  END;
$$;

-- For the portal and Member Detail: the person's readiness, what is missing, the grace.
CREATE OR REPLACE FUNCTION public.member_training_status(p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT (
       public.can_manage_member(p_member_id)
       OR public.waiver_signer_role(v_uid, p_member_id) IS NOT NULL
       OR public.can_write_admin_table(v_uid, 'members')) THEN
    RAISE EXCEPTION 'Not permitted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN jsonb_build_object(
    'ready', public.is_training_ready(p_member_id),
    'gaps', COALESCE((SELECT jsonb_agg(jsonb_build_object('item', g.item, 'blocking', g.blocking, 'blocks_from', g.blocks_from)
                                       ORDER BY g.item_order)
                        FROM public.training_gaps(p_member_id) g), '[]'::jsonb),
    'attended', public.member_attended_count(p_member_id),
    'grace_classes', public.training_belt_grace_classes(),
    'waiver_version', public.current_terms_version(),
    'waiver_signed_at', (SELECT max(w.signed_at) FROM public.waiver_signatures w
                          WHERE w.member_id = p_member_id AND w.waiver_version = public.current_terms_version()));
END;
$$;
REVOKE ALL ON FUNCTION public.member_training_status(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_training_status(uuid) TO authenticated;

-- 5. The check-in gate: every door that sets attended

-- Named to fire after trg_guard_booking_user_update and trg_sync_member_id (BEFORE triggers run in name
-- order), so it sees the status the guard kept and the member the sync filled in. Imports, cron, the
-- service role and writes from another trigger (the past-data freeze) pass: the gate is for a person at a door.
CREATE OR REPLACE FUNCTION public.fn_training_gate_on_check_in()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_item text;
BEGIN
  IF NEW.status NOT IN ('attended', 'checked_in')
     OR (TG_OP = 'UPDATE' AND OLD.status IN ('attended', 'checked_in'))
     OR auth.uid() IS NULL
     OR pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  SELECT g.item INTO v_item
    FROM public.training_gaps(public.booking_person(NEW.user_id, NEW.member_id)) g
   WHERE g.blocking AND g.item <> 'belt'
   ORDER BY g.item_order
   LIMIT 1;
  IF v_item IS NOT NULL THEN
    RAISE EXCEPTION '%', public.training_gap_message(v_item) USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_training_gate_on_check_in() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE TRIGGER trg_training_gate
  BEFORE INSERT OR UPDATE OF status ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.fn_training_gate_on_check_in();

-- 6. The belt grace joins the member booking rules
-- Same body as 20261031170000_class_who_can_join, plus `belt_needed` (rule 14). fn_enforce_member_booking_rules
-- raises it for a member or guardian booking; a staff booking (booking_write_is_privileged) and
-- admin_book_sessions (admin_booking_refusal) never read these rules, so staff are not blocked.

CREATE OR REPLACE FUNCTION "public"."member_booking_rule_checks"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date", "p_coach_self" boolean) RETURNS TABLE("rule" "text", "rule_order" integer, "status" "text", "message" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_slot_found  boolean;
  v_class_id    uuid;
  v_dow         integer;
  v_specific    date;
  v_slot_off    boolean;
  v_class_kids  boolean;
  v_class_open  boolean;
  v_today       date := public.jakarta_today();
  v_usable      integer;
  v_audience_ok integer;
  v_covers      integer;
  v_capacity    integer;
  v_taken       integer;
  v_starts      timestamptz;
  v_package     boolean;
  v_cancels     integer;
  v_fit         text;
  v_belt        boolean;
BEGIN
  SELECT true, cs.class_id, cs.day_of_week, cs.specific_date,
         (COALESCE(cs.is_cancelled, false) OR NOT COALESCE(cs.is_active, true))
    INTO v_slot_found, v_class_id, v_dow, v_specific, v_slot_off
  FROM public.class_schedule cs
  WHERE cs.id = p_schedule_id;

  rule := 'on_schedule'; rule_order := 1;
  message := 'This class is no longer on the schedule.';
  status := CASE WHEN v_slot_found THEN 'pass' ELSE 'fail' END;
  RETURN NEXT;

  rule := 'runs_on_date'; rule_order := 2;
  message := 'This class doesn''t run on that date.';
  status := CASE
    WHEN v_slot_found IS NULL THEN 'skip'
    WHEN v_slot_off
      OR (v_specific IS NOT NULL AND p_booking_date <> v_specific)
      OR (v_specific IS NULL AND EXTRACT(DOW FROM p_booking_date)::int <> v_dow)
      OR EXISTS (
           SELECT 1 FROM public.schedule_overrides o
           WHERE o.schedule_id = p_schedule_id
             AND o.override_date = p_booking_date
             AND (o.override_type = 'cancelled' OR COALESCE(o.is_cancelled, false))
         )
      THEN 'fail'
    ELSE 'pass'
  END;
  RETURN NEXT;

  v_package := v_slot_found IS NOT NULL AND v_class_id IS NOT NULL AND NOT COALESCE(p_coach_self, false);
  IF v_package THEN
    -- Kids-ness is the Class Manager category when it says so; the old class_type / name guess only
    -- stands in for a class with no known category.
    SELECT CASE WHEN lower(btrim(COALESCE(c.category, ''))) IN ('kids', 'adults', 'open')
                THEN lower(btrim(c.category)) = 'kids'
                ELSE (lower(COALESCE(c.class_type, '')) LIKE '%kids%' OR lower(COALESCE(c.name, '')) LIKE '%kids%') END,
           lower(btrim(COALESCE(c.category, ''))) = 'open'
      INTO v_class_kids, v_class_open
    FROM public.classes c
    WHERE c.id = v_class_id;
    v_class_kids := COALESCE(v_class_kids, false);
    v_class_open := COALESCE(v_class_open, false);

    SELECT count(*),
           count(*) FILTER (WHERE a.audience_ok),
           count(*) FILTER (WHERE a.audience_ok AND a.access_ok)
      INTO v_usable, v_audience_ok, v_covers
    FROM public.user_memberships um
    JOIN public.membership_plans mp ON mp.id = um.plan_id
    CROSS JOIN LATERAL (
      SELECT
        (v_class_open
          OR mp.target_audience IS NULL
          OR (lower(trim(mp.target_audience)) IN ('kids', 'kid')) = v_class_kids) AS audience_ok,
        (jsonb_array_length(COALESCE(mp.class_access, '[]'::jsonb)) = 0
          OR COALESCE(mp.class_access, '[]'::jsonb) ? v_class_id::text) AS access_ok
    ) a
    WHERE ( (p_user_id   IS NOT NULL AND um.user_id   = p_user_id)
         OR (p_member_id IS NOT NULL AND um.member_id = p_member_id) )
      AND um.status = 'active'
      AND (um.start_date IS NULL OR um.start_date <= p_booking_date)
      AND CASE
            WHEN mp.plan_type IN ('daily_pass', 'trial')
              THEN COALESCE(um.bookings_remaining, 0) > 0
                   AND (um.end_date IS NULL OR um.end_date >= v_today)
            ELSE um.end_date IS NOT NULL AND um.end_date >= v_today
          END;
  END IF;

  rule := 'active_membership'; rule_order := 3;
  message := 'You need an active membership to book classes.';
  status := CASE WHEN NOT v_package THEN 'skip' WHEN v_usable = 0 THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'plan_audience'; rule_order := 4;
  message := 'Your plan doesn''t cover this class.';
  status := CASE WHEN NOT v_package OR v_usable = 0 THEN 'skip' WHEN v_audience_ok = 0 THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'class_access'; rule_order := 5;
  message := 'Your membership is not eligible for this class.';
  status := CASE WHEN NOT v_package OR v_usable = 0 OR v_audience_ok = 0 THEN 'skip' WHEN v_covers = 0 THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  SELECT w.starts_at INTO v_starts
  FROM public.booking_session_window(p_schedule_id, p_booking_date, NULL) w;
  rule := 'not_started'; rule_order := 6;
  message := 'This class has already started.';
  status := CASE WHEN v_slot_found IS NULL THEN 'skip' WHEN v_starts IS NOT NULL AND v_starts <= now() THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  SELECT public.effective_class_capacity(COALESCE(c.max_capacity, c.capacity)) INTO v_capacity
  FROM public.classes c
  WHERE c.id = v_class_id;
  IF v_capacity IS NOT NULL AND v_capacity > 0 THEN
    SELECT count(*) INTO v_taken
    FROM public.bookings b
    WHERE b.schedule_id = p_schedule_id
      AND b.booking_date = p_booking_date
      AND b.status IN ('confirmed', 'attended');
  END IF;
  rule := 'capacity'; rule_order := 7;
  message := 'This class is at full capacity.';
  status := CASE WHEN v_slot_found IS NULL THEN 'skip' WHEN v_capacity > 0 AND v_taken >= v_capacity THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'daily_pass'; rule_order := 8;
  message := 'Daily pass already used for one class.';
  status := CASE WHEN v_slot_found IS NULL THEN 'skip'
                 WHEN public.booking_daily_pass_used(p_user_id, p_member_id, p_schedule_id) THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  rule := 'trial_quota'; rule_order := 9;
  message := 'Your free trial sessions are all used up.';
  status := CASE WHEN v_slot_found IS NULL THEN 'skip'
                 WHEN public.booking_trial_used_up(p_user_id, p_member_id, p_schedule_id, p_booking_date) THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  -- Their own row for this session, and how often they cancelled it.
  SELECT max(b.member_cancel_count) INTO v_cancels
  FROM public.bookings b
  WHERE b.schedule_id = p_schedule_id
    AND b.booking_date = p_booking_date
    AND ( (p_user_id   IS NOT NULL AND b.user_id   = p_user_id)
       OR (p_member_id IS NOT NULL AND b.member_id = p_member_id) );
  rule := 'cancel_limit'; rule_order := 12;
  message := 'You have cancelled this session 5 times. Message the academy on WhatsApp if you want to join.';
  status := CASE WHEN COALESCE(v_cancels, 0) >= 5 THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  -- Who can join: the class's age and gender settings, for everyone who books it - a
  -- member, a guardian for a child, a coach booking themself. An open session (no class) has none.
  v_fit := CASE WHEN v_class_id IS NULL THEN NULL
                ELSE public.booking_class_fit_problem(p_user_id, p_member_id, v_class_id, p_booking_date) END;
  rule := 'class_fit'; rule_order := 13;
  message := COALESCE(v_fit, 'This class is not open to them.');
  status := CASE WHEN v_slot_found IS NULL THEN 'skip' WHEN v_fit IS NOT NULL THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;

  -- The belt grace: once the person attended the grace of classes, a new booking
  -- needs their belt and experience. Bookings already made stay; a coach booking themself has none.
  v_belt := v_slot_found IS NOT NULL AND NOT COALESCE(p_coach_self, false)
            AND EXISTS (SELECT 1 FROM public.training_gaps(public.booking_person(p_user_id, p_member_id)) g
                         WHERE g.item = 'belt' AND g.blocking);
  rule := 'belt_needed'; rule_order := 14;
  message := 'Add your belt and experience to book more classes.';
  status := CASE WHEN v_slot_found IS NULL OR COALESCE(p_coach_self, false) THEN 'skip' WHEN v_belt THEN 'fail' ELSE 'pass' END;
  RETURN NEXT;
END;
$$;

-- 7. Ask's can't-check-in Why learns the gate
-- Same body as the baseline, plus waiver_signed / emergency_contact / medical_info (rules 5–7), read from
-- the same training_gaps() the trigger refuses from. detail = when a waiting item starts to refuse.

CREATE OR REPLACE FUNCTION "public"."admin_why_cant_check_in"("p_user_id" "uuid", "p_member_id" "uuid", "p_schedule_id" "uuid", "p_booking_date" "date") RETURNS TABLE("rule" "text", "rule_order" integer, "status" "text", "message" "text", "detail" "text")
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_member  uuid := p_member_id;
  v_booking public.bookings%ROWTYPE;
  v_found   boolean := false;
BEGIN
  IF NOT public.can_write_admin_table((SELECT auth.uid()), 'members') THEN
    RAISE EXCEPTION 'Only staff who may open Members can run a Why check.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (p_user_id IS NULL) = (p_member_id IS NULL) THEN
    RAISE EXCEPTION 'Give an account or a child member, not both.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  IF p_user_id IS NOT NULL THEN
    SELECT m.id INTO v_member
    FROM public.members m
    WHERE m.legacy_user_id = p_user_id OR m.account_id = p_user_id
    ORDER BY (m.legacy_user_id = p_user_id) DESC NULLS LAST
    LIMIT 1;

    rule := 'registration_finished'; rule_order := 0; detail := NULL;
    message := 'Their registration is not finished.';
    status := CASE WHEN EXISTS (SELECT 1 FROM public.incomplete_registrations() ir WHERE ir.user_id = p_user_id)
                   THEN 'fail' ELSE 'pass' END;
    RETURN NEXT;
  ELSE
    rule := 'guardian_verified'; rule_order := 0; detail := NULL;
    message := 'No guardian link of theirs is verified.';
    status := CASE WHEN public.child_lacks_verified_guardian(p_member_id) THEN 'fail' ELSE 'pass' END;
    RETURN NEXT;
  END IF;

  -- Their booking for the session: a live one before a cancelled one, the newest first.
  SELECT b.* INTO v_booking
  FROM public.bookings b
  WHERE b.schedule_id = p_schedule_id
    AND b.booking_date = p_booking_date
    AND (CASE WHEN p_user_id IS NOT NULL
              THEN b.user_id = p_user_id OR (v_member IS NOT NULL AND b.member_id = v_member)
              ELSE b.member_id = p_member_id END)
  ORDER BY (b.status <> 'cancelled') DESC, b.created_at DESC NULLS LAST
  LIMIT 1;
  v_found := FOUND;

  rule := 'has_booking'; rule_order := 1; detail := NULL;
  message := 'They have no booking for this session.';
  status := CASE WHEN v_found THEN 'pass' ELSE 'fail' END;
  RETURN NEXT;

  rule := 'booking_confirmed'; rule_order := 2; detail := v_booking.status;
  message := 'Only a confirmed booking can be checked in.';
  status := CASE WHEN NOT v_found THEN 'skip' WHEN v_booking.status = 'confirmed' THEN 'pass' ELSE 'fail' END;
  RETURN NEXT;

  -- The window matters only for a booking that can still be checked in.
  RETURN QUERY
  SELECT c.rule, c.rule_order,
         CASE WHEN v_found AND v_booking.status = 'confirmed' THEN c.status ELSE 'skip' END,
         c.message, NULL::text
  FROM public.member_check_in_rule_checks(p_schedule_id, p_booking_date,
                                          CASE WHEN v_found THEN v_booking.class_time_snapshot END, now()) c;

  -- The check-in gate: the rows trg_training_gate refuses from, for the person checked in.
  RETURN QUERY
  SELECT x.k, x.o,
         CASE WHEN g.item IS NOT NULL AND g.blocking THEN 'fail' ELSE 'pass' END,
         public.training_gap_message(x.i),
         CASE WHEN g.item IS NOT NULL AND NOT g.blocking
              THEN 'Refuses from ' || to_char(g.blocks_from AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') END
    FROM (VALUES ('waiver', 'waiver_signed', 5), ('emergency', 'emergency_contact', 6), ('medical', 'medical_info', 7)) x(i, k, o)
    LEFT JOIN public.training_gaps(public.booking_person(p_user_id, p_member_id)) g ON g.item = x.i
   ORDER BY x.o;
END;
$$;

-- 8. A finished sign-up needs a signature
-- Same body as 20261029190000_activity_log_members, plus the signature check before anything is filed:
-- the person's own row and every child they added (a pending link counts) signed the current version.

CREATE OR REPLACE FUNCTION public.registration_unsigned_members(p_account_id uuid)
RETURNS TABLE(member_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p.id
    FROM (SELECT m.id FROM public.members m
           WHERE m.member_type = 'adult' AND (m.account_id = p_account_id OR m.legacy_user_id = p_account_id)
          UNION
          SELECT g.member_id FROM public.guardian_relationships g
            JOIN public.members m ON m.id = g.member_id AND m.member_type = 'child'
           WHERE g.guardian_account_id = p_account_id AND g.verification_status <> 'rejected') p
   WHERE NOT public.waiver_signed_current(p.id);
$$;
REVOKE ALL ON FUNCTION public.registration_unsigned_members(uuid) FROM PUBLIC, anon, authenticated;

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

  -- the waiver is signed before the sign-up is finished - the person and every child they added.
  IF EXISTS (SELECT 1 FROM public.registration_unsigned_members(v_uid)) THEN
    RAISE EXCEPTION 'Sign the waiver to finish your registration.' USING ERRCODE = 'check_violation';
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

-- 9. Belt reminders
-- Uncategorised on purpose (always sent): the third one is about a booking that will be refused, like
-- booking_cancelled_by_academy. {{whose}} = "your" / "Aisha's"; {{whose_title}} = "Your" / "Aisha's".

INSERT INTO public.automation_settings (key, enabled, title, message, category) VALUES
  ('training_belt_first_class', true, 'How Was {{whose_title}} First Class?',
   'Add {{whose}} belt and experience so {{whose}} coach knows where to start. It takes a minute.', NULL),
  ('training_belt_second_class', true, 'Nice Work, Two Classes In',
   'One class left before we need {{whose}} belt and experience. Add them now and you''re set.', NULL),
  ('training_belt_needed', true, 'Add {{whose_title}} Belt to Keep Booking',
   '{{whose_title}} next booking needs {{whose}} belt and experience. Add them in a minute.', NULL)
ON CONFLICT (key) DO NOTHING;

-- One reminder for one person, once per template (notification_dispatch_log `<key>` / member id): to the
-- account for an adult (never staff or a coach), to the verified guardians for a child, naming the child.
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
         CASE WHEN v_account IS NOT NULL THEN '/user/profile' ELSE '/user/family' END,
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

-- Every 15 minutes: classes that ended 1 to 24 hours ago, attended, by someone whose belt is not known.
-- Class 1 → first, class 2 → second (both only while under the grace), at or past the grace → needed.
CREATE OR REPLACE FUNCTION public.send_training_belt_reminders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r        record;
  v_grace  integer := public.training_belt_grace_classes();
  v_count  integer;
  v_key    text;
  v_sent   integer := 0;
BEGIN
  FOR r IN
    SELECT DISTINCT public.booking_person(b.user_id, b.member_id) AS member_id
      FROM public.bookings b
      CROSS JOIN LATERAL public.booking_session_window(b.schedule_id, b.booking_date, b.class_time_snapshot) w
     WHERE b.status = 'attended'
       AND b.booking_date BETWEEN public.jakarta_today() - 1 AND public.jakarta_today()
       AND w.ends_at <= now() - interval '1 hour'
       AND w.ends_at > now() - interval '25 hours'
  LOOP
    CONTINUE WHEN r.member_id IS NULL
               OR NOT EXISTS (SELECT 1 FROM public.training_gaps(r.member_id) g WHERE g.item = 'belt');
    v_count := public.member_attended_count(r.member_id);
    v_key := CASE WHEN v_count >= v_grace THEN 'training_belt_needed'
                  WHEN v_count = 1 THEN 'training_belt_first_class'
                  WHEN v_count = 2 THEN 'training_belt_second_class' END;
    CONTINUE WHEN v_key IS NULL;
    BEGIN
      v_sent := v_sent + public.send_training_belt_reminder(r.member_id, v_key);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'send_training_belt_reminders: % (%)', SQLERRM, SQLSTATE;
    END;
  END LOOP;
  RETURN v_sent;
END;
$$;
REVOKE ALL ON FUNCTION public.send_training_belt_reminders() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('send-training-belt-reminders', '*/15 * * * *', 'SELECT public.send_training_belt_reminders()');
