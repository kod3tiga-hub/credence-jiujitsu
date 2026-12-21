-- The staff read of competition entries, and no staff account as an athlete.
-- 1. admin_competition_entries(p_competition_id, p_member_id): every entry with its competition, division
--   and athlete (name, child, coach) - the Athletes & results tab (one competition), the Competition
--   record (all) and the member profile's history (one person). Staff granted /admin/news read all; a
--   moderator granted /admin/members only (the profile) reads one person's. A moderator granted only
--   the page cannot read `members`, so the names come from here, never from a client join.
-- 2. admin_add_competition_entry refuses a staff account (members, children and active coaches only).

-- 1. The staff read

CREATE OR REPLACE FUNCTION public.admin_competition_entries(p_competition_id uuid DEFAULT NULL, p_member_id uuid DEFAULT NULL)
RETURNS TABLE (
  entry_id uuid, competition_id uuid, competition_name text, organiser text, level text, starts_on date,
  ends_on date, city text, competition_origin text, competition_approval text, division_id uuid,
  division_label text, division_approval text, member_id uuid, account_id uuid, full_name text,
  is_child boolean, is_coach boolean, status text, decline_reason text, result text, result_status text,
  proof_path text, proof_url text, created_at timestamptz, confirmed_at timestamptz, result_confirmed_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF NOT (public.can_write_admin_table(v_actor, 'competition_entries')
          OR (p_member_id IS NOT NULL AND public.can_write_admin_table(v_actor, 'members'))) THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  RETURN QUERY
    SELECT e.id, c.id, c.name, c.organiser, c.level, c.starts_on, c.ends_on, c.city, c.origin, c.approval,
           d.id, public.competition_division_label(d.format, d.belt, d.age_group, d.weight_class), d.approval,
           m.id, a.acc, btrim(m.full_name), public.news_member_is_child(m.id),
           coalesce(a.acc IS NOT NULL AND public.is_active_coach(a.acc), false),
           e.status, e.decline_reason, e.result, e.result_status, e.proof_path, e.proof_url,
           e.created_at, e.confirmed_at, e.result_confirmed_at
      FROM public.competition_entries e
      JOIN public.competitions c ON c.id = e.competition_id
      JOIN public.competition_divisions d ON d.id = e.division_id
      JOIN public.members m ON m.id = e.member_id
      CROSS JOIN LATERAL (SELECT coalesce(m.account_id, m.legacy_user_id) AS acc) a
     WHERE (p_competition_id IS NULL OR e.competition_id = p_competition_id)
       AND (p_member_id IS NULL OR e.member_id = p_member_id)
     ORDER BY c.starts_on DESC, c.name, d.format, d.belt, d.age_group, d.weight_class, lower(btrim(m.full_name));
END;
$$;

COMMENT ON FUNCTION public.admin_competition_entries(uuid, uuid) IS
  'competition entries with competition, division and athlete for staff — one competition, one person (the admin member profile; a Members grant is enough there) or all (the Competition record).';

-- 2. Never a staff athlete

CREATE OR REPLACE FUNCTION public.admin_add_competition_entry(p_competition_id uuid, p_division_id uuid, p_member_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_refusal text;
  v_acc     uuid;
  v_id      uuid;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'competition_entries') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  v_refusal := public.news_entry_target_refusal(p_competition_id, p_division_id);
  IF v_refusal IS NOT NULL THEN
    RAISE EXCEPTION '%', v_refusal;
  END IF;
  SELECT coalesce(m.account_id, m.legacy_user_id) INTO v_acc FROM public.members m WHERE m.id = p_member_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That athlete was not found.';
  END IF;
  -- A child has no login; everyone else is a member account or an active coach.
  IF v_acc IS NOT NULL AND NOT public.can_join_competitions(v_acc) THEN
    RAISE EXCEPTION 'Only members, children and active coaches compete for the academy — not staff accounts.';
  END IF;
  INSERT INTO public.competition_entries (competition_id, division_id, member_id, status, confirmed_by, confirmed_at)
  VALUES (p_competition_id, p_division_id, p_member_id, 'confirmed', v_actor, now())
  ON CONFLICT (division_id, member_id) DO UPDATE
     SET status = 'confirmed', decline_reason = NULL,
         confirmed_by = CASE WHEN competition_entries.status = 'confirmed' THEN competition_entries.confirmed_by ELSE EXCLUDED.confirmed_by END,
         confirmed_at = CASE WHEN competition_entries.status = 'confirmed' THEN competition_entries.confirmed_at ELSE EXCLUDED.confirmed_at END
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_competition_entries(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_competition_entries(uuid, uuid) TO authenticated, service_role;
