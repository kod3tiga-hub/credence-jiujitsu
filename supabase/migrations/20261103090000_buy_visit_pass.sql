-- buy_visit_pass lets a member buy a visit pass in the portal: the signed-in person (never anyone else) makes the Unpaid invoice for a
-- Visit Pass sold to the public, for themselves or for a child they are a verified guardian of. Everything
-- after it is the existing invoice flow: transfer, upload the proof, the academy approves, the pass starts.
--
-- * Only a public Visit Pass (plan_type 'visit_pass', sale_channel 'public', active). A monthly package is
--   still invoiced by the academy; an admin-only pass (the Free Trial) is granted.
-- * The age rules are the same as for an admin invoice (plan_audience_problem), the child must be managed
--   by the caller (invoice_validate_target), and a staff or coach account is refused.
-- * One open invoice per person and package (payment_invoices_one_open): asking again returns that invoice
--   instead of failing, so a double tap or a retry after a lost answer lands on the same payment page.
-- * The invoice starts today in Jakarta time (public.jakarta_today); the Visit Pass activation moves it
--   to the approval date if that is later. No notification: the person is looking at the invoice.
-- * payment_invoices.source gets a third value, 'member', so the Activity Log and reports can tell a
--   self-made invoice from the academy's. The Activity Log trigger writes the entry as for any invoice.
--
-- Safe to run twice (DROP CONSTRAINT IF EXISTS, CREATE OR REPLACE).

ALTER TABLE public.payment_invoices DROP CONSTRAINT IF EXISTS payment_invoices_source_check;
ALTER TABLE public.payment_invoices
  ADD CONSTRAINT payment_invoices_source_check CHECK (source = ANY (ARRAY['admin'::text, 'legacy'::text, 'member'::text]));

CREATE OR REPLACE FUNCTION public.buy_visit_pass(p_plan_id uuid, p_beneficiary_member_id uuid DEFAULT NULL::uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor   uuid := auth.uid();
  v_child   uuid;
  v_plan    public.membership_plans%ROWTYPE;
  v_id      uuid;
  v_number  text;
  v_problem text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;

  -- The caller's own account, or a child they are a verified guardian of. Staff and coaches are refused.
  v_child := public.invoice_validate_target(v_actor, p_beneficiary_member_id);

  SELECT * INTO v_plan FROM public.membership_plans WHERE id = p_plan_id;
  IF NOT FOUND OR NOT COALESCE(v_plan.is_active, false) THEN
    RAISE EXCEPTION 'Select an active package.';
  END IF;
  IF v_plan.plan_type <> 'visit_pass' OR v_plan.sale_channel <> 'public' THEN
    RAISE EXCEPTION 'This package is not sold online. Ask the academy for an invoice.';
  END IF;
  v_problem := public.plan_audience_problem(v_actor, v_child, v_plan.id);
  IF v_problem IS NOT NULL THEN
    RAISE EXCEPTION '%', v_problem;
  END IF;

  -- Asking twice lands on the invoice already open for this person and package.
  SELECT i.id INTO v_id
    FROM public.payment_invoices i
   WHERE i.user_id = v_actor
     AND i.beneficiary_member_id IS NOT DISTINCT FROM v_child
     AND i.membership_plan_id = v_plan.id
     AND i.status IN ('unpaid', 'waiting_verification', 'denied')
   LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN v_id;
  END IF;

  v_number := 'INV-' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '-'
              || lpad(nextval('public.payment_invoice_number_seq')::text, 4, '0');

  INSERT INTO public.payment_invoices (
    invoice_number, user_id, beneficiary_member_id, membership_plan_id,
    plan_name_snapshot, plan_type_snapshot, duration_months_snapshot,
    amount, start_date, status, source, created_by
  ) VALUES (
    v_number, v_actor, v_child, v_plan.id,
    v_plan.name, v_plan.plan_type, v_plan.duration_months,
    v_plan.price, public.jakarta_today(), 'unpaid', 'member', v_actor
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.buy_visit_pass(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.buy_visit_pass(uuid, uuid) TO authenticated, service_role;

COMMENT ON FUNCTION public.buy_visit_pass(uuid, uuid) IS
  'the signed-in person makes the Unpaid invoice for a public Visit Pass, for themselves or a child they guard. Returns the open invoice if one already exists.';
