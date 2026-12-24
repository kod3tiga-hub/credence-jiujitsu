-- Reasons for a cancelled invoice and a denied payment proof:
-- 1. The invoice list (`invoice`) and the payment-proof list (`payment_proof`) are seeded in the reason
--   table. A moderator reads the invoice list with a
--   grant covering invoices, the proof list with one covering invoices, payments or merch orders; only
--   an admin changes a list.
-- 2. payment_invoices gets cancel_note, payment_history rejection_note; cancel_reason / rejection_reason
--   keep the copy of the reason's text, so a rename or hide never changes history.
-- 3. cancel_payment_invoice and deny_invoice_payment take p_reason_id (a listed reason) or p_reason
--   (Other, still at least 5 characters) and p_note. The member notices stay as they are (same keys,
--   categories, no pop-up); {{reason}} is the reason + note. The old two-argument signatures are dropped;
--   a caller that still names only p_reason reaches the new one as Other.
-- 4. The Activity Log entry (Payments) carries the reason and the note.

-- 1. The lists

-- Seeded with the list's log trigger off: a starting list is not a staff change.
ALTER TABLE public.booking_cancel_reasons DISABLE TRIGGER trg_activity_log_booking_cancel_reasons_insert;

INSERT INTO public.booking_cancel_reasons (context, label, sort_order)
SELECT v.context, v.label, v.sort_order
FROM (VALUES
  ('invoice',       'Package changed',             1),
  ('invoice',       'Created by mistake',          2),
  ('invoice',       'Duplicate invoice',           3),
  ('invoice',       'Member no longer joining',    4),
  ('payment_proof', 'Photo unclear or blurry',     1),
  ('payment_proof', 'Amount does not match',       2),
  ('payment_proof', 'Transfer not received',       3),
  ('payment_proof', 'Sent to the wrong account',   4)
) AS v(context, label, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.booking_cancel_reasons r WHERE r.context = v.context);

ALTER TABLE public.booking_cancel_reasons ENABLE TRIGGER trg_activity_log_booking_cancel_reasons_insert;

-- As in 20261030100000, plus the invoice and payment-proof lists. Denying an invoice proof needs the
-- payments grant (deny_invoice_payment), a merch proof the merch one.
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
      ELSE false
    END
  );

-- 2. Where the note lives

ALTER TABLE public.payment_invoices ADD COLUMN IF NOT EXISTS cancel_note text;
ALTER TABLE public.payment_invoices DROP CONSTRAINT IF EXISTS payment_invoices_cancel_note_length;
ALTER TABLE public.payment_invoices ADD CONSTRAINT payment_invoices_cancel_note_length
  CHECK (cancel_note IS NULL OR char_length(cancel_note) <= 500);
COMMENT ON COLUMN public.payment_invoices.cancel_reason IS
  'Why the invoice was cancelled: a copy of the listed reason''s text (context invoice) or Other''s typed text.';
COMMENT ON COLUMN public.payment_invoices.cancel_note IS
  'The optional extra note given with the cancel reason. The member reads it after the reason.';

ALTER TABLE public.payment_history ADD COLUMN IF NOT EXISTS rejection_note text;
ALTER TABLE public.payment_history DROP CONSTRAINT IF EXISTS payment_history_rejection_note_length;
ALTER TABLE public.payment_history ADD CONSTRAINT payment_history_rejection_note_length
  CHECK (rejection_note IS NULL OR char_length(rejection_note) <= 500);
COMMENT ON COLUMN public.payment_history.rejection_reason IS
  'Why the proof was denied: a copy of the listed reason''s text (context payment_proof) or Other''s typed text.';
COMMENT ON COLUMN public.payment_history.rejection_note IS
  'The optional extra note given with the denial reason. The member reads it after the reason.';

-- 3. Cancel an invoice, deny a proof
-- Bodies as in 20261029200000, with the reason picked (pick_cancel_reason) and the note kept.

DROP FUNCTION IF EXISTS public.cancel_payment_invoice(uuid, text);
DROP FUNCTION IF EXISTS public.deny_invoice_payment(uuid, text);

CREATE OR REPLACE FUNCTION public.cancel_payment_invoice(
  p_invoice_id uuid,
  p_reason_id  uuid DEFAULT NULL,
  p_reason     text DEFAULT NULL,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_inv    public.payment_invoices%ROWTYPE;
  v_reason text;
  v_note   text;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;
  SELECT r.reason, r.note INTO v_reason, v_note
    FROM public.pick_cancel_reason('invoice', p_reason_id, p_reason, p_note) r;
  -- A listed reason is any length; Other needs at least 5 characters.
  IF v_reason IS NULL OR (p_reason_id IS NULL AND char_length(v_reason) < 5) THEN
    RAISE EXCEPTION 'A reason of at least 5 characters is required.';
  END IF;

  SELECT * INTO v_inv FROM public.payment_invoices WHERE id = p_invoice_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invoice not found.';
  END IF;
  IF v_inv.status NOT IN ('unpaid', 'denied') THEN
    RAISE EXCEPTION 'Only an unpaid or denied invoice can be cancelled.';
  END IF;

  UPDATE public.payment_invoices
     SET status = 'cancelled', cancel_reason = v_reason, cancel_note = v_note, cancelled_by = v_actor, cancelled_at = now()
   WHERE id = v_inv.id;

  PERFORM public.invoice_notify_member(
    v_inv.user_id, 'invoice_cancelled',
    jsonb_build_object(
      'invoice_number', v_inv.invoice_number,
      'plan', COALESCE(v_inv.plan_name_snapshot, 'membership'),
      'for_member', public.invoice_for_member_suffix(v_inv.beneficiary_member_id),
      -- the template puts its own full stop after {{reason}}
      'reason', public.cancel_reason_with_note(v_reason, v_note)
    ),
    '/user/membership/invoices/' || v_inv.id
  );
END;
$$;

COMMENT ON FUNCTION public.cancel_payment_invoice(uuid, uuid, text, text) IS
  'Cancels an Unpaid or Denied invoice with a reason from the invoice list (p_reason_id) or Other (p_reason, at least 5 characters) and an optional note. The member is told the reason and note.';

REVOKE ALL ON FUNCTION public.cancel_payment_invoice(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_payment_invoice(uuid, uuid, text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.deny_invoice_payment(
  p_payment_id uuid,
  p_reason_id  uuid DEFAULT NULL,
  p_reason     text DEFAULT NULL,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_pay    public.payment_history%ROWTYPE;
  v_inv    public.payment_invoices%ROWTYPE;
  v_reason text;
  v_note   text;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_history') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering payments.';
  END IF;
  SELECT r.reason, r.note INTO v_reason, v_note
    FROM public.pick_cancel_reason('payment_proof', p_reason_id, p_reason, p_note) r;
  IF v_reason IS NULL OR (p_reason_id IS NULL AND char_length(v_reason) < 5) THEN
    RAISE EXCEPTION 'A reason of at least 5 characters is required.';
  END IF;

  SELECT * INTO v_pay FROM public.payment_history WHERE id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found.';
  END IF;
  SELECT * INTO v_inv FROM public.payment_invoices WHERE id = v_pay.invoice_id FOR UPDATE;
  SELECT * INTO v_pay FROM public.payment_history WHERE id = p_payment_id FOR UPDATE;

  IF v_pay.status <> 'pending' OR v_inv.status <> 'waiting_verification' THEN
    RAISE EXCEPTION 'This submission has already been processed.';
  END IF;

  PERFORM set_config('credence.invoice_rpc', 'on', true);
  UPDATE public.payment_history
     SET status = 'rejected',
         rejection_reason = v_reason,
         rejection_note = v_note,
         processed_by = v_actor,
         processed_at = now()
   WHERE id = v_pay.id;
  PERFORM set_config('credence.invoice_rpc', 'off', true);

  UPDATE public.payment_invoices SET status = 'denied' WHERE id = v_inv.id;

  PERFORM public.invoice_notify_member(
    v_inv.user_id, 'payment_denied',
    jsonb_build_object(
      'for_member', public.invoice_for_member_suffix(v_inv.beneficiary_member_id),
      -- the template puts its own full stop after {{reason}}
      'reason', public.cancel_reason_with_note(v_reason, v_note)
    ),
    '/user/membership/invoices/' || v_inv.id
  );
END;
$$;

COMMENT ON FUNCTION public.deny_invoice_payment(uuid, uuid, text, text) IS
  'Denies a waiting payment proof with a reason from the payment-proof list (p_reason_id) or Other (p_reason, at least 5 characters) and an optional note. The member is told the reason and note and can upload again.';

REVOKE ALL ON FUNCTION public.deny_invoice_payment(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.deny_invoice_payment(uuid, uuid, text, text) TO authenticated, service_role;

-- 4. Activity Log: the reason and the note

-- As in 20261029200000, plus the note: the message reads "(reason: Package changed - a new invoice
-- follows)", the details keep reason and note apart, and After's Reason is the two together.
CREATE OR REPLACE FUNCTION public.invoice_log_details(
  p_inv public.payment_invoices,
  p_action text,
  p_from_status text,
  p_payment_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_pay    public.payment_history%ROWTYPE;
  v_member text;
  v_child  text;
  v_plan   text := coalesce(nullif(btrim(p_inv.plan_name_snapshot), ''), 'Membership');
  v_status text := public.invoice_log_status(p_action);
  v_label  text := public.invoice_status_label(v_status);
  v_reason text;
  v_note   text;
  v_why    text;
  v_what   text;
BEGIN
  IF p_payment_id IS NOT NULL THEN
    SELECT * INTO v_pay FROM public.payment_history WHERE id = p_payment_id;
  END IF;

  v_member := coalesce(
    nullif(btrim(p_inv.billed_name_snapshot), ''),
    (SELECT u.full_name FROM public.users u WHERE u.id = p_inv.user_id),
    'a member');
  IF p_inv.beneficiary_member_id IS NOT NULL THEN
    v_child := coalesce(
      nullif(btrim(p_inv.child_name_snapshot), ''),
      (SELECT m.full_name FROM public.members m WHERE m.id = p_inv.beneficiary_member_id),
      'a child');
    v_member := format('%s (billed to %s)', v_child, v_member);
  END IF;

  v_reason := nullif(btrim(CASE p_action
    WHEN 'payment_denied' THEN v_pay.rejection_reason
    WHEN 'invoice_cancelled' THEN p_inv.cancel_reason
  END), '');
  v_note := nullif(btrim(CASE p_action
    WHEN 'payment_denied' THEN v_pay.rejection_note
    WHEN 'invoice_cancelled' THEN p_inv.cancel_note
  END), '');
  v_why := CASE WHEN v_reason IS NOT NULL THEN public.cancel_reason_with_note(v_reason, v_note) END;

  v_what := CASE p_action
    WHEN 'invoice_created' THEN format('Invoice %s created for %s', p_inv.invoice_number, v_member)
    WHEN 'invoice_proof_uploaded' THEN format('Payment proof uploaded for invoice %s of %s', p_inv.invoice_number, v_member)
    WHEN 'payment_verified' THEN format('Payment verified for invoice %s of %s', p_inv.invoice_number, v_member)
    WHEN 'payment_recorded' THEN format('Payment recorded at the desk for invoice %s of %s', p_inv.invoice_number, v_member)
    WHEN 'payment_denied' THEN format('Payment denied for invoice %s of %s', p_inv.invoice_number, v_member)
    WHEN 'invoice_cancelled' THEN format('Invoice %s cancelled for %s', p_inv.invoice_number, v_member)
  END;

  RETURN jsonb_strip_nulls(jsonb_build_object(
    'message', concat_ws(' · ', v_what, v_plan, public.activity_log_idr(p_inv.amount), v_label)
               || CASE WHEN v_why IS NOT NULL THEN format(' (reason: %s)', v_why) ELSE '' END,
    'invoice_id', p_inv.id,
    'invoice_number', p_inv.invoice_number,
    'member_id', p_inv.user_id,
    'beneficiary_member_id', p_inv.beneficiary_member_id,
    'child_name', v_child,
    'plan', v_plan,
    'amount', p_inv.amount,
    'invoice_status', v_status,
    'payment_id', v_pay.id,
    'payment_proof_url', CASE WHEN p_action NOT IN ('invoice_created', 'invoice_cancelled')
                              THEN nullif(btrim(v_pay.payment_proof_url), '') END,
    'reason', v_reason,
    'note', v_note,
    'before', CASE WHEN p_from_status IS NOT NULL THEN jsonb_build_object(
      'plan_name', v_plan, 'amount', p_inv.amount, 'invoice_status', public.invoice_status_label(p_from_status)) END,
    'after', jsonb_strip_nulls(jsonb_build_object(
      'plan_name', v_plan, 'amount', p_inv.amount, 'invoice_status', v_label,
      'payment_method', v_pay.payment_method, 'reason', v_why))
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.invoice_log_details(public.payment_invoices, text, text, uuid) FROM PUBLIC, anon, authenticated;
