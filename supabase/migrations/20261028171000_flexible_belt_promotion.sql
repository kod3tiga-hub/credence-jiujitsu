-- Promote Belt picks the belt, the date, or a correction.
--
-- * admin_promote_account_belt / admin_set_member_belt take a promotion date
--  (default: today in Jakarta) and refuse a future one. A jump of several steps is
--  still ONE belt_promotions row, so the member gets one notification.
-- * admin_correct_belt sets a belt WITHOUT a belt_promotions row (a lower belt is a
--  correction: no notification, no count in Progress / Achievements / reports).
--  The caller writes the Activity Log entry.
-- Permission check: can_write_admin_table(auth.uid, 'belt_promotions').

DROP FUNCTION IF EXISTS public.admin_promote_account_belt(uuid, text, integer, text, integer, text);
DROP FUNCTION IF EXISTS public.admin_set_member_belt(uuid, text, integer, text);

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
     SET belt_rank      = p_belt_rank,
         belt_stripes   = p_belt_stripes,
         declared_belt  = coalesce(nullif(declared_belt, ''), p_belt_rank),
         first_time_bjj = false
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

ALTER FUNCTION public.admin_promote_account_belt(uuid, text, integer, text, integer, text, date) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_promote_account_belt(uuid, text, integer, text, integer, text, date) FROM PUBLIC, anon;
GRANT ALL ON FUNCTION public.admin_promote_account_belt(uuid, text, integer, text, integer, text, date) TO authenticated, service_role;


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
    SET belt_rank = p_belt_rank, belt_stripes = p_belt_stripes, updated_at = now()
    WHERE id = p_member_id;

  IF v_old_belt IS DISTINCT FROM p_belt_rank OR v_old_stripes IS DISTINCT FROM p_belt_stripes THEN
    INSERT INTO public.belt_promotions
      (user_id, member_id, from_belt, to_belt, from_stripes, to_stripes, promotion_date, promoted_by, instructor_notes)
    VALUES
      (v_account, p_member_id, v_old_belt, p_belt_rank, v_old_stripes, p_belt_stripes, v_date, auth.uid(), p_notes);
  END IF;
END;
$$;

ALTER FUNCTION public.admin_set_member_belt(uuid, text, integer, text, date) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_set_member_belt(uuid, text, integer, text, date) FROM PUBLIC, anon;
GRANT ALL ON FUNCTION public.admin_set_member_belt(uuid, text, integer, text, date) TO authenticated, service_role;


-- A correction: the belt is set, no belt_promotions row is written, so
-- trg_notify_belt_promotion never fires. Exactly one of p_user_id / p_member_id.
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
       SET belt_rank = p_belt_rank, belt_stripes = p_belt_stripes
     WHERE id = p_user_id;
  ELSE
    UPDATE public.members
       SET belt_rank = p_belt_rank, belt_stripes = p_belt_stripes, updated_at = now()
     WHERE id = p_member_id;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found' USING ERRCODE = 'no_data_found';
  END IF;
END;
$$;

ALTER FUNCTION public.admin_correct_belt(uuid, uuid, text, integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.admin_correct_belt(uuid, uuid, text, integer) FROM PUBLIC, anon;
GRANT ALL ON FUNCTION public.admin_correct_belt(uuid, uuid, text, integer) TO authenticated, service_role;
