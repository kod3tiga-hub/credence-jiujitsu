-- Activity Log foundation:
-- 1. `actor_id` (who did it) and `category` (which tab) on activity_logs, filled for old rows.
-- 2. The log only grows: no UPDATE policy, no member INSERT, no UPDATE/DELETE/TRUNCATE grant.
-- 3. Sign-in / sign-out (and a moderator's refused page) are written by SQL functions for
--   auth.uid, never by a browser INSERT.
-- 4. The busy kinds are deleted after 30 days by cron `purge-old-activity-logs`; the list of
--   those kinds is one function, activity_log_short_lived_actions.
-- 5. A moderator reads a row only when they hold the Activity Log grant AND the grant of the
--   page the row's category belongs to; `staff` rows are admins only.

-- 1. Columns

ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS actor_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS actor_recorded boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS category text;

COMMENT ON COLUMN public.activity_logs.user_id IS 'The person the entry is about (for the older staff writers: the staff member who acted).';
COMMENT ON COLUMN public.activity_logs.actor_id IS 'Who did it (the By column). Set from auth.uid() by trg_activity_log_defaults; NULL with actor_recorded = true = System (cron, trigger with no session).';
COMMENT ON COLUMN public.activity_logs.actor_recorded IS 'false = history written before the actor was recorded and no actor could be found (By shows "Not recorded").';
COMMENT ON COLUMN public.activity_logs.category IS 'The Activity Log tab: members, payments, coaches, schedule, website, staff. Set by the writer, else derived by activity_log_category().';

-- The tab of an entry from its action, entity type and message. A new writer sets `category`
-- itself; this is the fallback and the old-row mapping.
CREATE OR REPLACE FUNCTION public.activity_log_category(p_action text, p_entity_type text, p_message text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN a IN ('login', 'logout') THEN 'staff'
    WHEN a IN ('created_coach_account', 'deleted_coach') THEN 'coaches'
    WHEN e IN ('admin_managed_accounts', 'admin_page', 'database')
      OR a LIKE '%managed_admin%'
      OR a IN ('moderator_access_denied', 'reset_member_password', 'bulk_import_members', 'member_added')
      THEN 'staff'
    WHEN c LIKE '%registr%' OR c LIKE '%signup%' OR c LIKE '%new_member%' THEN 'members'
    WHEN c LIKE '%promot%' OR c LIKE '%belt%' THEN 'members'
    WHEN c LIKE '%payment%' OR c LIKE '%paid%' OR c LIKE '%proof%' THEN 'payments'
    ELSE 'members'
  END
  FROM (
    SELECT lower(coalesce(p_action, '')) AS a,
           lower(coalesce(p_entity_type, '')) AS e,
           lower(coalesce(p_action, '') || ' ' || coalesce(p_entity_type, '') || ' ' || coalesce(p_message, '')) AS c
  ) n;
$$;

-- An id that names an existing account, or NULL (a text that is no uuid, a deleted account).
CREATE OR REPLACE FUNCTION public.activity_log_account_or_null(p_value text)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.id FROM public.users u
  WHERE p_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND u.id = p_value::uuid;
$$;

REVOKE ALL ON FUNCTION public.activity_log_account_or_null(text) FROM PUBLIC, anon, authenticated;

-- Every insert: the actor is the signed-in person (a browser or an RPC cannot name someone
-- else); with no session (cron, service role) the writer's own actor_id, else the older
-- details.actor_admin_id. The category falls back to activity_log_category().
CREATE OR REPLACE FUNCTION public.fn_activity_log_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NOT NULL THEN
    NEW.actor_id := public.activity_log_account_or_null(v_uid::text);
    NEW.actor_recorded := true;
  ELSIF NEW.actor_id IS NOT NULL THEN
    NEW.actor_id := public.activity_log_account_or_null(NEW.actor_id::text);
  ELSE
    NEW.actor_id := public.activity_log_account_or_null(NEW.details ->> 'actor_admin_id');
  END IF;
  -- With no session, a history fill-in may say "actor not recorded" itself.
  NEW.category := coalesce(NEW.category, public.activity_log_category(NEW.action, NEW.entity_type, NEW.details ->> 'message'));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_log_defaults ON public.activity_logs;
CREATE TRIGGER trg_activity_log_defaults
  BEFORE INSERT ON public.activity_logs
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_defaults();

-- Old rows, once: the tab by the old rules; the actor from details.actor_admin_id, or for the
-- writers that stored the acting person in user_id (sign-ins, edge functions, invoice and
-- payment functions, backups, a refused page), from user_id.
UPDATE public.activity_logs
SET category = public.activity_log_category(action, entity_type, details ->> 'message')
WHERE category IS NULL;

UPDATE public.activity_logs
SET actor_id = public.activity_log_account_or_null(details ->> 'actor_admin_id')
WHERE actor_id IS NULL AND details ? 'actor_admin_id';

UPDATE public.activity_logs l
SET actor_id = l.user_id
WHERE l.actor_id IS NULL
  AND l.user_id IS NOT NULL
  AND l.action IN (
    'login', 'logout', 'moderator_access_denied',
    'database_backup', 'database_restore_started', 'database_restore',
    'created_coach_account', 'deleted_coach', 'reset_member_password', 'bulk_import_members', 'member_added',
    'created_managed_admin', 'updated_managed_admin_permissions', 'activated_managed_admin',
    'deactivated_managed_admin', 'reset_managed_admin_password',
    'invoice_created', 'invoice_cancelled', 'payment_recorded', 'payment_verified', 'payment_denied'
  );

UPDATE public.activity_logs SET actor_recorded = false WHERE actor_id IS NULL;

ALTER TABLE public.activity_logs ALTER COLUMN category SET NOT NULL;
ALTER TABLE public.activity_logs DROP CONSTRAINT IF EXISTS activity_logs_category_check;
ALTER TABLE public.activity_logs ADD CONSTRAINT activity_logs_category_check
  CHECK (category IN ('members', 'payments', 'coaches', 'schedule', 'website', 'staff'));

CREATE INDEX IF NOT EXISTS idx_activity_logs_actor_id ON public.activity_logs (actor_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_action_created_at ON public.activity_logs (action, created_at);

-- 2. Append-only

DROP POLICY IF EXISTS "Moderator update activity_logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Insert own or admin activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Admins insert activity logs" ON public.activity_logs;
CREATE POLICY "Admins insert activity logs" ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin_account((SELECT auth.uid())));
-- "Moderator insert activity_logs" stays: Member Detail / Members List write through it.

-- Nobody but the table's owner (the retention cron) changes a row.
REVOKE UPDATE, DELETE, TRUNCATE ON public.activity_logs FROM anon, authenticated;
REVOKE INSERT ON public.activity_logs FROM anon;

-- 3. Sign-in / sign-out and a refused page, written by the database

CREATE OR REPLACE FUNCTION public.log_auth_event(p_action text, p_method text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_message text;
BEGIN
  IF v_uid IS NULL OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_uid) THEN
    RETURN;
  END IF;

  v_message := CASE p_action
    WHEN 'login' THEN CASE p_method
      WHEN 'password' THEN 'Signed in with email and password'
      WHEN 'google' THEN 'Signed in with Google'
      WHEN 'session_timeout' THEN 'Signed in again after the session timed out'
      WHEN 'manual' THEN 'Signed in'
      WHEN 'inactivity' THEN 'Signed in'
    END
    WHEN 'logout' THEN CASE p_method
      WHEN 'password' THEN 'Signed out'
      WHEN 'google' THEN 'Signed out'
      WHEN 'session_timeout' THEN 'Signed out'
      WHEN 'manual' THEN 'Signed out'
      WHEN 'inactivity' THEN 'Signed out automatically after 30 minutes of inactivity'
    END
  END;
  IF v_message IS NULL THEN
    RAISE EXCEPTION 'Unknown sign-in event';
  END IF;

  -- A loop calling this cannot fill the log: at most 30 entries per account per hour.
  IF (
    SELECT count(*) FROM public.activity_logs l
    WHERE l.user_id = v_uid AND l.action IN ('login', 'logout') AND l.created_at > now() - interval '1 hour'
  ) >= 30 THEN
    RETURN;
  END IF;

  INSERT INTO public.activity_logs (user_id, actor_id, action, entity_type, entity_id, category, details)
  VALUES (v_uid, v_uid, p_action, 'auth', v_uid, 'staff',
          jsonb_build_object('method', p_method, 'message', v_message));
END;
$$;

REVOKE ALL ON FUNCTION public.log_auth_event(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_auth_event(text, text) TO authenticated;

-- A moderator opening a page they hold no grant for (AccessDenied).
CREATE OR REPLACE FUNCTION public.log_moderator_access_denied(p_path text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_seq integer;
  v_path text := left(btrim(coalesce(p_path, '')), 200);
BEGIN
  SELECT a.sequence_number INTO v_seq
  FROM public.admin_managed_accounts a
  WHERE a.user_id = v_uid AND a.is_active;
  IF v_uid IS NULL OR v_seq IS NULL OR NOT public.has_role(v_uid, 'moderator'::app_role) THEN
    RETURN;
  END IF;

  IF (
    SELECT count(*) FROM public.activity_logs l
    WHERE l.user_id = v_uid AND l.action = 'moderator_access_denied' AND l.created_at > now() - interval '1 hour'
  ) >= 30 THEN
    RETURN;
  END IF;

  INSERT INTO public.activity_logs (user_id, actor_id, action, entity_type, category, details)
  VALUES (v_uid, v_uid, 'moderator_access_denied', 'admin_page', 'staff',
          jsonb_build_object(
            'message', format('Admin -%s attempted to access %s — no permission granted', v_seq, v_path),
            'path', v_path));
END;
$$;

REVOKE ALL ON FUNCTION public.log_moderator_access_denied(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_moderator_access_denied(text) TO authenticated;

-- 4. Retention

-- The busy kinds kept 30 days. Everything else is kept forever. Later migrations extend this
-- list here, nowhere else.
CREATE OR REPLACE FUNCTION public.activity_log_short_lived_actions()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT ARRAY['login', 'logout']::text[];
$$;

CREATE OR REPLACE FUNCTION public.purge_old_activity_logs()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer;
BEGIN
  DELETE FROM public.activity_logs
  WHERE created_at < now() - interval '30 days'
    AND action = ANY (public.activity_log_short_lived_actions());
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_old_activity_logs() FROM PUBLIC, anon, authenticated;

-- Daily 00:40 UTC (07:40 WIB), beside the other purge jobs. Re-running replaces the job.
SELECT cron.schedule('purge-old-activity-logs', '40 0 * * *', 'SELECT public.purge_old_activity_logs()');

-- 5. Who reads which rows

-- The admin pages whose grant opens a category's rows to a moderator. Merch rows of
-- the Payments tab follow the Merch Orders grant. `staff` opens to nobody: admins only.
-- Mirrored by ACTIVITY_CATEGORY_PATHS in src/lib/activityLog.ts.
CREATE OR REPLACE FUNCTION public.activity_category_admin_paths(p_category text, p_entity_type text)
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_category
    WHEN 'members' THEN ARRAY['/admin/members']
    WHEN 'payments' THEN CASE
      WHEN p_entity_type IN ('merch_orders', 'shop_orders', 'shop_order_events') THEN ARRAY['/admin/merch/orders']
      ELSE ARRAY['/admin/memberships/payments']
    END
    WHEN 'coaches' THEN ARRAY['/admin/coaches']
    WHEN 'schedule' THEN ARRAY['/admin/classes/schedule', '/admin/classes/list']
    WHEN 'website' THEN ARRAY[
      '/admin/content/homepage', '/admin/content/pages', '/admin/content/testimonials',
      '/admin/content/gallery', '/admin/content/faqs', '/admin/content/partnership'
    ]
    ELSE ARRAY[]::text[]
  END;
$$;

CREATE OR REPLACE FUNCTION public.moderator_can_read_activity(p_user_id uuid, p_category text, p_entity_type text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.moderator_holds_admin_path(p_user_id, '/admin/settings/logs')
     AND EXISTS (
       SELECT 1
       FROM public.admin_managed_accounts a
       WHERE a.user_id = p_user_id
         AND jsonb_typeof(a.permissions) = 'array'
         AND a.permissions ?| public.activity_category_admin_paths(p_category, p_entity_type)
     );
$$;

REVOKE ALL ON FUNCTION public.moderator_can_read_activity(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.moderator_can_read_activity(uuid, text, text) TO authenticated;

DROP POLICY IF EXISTS "Moderator select activity_logs" ON public.activity_logs;
DROP POLICY IF EXISTS "Moderator select activity_logs by page" ON public.activity_logs;
CREATE POLICY "Moderator select activity_logs by page" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.moderator_can_read_activity((SELECT auth.uid()), category, entity_type));

-- The admin policy is TO authenticated: an anonymous request would hit is_admin_account()'s REVOKE.
DROP POLICY IF EXISTS "Admins can view activity logs" ON public.activity_logs;
CREATE POLICY "Admins can view activity logs" ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.is_admin_account((SELECT auth.uid())));

-- The By column's name and role for a set of accounts, for the people who may read the log.
-- Role as log_app_failure() decides it.
CREATE OR REPLACE FUNCTION public.activity_log_actors(p_ids uuid[])
RETURNS TABLE (id uuid, full_name text, role text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.id,
         u.full_name,
         CASE
           WHEN public.is_admin_account(u.id) THEN 'admin'
           WHEN public.has_role(u.id, 'moderator'::app_role)
                AND EXISTS (SELECT 1 FROM public.admin_managed_accounts a WHERE a.user_id = u.id AND a.is_active)
             THEN 'moderator'
           WHEN public.is_active_coach(u.id) THEN 'coach'
           ELSE 'member'
         END
  FROM public.users u
  WHERE u.id = ANY (p_ids)
    AND (
      public.is_admin_account(auth.uid())
      OR public.moderator_holds_admin_path(auth.uid(), '/admin/settings/logs')
    );
$$;

REVOKE ALL ON FUNCTION public.activity_log_actors(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.activity_log_actors(uuid[]) TO authenticated;
