-- admin_member_day_activity(p_user_id, p_member_id, p_date) - read-only, admins only (is_admin_account).
-- Give a member account (p_user_id) or a child member (p_member_id), as the
-- Why checks do. One row per event that happened on p_date in Jakarta time:
--  booking_made       a booking or a re-book (booking_events 'created' / 'walk_in' / 'promoted_from_waitlist',
--                     an admin Undo of a cancel); a row older than its history: bookings.created_at
--  booking_cancelled booking_events 'cancelled' (else bookings.cancelled_at); `late` is known only for the
--                     row's last cancel while it is still cancelled,
--                     else null - never guessed
--  checked_in         bookings.checked_in_at
--  invoice_created    payment_invoices.created_at
--  payment_sent       payment_history.uploaded_at (the member's proof)
--  payment_verified   the proof approved (processed_at)
--  payment_recorded   a desk payment (no proof)
--  payment_denied     the proof denied (processed_at)
--  package_started    user_memberships.start_date = p_date (a date, no time: happened_at is null)
--  package_ended      user_memberships.end_date = p_date (the package's last day)
--  belt_promotion     belt_promotions.promotion_date = p_date (a date)
-- Notifications sent to the member are not included. An adult's invoices are the ones they pay, a
-- child's the ones billed for them; an adult's invoice for a child names the child (`for`).
-- `detail` is jsonb; the browser words it (askMemberDay.ts). Nothing is written.

CREATE OR REPLACE FUNCTION public.admin_member_day_activity(p_user_id uuid, p_member_id uuid, p_date date)
RETURNS TABLE(happened_at timestamptz, kind text, detail jsonb)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NOT public.is_admin_account((SELECT auth.uid())) THEN
    RAISE EXCEPTION 'Only an admin can read a member''s day.' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (p_user_id IS NULL) = (p_member_id IS NULL) THEN
    RAISE EXCEPTION 'Give an account or a child member, not both.' USING ERRCODE = 'invalid_parameter_value';
  END IF;
  IF p_date IS NULL THEN
    RAISE EXCEPTION 'Give the date.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  RETURN QUERY
  WITH own_bookings AS (
    SELECT b.id, b.status, b.booking_date, b.created_at, b.booked_by, b.cancelled_at, b.cancelled_by,
           b.late_cancel, b.cancel_reason, b.checked_in_at,
           COALESCE(NULLIF(b.class_name_snapshot, ''), c.name, 'Open session') AS class_name,
           COALESCE(NULLIF(b.class_time_snapshot, ''), to_char(cs.start_time, 'HH24:MI')) AS class_time
      FROM public.bookings b
      LEFT JOIN public.classes c ON c.id = b.class_id
      LEFT JOIN public.class_schedule cs ON cs.id = b.schedule_id
     WHERE (p_user_id IS NOT NULL AND b.user_id = p_user_id)
        OR (p_member_id IS NOT NULL AND b.member_id = p_member_id)
  ),
  -- Who acted: the member, a guardian of the child, or staff.
  actor AS (
    SELECT x.id AS actor_id,
           CASE
             WHEN p_user_id IS NOT NULL AND x.id = p_user_id THEN 'member'
             WHEN p_member_id IS NOT NULL AND EXISTS (
               SELECT 1 FROM public.guardian_relationships g WHERE g.member_id = p_member_id AND g.guardian_account_id = x.id
             ) THEN 'guardian'
             ELSE 'staff'
           END AS who
      FROM (
        SELECT e.actor_id AS id FROM public.booking_events e JOIN own_bookings b ON b.id = e.booking_id
        UNION SELECT booked_by FROM own_bookings WHERE booked_by IS NOT NULL
        UNION SELECT cancelled_by FROM own_bookings WHERE cancelled_by IS NOT NULL
      ) x
  ),
  events AS (
    SELECT e.*,
           row_number() OVER (PARTITION BY e.booking_id, (e.event_type = 'cancelled') ORDER BY e.created_at DESC) AS newest
      FROM public.booking_events e
     WHERE e.booking_id IN (SELECT id FROM own_bookings)
  ),
  booking_info AS (
    SELECT b.id, jsonb_build_object(
             'booking_id', b.id, 'class', b.class_name, 'time', b.class_time, 'session_date', b.booking_date
           ) AS info
      FROM own_bookings b
  ),
  own_invoices AS (
    SELECT i.id, i.invoice_number, i.created_at, i.amount,
           COALESCE(NULLIF(i.plan_name_snapshot, ''), mp.name) AS plan_name,
           CASE
             WHEN p_user_id IS NOT NULL AND i.beneficiary_member_id IS NOT NULL
                  AND m.account_id IS DISTINCT FROM p_user_id AND m.legacy_user_id IS DISTINCT FROM p_user_id
             THEN COALESCE(NULLIF(i.child_name_snapshot, ''), m.full_name)
           END AS for_name
      FROM public.payment_invoices i
      LEFT JOIN public.membership_plans mp ON mp.id = i.membership_plan_id
      LEFT JOIN public.members m ON m.id = i.beneficiary_member_id
     WHERE (p_user_id IS NOT NULL AND i.user_id = p_user_id)
        OR (p_member_id IS NOT NULL AND i.beneficiary_member_id = p_member_id)
  ),
  invoice_info AS (
    SELECT i.id, jsonb_strip_nulls(jsonb_build_object(
             'invoice_id', i.id, 'invoice_number', i.invoice_number, 'plan', i.plan_name, 'amount', i.amount, 'for', i.for_name
           )) AS info
      FROM own_invoices i
  ),
  own_payments AS (
    SELECT ph.id, ph.invoice_id, ph.status, ph.amount, ph.uploaded_at, ph.processed_at, ph.created_at, ph.rejection_reason
      FROM public.payment_history ph
     WHERE ph.invoice_id IN (SELECT id FROM own_invoices)
  ),
  own_memberships AS (
    SELECT um.id, um.start_date, um.end_date, um.status, COALESCE(mp.name, 'Package') AS plan_name
      FROM public.user_memberships um
      LEFT JOIN public.membership_plans mp ON mp.id = um.plan_id
     WHERE (p_user_id IS NOT NULL AND um.user_id = p_user_id)
        OR (p_member_id IS NOT NULL AND um.member_id = p_member_id)
  ),
  found AS (
    -- A booking, a re-book, a walk-in, a place from the waiting list, an admin Undo of a cancel.
    SELECT e.created_at AS at, 'booking_made' AS k,
           bi.info || jsonb_build_object('by', COALESCE(a.who, 'staff'), 'walk_in', e.event_type = 'walk_in',
                                         'rebook', e.from_status = 'cancelled') AS d
      FROM events e
      JOIN booking_info bi ON bi.id = e.booking_id
      LEFT JOIN actor a ON a.actor_id = e.actor_id
     WHERE (e.event_type IN ('created', 'walk_in', 'promoted_from_waitlist')
            OR (e.event_type = 'undo' AND e.from_status = 'cancelled' AND e.to_status = 'confirmed'))
       AND (e.created_at AT TIME ZONE 'Asia/Jakarta')::date = p_date
    UNION ALL
    -- A booking older than its history.
    SELECT b.created_at, 'booking_made',
           bi.info || jsonb_build_object('by', COALESCE(a.who, CASE WHEN b.booked_by IS NULL THEN NULL ELSE 'staff' END),
                                         'walk_in', false, 'rebook', false)
      FROM own_bookings b
      JOIN booking_info bi ON bi.id = b.id
      LEFT JOIN actor a ON a.actor_id = b.booked_by
     WHERE (b.created_at AT TIME ZONE 'Asia/Jakarta')::date = p_date
       AND NOT EXISTS (SELECT 1 FROM events e WHERE e.booking_id = b.id
                        AND (e.event_type IN ('created', 'walk_in', 'promoted_from_waitlist')
                             OR (e.event_type = 'undo' AND e.to_status = 'confirmed')))
    UNION ALL
    -- A cancel: late and the reason only for the row's last cancel while it is still cancelled.
    SELECT e.created_at, 'booking_cancelled',
           bi.info || jsonb_build_object(
             'by', COALESCE(a.who, 'staff'),
             'late', CASE WHEN e.newest = 1 AND b.status = 'cancelled' THEN b.late_cancel END,
             'reason', CASE WHEN e.newest = 1 AND b.status = 'cancelled' THEN NULLIF(b.cancel_reason, '') END)
      FROM events e
      JOIN own_bookings b ON b.id = e.booking_id
      JOIN booking_info bi ON bi.id = e.booking_id
      LEFT JOIN actor a ON a.actor_id = e.actor_id
     WHERE e.event_type = 'cancelled'
       AND (e.created_at AT TIME ZONE 'Asia/Jakarta')::date = p_date
    UNION ALL
    SELECT b.cancelled_at, 'booking_cancelled',
           bi.info || jsonb_build_object(
             'by', COALESCE(a.who, CASE WHEN b.cancelled_by IS NULL THEN NULL ELSE 'staff' END),
             'late', CASE WHEN b.status = 'cancelled' THEN b.late_cancel END,
             'reason', CASE WHEN b.status = 'cancelled' THEN NULLIF(b.cancel_reason, '') END)
      FROM own_bookings b
      JOIN booking_info bi ON bi.id = b.id
      LEFT JOIN actor a ON a.actor_id = b.cancelled_by
     WHERE b.cancelled_at IS NOT NULL
       AND (b.cancelled_at AT TIME ZONE 'Asia/Jakarta')::date = p_date
       AND NOT EXISTS (SELECT 1 FROM events e WHERE e.booking_id = b.id AND e.event_type = 'cancelled'
                        AND (e.created_at AT TIME ZONE 'Asia/Jakarta')::date = p_date)
    UNION ALL
    SELECT b.checked_in_at, 'checked_in', bi.info
      FROM own_bookings b
      JOIN booking_info bi ON bi.id = b.id
     WHERE b.checked_in_at IS NOT NULL
       AND (b.checked_in_at AT TIME ZONE 'Asia/Jakarta')::date = p_date
    UNION ALL
    SELECT i.created_at, 'invoice_created', ii.info
      FROM own_invoices i
      JOIN invoice_info ii ON ii.id = i.id
     WHERE (i.created_at AT TIME ZONE 'Asia/Jakarta')::date = p_date
    UNION ALL
    SELECT p.uploaded_at, 'payment_sent', ii.info || jsonb_build_object('amount', p.amount)
      FROM own_payments p
      JOIN invoice_info ii ON ii.id = p.invoice_id
     WHERE p.uploaded_at IS NOT NULL
       AND (p.uploaded_at AT TIME ZONE 'Asia/Jakarta')::date = p_date
    UNION ALL
    SELECT p.processed_at, 'payment_verified', ii.info || jsonb_build_object('amount', p.amount)
      FROM own_payments p
      JOIN invoice_info ii ON ii.id = p.invoice_id
     WHERE p.status IN ('completed', 'verified') AND p.uploaded_at IS NOT NULL AND p.processed_at IS NOT NULL
       AND (p.processed_at AT TIME ZONE 'Asia/Jakarta')::date = p_date
    UNION ALL
    SELECT COALESCE(p.processed_at, p.created_at), 'payment_recorded', ii.info || jsonb_build_object('amount', p.amount)
      FROM own_payments p
      JOIN invoice_info ii ON ii.id = p.invoice_id
     WHERE p.status IN ('completed', 'verified') AND p.uploaded_at IS NULL
       AND (COALESCE(p.processed_at, p.created_at) AT TIME ZONE 'Asia/Jakarta')::date = p_date
    UNION ALL
    SELECT p.processed_at, 'payment_denied',
           ii.info || jsonb_strip_nulls(jsonb_build_object('amount', p.amount, 'reason', NULLIF(p.rejection_reason, '')))
      FROM own_payments p
      JOIN invoice_info ii ON ii.id = p.invoice_id
     WHERE p.status = 'rejected' AND p.processed_at IS NOT NULL
       AND (p.processed_at AT TIME ZONE 'Asia/Jakarta')::date = p_date
    UNION ALL
    SELECT NULL::timestamptz, 'package_started', jsonb_build_object('membership_id', m.id, 'plan', m.plan_name, 'status', m.status)
      FROM own_memberships m
     WHERE m.start_date = p_date
    UNION ALL
    SELECT NULL::timestamptz, 'package_ended', jsonb_build_object('membership_id', m.id, 'plan', m.plan_name, 'status', m.status)
      FROM own_memberships m
     WHERE m.end_date = p_date
    UNION ALL
    SELECT NULL::timestamptz, 'belt_promotion',
           jsonb_build_object('from_belt', bp.from_belt, 'from_stripes', bp.from_stripes,
                              'to_belt', bp.to_belt, 'to_stripes', bp.to_stripes)
      FROM public.belt_promotions bp
     WHERE ((p_user_id IS NOT NULL AND bp.user_id = p_user_id) OR (p_member_id IS NOT NULL AND bp.member_id = p_member_id))
       AND bp.promotion_date = p_date
  )
  SELECT r.at, r.k, r.d
    FROM found r
   ORDER BY r.at NULLS FIRST, r.k;
END;
$function$;

COMMENT ON FUNCTION public.admin_member_day_activity(uuid, uuid, date) IS
  'Ask: one member''s events on a Jakarta date — bookings, cancels, check-ins, invoices and payments, packages starting or ending, belt promotions. Admins only, read-only.';

REVOKE ALL ON FUNCTION public.admin_member_day_activity(uuid, uuid, date) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_member_day_activity(uuid, uuid, date) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_member_day_activity(uuid, uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_member_day_activity(uuid, uuid, date) TO service_role;
