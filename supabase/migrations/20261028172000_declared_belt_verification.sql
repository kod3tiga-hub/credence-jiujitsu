-- the belt chosen at sign-up becomes the belt, waiting for verification.
--
-- * users.belt_verified_at / members.belt_verified_at: NULL = the academy has not verified the
--  belt yet. "Waiting for verification" = declared belt above White AND not verified (white is
--  never waiting). Every admin belt save (promotion, correction, Verify belt) stamps it.
-- * fn_apply_declared_belt (BEFORE INSERT/UPDATE on users and members):
--    - while unverified, a changed declared_belt becomes belt_rank with 0 stripes (a belt an
--      admin already promoted is never overwritten);
--    - once verified, a person's own declared_belt / first_time_bjj are locked ("Set by your
--      coach"); only staff (admin, moderator with the Members grant) and service_role write them;
--    - belt_verified_at itself is never writable by the member.
--  It is named so it fires AFTER trg_guard_belt_rank_changes / trg_prevent_user_belt_modification:
--  a member still never sends belt_rank, the database sets it.
-- * admin_verify_belt: Verify belt at the same belt (no belt_promotions row, no notification).
-- * admin_promote_account_belt / admin_set_member_belt / admin_correct_belt also stamp it.
-- * admin_member_attention lists 'belt' items (Needs attention).
-- * Existing people: belt = declared belt at 0 stripes, unless the
--  belt was already set by an admin (any belt_promotions row, or a belt that is not the untouched
--  White / 0 stripes); all with a declared belt above White are waiting.

ALTER TABLE public.users   ADD COLUMN IF NOT EXISTS belt_verified_at timestamptz;
ALTER TABLE public.members ADD COLUMN IF NOT EXISTS belt_verified_at timestamptz;

COMMENT ON COLUMN public.users.belt_verified_at IS
  'When the academy verified this belt (NULL = not yet). Written only by admin belt functions; a member cannot set it.';
COMMENT ON COLUMN public.members.belt_verified_at IS
  'When the academy verified this belt (NULL = not yet). Written only by admin belt functions; a guardian cannot set it.';


-- Existing people. Run before the trigger exists, with the belt guards off for the statement.
ALTER TABLE public.users DISABLE TRIGGER trg_guard_belt_rank_changes;
ALTER TABLE public.users DISABLE TRIGGER trg_prevent_user_belt_modification;

UPDATE public.users u
   SET belt_rank = u.declared_belt, belt_stripes = 0
 WHERE u.declared_belt IS NOT NULL
   AND u.declared_belt <> 'white'
   AND u.belt_rank = 'white'
   AND coalesce(u.belt_stripes, 0) = 0
   AND NOT EXISTS (SELECT 1 FROM public.belt_promotions bp WHERE bp.user_id = u.id AND bp.member_id IS NULL);

ALTER TABLE public.users ENABLE TRIGGER trg_guard_belt_rank_changes;
ALTER TABLE public.users ENABLE TRIGGER trg_prevent_user_belt_modification;

-- Child members only (an account's own members row has legacy_user_id; its belt lives on users).
UPDATE public.members m
   SET belt_rank = m.declared_belt, belt_stripes = 0
 WHERE m.legacy_user_id IS NULL
   AND m.declared_belt IS NOT NULL
   AND m.declared_belt <> 'white'
   AND m.belt_rank = 'white'
   AND coalesce(m.belt_stripes, 0) = 0
   AND NOT EXISTS (SELECT 1 FROM public.belt_promotions bp WHERE bp.member_id = m.id);


-- The rule
CREATE OR REPLACE FUNCTION public.fn_apply_declared_belt() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_service boolean := auth.role() = 'service_role';
  v_staff   boolean := v_service OR public.can_write_admin_table(auth.uid(), 'belt_promotions');
  v_set_by_admin boolean;
BEGIN
  -- belt_verified_at is the academy's mark: a member or guardian can neither set nor clear it.
  IF NOT v_staff THEN
    IF TG_OP = 'INSERT' THEN
      NEW.belt_verified_at := NULL;
    ELSE
      NEW.belt_verified_at := OLD.belt_verified_at;
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    -- Staff changing the belt itself (Edit Member, a promotion) verifies it. service_role (edge
    -- functions, imports) does not: it carries no academy decision.
    IF NEW.belt_verified_at IS NULL AND NOT v_service AND v_staff
       AND (NEW.belt_rank IS DISTINCT FROM OLD.belt_rank OR NEW.belt_stripes IS DISTINCT FROM OLD.belt_stripes) THEN
      NEW.belt_verified_at := now();
    END IF;

    -- Verified: the declared belt is set by the coach, not the member.
    IF OLD.belt_verified_at IS NOT NULL AND NOT v_staff THEN
      NEW.declared_belt  := OLD.declared_belt;
      NEW.first_time_bjj := OLD.first_time_bjj;
      RETURN NEW;
    END IF;
  END IF;

  -- Unverified: the belt follows the declared belt (0 stripes).
  IF NEW.belt_verified_at IS NULL AND NEW.declared_belt IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      -- A row inserted with its own belt (an import) keeps it.
      IF NEW.belt_rank = 'white' AND coalesce(NEW.belt_stripes, 0) = 0 THEN
        NEW.belt_rank := NEW.declared_belt;
        NEW.belt_stripes := 0;
      END IF;
    ELSIF NEW.declared_belt IS DISTINCT FROM OLD.declared_belt THEN
      IF TG_TABLE_NAME = 'users' THEN
        SELECT EXISTS (SELECT 1 FROM public.belt_promotions bp WHERE bp.user_id = NEW.id AND bp.member_id IS NULL)
          INTO v_set_by_admin;
      ELSE
        SELECT EXISTS (SELECT 1 FROM public.belt_promotions bp WHERE bp.member_id = NEW.id)
          INTO v_set_by_admin;
      END IF;
      IF NOT v_set_by_admin THEN
        NEW.belt_rank := NEW.declared_belt;
        NEW.belt_stripes := 0;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

ALTER FUNCTION public.fn_apply_declared_belt() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.fn_apply_declared_belt() FROM PUBLIC, anon;
GRANT ALL ON FUNCTION public.fn_apply_declared_belt() TO authenticated, service_role;

-- 'trg_users_…' sorts after trg_guard_belt_rank_changes and trg_prevent_user_belt_modification,
-- so those guards still see an unchanged belt_rank from a member and this sets it afterwards.
CREATE OR REPLACE TRIGGER trg_users_declared_belt
  BEFORE INSERT OR UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.fn_apply_declared_belt();

CREATE OR REPLACE TRIGGER trg_members_declared_belt
  BEFORE INSERT OR UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.fn_apply_declared_belt();


-- Admin belt functions stamp the verification
CREATE OR REPLACE FUNCTION public.admin_promote_account_belt(
  p_user_id        uuid,
  p_from_belt      text,
  p_from_stripes   integer,
  p_belt_rank      text,
  p_belt_stripes   integer,
  p_notes          text DEFAULT NULL,
  p_promotion_date date DEFAULT NULL
) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'public', 'pg_temp'
    AS $$
DECLARE
  v_date date := coalesce(p_promotion_date, public.jakarta_today());
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'belt_promotions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to set belts'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF p_belt_stripes < 0 OR p_belt_stripes > 4 THEN
    RAISE EXCEPTION 'Stripes must be between 0 and 4' USING ERRCODE = 'check_violation';
  END IF;
  IF v_date > public.jakarta_today() THEN
    RAISE EXCEPTION 'The promotion date cannot be in the future' USING ERRCODE = 'check_violation';
  END IF;

  UPDATE public.users
     SET belt_rank        = p_belt_rank,
         belt_stripes     = p_belt_stripes,
         declared_belt    = coalesce(nullif(declared_belt, ''), p_belt_rank),
         first_time_bjj   = false,
         belt_verified_at = coalesce(belt_verified_at, now())
   WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'no_data_found';
  END IF;

  INSERT INTO public.belt_promotions
    (user_id, from_belt, to_belt, from_stripes, to_stripes, promotion_date, promoted_by, instructor_notes)
  VALUES
    (p_user_id, coalesce(nullif(p_from_belt, ''), 'no_belt'), p_belt_rank, coalesce(p_from_stripes, 0),
     p_belt_stripes, v_date, auth.uid(), p_notes);
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_set_member_belt(
  p_member_id      uuid,
  p_belt_rank      text,
  p_belt_stripes   integer DEFAULT 0,
  p_notes          text DEFAULT NULL,
  p_promotion_date date DEFAULT NULL
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_old_belt    text;
  v_old_stripes integer;
  v_account     uuid;
  v_date        date := coalesce(p_promotion_date, public.jakarta_today());
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'belt_promotions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to set belts';
  END IF;
  IF p_belt_stripes < 0 OR p_belt_stripes > 4 THEN
    RAISE EXCEPTION 'Stripes must be between 0 and 4';
  END IF;
  IF v_date > public.jakarta_today() THEN
    RAISE EXCEPTION 'The promotion date cannot be in the future';
  END IF;

  SELECT belt_rank, COALESCE(belt_stripes, 0), account_id
    INTO v_old_belt, v_old_stripes, v_account
    FROM public.members WHERE id = p_member_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Member not found'; END IF;

  UPDATE public.members
    SET belt_rank = p_belt_rank, belt_stripes = p_belt_stripes, updated_at = now(),
        belt_verified_at = coalesce(belt_verified_at, now())
    WHERE id = p_member_id;

  IF v_old_belt IS DISTINCT FROM p_belt_rank OR v_old_stripes IS DISTINCT FROM p_belt_stripes THEN
    INSERT INTO public.belt_promotions
      (user_id, member_id, from_belt, to_belt, from_stripes, to_stripes, promotion_date, promoted_by, instructor_notes)
    VALUES
      (v_account, p_member_id, v_old_belt, p_belt_rank, v_old_stripes, p_belt_stripes, v_date, auth.uid(), p_notes);
  END IF;
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_correct_belt(
  p_user_id      uuid,
  p_member_id    uuid,
  p_belt_rank    text,
  p_belt_stripes integer
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'belt_promotions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to set belts'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (p_user_id IS NULL) = (p_member_id IS NULL) THEN
    RAISE EXCEPTION 'Give either an account or a child member' USING ERRCODE = 'check_violation';
  END IF;
  IF p_belt_stripes < 0 OR p_belt_stripes > 4 THEN
    RAISE EXCEPTION 'Stripes must be between 0 and 4' USING ERRCODE = 'check_violation';
  END IF;

  IF p_user_id IS NOT NULL THEN
    UPDATE public.users
       SET belt_rank = p_belt_rank, belt_stripes = p_belt_stripes,
           belt_verified_at = coalesce(belt_verified_at, now())
     WHERE id = p_user_id;
  ELSE
    UPDATE public.members
       SET belt_rank = p_belt_rank, belt_stripes = p_belt_stripes, updated_at = now(),
           belt_verified_at = coalesce(belt_verified_at, now())
     WHERE id = p_member_id;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;


-- Verify belt at the belt they already hold: only the verification is written (the caller adds the
-- Activity Log entry). Exactly one of p_user_id / p_member_id.
CREATE OR REPLACE FUNCTION public.admin_verify_belt(
  p_user_id   uuid,
  p_member_id uuid
) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'belt_promotions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering this area, to set belts'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (p_user_id IS NULL) = (p_member_id IS NULL) THEN
    RAISE EXCEPTION 'Give either an account or a child member' USING ERRCODE = 'check_violation';
  END IF;

  IF p_user_id IS NOT NULL THEN
    UPDATE public.users SET belt_verified_at = coalesce(belt_verified_at, now()) WHERE id = p_user_id;
  ELSE
    UPDATE public.members SET belt_verified_at = coalesce(belt_verified_at, now()), updated_at = now() WHERE id = p_member_id;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;

ALTER FUNCTION public.admin_verify_belt(uuid, uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_verify_belt(uuid, uuid) FROM PUBLIC, anon;
GRANT ALL ON FUNCTION public.admin_verify_belt(uuid, uuid) TO authenticated, service_role;


-- Needs attention: a belt waiting for verification
CREATE OR REPLACE FUNCTION public.admin_member_attention()
RETURNS TABLE(kind text, item_id uuid, member_id uuid, account_ids uuid[], created_at timestamptz, summary text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public', 'pg_temp'
    AS $$
#variable_conflict use_column
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF NOT (
    public.is_admin_account(v_uid)
    OR (public.has_role(v_uid, 'moderator'::public.app_role) AND EXISTS (
      SELECT 1 FROM public.admin_managed_accounts a
       WHERE a.user_id = v_uid AND a.is_active
         AND jsonb_typeof(a.permissions) = 'array'
         AND a.permissions ? '/admin/members'))
  ) THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or the Members grant, to see what needs attention';
  END IF;

  RETURN QUERY
  WITH excluded AS (
    SELECT s AS id FROM public.get_staff_account_ids() s
    UNION
    SELECT c FROM public.get_coach_account_ids() c
  ),
  items AS (
    SELECT 'guardian_link'::text AS kind, gr.id AS item_id, gr.member_id AS member_id,
           gr.guardian_account_id AS account_id, gr.created_at AS created_at,
           'Guardian link for ' || COALESCE(m.full_name, 'a child') || ' waiting for verification' AS summary
      FROM public.guardian_relationships gr
      JOIN public.members m ON m.id = gr.member_id
     WHERE gr.verification_status = 'pending'
    UNION ALL
    SELECT 'package_request', pr.id,
           COALESCE(pr.beneficiary_member_id,
                    (SELECT sm.id FROM public.members sm WHERE sm.account_id = pr.user_id ORDER BY sm.created_at LIMIT 1)),
           pr.user_id, pr.created_at,
           'Package request for '
             || COALESCE(bm.full_name, u.full_name, u.email, 'a member')
             || COALESCE(': ' || mp.name, ': ' || pr.program_interest, '')
             || ' waiting for review'
      FROM public.package_requests pr
      LEFT JOIN public.members bm ON bm.id = pr.beneficiary_member_id
      LEFT JOIN public.users u ON u.id = pr.user_id
      LEFT JOIN public.membership_plans mp ON mp.id = pr.membership_plan_id
     WHERE pr.status = 'pending'
    UNION ALL
    SELECT 'payment', pi.id,
           COALESCE(pi.beneficiary_member_id,
                    (SELECT sm.id FROM public.members sm WHERE sm.account_id = pi.user_id ORDER BY sm.created_at LIMIT 1)),
           pi.user_id, COALESCE(pi.updated_at, pi.created_at),
           'Payment for invoice ' || pi.invoice_number || ' waiting for verification'
      FROM public.payment_invoices pi
     WHERE pi.status = 'waiting_verification'
    UNION ALL
    -- An account's belt: item id = users.id, shown on the member's own page.
    SELECT 'belt', u.id,
           (SELECT sm.id FROM public.members sm WHERE sm.legacy_user_id = u.id LIMIT 1),
           u.id, u.created_at,
           'Belt waiting for verification: ' || COALESCE(u.full_name, u.email, 'a member')
             || ' says ' || initcap(u.declared_belt)
      FROM public.users u
     WHERE u.belt_verified_at IS NULL AND u.declared_belt IS NOT NULL AND u.declared_belt <> 'white'
    UNION ALL
    -- A child's belt: item id = members.id, shown on the child only (not on the guardian).
    SELECT 'belt', cm.id, cm.id, NULL::uuid, cm.created_at,
           'Belt waiting for verification: ' || COALESCE(cm.full_name, 'a child')
             || ' says ' || initcap(cm.declared_belt)
      FROM public.members cm
     WHERE cm.legacy_user_id IS NULL
       AND cm.belt_verified_at IS NULL AND cm.declared_belt IS NOT NULL AND cm.declared_belt <> 'white'
  )
  SELECT i.kind,
         i.item_id,
         -- an account's own member is left out with its excluded account; a child stays
         CASE WHEN i.account_id IN (SELECT id FROM excluded)
                   AND EXISTS (SELECT 1 FROM public.members x WHERE x.id = i.member_id AND x.account_id = i.account_id)
              THEN NULL ELSE i.member_id END,
         CASE WHEN i.account_id IS NULL OR i.account_id IN (SELECT id FROM excluded)
              THEN ARRAY[]::uuid[] ELSE ARRAY[i.account_id] END,
         i.created_at,
         i.summary
    FROM items i
   WHERE NOT (
     (i.account_id IS NULL OR i.account_id IN (SELECT id FROM excluded))
     AND (i.member_id IS NULL
          OR EXISTS (SELECT 1 FROM public.members x WHERE x.id = i.member_id AND x.account_id IN (SELECT id FROM excluded)))
   )
   ORDER BY i.created_at;
END; $$;
