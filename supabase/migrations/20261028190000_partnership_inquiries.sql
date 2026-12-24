-- Partnership inquiries from /work-with-us:
-- 1. partnership_inquiries - one row per form sent. Nobody inserts from the browser: the edge
--   function `submit-partnership-inquiry` checks the Turnstile token and the send limit, then
--   inserts with the service role. Admins read, update and delete; a moderator granted
--   Content → Partnership reads and updates (never deletes).
-- 2. The staff alert "Partnership to Review" (Auto Notifications → Staff alerts), one per inquiry,
--   to admins and the moderators holding the page.
-- 3. Closed inquiries are deleted 12 months after they were closed (pg_cron, daily), and the
--   send limit's leftover counters with them.

-- 1. The table

CREATE TABLE IF NOT EXISTS public.partnership_inquiries (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name              text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  brand             text CHECK (brand IS NULL OR char_length(brand) <= 120),
  partnership_type  text NOT NULL CHECK (char_length(btrim(partnership_type)) BETWEEN 1 AND 80),
  phone             text NOT NULL CHECK (char_length(phone) BETWEEN 8 AND 20),
  email             text CHECK (email IS NULL OR char_length(email) <= 254),
  message           text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 10 AND 2000),
  status            text NOT NULL DEFAULT 'new'
                    CHECK (status IN ('new', 'contacted', 'partnered', 'closed')),
  admin_note        text CHECK (admin_note IS NULL OR char_length(admin_note) <= 2000),
  -- When the status last changed: a Closed inquiry is purged 12 months after this.
  status_changed_at timestamptz NOT NULL DEFAULT now(),
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.partnership_inquiries IS
  'Partnership form on /work-with-us. Inserted only by the edge function submit-partnership-inquiry (Turnstile + send limit). Closed rows are purged 12 months after closing.';

CREATE INDEX IF NOT EXISTS idx_partnership_inquiries_created ON public.partnership_inquiries (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partnership_inquiries_new ON public.partnership_inquiries (status) WHERE status = 'new';

CREATE OR REPLACE FUNCTION public.partnership_inquiry_touch()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.status_changed_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_partnership_inquiry_touch ON public.partnership_inquiries;
CREATE TRIGGER trg_partnership_inquiry_touch
  BEFORE UPDATE ON public.partnership_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.partnership_inquiry_touch();

ALTER TABLE public.partnership_inquiries ENABLE ROW LEVEL SECURITY;

-- No INSERT policy on purpose: the edge function inserts with the service role.
REVOKE ALL ON TABLE public.partnership_inquiries FROM anon;

DROP POLICY IF EXISTS "Admins read partnership_inquiries" ON public.partnership_inquiries;
CREATE POLICY "Admins read partnership_inquiries" ON public.partnership_inquiries
  FOR SELECT TO authenticated
  USING (public.is_admin_account((SELECT auth.uid())));

DROP POLICY IF EXISTS "Admins update partnership_inquiries" ON public.partnership_inquiries;
CREATE POLICY "Admins update partnership_inquiries" ON public.partnership_inquiries
  FOR UPDATE TO authenticated
  USING (public.is_admin_account((SELECT auth.uid())))
  WITH CHECK (public.is_admin_account((SELECT auth.uid())));

-- DELETE is never granted to a moderator.
DROP POLICY IF EXISTS "Admins delete partnership_inquiries" ON public.partnership_inquiries;
CREATE POLICY "Admins delete partnership_inquiries" ON public.partnership_inquiries
  FOR DELETE TO authenticated
  USING (public.is_admin_account((SELECT auth.uid())));

DROP POLICY IF EXISTS "Moderator select partnership_inquiries" ON public.partnership_inquiries;
CREATE POLICY "Moderator select partnership_inquiries" ON public.partnership_inquiries
  FOR SELECT TO authenticated
  USING (public.moderator_can_write((SELECT auth.uid()), 'partnership_inquiries'::text));

DROP POLICY IF EXISTS "Moderator update partnership_inquiries" ON public.partnership_inquiries;
CREATE POLICY "Moderator update partnership_inquiries" ON public.partnership_inquiries
  FOR UPDATE TO authenticated
  USING (public.moderator_can_write((SELECT auth.uid()), 'partnership_inquiries'::text))
  WITH CHECK (public.moderator_can_write((SELECT auth.uid()), 'partnership_inquiries'::text));

-- The grantable page Content → Partnership writes this table (VALID_ADMIN_PATHS).
INSERT INTO public.admin_path_tables (admin_path, table_name) VALUES
  ('/admin/content/partnership', 'partnership_inquiries')
ON CONFLICT DO NOTHING;

-- 2. The staff alert

-- {{from_brand}} is " from <brand>" or empty, so "Andi from Fuji Sports - Events & competitions"
-- and "Andi - Events & competitions" both read right. Uncategorised: staff always receive it.
INSERT INTO public.automation_settings (key, enabled, title, message, category)
VALUES (
  'partnership_to_review',
  true,
  'Partnership to Review',
  '{{contact_name}}{{from_brand}} — {{partnership_type}}. Open Partnership to reply on WhatsApp.',
  NULL
)
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.notify_partnership_inquiry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v jsonb;
  v_brand text := btrim(COALESCE(NEW.brand, ''));
BEGIN
  v := public.render_automation('partnership_to_review', jsonb_build_object(
    'contact_name', btrim(NEW.name),
    'from_brand', CASE WHEN v_brand = '' THEN '' ELSE ' from ' || v_brand END,
    'partnership_type', btrim(NEW.partnership_type)
  ));
  IF NOT COALESCE((v ->> 'enabled')::boolean, false) THEN
    RETURN NEW;
  END IF;

  -- Admins, and active moderators whose grant covers this table (Content → Partnership).
  INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
  SELECT r.user_id, v ->> 'title', v ->> 'message',
         '/admin/content/partnership?inquiry=' || NEW.id, 'partnership_to_review'
    FROM (SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
          UNION
          SELECT ama.user_id FROM public.admin_managed_accounts ama WHERE ama.is_active) r
   WHERE public.can_write_admin_table(r.user_id, 'partnership_inquiries');
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- A failed notice never loses the inquiry.
  RAISE WARNING 'notify_partnership_inquiry: %', SQLERRM;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_partnership_inquiry() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_notify_partnership_inquiry ON public.partnership_inquiries;
CREATE TRIGGER trg_notify_partnership_inquiry
  AFTER INSERT ON public.partnership_inquiries
  FOR EACH ROW EXECUTE FUNCTION public.notify_partnership_inquiry();

-- 3. Retention

CREATE OR REPLACE FUNCTION public.purge_closed_partnership_inquiries()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count integer;
BEGIN
  DELETE FROM public.partnership_inquiries
   WHERE status = 'closed'
     AND (status_changed_at AT TIME ZONE 'Asia/Jakarta')::date < public.jakarta_today() - interval '12 months';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  -- The send limit's counters (hashed IP addresses, submit-partnership-inquiry): a counter is
  -- only cleared when the same connection sends again, so the ones left behind go here.
  DELETE FROM public.rate_limit_log
   WHERE key LIKE 'partnership:%' AND window_start < now() - interval '2 hours';
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.purge_closed_partnership_inquiries() FROM PUBLIC, anon, authenticated;

-- Daily 01:05 UTC (08:05 WIB), after the other purge jobs. Re-running replaces the job.
SELECT cron.schedule(
  'purge-closed-partnership-inquiries',
  '5 1 * * *',
  'SELECT public.purge_closed_partnership_inquiries()'
);
