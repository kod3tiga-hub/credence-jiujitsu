-- Edge-function calls from the database (welcome and payment emails, push, monthly recap) read their
-- base URL from one row per environment through public.edge_function_url(name). The row below holds
-- a placeholder (PROJECT_REF) until a project sets its own (supabase/serah-terima/ganti-alamat-project.sql),
-- and supabase/seed points a local database at its own functions.

CREATE TABLE IF NOT EXISTS public.app_environment (
  key   text PRIMARY KEY,
  value text NOT NULL
);

COMMENT ON TABLE public.app_environment IS
  'Per-environment settings read by database functions (e.g. edge_functions_url). Not readable by app users.';

ALTER TABLE public.app_environment ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_environment FROM anon, authenticated;

INSERT INTO public.app_environment (key, value)
VALUES ('edge_functions_url', 'https://PROJECT_REF.supabase.co/functions/v1')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.edge_function_url(p_name text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT value || '/' || p_name FROM public.app_environment WHERE key = 'edge_functions_url'
$$;

REVOKE EXECUTE ON FUNCTION public.edge_function_url(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION "public"."announce_new_member"("p_user_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions', 'pg_temp'
    AS $$
DECLARE
  v_user public.users%ROWTYPE;
  v jsonb;
BEGIN
  SELECT * INTO v_user FROM public.users WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  INSERT INTO public.notification_dispatch_log (kind, ref)
  VALUES ('member_announced', p_user_id::text)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN;  -- already announced
  END IF;

  -- The same three messages the users-INSERT triggers send for a staff-created account.
  PERFORM public.fn_notify_all_admins(
    'New Member',
    COALESCE(v_user.full_name, split_part(v_user.email, '@', 1), 'Someone') || ' has signed up and joined the academy'
  );

  BEGIN
    v := public.render_automation('welcome_member', jsonb_build_object('member_name', COALESCE(v_user.full_name, 'there')));
    IF (v->>'enabled')::boolean THEN
      INSERT INTO public.notifications (user_id, title, message) VALUES (p_user_id, v->>'title', v->>'message');
    END IF;
  EXCEPTION WHEN OTHERS THEN NULL; END;

  IF v_user.email IS NOT NULL AND v_user.email NOT ILIKE '%@legacy.credence.local' THEN
    BEGIN
      PERFORM net.http_post(
        url := public.edge_function_url('send-welcome-email'),
        body := jsonb_build_object('user_id', p_user_id),
        headers := '{"Content-Type": "application/json"}'::jsonb,
        timeout_milliseconds := 5000
      );
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'welcome email not queued for user %: %', p_user_id, SQLERRM;
    END;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."fn_queue_notification_email"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
BEGIN
  BEGIN
    PERFORM net.http_post(
      url := public.edge_function_url('send-payment-email'),
      body := jsonb_build_object('notification_id', NEW.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    -- An email is a courtesy; the notification itself must never fail because of it.
    RAISE WARNING 'email not queued for notification %: %', NEW.id, SQLERRM;
  END;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."fn_queue_push_for_notification"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
begin
  -- Most accounts never switch push on; they cost nothing beyond this lookup.
  if not exists (select 1 from public.push_subscriptions where user_id = new.user_id) then
    return null;
  end if;

  begin
    perform net.http_post(
      url := public.edge_function_url('send-push'),
      body := jsonb_build_object('notification_id', new.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  exception when others then
    -- A push is a courtesy; the notification itself must never fail because of it.
    raise warning 'push not queued for notification %: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

CREATE OR REPLACE FUNCTION "public"."fn_queue_welcome_email"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
BEGIN
  -- A self sign-up gets its welcome email when its registration is completed
  -- (complete_registration → announce_new_member).
  IF public.is_self_registered_account(NEW.id) THEN
    RETURN NEW;
  END IF;

  -- A coach's login is provisioned by Add Coach, not a sign-up.
  IF public.is_coach_provisioned_account(NEW.id) THEN
    RETURN NEW;
  END IF;

  -- A legacy-import placeholder address has no real inbox (src/lib/placeholderEmail.ts).
  IF NEW.email ILIKE '%@legacy.credence.local' THEN
    RETURN NEW;
  END IF;

  -- Admin-created accounts (Add Member, Import, Add Coach, managed-admin CRUD) already hand
  -- the person a temporary password directly; they did not just sign themselves up.
  IF EXISTS (
    SELECT 1 FROM auth.users au
    WHERE au.id = NEW.id
      AND au.raw_app_meta_data ->> 'provisioned_by' = 'admin'
  ) THEN
    RETURN NEW;
  END IF;

  BEGIN
    PERFORM net.http_post(
      url := public.edge_function_url('send-welcome-email'),
      body := jsonb_build_object('user_id', NEW.id),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    -- A welcome email is a courtesy; sign-up must never fail because of it.
    RAISE WARNING 'welcome email not queued for user %: %', NEW.id, SQLERRM;
  END;

  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION "public"."queue_monthly_recap_email"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
BEGIN
  PERFORM net.http_post(
    url := public.edge_function_url('send-monthly-recap'),
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 30000
  );
END;
$$;
