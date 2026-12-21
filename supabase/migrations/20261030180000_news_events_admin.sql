-- Opens the News & Events tables (20261030160000) to the /admin/news page and retires `announcements`.
-- 1. The grantable page /admin/news: its admin_path_tables rows (the five News & Events tables).
--   Moderator grants, saved quick actions and notification links that named /admin/announcements now
--   name /admin/news. /admin/news joins activity_category_admin_paths('website').
-- 2. Photos: a moderator granted the page may upload a cover or an in-text photo to page-images/news/
--   (INSERT only, like the special-class and testimonial folders; deleting stays admin only).
-- 3. One save for a competition item: admin_save_competition_item writes the competition record and
--   its item in one transaction, so a failure never leaves a record without its item.
-- 4. admin_news_tag_candidates: the people an item may feature (members, children, active coaches -
--   never staff), each with the database's own reason when their photo consent is off, so the
--   editor says why one cannot be picked. Staff with the page only.
-- 5. Announcements retired: rows are copied (or brought up to date) once more, then the table is
--   dropped. The bar reads get_public_announcements / get_portal_announcements.

-- 1. The /admin/news page

INSERT INTO public.admin_path_tables (admin_path, table_name) VALUES
  ('/admin/news', 'news_items'),
  ('/admin/news', 'news_item_tags'),
  ('/admin/news', 'competitions'),
  ('/admin/news', 'competition_divisions'),
  ('/admin/news', 'competition_entries')
ON CONFLICT DO NOTHING;

DELETE FROM public.admin_path_tables WHERE admin_path = '/admin/announcements';

-- Existing moderator grants: the Announcements grant becomes the News & Events grant (no duplicate, order kept).
UPDATE public.admin_managed_accounts a
   SET permissions = (
     SELECT COALESCE(jsonb_agg(t.p ORDER BY t.ord), '[]'::jsonb)
       FROM (
         SELECT DISTINCT ON (q.p) q.p, q.ord
           FROM (
             SELECT CASE WHEN e.p = '/admin/announcements' THEN '/admin/news' ELSE e.p END AS p, e.ord
               FROM jsonb_array_elements_text(a.permissions) WITH ORDINALITY AS e(p, ord)
           ) q
          ORDER BY q.p, q.ord
       ) t
   )
 WHERE jsonb_typeof(a.permissions) = 'array'
   AND a.permissions ? '/admin/announcements';

-- Saved dashboard quick actions.
UPDATE public.admin_quick_actions
   SET paths = array_remove(array_replace(paths, '/admin/announcements', '/admin/news'), NULL)
 WHERE '/admin/announcements' = ANY (paths);

-- Notification links.
UPDATE public.notifications
   SET link_to = '/admin/news'
 WHERE link_to = '/admin/announcements' OR link_to LIKE '/admin/announcements?%';

-- As in 20261029170000, plus /admin/news in website.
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
      '/admin/content/gallery', '/admin/content/faqs', '/admin/content/partnership', '/admin/news'
    ]
    ELSE ARRAY[]::text[]
  END;
$$;

-- 2. Photos

DROP POLICY IF EXISTS "Moderator uploads news images" ON storage.objects;
CREATE POLICY "Moderator uploads news images" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'page-images'
              AND (storage.foldername(name))[1] = 'news'
              AND public.moderator_can_write((select auth.uid()), 'news_items'));

-- 3. One save for a competition item

-- p_item = the item's columns (as admin_save_news_item, tags included); p_competition = the record's
-- (as admin_save_competition). Returns the item id.
CREATE OR REPLACE FUNCTION public.admin_save_competition_item(p_item_id uuid, p_item jsonb, p_competition jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_kind text;
  v_comp uuid;
BEGIN
  IF NOT (public.can_write_admin_table(auth.uid(), 'news_items')
          AND public.can_write_admin_table(auth.uid(), 'competitions')) THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  IF p_item_id IS NOT NULL THEN
    SELECT i.kind, i.competition_id INTO v_kind, v_comp FROM public.news_items i WHERE i.id = p_item_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That item was not found.';
    END IF;
    IF v_kind <> 'competition' THEN
      RAISE EXCEPTION 'That item is not a competition.';
    END IF;
  END IF;
  v_comp := public.admin_save_competition(v_comp, p_competition);
  RETURN public.admin_save_news_item(p_item_id,
    coalesce(p_item, '{}'::jsonb) || jsonb_build_object('kind', 'competition', 'competition_id', v_comp));
END;
$$;

COMMENT ON FUNCTION public.admin_save_competition_item(uuid, jsonb, jsonb) IS
  'creates or changes a competition item and its competitions record in one transaction (admin_save_competition + admin_save_news_item).';

-- 4. Who an item may feature

CREATE OR REPLACE FUNCTION public.admin_news_tag_candidates()
RETURNS TABLE (member_id uuid, full_name text, is_child boolean, is_coach boolean, refusal text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'news_item_tags') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  RETURN QUERY
    SELECT m.id, btrim(m.full_name), public.news_member_is_child(m.id),
           coalesce(a.acc IS NOT NULL AND public.is_active_coach(a.acc), false),
           public.news_tag_refusal(m.id)
      FROM public.members m
      CROSS JOIN LATERAL (SELECT coalesce(m.account_id, m.legacy_user_id) AS acc) a
     WHERE m.is_active
       AND nullif(btrim(m.full_name), '') IS NOT NULL
       -- A child has no login; everyone else is a member account or an active coach, never staff.
       AND (a.acc IS NULL OR public.can_join_competitions(a.acc))
     ORDER BY lower(btrim(m.full_name));
END;
$$;

COMMENT ON FUNCTION public.admin_news_tag_candidates() IS
  'the people a News & Events item may feature (members, children, active coaches; never staff), each with news_tag_refusal — NULL when they can be tagged.';

DO $grants$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.admin_save_competition_item(uuid, jsonb, jsonb)',
    'public.admin_news_tag_candidates()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END
$grants$;

-- 5. Announcements retired

-- The copy is not a staff action: its log trigger is off while it runs (as in 20261030160000).
ALTER TABLE public.news_items DISABLE TRIGGER trg_news_item_after;

-- Written or changed in the old page after the first copy. A special class's own row is the sync's.
INSERT INTO public.news_items (kind, title, summary, audience, status, publish_at, in_bar, bar_starts_at, bar_ends_at,
                               bar_label, bar_order, legacy_announcement_id, created_by, created_at)
SELECT 'announcement',
       left(btrim(a.title), 200),
       left(btrim(a.content), 500),
       'public',
       CASE WHEN a.starts_at > now() THEN 'scheduled' ELSE 'published' END,
       CASE WHEN a.starts_at > now() THEN a.starts_at ELSE coalesce(a.starts_at, a.created_at) END,
       true,
       a.starts_at,
       a.expires_at,
       left(nullif(btrim(a.priority_label), ''), 40),
       a.display_order,
       a.id,
       (SELECT u.id FROM public.users u WHERE u.id = a.created_by),
       a.created_at
  FROM public.announcements a
 WHERE a.special_class_id IS NULL
   AND a.is_active AND a.archived_at IS NULL AND (a.expires_at IS NULL OR a.expires_at > now())
ON CONFLICT (legacy_announcement_id) DO UPDATE
   SET title         = EXCLUDED.title,
       summary       = EXCLUDED.summary,
       status        = EXCLUDED.status,
       publish_at    = EXCLUDED.publish_at,
       bar_starts_at = EXCLUDED.bar_starts_at,
       bar_ends_at   = EXCLUDED.bar_ends_at,
       bar_label     = EXCLUDED.bar_label,
       bar_order     = EXCLUDED.bar_order;

-- Switched off, archived or deleted in the old page since: hidden, kept for its history. One that only
-- expired stays published; its bar end date already keeps it out of the bar.
UPDATE public.news_items i
   SET status = 'hidden'
 WHERE i.legacy_announcement_id IS NOT NULL
   AND i.special_class_id IS NULL
   AND i.status <> 'hidden'
   AND NOT EXISTS (SELECT 1 FROM public.announcements a
                    WHERE a.id = i.legacy_announcement_id
                      AND a.is_active AND a.archived_at IS NULL);

ALTER TABLE public.news_items ENABLE TRIGGER trg_news_item_after;

-- As in 20261030160000, without the old announcements row.
CREATE OR REPLACE FUNCTION public.sync_special_class_announcement(p_special_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  r        record;
  v_ends   timestamptz;
  v_label  text;
  v_coach  text;
  v_title  text;
BEGIN
  SELECT sc.id, sc.session_date, sc.label, sc.title, sc.description, sc.coach_display,
         coalesce(o.start_time, s.start_time) AS start_time,
         coalesce(o.end_time, s.end_time)     AS end_time,
         coalesce(s.is_active, true)
           AND NOT coalesce(s.is_cancelled, false)
           AND NOT coalesce(o.is_cancelled, false) AS runs,
         CASE WHEN o.coach_id IS NOT NULL
              THEN array_prepend(o.coach_id, coalesce(o.extra_coach_ids, '{}'))
              ELSE array_prepend(s.coach_id, coalesce(s.extra_coach_ids, '{}'))
         END AS coach_ids
    INTO r
    FROM public.special_classes sc
    JOIN public.class_schedule s ON s.id = sc.schedule_id
    LEFT JOIN LATERAL (
      SELECT ov.start_time, ov.end_time, ov.is_cancelled, ov.coach_id, ov.extra_coach_ids
        FROM public.schedule_overrides ov
       WHERE ov.schedule_id = sc.schedule_id
         AND ov.override_date = sc.session_date
       ORDER BY ov.created_at DESC
       LIMIT 1
    ) o ON true
   WHERE sc.id = p_special_id;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  v_coach := nullif(btrim(coalesce(r.coach_display, '')), '');
  IF v_coach IS NULL THEN
    SELECT string_agg(c.full_name, ' & ' ORDER BY ids.ord)
      INTO v_coach
      FROM unnest(r.coach_ids) WITH ORDINALITY AS ids(id, ord)
      JOIN public.coaches c ON c.id = ids.id
     WHERE nullif(btrim(c.full_name), '') IS NOT NULL;
  END IF;

  v_ends  := (r.session_date + coalesce(r.end_time, '23:59'::time)) AT TIME ZONE 'Asia/Jakarta';
  v_label := coalesce(nullif(btrim(r.label), ''), 'Special Class');
  v_title := v_label || ': ' || r.title
             || coalesce(' with ' || v_coach, '')
             || ' · ' || to_char(r.session_date, 'Dy DD Mon')
             || coalesce(', ' || to_char(r.start_time, 'HH24:MI') || ' WIB', '');

  IF v_ends <= now() OR NOT r.runs THEN
    UPDATE public.news_items
       SET bar_ends_at = least(v_ends, now())
     WHERE special_class_id = r.id
       AND (bar_starts_at IS NULL OR bar_starts_at < least(v_ends, now()));
    RETURN;
  END IF;

  INSERT INTO public.news_items
    (kind, title, summary, audience, status, in_bar, bar_ends_at, bar_label, special_class_id)
  VALUES
    ('announcement', left(v_title, 200), left(coalesce(nullif(btrim(r.description), ''), r.title), 500),
     'public', 'published', true, v_ends, 'Special Class', r.id)
  ON CONFLICT (special_class_id) DO UPDATE
     SET title       = EXCLUDED.title,
         summary     = EXCLUDED.summary,
         bar_ends_at = EXCLUDED.bar_ends_at;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_special_class_announcement(uuid) FROM PUBLIC, anon, authenticated;

-- Backup & Restore does not restore `announcements` (the page leaves an older file's copy out).

-- As in 20261030100000, without 'announcements'.
CREATE OR REPLACE FUNCTION public.admin_restore_tables(p_tables jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  -- Parent-first: a slot needs its class, so classes are put back before class_schedule.
  c_order CONSTANT text[] := ARRAY[
    'locations', 'classes', 'class_schedule', 'membership_plans', 'page_content',
    'testimonials', 'gallery', 'faqs', 'site_settings', 'automation_settings'
  ];
  v_today    date := public.jakarta_today();
  v_table    text;
  v_pk       text;
  v_rows     jsonb;
  v_row      jsonb;
  v_reason   text;
  v_keep     jsonb;
  v_skipped  jsonb;
  v_cols     text[];
  v_col_list text;
  v_cur_list text;
  v_set_list text;
  v_set_exc  text;
  v_inserted bigint;
  v_updated  bigint;
  v_result   jsonb := '{}'::jsonb;
  v_missing  int;
  v_cur      public.class_schedule%ROWTYPE;
  v_new      public.class_schedule%ROWTYPE;
BEGIN
  IF NOT public.is_admin_account(auth.uid()) THEN
    RAISE EXCEPTION 'Only an admin can restore a backup.' USING ERRCODE = 'insufficient_privilege';
  END IF;

  -- a date this restore puts back as cancelled gets the fixed reason "Restored from a
  -- backup" (trg_session_cancel_reason / trg_one_time_cancel_reason), so an old file is not refused.
  PERFORM set_config('credence.restoring', 'on', true);

  IF p_tables IS NULL OR jsonb_typeof(p_tables) <> 'object' THEN
    RAISE EXCEPTION 'The restore request is not a list of tables.' USING ERRCODE = 'invalid_parameter_value';
  END IF;

  FOR v_table IN SELECT jsonb_object_keys(p_tables) LOOP
    IF NOT v_table = ANY (c_order) THEN
      RAISE EXCEPTION 'The table % cannot be restored from a backup file.', v_table
        USING ERRCODE = 'invalid_parameter_value';
    END IF;
    IF jsonb_typeof(p_tables -> v_table) <> 'array' THEN
      RAISE EXCEPTION 'The rows for % are not a list.', v_table USING ERRCODE = 'invalid_parameter_value';
    END IF;
  END LOOP;

  FOREACH v_table IN ARRAY c_order LOOP
    CONTINUE WHEN NOT p_tables ? v_table;
    v_rows := p_tables -> v_table;
    v_pk := CASE v_table
              WHEN 'site_settings' THEN 'setting_key'
              WHEN 'automation_settings' THEN 'key'
              ELSE 'id'
            END;

    -- a slot whose class or coach is gone stops the whole restore (the page checks first).
    IF v_table = 'class_schedule' THEN
      SELECT count(*) INTO v_missing
        FROM jsonb_array_elements(v_rows) r
       WHERE r ->> 'class_id' IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.classes c WHERE c.id = (r ->> 'class_id')::uuid);
      IF v_missing > 0 THEN
        RAISE EXCEPTION 'Class Schedule: % slot(s) belong to a class that no longer exists. Tick Classes too.', v_missing
          USING ERRCODE = 'foreign_key_violation';
      END IF;
      SELECT count(*) INTO v_missing
        FROM jsonb_array_elements(v_rows) r
       WHERE r ->> 'coach_id' IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.coaches c WHERE c.id = (r ->> 'coach_id')::uuid);
      IF v_missing > 0 THEN
        RAISE EXCEPTION 'Class Schedule: % slot(s) name a coach that no longer exists.', v_missing
          USING ERRCODE = 'foreign_key_violation';
      END IF;
    END IF;

    v_keep := '[]'::jsonb;
    v_skipped := '[]'::jsonb;

    FOR v_row IN SELECT value FROM jsonb_array_elements(v_rows) LOOP
      v_reason := NULL;

      IF jsonb_typeof(v_row) <> 'object' OR coalesce(v_row ->> v_pk, '') = '' THEN
        v_reason := 'no_id';

      ELSIF v_table = 'class_schedule' THEN
        SELECT * INTO v_cur FROM public.class_schedule WHERE id = (v_row ->> 'id')::uuid;
        IF FOUND THEN
          v_new := jsonb_populate_record(v_cur, v_row);
          IF (v_new.start_time, v_new.end_time, v_new.day_of_week, v_new.specific_date, v_new.class_id,
              v_new.coach_id, v_new.extra_coach_ids, v_new.is_cancelled, v_new.is_active)
             IS DISTINCT FROM
             (v_cur.start_time, v_cur.end_time, v_cur.day_of_week, v_cur.specific_date, v_cur.class_id,
              v_cur.coach_id, v_cur.extra_coach_ids, v_cur.is_cancelled, v_cur.is_active)
          THEN
            -- The notify trigger's own rule for an upcoming booking.
            IF EXISTS (SELECT 1 FROM public.bookings b
                        WHERE b.schedule_id = v_cur.id
                          AND b.booking_date >= v_today
                          AND b.status NOT IN ('cancelled')) THEN
              v_reason := 'booked';
            ELSIF v_new.specific_date IS NULL
                  AND v_new.day_of_week IS DISTINCT FROM v_cur.day_of_week
                  AND EXISTS (SELECT 1 FROM public.special_classes sc
                               WHERE sc.schedule_id = v_cur.id AND sc.session_date >= v_today) THEN
              v_reason := 'special_classes';
            END IF;
          END IF;
        END IF;

      ELSIF v_table IN ('classes', 'membership_plans') AND v_row ? 'slug' THEN
        IF v_table = 'classes' AND EXISTS (
             SELECT 1 FROM public.classes x
              WHERE x.slug = v_row ->> 'slug' AND x.id <> (v_row ->> 'id')::uuid) THEN
          v_reason := 'newer_row_same_name';
        ELSIF v_table = 'membership_plans' AND EXISTS (
             SELECT 1 FROM public.membership_plans x
              WHERE x.slug = v_row ->> 'slug' AND x.id <> (v_row ->> 'id')::uuid) THEN
          v_reason := 'newer_row_same_name';
        END IF;

      ELSIF v_table = 'page_content' AND v_row ? 'page_slug' AND v_row ? 'section_key' THEN
        IF EXISTS (SELECT 1 FROM public.page_content x
                    WHERE x.page_slug = v_row ->> 'page_slug'
                      AND x.section_key = v_row ->> 'section_key'
                      AND x.id <> (v_row ->> 'id')::uuid) THEN
          v_reason := 'newer_row_same_name';
        END IF;

      ELSIF v_table = 'gallery' THEN
        IF v_row ->> 'uploaded_by' IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = (v_row ->> 'uploaded_by')::uuid) THEN
          v_row := jsonb_set(v_row, '{uploaded_by}', 'null'::jsonb);
        END IF;
      END IF;

      IF v_reason IS NULL THEN
        v_keep := v_keep || jsonb_build_array(v_row);
      ELSE
        v_skipped := v_skipped || jsonb_build_array(
          jsonb_build_object('id', v_row ->> v_pk, 'reason', v_reason));
      END IF;
    END LOOP;

    v_inserted := 0;
    v_updated := 0;

    IF jsonb_array_length(v_keep) > 0 THEN
      -- Write only the columns the file has (generated columns never).
      SELECT array_agg(c.column_name::text ORDER BY c.ordinal_position) INTO v_cols
        FROM information_schema.columns c
       WHERE c.table_schema = 'public' AND c.table_name = v_table
         AND c.is_generated = 'NEVER'
         AND c.column_name IN (SELECT DISTINCT k FROM jsonb_array_elements(v_keep) e, jsonb_object_keys(e.value) k);

      IF v_cols IS NULL OR NOT v_pk = ANY (v_cols) THEN
        RAISE EXCEPTION 'The rows for % have no %.', v_table, v_pk USING ERRCODE = 'invalid_parameter_value';
      END IF;

      SELECT string_agg(quote_ident(c), ', '),
             string_agg('t.' || quote_ident(c), ', ') FILTER (WHERE c <> 'updated_at'),
             string_agg(quote_ident(c), ', ') FILTER (WHERE c <> 'updated_at'),
             string_agg('EXCLUDED.' || quote_ident(c), ', ') FILTER (WHERE c <> 'updated_at')
        INTO v_col_list, v_cur_list, v_set_list, v_set_exc
        FROM unnest(v_cols) c;

      EXECUTE format(
        'WITH up AS (
           INSERT INTO public.%1$I AS t (%2$s)
           SELECT %2$s FROM jsonb_populate_recordset(NULL::public.%1$I, $1)
           ON CONFLICT (%3$I) DO UPDATE SET (%5$s) = ROW(%6$s)
           WHERE ROW(%4$s) IS DISTINCT FROM ROW(%6$s)
           RETURNING (xmax = 0) AS inserted
         )
         SELECT count(*) FILTER (WHERE inserted), count(*) FILTER (WHERE NOT inserted) FROM up',
        v_table, v_col_list, v_pk, v_cur_list, v_set_list, v_set_exc)
      INTO v_inserted, v_updated
      USING v_keep;
    END IF;

    v_result := v_result || jsonb_build_object(v_table, jsonb_build_object(
      'inserted', v_inserted,
      'updated', v_updated,
      'unchanged', jsonb_array_length(v_keep) - v_inserted - v_updated,
      'skipped', v_skipped));
  END LOOP;

  PERFORM set_config('credence.restoring', '', true);
  RETURN v_result;
END;
$function$;

DROP TABLE IF EXISTS public.announcements;
