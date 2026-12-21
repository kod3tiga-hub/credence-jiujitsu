-- A package chosen for a child during the sign-up becomes that child's own package request.
--
-- request_signup_child_package(member, plan) files the request for the child (beneficiary_member_id
-- = the child, source 'signup'), as the last step of the sign-up - the guardian link may still be
-- waiting for verification. The admin's Package Requests panel already shows such a request as
-- *Guardian not verified* with one button, *Verify & create invoice*. The browser calls it once per
-- child, after the waiver is signed (Register.tsx); a sign-up for "Me and my child" files the
-- parent's request through complete_registration and the child's here, so each has their own.
--
-- Rules, each repeated from the browser:
--  * only a child this account added and that is not rejected (pending or verified link) - like
--    request_package;
--  * the child has signed the current waiver (the sign-up ends with the signature);
--  * a package refused by insert_package_request (inactive, admin-only, other age group) is
--    answered as {package_request: 'refused', message} - never an error, so the sign-up still
--    finishes and the success screen says why in our own words. Any other failure is a real error
--    (Try Again);
--  * safe to repeat: the sign-up's request for this child is filed once. Asked again (a retry
--    after a lost answer, or Add Another Child finishing a later child) it answers 'filed' and
--    files nothing, even after the academy turned it into an invoice or declined it. A pending
--    request the parent made from the portal for the same package also counts as filed.

CREATE OR REPLACE FUNCTION public.request_signup_child_package(p_member_id uuid, p_plan_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
  v_program text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Please sign in to finish your registration.';
  END IF;
  IF p_member_id IS NULL OR p_plan_id IS NULL THEN
    RAISE EXCEPTION 'Choose a package.';
  END IF;

  -- A child this account added, waiting for verification or verified - never a rejected link.
  IF NOT EXISTS (
    SELECT 1
      FROM public.guardian_relationships g
      JOIN public.members m ON m.id = g.member_id AND m.member_type = 'child'
     WHERE g.member_id = p_member_id
       AND g.guardian_account_id = v_uid
       AND g.verification_status <> 'rejected'
  ) THEN
    RAISE EXCEPTION 'Not authorized for this member';
  END IF;

  -- Filed once per sign-up: a retry or a later finish finds it and files nothing.
  SELECT pr.id INTO v_id
    FROM public.package_requests pr
   WHERE pr.user_id = v_uid AND pr.beneficiary_member_id = p_member_id AND pr.source = 'signup'
   ORDER BY pr.created_at
   LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('package_request', 'filed', 'request_id', v_id, 'message', NULL);
  END IF;

  -- The sign-up ends with the signature: the child is covered before their request is sent.
  IF NOT public.waiver_signed_current(p_member_id) THEN
    RAISE EXCEPTION 'Sign the waiver to finish your registration.' USING ERRCODE = 'check_violation';
  END IF;

  SELECT m.program_interest INTO v_program FROM public.members m WHERE m.id = p_member_id;

  BEGIN
    v_id := public.insert_package_request(v_uid, p_member_id, p_plan_id, v_program, NULL, 'signup');
  EXCEPTION WHEN raise_exception THEN
    -- The parent already asked for this package from the portal: it is there, so it counts as sent.
    IF SQLERRM LIKE 'You already asked for this package%' THEN
      RETURN jsonb_build_object('package_request', 'filed', 'request_id', NULL, 'message', NULL);
    END IF;
    -- insert_package_request's own sentences (inactive, admin-only, other age group): our words.
    RETURN jsonb_build_object('package_request', 'refused', 'request_id', NULL, 'message', SQLERRM);
  END;

  RETURN jsonb_build_object('package_request', 'filed', 'request_id', v_id, 'message', NULL);
END;
$$;

REVOKE ALL ON FUNCTION public.request_signup_child_package(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_signup_child_package(uuid, uuid) TO authenticated;
