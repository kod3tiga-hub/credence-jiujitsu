-- Reasons for a cancelled merch order and a denied merch payment proof:
-- 1. The merch cancel list (`shop_order`) is seeded in the reason table; the denial reuses the
--   payment-proof list (a moderator with the Merch Orders grant already reads it). A moderator reads
--   the merch cancel list with a grant covering shop_orders; only an admin changes a list.
-- 2. shop_orders gets cancel_reason (the copy of the reason's text; cancel_note becomes the extra note) and
--   denied_note (denied_reason keeps the copy), so a rename or hide never changes history.
-- 3. cancel_shop_order takes p_reason_id (a listed reason) or p_reason (Other, at least 5 characters) and
--   p_note - required for staff only; a member's own cancel passes neither and records none.
--   deny_shop_order_payment takes a payment-proof reason the same way. The timeline event's note is the
--   reason + note (cancel_reason_with_note, as the invoice notices), which is what the member
--   notices' {{reason}}, both timelines and the Activity Log read. The notices stay as they are.
-- 4. submit_shop_order_proof clears denied_note with denied_reason when a new proof arrives.
-- 5. The old signatures are dropped; a caller that still names only p_note / p_reason reaches the new one
--   (for cancel, a staff p_note alone is a note without a reason and is refused).

-- 1. The list

-- Seeded with the list's log trigger off: a starting list is not a staff change.
ALTER TABLE public.booking_cancel_reasons DISABLE TRIGGER trg_activity_log_booking_cancel_reasons_insert;

INSERT INTO public.booking_cancel_reasons (context, label, sort_order)
SELECT v.context, v.label, v.sort_order
FROM (VALUES
  ('shop_order', 'Out of stock',                1),
  ('shop_order', 'Not picked up in time',       2),
  ('shop_order', 'Payment not received',        3),
  ('shop_order', 'Cancelled at your request',   4)
) AS v(context, label, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.booking_cancel_reasons r WHERE r.context = v.context);

ALTER TABLE public.booking_cancel_reasons ENABLE TRIGGER trg_activity_log_booking_cancel_reasons_insert;

-- As in 20261030120000, plus the merch cancel list.
DROP POLICY IF EXISTS "Moderator select booking_cancel_reasons" ON public.booking_cancel_reasons;
CREATE POLICY "Moderator select booking_cancel_reasons" ON public.booking_cancel_reasons
  FOR SELECT TO authenticated USING (
    CASE context
      WHEN 'booking' THEN public.moderator_can_write((select auth.uid()), 'bookings')
      WHEN 'session' THEN public.moderator_can_write((select auth.uid()), 'schedule_overrides')
                       OR public.moderator_can_write((select auth.uid()), 'class_schedule')
      WHEN 'slot'    THEN public.moderator_can_write((select auth.uid()), 'schedule_overrides')
                       OR public.moderator_can_write((select auth.uid()), 'class_schedule')
      WHEN 'invoice' THEN public.moderator_can_write((select auth.uid()), 'payment_invoices')
      WHEN 'payment_proof' THEN public.moderator_can_write((select auth.uid()), 'payment_invoices')
                             OR public.moderator_can_write((select auth.uid()), 'payment_history')
                             OR public.moderator_can_write((select auth.uid()), 'shop_orders')
      WHEN 'shop_order' THEN public.moderator_can_write((select auth.uid()), 'shop_orders')
      ELSE false
    END
  );

-- 2. Where the reason and the note live

ALTER TABLE public.shop_orders ADD COLUMN IF NOT EXISTS cancel_reason text;
ALTER TABLE public.shop_orders ADD COLUMN IF NOT EXISTS denied_note text;

-- An older staff cancel kept its typed reason in cancel_note; it becomes the reason. One longer than
-- a reason may be stays a note.
UPDATE public.shop_orders
   SET cancel_reason = btrim(cancel_note), cancel_note = NULL
 WHERE status = 'cancelled' AND cancel_reason IS NULL AND cancel_note IS NOT NULL
   AND char_length(btrim(cancel_note)) <= 80;

ALTER TABLE public.shop_orders DROP CONSTRAINT IF EXISTS shop_orders_cancel_reason_length;
ALTER TABLE public.shop_orders ADD CONSTRAINT shop_orders_cancel_reason_length
  CHECK (cancel_reason IS NULL OR char_length(cancel_reason) <= 80);
ALTER TABLE public.shop_orders DROP CONSTRAINT IF EXISTS shop_orders_denied_note_length;
ALTER TABLE public.shop_orders ADD CONSTRAINT shop_orders_denied_note_length
  CHECK (denied_note IS NULL OR char_length(denied_note) <= 500);

COMMENT ON COLUMN public.shop_orders.cancel_reason IS
  'Why staff cancelled the order: a copy of the listed reason''s text (context shop_order) or Other''s typed text. NULL for a member''s own cancel.';
COMMENT ON COLUMN public.shop_orders.cancel_note IS
  'The optional extra note given with the staff cancel reason (before it, the typed reason itself).';
COMMENT ON COLUMN public.shop_orders.denied_reason IS
  'Why the last proof was denied: a copy of the listed reason''s text (context payment_proof) or Other''s typed text.';
COMMENT ON COLUMN public.shop_orders.denied_note IS
  'The optional extra note given with the denial reason. Cleared with denied_reason when a new proof arrives.';

-- The order columns are granted one by one (the baseline); the member and the inbox read these two too.
GRANT SELECT (cancel_reason, denied_note) ON TABLE public.shop_orders TO authenticated;

-- 3. Cancel an order, deny a proof
-- Bodies as in the baseline, with the reason picked (pick_cancel_reason) and the note kept.

DROP FUNCTION IF EXISTS public.cancel_shop_order(uuid, text);
DROP FUNCTION IF EXISTS public.deny_shop_order_payment(uuid, text);

CREATE OR REPLACE FUNCTION public.cancel_shop_order(
  p_order_id  uuid,
  p_reason_id uuid DEFAULT NULL,
  p_reason    text DEFAULT NULL,
  p_note      text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_order  public.shop_orders%ROWTYPE;
  v_staff  boolean;
  v_reason text;
  v_note   text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  v_staff := public.can_write_admin_table(v_actor, 'shop_orders');

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR NOT (v_staff OR v_order.user_id IS NOT DISTINCT FROM v_actor) THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;

  IF v_staff THEN
    IF v_order.status NOT IN ('awaiting_payment', 'waiting_verification', 'reserved', 'ready_for_pickup') THEN
      RAISE EXCEPTION 'Only an open order can be cancelled.';
    END IF;
    SELECT r.reason, r.note INTO v_reason, v_note
      FROM public.pick_cancel_reason('shop_order', p_reason_id, p_reason, p_note) r;
    -- A listed reason is any length; Other needs at least 5 characters.
    IF v_reason IS NULL OR (p_reason_id IS NULL AND char_length(v_reason) < 5) THEN
      RAISE EXCEPTION 'A reason of at least 5 characters is required.';
    END IF;
  ELSIF NOT ((v_order.checkout_method = 'transfer' AND v_order.status IN ('awaiting_payment', 'waiting_verification'))
          OR (v_order.checkout_method = 'desk' AND v_order.status IN ('reserved', 'ready_for_pickup'))) THEN
    RAISE EXCEPTION 'This order can no longer be cancelled. Contact the academy.';
  END IF;
  -- A member's own cancel records no reason: whatever was sent is ignored.

  UPDATE public.shop_orders
     SET status = 'cancelled',
         cancelled_at = now(),
         cancelled_by = v_actor,
         cancel_reason = v_reason,
         cancel_note = v_note,
         expires_on = NULL
   WHERE id = v_order.id;

  PERFORM public.shop_release_stock(v_order.id);

  -- The note is what shop_order_cancelled's {{reason}} reads; the template adds its own full stop.
  INSERT INTO public.shop_order_events (order_id, event, note, actor_id)
  VALUES (v_order.id, 'cancelled',
          CASE WHEN v_reason IS NOT NULL THEN public.cancel_reason_with_note(v_reason, v_note) END,
          v_actor);
END;
$$;

COMMENT ON FUNCTION public.cancel_shop_order(uuid, uuid, text, text) IS
  'Cancels a merch order. Staff (admin, or a moderator with the Merch Orders grant) cancel any open order with a reason from the shop_order list (p_reason_id) or Other (p_reason, at least 5 characters) and an optional note; the member is told both. A member cancels their own order while it allows it, with no reason.';

REVOKE ALL ON FUNCTION public.cancel_shop_order(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_shop_order(uuid, uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.deny_shop_order_payment(
  p_order_id  uuid,
  p_reason_id uuid DEFAULT NULL,
  p_reason    text DEFAULT NULL,
  p_note      text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_order  public.shop_orders%ROWTYPE;
  v_reason text;
  v_note   text;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'shop_orders') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering merch orders.';
  END IF;
  SELECT r.reason, r.note INTO v_reason, v_note
    FROM public.pick_cancel_reason('payment_proof', p_reason_id, p_reason, p_note) r;
  IF v_reason IS NULL OR (p_reason_id IS NULL AND char_length(v_reason) < 5) THEN
    RAISE EXCEPTION 'A reason of at least 5 characters is required.';
  END IF;

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;
  IF v_order.status <> 'waiting_verification' THEN
    RAISE EXCEPTION 'This payment has already been processed.';
  END IF;

  UPDATE public.shop_orders
     SET status = 'awaiting_payment',
         denied_reason = v_reason,
         denied_note = v_note,
         denied_at = now(),
         expires_on = public.jakarta_today()
                      + (SELECT s.transfer_expiry_days FROM public.shop_settings s)
   WHERE id = v_order.id;

  -- The note is what shop_payment_denied's {{reason}} reads; the template adds its own full stop.
  INSERT INTO public.shop_order_events (order_id, event, note, actor_id)
  VALUES (v_order.id, 'denied', public.cancel_reason_with_note(v_reason, v_note), v_actor);
END;
$$;

COMMENT ON FUNCTION public.deny_shop_order_payment(uuid, uuid, text, text) IS
  'Denies a merch order''s waiting transfer proof with a reason from the payment-proof list (p_reason_id) or Other (p_reason, at least 5 characters) and an optional note. The order is Awaiting payment again; the member is told the reason and note.';

REVOKE ALL ON FUNCTION public.deny_shop_order_payment(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deny_shop_order_payment(uuid, uuid, text, text) TO authenticated, service_role;

-- 4. A new proof clears the last denial
-- As in the baseline, plus denied_note.

CREATE OR REPLACE FUNCTION public.submit_shop_order_proof(p_order_id uuid, p_proof_path text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_order  public.shop_orders%ROWTYPE;
  v_ref    text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;

  SELECT * INTO v_order FROM public.shop_orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.user_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'Order not found.';
  END IF;
  IF v_order.status <> 'awaiting_payment' THEN
    RAISE EXCEPTION 'This order is not waiting for a payment proof.';
  END IF;

  IF p_proof_path IS NULL
     OR split_part(p_proof_path, '/', 1) <> v_actor::text
     OR NOT EXISTS (SELECT 1 FROM storage.objects o
                     WHERE o.bucket_id = 'merch-payment-proofs' AND o.name = p_proof_path) THEN
    RAISE EXCEPTION 'Attach the payment proof file.';
  END IF;

  v_ref := 'merch-payment-proofs/' || p_proof_path;
  UPDATE public.shop_orders
     SET status = 'waiting_verification',
         payment_proof_path = v_ref,
         proof_submitted_at = now(),
         denied_reason = NULL,
         denied_note = NULL,
         denied_at = NULL,
         -- The academy's turn now: a proof under review never expires.
         expires_on = NULL
   WHERE id = v_order.id;

  INSERT INTO public.shop_order_events (order_id, event, note, actor_id)
  VALUES (v_order.id, 'proof_submitted', v_ref, v_actor);
END;
$$;
