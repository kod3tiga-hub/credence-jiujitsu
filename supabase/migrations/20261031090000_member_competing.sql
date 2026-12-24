-- Two portal reads for competitions and achievements.
--
-- 1. get_portal_competitions(p_search, p_limit): the competitions a signed-in member or coach may
--   see - every approved one (an admin's, or a member-added one an admin approved) and the ones
--   this person added that still wait - newest first, searchable by name, organiser or city. The
--   *Add a competition* sheet searches it first (never two records for one tournament), and the
--   portal's competition list shows the approved member-added ones, which have no News & Events
--   item. Counts only (athlete_count, the viewer's own entries); names stay in
--   get_portal_competition.
-- 2. get_member_featured_news(p_member_id): the live items (Public and Members-only, never an
--   announcement) that tag a person this account manages - themselves or a verified child - for
--   the Achievements page. Anyone else's member id returns an empty list.

-- 1. Competitions a member may see

CREATE OR REPLACE FUNCTION public.get_portal_competitions(p_search text DEFAULT NULL, p_limit integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_q   text := nullif(btrim(coalesce(p_search, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object(
             'id', c.id, 'name', c.name, 'organiser', c.organiser, 'level', c.level,
             'starts_on', c.starts_on, 'ends_on', c.ends_on, 'city', c.city,
             'origin', c.origin, 'approval', c.approval,
             'item_slug', (SELECT i.slug FROM public.news_items i
                            WHERE i.competition_id = c.id AND i.kind = 'competition'
                              AND public.news_is_live(i.status, i.publish_at)
                            ORDER BY i.publish_at DESC LIMIT 1),
             'athlete_count', public.competition_athlete_count(c.id),
             'my_entries', (SELECT count(*) FROM public.competition_entries e
                             WHERE e.competition_id = c.id AND public.can_manage_member(e.member_id)))
           ORDER BY c.starts_on DESC, c.name), '[]'::jsonb)
      FROM (
        SELECT c0.*
          FROM public.competitions c0
         WHERE (c0.approval = 'approved' OR (c0.approval = 'pending' AND c0.created_by = v_uid))
           AND (v_q IS NULL
                OR c0.name ILIKE '%' || v_q || '%'
                OR c0.organiser ILIKE '%' || v_q || '%'
                OR c0.city ILIKE '%' || v_q || '%'
                OR to_char(c0.starts_on, 'YYYY') = v_q)
         ORDER BY c0.starts_on DESC, c0.name
         LIMIT least(greatest(coalesce(p_limit, 30), 1), 100)
      ) c
  );
END;
$$;

COMMENT ON FUNCTION public.get_portal_competitions(text, integer) IS
  'Portal competition list: approved competitions and the caller''s own pending ones, newest first, searchable by name, organiser, city or year. Counts only — names come from get_portal_competition.';

-- 2. Items featuring a person (Achievements)

CREATE OR REPLACE FUNCTION public.get_member_featured_news(p_member_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  IF p_member_id IS NULL OR NOT public.can_manage_member(p_member_id) THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(public.news_item_json(i.id, true, false) ORDER BY i.publish_at DESC), '[]'::jsonb)
      FROM public.news_items i
     WHERE i.kind <> 'announcement'
       AND public.news_is_live(i.status, i.publish_at)
       AND EXISTS (SELECT 1 FROM public.news_item_tags t WHERE t.item_id = i.id AND t.member_id = p_member_id)
  );
END;
$$;

COMMENT ON FUNCTION public.get_member_featured_news(uuid) IS
  'Achievements: live items tagging this member — the caller themselves or a verified child; anyone else gets an empty list.';

-- 3. Grants

REVOKE ALL ON FUNCTION public.get_portal_competitions(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_portal_competitions(text, integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_member_featured_news(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_member_featured_news(uuid) TO authenticated, service_role;
