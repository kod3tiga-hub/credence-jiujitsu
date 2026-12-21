-- Activity Log, Payments tab: every entry is category 'payments', written by the database, kept forever:
-- 1. Invoices: one trigger on payment_invoices (AFTER INSERT / UPDATE OF status) writes an entry
--   for each step, whichever of the six invoice functions made it:
--     invoice_created          create_payment_invoice            → Unpaid
--     invoice_proof_uploaded   submit_invoice_payment            → Waiting for Verification
--     payment_verified         verify_invoice_payment            → Paid
--     payment_denied           deny_invoice_payment              → Denied
--     invoice_cancelled        cancel_payment_invoice            → Cancelled
--     payment_recorded         admin_record_payment (the desk)   → Paid
--   A desk payment with no invoice yet (admin_record_payment inserts the invoice already
--   'waiting_verification', then pays it) is one entry, payment_recorded. A paid step is told
--   apart by the payment row: a member's proof has uploaded_at, a desk payment does not.
-- 2. Merch orders: the page reads shop_order_events (an append-only list of every order step)
--   directly; nothing is copied here.
-- 3. History, once: the entries the functions wrote are rewritten in the new shape (same id, time
--   and By), and every other step the invoice and payment rows record is added.

-- Wording

-- "Rp 1.500.000", as formatIDR() writes an amount (src/lib/format.ts).
CREATE OR REPLACE FUNCTION public.activity_log_idr(p_amount numeric)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT 'Rp ' || replace(to_char(round(coalesce(p_amount, 0)), 'FM999,999,999,990'), ',', '.');
$$;

-- An invoice status in words - the labels of invoiceStatusMeta() (src/lib/invoiceStatus.ts).
CREATE OR REPLACE FUNCTION public.invoice_status_label(p_status text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_status
    WHEN 'unpaid' THEN 'Unpaid'
    WHEN 'waiting_verification' THEN 'Waiting for Verification'
    WHEN 'paid' THEN 'Paid'
    WHEN 'denied' THEN 'Denied'
    WHEN 'cancelled' THEN 'Cancelled'
    ELSE 'Unpaid'
  END;
$$;

-- The status an invoice is in after a step.
CREATE OR REPLACE FUNCTION public.invoice_log_status(p_action text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_action
    WHEN 'invoice_created' THEN 'unpaid'
    WHEN 'invoice_proof_uploaded' THEN 'waiting_verification'
    WHEN 'payment_verified' THEN 'paid'
    WHEN 'payment_recorded' THEN 'paid'
    WHEN 'payment_denied' THEN 'denied'
    WHEN 'invoice_cancelled' THEN 'cancelled'
  END;
$$;

-- The details of an invoice step: the message, the invoice and payment it is about, the proof
-- (the opened row shows it), and Before / After of the status. p_from_status NULL = no Before.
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
               || CASE WHEN v_reason IS NOT NULL THEN format(' (reason: %s)', v_reason) ELSE '' END,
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
    'before', CASE WHEN p_from_status IS NOT NULL THEN jsonb_build_object(
      'plan_name', v_plan, 'amount', p_inv.amount, 'invoice_status', public.invoice_status_label(p_from_status)) END,
    'after', jsonb_strip_nulls(jsonb_build_object(
      'plan_name', v_plan, 'amount', p_inv.amount, 'invoice_status', v_label,
      'payment_method', v_pay.payment_method, 'reason', v_reason))
  ));
END;
$$;

REVOKE ALL ON FUNCTION public.invoice_log_details(public.payment_invoices, text, text, uuid) FROM PUBLIC, anon, authenticated;

-- One entry for an invoice step. The actor is who the record names (with a session,
-- trg_activity_log_defaults puts the signed-in person there anyway).
CREATE OR REPLACE FUNCTION public.log_invoice_step(
  p_inv public.payment_invoices,
  p_action text,
  p_from_status text,
  p_payment_id uuid,
  p_at timestamptz,
  p_actor uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := public.activity_log_account_or_null(p_actor::text);
BEGIN
  INSERT INTO public.activity_logs (user_id, actor_id, actor_recorded, action, entity_type, entity_id, category, created_at, details)
  VALUES (
    public.activity_log_account_or_null(p_inv.user_id::text),
    v_actor,
    v_actor IS NOT NULL,
    p_action,
    'payment_invoices',
    p_inv.id,
    'payments',
    coalesce(p_at, now()),
    public.invoice_log_details(p_inv, p_action, p_from_status, p_payment_id)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.log_invoice_step(public.payment_invoices, text, text, uuid, timestamptz, uuid) FROM PUBLIC, anon, authenticated;

-- 1. The trigger

-- The functions write the payment row before they change the invoice's status, so the payment a
-- step is about is the newest one of the invoice in the status the step leaves it in. The entry's
-- time is clock_timestamp(), so two steps in one transaction still read in order.
CREATE OR REPLACE FUNCTION public.fn_log_invoice_step()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_pay public.payment_history%ROWTYPE;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- A desk payment's invoice is inserted already waiting: its payment_recorded step tells it.
    IF NEW.status = 'unpaid' THEN
      PERFORM public.log_invoice_step(NEW, 'invoice_created', NULL, NULL, clock_timestamp(), coalesce(v_uid, NEW.created_by));
    END IF;
    RETURN NULL;
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NULL;
  END IF;

  CASE NEW.status
    WHEN 'waiting_verification' THEN
      SELECT * INTO v_pay FROM public.payment_history p
      WHERE p.invoice_id = NEW.id AND p.status = 'pending'
      ORDER BY p.created_at DESC, p.id DESC LIMIT 1;
      PERFORM public.log_invoice_step(NEW, 'invoice_proof_uploaded', OLD.status, v_pay.id, clock_timestamp(), coalesce(v_uid, v_pay.uploaded_by));
    WHEN 'paid' THEN
      SELECT * INTO v_pay FROM public.payment_history p
      WHERE p.invoice_id = NEW.id AND p.status IN ('completed', 'verified')
      ORDER BY p.processed_at DESC NULLS LAST, p.created_at DESC, p.id DESC LIMIT 1;
      IF v_pay.uploaded_at IS NULL THEN
        -- At the desk: on an open invoice (Before = its status), or on one made in the same call.
        PERFORM public.log_invoice_step(NEW, 'payment_recorded',
          CASE WHEN OLD.status IN ('unpaid', 'denied') THEN OLD.status END,
          v_pay.id, clock_timestamp(), coalesce(v_uid, v_pay.processed_by));
      ELSE
        PERFORM public.log_invoice_step(NEW, 'payment_verified', OLD.status, v_pay.id, clock_timestamp(), coalesce(v_uid, v_pay.processed_by));
      END IF;
    WHEN 'denied' THEN
      SELECT * INTO v_pay FROM public.payment_history p
      WHERE p.invoice_id = NEW.id AND p.status = 'rejected'
      ORDER BY p.processed_at DESC NULLS LAST, p.created_at DESC, p.id DESC LIMIT 1;
      PERFORM public.log_invoice_step(NEW, 'payment_denied', OLD.status, v_pay.id, clock_timestamp(), coalesce(v_uid, v_pay.processed_by));
    WHEN 'cancelled' THEN
      PERFORM public.log_invoice_step(NEW, 'invoice_cancelled', OLD.status, NULL, clock_timestamp(), coalesce(v_uid, NEW.cancelled_by));
    ELSE
      NULL;
  END CASE;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_log_invoice_step() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_log_invoice_step ON public.payment_invoices;
CREATE TRIGGER trg_log_invoice_step
  AFTER INSERT OR UPDATE OF status ON public.payment_invoices
  FOR EACH ROW EXECUTE FUNCTION public.fn_log_invoice_step();

-- The invoice functions, without their own log insert
-- Baseline bodies (20261027125435) with only the INSERT INTO activity_logs removed: the trigger
-- above writes that entry now. A later change to one of these starts from this migration.

CREATE OR REPLACE FUNCTION "public"."create_payment_invoice"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_notes" "text" DEFAULT NULL::"text") RETURNS "uuid"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_child   uuid;
  v_plan    public.membership_plans%ROWTYPE;
  v_id      uuid;
  v_number  text;
  v_amount  numeric;
  v_problem text;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;

  v_child := public.invoice_validate_target(p_user_id, p_beneficiary_member_id);

  SELECT * INTO v_plan FROM public.membership_plans WHERE id = p_plan_id;
  IF NOT FOUND OR NOT COALESCE(v_plan.is_active, false) THEN
    RAISE EXCEPTION 'Select an active package.';
  END IF;
  IF v_plan.plan_type = 'trial' THEN
    RAISE EXCEPTION 'A free trial is granted from the member page, not invoiced.';
  END IF;
  v_problem := public.plan_audience_problem(p_user_id, v_child, v_plan.id);
  IF v_problem IS NOT NULL THEN
    RAISE EXCEPTION '%', v_problem;
  END IF;

  v_amount := COALESCE(p_amount, v_plan.price);
  IF v_amount IS NULL OR v_amount < 0 THEN
    RAISE EXCEPTION 'Enter an amount of 0 or more.';
  END IF;

  v_number := 'INV-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '-'
              || lpad(nextval('public.payment_invoice_number_seq')::text, 4, '0');

  BEGIN
    INSERT INTO public.payment_invoices (
      invoice_number, user_id, beneficiary_member_id, membership_plan_id,
      plan_name_snapshot, plan_type_snapshot, duration_months_snapshot,
      amount, start_date, notes, status, source, created_by
    ) VALUES (
      v_number, p_user_id, v_child, v_plan.id,
      v_plan.name, v_plan.plan_type, v_plan.duration_months,
      v_amount, COALESCE(p_start_date, (now() AT TIME ZONE 'Asia/Jakarta')::date),
      NULLIF(trim(p_notes), ''), 'unpaid', 'admin', v_actor
    )
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'This member already has an open invoice for this package.';
  END;

  PERFORM public.invoice_notify_member(
    p_user_id, 'invoice_created',
    jsonb_build_object(
      'invoice_number', v_number,
      'plan', v_plan.name,
      'amount', to_char(v_amount, 'FM999,999,999'),
      'for_member', public.invoice_for_member_suffix(v_child)
    ),
    '/user/membership/invoices/' || v_id
  );


  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."cancel_payment_invoice"("p_invoice_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_inv     public.payment_invoices%ROWTYPE;
  v_reason  text := trim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;
  IF length(v_reason) < 5 THEN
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
     SET status = 'cancelled', cancel_reason = v_reason, cancelled_by = v_actor, cancelled_at = now()
   WHERE id = v_inv.id;

  PERFORM public.invoice_notify_member(
    v_inv.user_id, 'invoice_cancelled',
    jsonb_build_object(
      'invoice_number', v_inv.invoice_number,
      'plan', COALESCE(v_inv.plan_name_snapshot, 'membership'),
      'for_member', public.invoice_for_member_suffix(v_inv.beneficiary_member_id),
      'reason', v_reason
    ),
    '/user/membership/invoices/' || v_inv.id
  );

END;
$$;

CREATE OR REPLACE FUNCTION "public"."deny_invoice_payment"("p_payment_id" "uuid", "p_reason" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_pay     public.payment_history%ROWTYPE;
  v_inv     public.payment_invoices%ROWTYPE;
  v_reason  text := trim(COALESCE(p_reason, ''));
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_history') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering payments.';
  END IF;
  IF length(v_reason) < 5 THEN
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
         processed_by = v_actor,
         processed_at = now()
   WHERE id = v_pay.id;
  PERFORM set_config('credence.invoice_rpc', 'off', true);

  UPDATE public.payment_invoices SET status = 'denied' WHERE id = v_inv.id;

  PERFORM public.invoice_notify_member(
    v_inv.user_id, 'payment_denied',
    jsonb_build_object('for_member', public.invoice_for_member_suffix(v_inv.beneficiary_member_id), 'reason', v_reason),
    '/user/membership/invoices/' || v_inv.id
  );

END;
$$;

CREATE OR REPLACE FUNCTION "public"."verify_invoice_payment"("p_payment_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_pay     public.payment_history%ROWTYPE;
  v_inv     public.payment_invoices%ROWTYPE;
  v_result  record;
  v_child   text;
  v_whose   text;
  v_status  text;
  v_start   date;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_history') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering payments.';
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
  IF v_inv.membership_plan_id IS NULL THEN
    RAISE EXCEPTION 'This invoice has no membership package. Cancel it and create a new one.';
  END IF;

  SELECT * INTO v_result FROM public.invoice_apply_membership(v_inv.id, v_actor);
  SELECT um.start_date INTO v_start FROM public.user_memberships um WHERE um.id = v_result.membership_id;

  PERFORM set_config('credence.invoice_rpc', 'on', true);
  UPDATE public.payment_history
     SET status = 'completed',
         membership_id = v_result.membership_id,
         processed_by = v_actor,
         processed_at = now()
   WHERE id = v_pay.id;
  PERFORM set_config('credence.invoice_rpc', 'off', true);

  UPDATE public.payment_invoices
     SET status = 'paid', paid_at = now(), membership_id = v_result.membership_id
   WHERE id = v_inv.id;

  PERFORM public.invoice_record_registration(v_inv.id, v_pay.id, v_result.is_daily);

  SELECT m.full_name INTO v_child FROM public.members m WHERE m.id = v_inv.beneficiary_member_id;
  v_whose := CASE WHEN v_child IS NOT NULL THEN v_child || '''s' ELSE 'Your' END;
  v_status := CASE
    WHEN v_result.end_date IS NOT NULL AND v_start > (now() AT TIME ZONE 'Asia/Jakarta')::date
      THEN v_whose || ' new package starts on ' || to_char(v_start, 'Mon DD, YYYY')
           || ', right after the current one ends, and runs until ' || to_char(v_result.end_date, 'Mon DD, YYYY') || '.'
    WHEN v_result.end_date IS NOT NULL
      THEN v_whose || ' membership is active until ' || to_char(v_result.end_date, 'Mon DD, YYYY') || '.'
    ELSE v_whose || ' membership is now active.' END;

  PERFORM public.invoice_notify_member(
    v_inv.user_id, 'payment_approved',
    jsonb_build_object('plan', COALESCE(v_inv.plan_name_snapshot, 'membership'), 'membership_status', v_status),
    '/user/membership/invoices/' || v_inv.id
  );


  RETURN jsonb_build_object(
    'plan_name', v_inv.plan_name_snapshot,
    'start_date', v_start,
    'end_date', v_result.end_date,
    'child_name', v_child
  );
END;
$$;

CREATE OR REPLACE FUNCTION "public"."admin_record_payment"("p_user_id" "uuid", "p_beneficiary_member_id" "uuid", "p_plan_id" "uuid", "p_amount" numeric, "p_start_date" "date", "p_payment_method" "text", "p_paid_at" "date", "p_proof_url" "text", "p_notes" "text" DEFAULT NULL::"text", "p_invoice_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_inv     public.payment_invoices%ROWTYPE;
  v_plan    public.membership_plans%ROWTYPE;
  v_child   uuid;
  v_result  record;
  v_pay_id  uuid;
  v_amount  numeric;
  v_vars    jsonb;
BEGIN
  IF NOT (public.can_write_admin_table(v_actor, 'payment_history')
          AND public.can_write_admin_table(v_actor, 'payment_invoices')) THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering payments and invoices.';
  END IF;
  IF p_payment_method IS NULL OR p_payment_method NOT IN ('bank_transfer', 'cash', 'other') THEN
    RAISE EXCEPTION 'Select a payment method.';
  END IF;
  IF p_proof_url IS NULL OR trim(p_proof_url) = '' THEN
    RAISE EXCEPTION 'Payment proof is required before recording payment.';
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    SELECT * INTO v_inv FROM public.payment_invoices WHERE id = p_invoice_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invoice not found.';
    END IF;
    IF v_inv.status NOT IN ('unpaid', 'denied') THEN
      RAISE EXCEPTION 'Only an unpaid or denied invoice can be paid at the desk.';
    END IF;
  ELSE
    v_child := public.invoice_validate_target(p_user_id, p_beneficiary_member_id);
    SELECT * INTO v_plan FROM public.membership_plans WHERE id = p_plan_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected package not found.';
    END IF;
    IF v_plan.plan_type = 'trial' THEN
      RAISE EXCEPTION 'A free trial is granted from the member page, not invoiced.';
    END IF;
    v_amount := COALESCE(p_amount, v_plan.price);
    IF v_amount IS NULL OR v_amount < 0 THEN
      RAISE EXCEPTION 'Enter an amount of 0 or more.';
    END IF;

    BEGIN
      INSERT INTO public.payment_invoices (
        invoice_number, user_id, beneficiary_member_id, membership_plan_id,
        plan_name_snapshot, plan_type_snapshot, duration_months_snapshot,
        amount, start_date, notes, status, source, created_by
      ) VALUES (
        'INV-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '-'
               || lpad(nextval('public.payment_invoice_number_seq')::text, 4, '0'),
        p_user_id, v_child, v_plan.id,
        v_plan.name, v_plan.plan_type, v_plan.duration_months,
        v_amount, COALESCE(p_start_date, p_paid_at, (now() AT TIME ZONE 'Asia/Jakarta')::date),
        NULLIF(trim(p_notes), ''), 'waiting_verification', 'admin', v_actor
      )
      RETURNING * INTO v_inv;
    EXCEPTION WHEN unique_violation THEN
      RAISE EXCEPTION 'This member already has an open invoice for this package. Record the payment on that invoice.';
    END;
  END IF;

  SELECT * INTO v_result FROM public.invoice_apply_membership(v_inv.id, v_actor);

  PERFORM set_config('credence.invoice_rpc', 'on', true);
  INSERT INTO public.payment_history (
    user_id, beneficiary_member_id, membership_plan_id, invoice_id, membership_id,
    amount, payment_method, payment_proof_url, status, notes,
    paid_at, payment_date, processed_by, processed_at
  ) VALUES (
    v_inv.user_id, v_inv.beneficiary_member_id, v_inv.membership_plan_id, v_inv.id, v_result.membership_id,
    v_inv.amount, p_payment_method, p_proof_url, 'completed', NULLIF(trim(p_notes), ''),
    COALESCE(p_paid_at, (now() AT TIME ZONE 'Asia/Jakarta')::date),
    COALESCE(p_paid_at, (now() AT TIME ZONE 'Asia/Jakarta')::date),
    v_actor, now()
  )
  RETURNING id INTO v_pay_id;
  PERFORM set_config('credence.invoice_rpc', 'off', true);

  UPDATE public.payment_invoices
     SET status = 'paid', paid_at = now(), membership_id = v_result.membership_id
   WHERE id = v_inv.id;

  PERFORM public.invoice_record_registration(v_inv.id, v_pay_id, v_result.is_daily);

  -- A new membership row already announces itself (trg_notify_membership_activated);
  -- an extended one does not, so say it here.
  IF NOT v_result.created THEN
    v_vars := jsonb_build_object(
      'plan', COALESCE(v_inv.plan_name_snapshot, 'membership'),
      'end_date', to_char(v_result.end_date, 'Mon DD, YYYY'));
    PERFORM public.invoice_notify_member(v_inv.user_id, 'membership_activated', v_vars,
                                         '/user/membership/invoices/' || v_inv.id, false);
  END IF;


  RETURN jsonb_build_object(
    'invoice_id', v_inv.id,
    'plan_name', v_inv.plan_name_snapshot,
    'end_date', v_result.end_date
  );
END;
$$;

-- 3. History, once

-- The status an invoice was in just before a step of its history: a step after a denied proof
-- starts from Denied, else from Unpaid; a desk payment on an invoice made in the same call, and
-- the creation itself, have no Before. Used here only, dropped at the end.
CREATE OR REPLACE FUNCTION public.invoice_history_from_status(p_inv_id uuid, p_action text, p_payment_id uuid, p_at timestamptz)
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN p_action = 'invoice_created' THEN NULL
    WHEN p_action IN ('payment_verified', 'payment_denied') THEN 'waiting_verification'
    WHEN p_action = 'payment_recorded' AND EXISTS (
      SELECT 1 FROM public.payment_history p JOIN public.payment_invoices i ON i.id = p.invoice_id
      WHERE p.id = p_payment_id AND p.created_at = i.created_at) THEN NULL
    WHEN EXISTS (
      SELECT 1 FROM public.payment_history p
      WHERE p.invoice_id = p_inv_id AND p.status = 'rejected' AND p.id IS DISTINCT FROM p_payment_id
        AND coalesce(p.processed_at, p.created_at) < p_at) THEN 'denied'
    ELSE 'unpaid'
  END;
$$;

-- a. The entries the functions wrote before this migration: about the member now (they named
--   the acting admin), on the invoice, with a message.
UPDATE public.activity_logs l
SET user_id = public.activity_log_account_or_null(i.user_id::text),
    entity_type = 'payment_invoices',
    entity_id = i.id,
    category = 'payments',
    details = public.invoice_log_details(i, l.action,
                public.invoice_history_from_status(i.id, l.action, s.payment_id, l.created_at), s.payment_id)
FROM (
  SELECT l2.id AS log_id,
         CASE WHEN l2.entity_type = 'payment_history' THEN l2.entity_id END AS payment_id,
         CASE WHEN l2.entity_type = 'payment_history' THEN p.invoice_id ELSE l2.entity_id END AS invoice_id
  FROM public.activity_logs l2
  LEFT JOIN public.payment_history p ON l2.entity_type = 'payment_history' AND p.id = l2.entity_id
  WHERE l2.action IN ('invoice_created', 'invoice_cancelled', 'payment_verified', 'payment_denied', 'payment_recorded')
    AND l2.entity_type IN ('payment_invoices', 'payment_history')
    AND NOT (coalesce(l2.details, '{}'::jsonb) ? 'message')
) s
JOIN public.payment_invoices i ON i.id = s.invoice_id
WHERE l.id = s.log_id;

-- b. Every other step the records keep. By = who the record names, else "Not recorded".
DO $history$
DECLARE
  r record;
BEGIN
  FOR r IN
    WITH steps AS (
      -- Created: an invoice made by staff; not a legacy one (copied from an old payment), not one
      -- a desk payment made in the same call (its payment row has the invoice's own time).
      SELECT i.id AS invoice_id, 'invoice_created'::text AS action, NULL::uuid AS payment_id,
             i.created_at AS at, i.created_by AS actor
      FROM public.payment_invoices i
      WHERE i.source = 'admin'
        AND NOT EXISTS (SELECT 1 FROM public.payment_history p
                        WHERE p.invoice_id = i.id AND p.uploaded_at IS NULL AND p.created_at = i.created_at)
      UNION ALL
      SELECT p.invoice_id, 'invoice_proof_uploaded', p.id, p.uploaded_at, p.uploaded_by
      FROM public.payment_history p WHERE p.uploaded_at IS NOT NULL
      UNION ALL
      SELECT p.invoice_id, CASE WHEN p.uploaded_at IS NULL THEN 'payment_recorded' ELSE 'payment_verified' END,
             p.id, coalesce(p.processed_at, p.created_at), p.processed_by
      FROM public.payment_history p WHERE p.status IN ('completed', 'verified')
      UNION ALL
      SELECT p.invoice_id, 'payment_denied', p.id, coalesce(p.processed_at, p.created_at), p.processed_by
      FROM public.payment_history p WHERE p.status = 'rejected'
      UNION ALL
      SELECT i.id, 'invoice_cancelled', NULL, coalesce(i.cancelled_at, i.updated_at), i.cancelled_by
      FROM public.payment_invoices i WHERE i.status = 'cancelled'
    )
    SELECT s.*, i AS inv
    FROM steps s
    JOIN public.payment_invoices i ON i.id = s.invoice_id
    WHERE s.at IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.activity_logs l
        WHERE l.action = s.action AND l.entity_type = 'payment_invoices' AND l.entity_id = s.invoice_id
          AND (s.payment_id IS NULL OR l.details ->> 'payment_id' = s.payment_id::text))
    ORDER BY s.at
  LOOP
    PERFORM public.log_invoice_step(
      r.inv, r.action,
      public.invoice_history_from_status(r.invoice_id, r.action, r.payment_id, r.at),
      r.payment_id, r.at, r.actor);
  END LOOP;
END;
$history$;

DROP FUNCTION public.invoice_history_from_status(uuid, text, uuid, timestamptz);
