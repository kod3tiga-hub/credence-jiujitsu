-- Package request lifecycle:
-- 1. package_requests: status 'cancelled' with a required cancel_reason (+ optional cancel_note, as on an
--    invoice), and three sources for the requests the database records by itself.
-- 2. update_package_request: the member (or the child's guardian) changes the package of a request that is
--    still Pending and has no invoice. The package rules are request_package's (insert_package_request).
-- 3. cancel_package_request (admin): the request becomes Cancelled with a reason; its invoice, when Unpaid
--    or Declined (denied), is cancelled with the same reason - Paid / Waiting for Verification is refused.
--    A Pending request without an invoice can be cancelled too: a member asks the academy to call it off.
--    The reasons are the invoice list (booking_cancel_reasons 'invoice') or Other (at least 5 characters),
--    plus an optional note. cancel_payment_invoice, called directly, cancels the request too.
-- 4. withdraw_package_request refuses: a member does not withdraw a request.
-- 5. Every new invoice has a Package Request: trg_invoice_records_package_request (AFTER INSERT on
--    payment_invoices) approves the member's matching Pending request (same account, person and package,
--    no invoice yet) or records a new Approved one, with the invoice. approve_package_request links its own
--    request and tells the trigger to stay out (credence.package_request_approving). Sources:
--      'admin_invoice' - Create Invoice (create_payment_invoice), and an imported invoice;
--      'buy_pass'      - Buy this pass (buy_visit_pass, invoices.source 'member');
--      'desk_payment'  - Update Membership Status (admin_record_payment without an invoice: it inserts the
--                         invoice already past Unpaid, which is how the trigger tells it apart).
-- 6. Backfill: every existing invoice gets its request (Approved, or Cancelled with the invoice's reason when
--    the invoice was cancelled), so an open invoice can still be cancelled through its request.
-- 7. Automation 'package_request_cancelled' (no invoice to cancel; with one, 'invoice_cancelled' tells the
--    member and sends the email).
--
-- Safe to run twice.

-- 1. Table

ALTER TABLE public.package_requests
  ADD COLUMN IF NOT EXISTS cancel_reason text,
  ADD COLUMN IF NOT EXISTS cancel_note text;

ALTER TABLE public.package_requests DROP CONSTRAINT IF EXISTS package_requests_status_check;
ALTER TABLE public.package_requests
  ADD CONSTRAINT package_requests_status_check
  CHECK (status = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text, 'withdrawn'::text, 'cancelled'::text]));

ALTER TABLE public.package_requests DROP CONSTRAINT IF EXISTS package_requests_source_check;
ALTER TABLE public.package_requests
  ADD CONSTRAINT package_requests_source_check
  CHECK (source = ANY (ARRAY['signup'::text, 'member_portal'::text, 'admin_invoice'::text, 'buy_pass'::text, 'desk_payment'::text]));

ALTER TABLE public.package_requests DROP CONSTRAINT IF EXISTS package_requests_cancel_reason;
ALTER TABLE public.package_requests
  ADD CONSTRAINT package_requests_cancel_reason CHECK (status <> 'cancelled' OR cancel_reason IS NOT NULL);

CREATE INDEX IF NOT EXISTS package_requests_invoice_id_idx ON public.package_requests (invoice_id);

COMMENT ON TABLE public.package_requests IS
  'A package a member asked for (sign-up or portal), or the request the database records for an invoice made another way (Create Invoice, Buy this pass, Update Membership Status). Statuses: pending, approved (has its invoice), declined, cancelled (with its invoice when unpaid/declined), withdrawn (history). Written only through request_package / update_package_request / approve_package_request / decline_package_request / cancel_package_request and trg_invoice_records_package_request.';

-- 2. The member changes a Pending request

CREATE OR REPLACE FUNCTION public.update_package_request(p_request_id uuid, p_plan_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid     uuid := auth.uid();
  v_req     public.package_requests%ROWTYPE;
  v_plan    public.membership_plans%ROWTYPE;
  v_problem text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;

  SELECT * INTO v_req FROM public.package_requests WHERE id = p_request_id FOR UPDATE;
  -- The account that asked, or a guardian of the child it is for (a pending link counts, as in request_package).
  IF NOT FOUND OR NOT (
       v_req.user_id = v_uid
       OR (v_req.beneficiary_member_id IS NOT NULL AND EXISTS (
             SELECT 1 FROM public.guardian_relationships g
              WHERE g.member_id = v_req.beneficiary_member_id
                AND g.guardian_account_id = v_uid
                AND g.verification_status <> 'rejected'))) THEN
    RAISE EXCEPTION 'Not authorized for this member';
  END IF;
  IF v_req.status <> 'pending' OR v_req.invoice_id IS NOT NULL THEN
    RAISE EXCEPTION 'This request can no longer be changed — the academy has already handled it.';
  END IF;

  -- The same package rules as asking for one (insert_package_request).
  IF p_plan_id IS NULL THEN
    RAISE EXCEPTION 'Choose a package.';
  END IF;
  SELECT * INTO v_plan FROM public.membership_plans WHERE id = p_plan_id;
  IF NOT FOUND OR NOT COALESCE(v_plan.is_active, false) THEN
    RAISE EXCEPTION 'Select an active package.';
  END IF;
  IF v_plan.sale_channel <> 'public' THEN
    RAISE EXCEPTION 'A free trial is granted from the member page, not invoiced.';
  END IF;
  v_problem := public.plan_audience_problem(v_req.user_id, v_req.beneficiary_member_id, p_plan_id);
  IF v_problem IS NOT NULL THEN
    RAISE EXCEPTION '%', v_problem;
  END IF;

  IF p_plan_id IS NOT DISTINCT FROM v_req.membership_plan_id THEN
    RETURN;  -- nothing to change
  END IF;
  BEGIN
    UPDATE public.package_requests SET membership_plan_id = p_plan_id WHERE id = v_req.id;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'You already asked for this package — the academy will confirm it.';
  END;
END;
$function$;

REVOKE ALL ON FUNCTION public.update_package_request(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_package_request(uuid, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.update_package_request(uuid, uuid) IS
  'Package rules = insert_package_request.';

-- 3. The admin cancels a request (and its open invoice)

INSERT INTO public.automation_settings (key, enabled, title, message, category) VALUES
  ('package_request_cancelled', true, 'Package Request Cancelled',
   'Your request for the {{plan}} package{{for_member}} was cancelled: {{reason}}. Contact the academy if you have questions.', 'payments')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.cancel_package_request(
  p_request_id uuid,
  p_reason_id  uuid DEFAULT NULL,
  p_reason     text DEFAULT NULL,
  p_note       text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_actor    uuid := auth.uid();
  v_req      public.package_requests%ROWTYPE;
  v_inv      public.payment_invoices%ROWTYPE;
  v_reason   text;
  v_note     text;
  v_told     boolean := false;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;
  SELECT r.reason, r.note INTO v_reason, v_note
    FROM public.pick_cancel_reason('invoice', p_reason_id, p_reason, p_note) r;
  -- A listed reason is any length; Other needs at least 5 characters (as Cancel Invoice).
  IF v_reason IS NULL OR (p_reason_id IS NULL AND char_length(v_reason) < 5) THEN
    RAISE EXCEPTION 'A reason of at least 5 characters is required.';
  END IF;

  SELECT * INTO v_req FROM public.package_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.status NOT IN ('pending', 'approved') THEN
    RAISE EXCEPTION 'This request has already been handled.';
  END IF;

  IF v_req.invoice_id IS NOT NULL THEN
    SELECT * INTO v_inv FROM public.payment_invoices WHERE id = v_req.invoice_id FOR UPDATE;
    IF FOUND AND v_inv.status IN ('unpaid', 'denied') THEN
      UPDATE public.payment_invoices
         SET status = 'cancelled', cancel_reason = v_reason, cancel_note = v_note,
             cancelled_by = v_actor, cancelled_at = now()
       WHERE id = v_inv.id;
      -- The member is told, with the email (the Activity Log trigger logs the invoice step).
      PERFORM public.invoice_notify_member(
        v_inv.user_id, 'invoice_cancelled',
        jsonb_build_object(
          'invoice_number', v_inv.invoice_number,
          'plan', COALESCE(v_inv.plan_name_snapshot, 'membership'),
          'for_member', public.invoice_for_member_suffix(v_inv.beneficiary_member_id),
          'reason', public.cancel_reason_with_note(v_reason, v_note)),
        '/user/membership/invoices/' || v_inv.id);
      v_told := true;
    ELSIF FOUND AND v_inv.status <> 'cancelled' THEN
      RAISE EXCEPTION 'Only a request whose invoice is unpaid or declined can be cancelled.';
    END IF;
  END IF;

  UPDATE public.package_requests
     SET status = 'cancelled', cancel_reason = v_reason, cancel_note = v_note,
         decided_by = v_actor, decided_at = now()
   WHERE id = v_req.id;

  IF NOT v_told THEN
    PERFORM public.invoice_notify_member(
      v_req.user_id, 'package_request_cancelled',
      jsonb_build_object(
        'plan', COALESCE((SELECT name FROM public.membership_plans WHERE id = v_req.membership_plan_id),
                         CASE WHEN v_req.program_interest = 'private' THEN 'Private Class' ELSE 'requested' END),
        'for_member', public.invoice_for_member_suffix(v_req.beneficiary_member_id),
        'reason', public.cancel_reason_with_note(v_reason, v_note)),
      '/user/membership', false);
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.cancel_package_request(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_package_request(uuid, uuid, text, text) TO authenticated, service_role;

COMMENT ON FUNCTION public.cancel_package_request(uuid, uuid, text, text) IS
  'Paid or Waiting for Verification is refused.';

-- cancel_payment_invoice() (20261030120000) has no button in the app, but an invoice cancelled through it
-- still cancels its request with the same reason, so the two never disagree. Its body is that migration's,
-- plus the request update.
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

  UPDATE public.package_requests
     SET status = 'cancelled', cancel_reason = v_reason, cancel_note = v_note, decided_by = v_actor, decided_at = now()
   WHERE invoice_id = v_inv.id AND status = 'approved';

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

-- 4. A member does not withdraw

CREATE OR REPLACE FUNCTION public.withdraw_package_request(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  RAISE EXCEPTION 'A request can no longer be withdrawn. Change its package, or ask the academy to cancel it.';
END;
$function$;

COMMENT ON FUNCTION public.withdraw_package_request(uuid) IS
  'Kept so an old open page gets a sentence, not an error.';

-- 5. Every new invoice records its Package Request

CREATE OR REPLACE FUNCTION public.fn_invoice_records_package_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_id uuid;
BEGIN
  -- approve_package_request() links the request it approves.
  IF current_setting('credence.package_request_approving', true) = 'on' THEN
    RETURN NEW;
  END IF;
  IF NEW.membership_plan_id IS NULL THEN
    RETURN NEW;  -- a request names its package (package_requests_plan_or_program)
  END IF;

  -- The member already asked for this package: the invoice approves that request.
  SELECT pr.id INTO v_id
    FROM public.package_requests pr
   WHERE pr.user_id = NEW.user_id
     AND pr.beneficiary_member_id IS NOT DISTINCT FROM NEW.beneficiary_member_id
     AND pr.membership_plan_id = NEW.membership_plan_id
     AND pr.status = 'pending'
     AND pr.invoice_id IS NULL
   ORDER BY pr.created_at
   LIMIT 1
   FOR UPDATE;

  IF v_id IS NOT NULL THEN
    UPDATE public.package_requests
       SET status = 'approved', invoice_id = NEW.id,
           decided_by = CASE WHEN NEW.source = 'member' THEN NULL ELSE NEW.created_by END,
           decided_at = now()
     WHERE id = v_id;
  ELSE
    INSERT INTO public.package_requests (
      user_id, beneficiary_member_id, membership_plan_id, source, status, invoice_id, decided_by, decided_at
    ) VALUES (
      NEW.user_id, NEW.beneficiary_member_id, NEW.membership_plan_id,
      CASE WHEN NEW.source = 'member' THEN 'buy_pass'
           WHEN NEW.source = 'admin' AND NEW.status <> 'unpaid' THEN 'desk_payment'
           ELSE 'admin_invoice' END,
      'approved', NEW.id,
      CASE WHEN NEW.source = 'member' THEN NULL ELSE NEW.created_by END,
      now()
    );
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.fn_invoice_records_package_request() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_invoice_records_package_request ON public.payment_invoices;
CREATE TRIGGER trg_invoice_records_package_request
  AFTER INSERT ON public.payment_invoices
  FOR EACH ROW EXECUTE FUNCTION public.fn_invoice_records_package_request();

-- approve_package_request(): the baseline body, plus the flag that keeps the trigger out while it invoices.
CREATE OR REPLACE FUNCTION public.approve_package_request(p_request_id uuid, p_plan_id uuid DEFAULT NULL::uuid, p_amount numeric DEFAULT NULL::numeric, p_start_date date DEFAULT NULL::date, p_notes text DEFAULT NULL::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_req public.package_requests%ROWTYPE;
  v_invoice uuid;
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'payment_invoices') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering invoices.';
  END IF;
  SELECT * INTO v_req FROM public.package_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND OR v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been handled.';
  END IF;
  IF COALESCE(p_plan_id, v_req.membership_plan_id) IS NULL THEN
    RAISE EXCEPTION 'Choose the package to invoice.';
  END IF;
  PERFORM set_config('credence.package_request_approving', 'on', true);
  v_invoice := public.create_payment_invoice(
    v_req.user_id, v_req.beneficiary_member_id, COALESCE(p_plan_id, v_req.membership_plan_id),
    p_amount, p_start_date, p_notes);
  PERFORM set_config('credence.package_request_approving', 'off', true);
  UPDATE public.package_requests
     SET status = 'approved', invoice_id = v_invoice,
         membership_plan_id = COALESCE(p_plan_id, v_req.membership_plan_id),
         decided_by = auth.uid(), decided_at = now()
   WHERE id = v_req.id;
  RETURN v_invoice;
END;
$function$;

-- 6. Backfill: every invoice has its request

-- A request already approved with an invoice the academy has since cancelled (Cancel Invoice) is Cancelled,
-- with the invoice's reason: the reason now belongs to the request.
UPDATE public.package_requests pr
   SET status = 'cancelled',
       cancel_reason = COALESCE(i.cancel_reason, 'Invoice cancelled'),
       cancel_note = i.cancel_note,
       decided_by = COALESCE(i.cancelled_by, pr.decided_by),
       decided_at = COALESCE(i.cancelled_at, pr.decided_at)
  FROM public.payment_invoices i
 WHERE pr.invoice_id = i.id
   AND pr.status = 'approved'
   AND i.status = 'cancelled';

-- An invoice made without a request: its request, as the trigger records it. A desk payment is the
-- invoice created in the same transaction as its own desk-recorded payment (no uploaded proof).
INSERT INTO public.package_requests (
  user_id, beneficiary_member_id, membership_plan_id, source, status, invoice_id,
  decided_by, decided_at, created_at, cancel_reason, cancel_note
)
SELECT i.user_id, i.beneficiary_member_id, i.membership_plan_id,
       CASE WHEN i.source = 'member' THEN 'buy_pass'
            WHEN i.source = 'admin' AND EXISTS (
                   SELECT 1 FROM public.payment_history ph
                    WHERE ph.invoice_id = i.id AND ph.uploaded_at IS NULL AND ph.created_at = i.created_at)
              THEN 'desk_payment'
            ELSE 'admin_invoice' END,
       CASE WHEN i.status = 'cancelled' THEN 'cancelled' ELSE 'approved' END,
       i.id,
       CASE WHEN i.status = 'cancelled' THEN i.cancelled_by
            WHEN i.source = 'member' THEN NULL
            ELSE i.created_by END,
       CASE WHEN i.status = 'cancelled' THEN COALESCE(i.cancelled_at, i.created_at) ELSE i.created_at END,
       i.created_at,
       CASE WHEN i.status = 'cancelled' THEN COALESCE(i.cancel_reason, 'Invoice cancelled') END,
       CASE WHEN i.status = 'cancelled' THEN i.cancel_note END
  FROM public.payment_invoices i
 WHERE i.membership_plan_id IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.package_requests pr WHERE pr.invoice_id = i.id);
