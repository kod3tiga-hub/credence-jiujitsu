-- A child member has no login, so the portal books a child with user_id NULL and member_id the
-- child. get_session_bookers lists booked children too:
--  * other members see a child's FIRST name only, only in a kids class (classes.category 'kids'),
--    and only when they are a guardian booked in that session - a verified guardian link to a
--    child who holds a confirmed or attended booking of the same session and date;
--  * nobody else sees the child at all (no photo, no belt, no member id beyond the row itself);
--  * the public site never shows a child: this function is granted to authenticated only, and
--    get_class_bookers (the other roster) joins users only. The decision is
--    made here, inside the read function (the privacy_allows pattern), never in the browser. Admin
--    Bookings reads members + guardian_relationships under their own RLS.
--
-- The return type gains member_id and is_child, so the function is dropped and created again
-- (CREATE OR REPLACE cannot change a return type); the grants are restored as they were.

DROP FUNCTION IF EXISTS public.get_session_bookers(uuid, date);

CREATE FUNCTION public.get_session_bookers(p_schedule_id uuid, p_booking_date date)
RETURNS TABLE(
  user_id uuid,
  user_full_name text,
  profile_photo_url text,
  belt_rank text,
  belt_stripes integer,
  is_coach boolean,
  member_id uuid,
  is_child boolean
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT r.user_id, r.user_full_name, r.profile_photo_url, r.belt_rank, r.belt_stripes, r.is_coach, r.member_id, r.is_child
  FROM (
    -- Accounts: unchanged from the baseline (adults only to other members, "lists" privacy).
    SELECT
      u.id            AS user_id,
      u.full_name     AS user_full_name,
      CASE WHEN public.privacy_allows(u.id, auth.uid(), 'photo') THEN u.profile_photo_url END AS profile_photo_url,
      CASE WHEN public.privacy_allows(u.id, auth.uid(), 'belt') THEN u.belt_rank END AS belt_rank,
      CASE WHEN public.privacy_allows(u.id, auth.uid(), 'belt') THEN u.belt_stripes END AS belt_stripes,
      public.is_active_coach(u.id) AS is_coach,
      b.member_id     AS member_id,
      false           AS is_child
    FROM public.bookings b
    JOIN public.users u ON u.id = b.user_id
    WHERE b.schedule_id = p_schedule_id
      AND b.booking_date = p_booking_date
      AND b.status IN ('confirmed', 'attended')
      AND (
        public.has_role(auth.uid(), 'admin'::app_role)
        OR u.date_of_birth IS NULL
        OR date_part('year', age(public.jakarta_today(), u.date_of_birth)) >= 18
      )
      AND (
        u.id = auth.uid()
        OR public.has_role(auth.uid(), 'admin'::app_role)
        OR COALESCE(public.privacy_setting(u.id, 'lists')::boolean, true)
      )

    UNION ALL

    -- Child members (no login): first name only, in a kids class, to a guardian booked in it.
    SELECT
      NULL::uuid      AS user_id,
      NULLIF(split_part(btrim(m.full_name), ' ', 1), '') AS user_full_name,
      NULL::text      AS profile_photo_url,
      NULL::text      AS belt_rank,
      NULL::integer   AS belt_stripes,
      false           AS is_coach,
      m.id            AS member_id,
      true            AS is_child
    FROM public.bookings b
    JOIN public.members m ON m.id = b.member_id AND m.member_type = 'child'
    JOIN public.classes c ON c.id = b.class_id AND c.category = 'kids'
    WHERE b.user_id IS NULL
      AND b.schedule_id = p_schedule_id
      AND b.booking_date = p_booking_date
      AND b.status IN ('confirmed', 'attended')
      AND auth.uid() IS NOT NULL
      AND (
        public.is_admin_account(auth.uid())
        OR EXISTS (
          SELECT 1
          FROM public.bookings own
          JOIN public.guardian_relationships gr ON gr.member_id = own.member_id
          WHERE own.schedule_id = p_schedule_id
            AND own.booking_date = p_booking_date
            AND own.status IN ('confirmed', 'attended')
            AND gr.guardian_account_id = auth.uid()
            AND gr.verification_status = 'verified'
        )
      )
  ) r
  ORDER BY r.user_full_name;
$$;

ALTER FUNCTION public.get_session_bookers(uuid, date) OWNER TO postgres;

COMMENT ON FUNCTION public.get_session_bookers(uuid, date) IS
  'Who''s booked one session (schedule row + date). Accounts: adults only to other members, lists privacy, photo/belt through privacy_allows. Child members: first name only, kids class only, visible only to a verified guardian of a child booked in the same session (and admins). Never granted to anon.';

REVOKE ALL ON FUNCTION public.get_session_bookers(uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_session_bookers(uuid, date) FROM anon;
GRANT ALL ON FUNCTION public.get_session_bookers(uuid, date) TO authenticated;
GRANT ALL ON FUNCTION public.get_session_bookers(uuid, date) TO service_role;
