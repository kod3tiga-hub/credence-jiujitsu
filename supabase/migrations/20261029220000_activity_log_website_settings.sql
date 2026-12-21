-- Activity Log for the website, settings, Auto Notifications and manual sends, written by the database.
-- 1. Website (category 'website', kept 30 days): page_content, faqs, testimonials and gallery. A further
--   save by the same person on the same section or item within 15 minutes updates that entry (first
--   Before kept, latest After taken) - the one place the database changes an entry it wrote. Content is
--   compared field by field ("Items › 2 › Title"). Gallery order is not logged: the gallery resequences
--   itself on every insert and delete.
-- 2. Settings (category 'staff', kept forever): site_settings and shop_settings, one entry per save.
-- 3. Auto Notifications (category 'staff'): a template's text or its switch.
-- 4. A manual send (category 'staff'): one entry per send; a batch of the same sender, title and text
--   within 2 minutes of the last one joins that entry. Automatic notices are not logged one by one.

-- Retention

CREATE OR REPLACE FUNCTION public.activity_log_short_lived_actions()
RETURNS text[]
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT ARRAY['login', 'logout', 'coach_checked_in', 'coach_checked_out',
               'website_section_updated', 'website_section_removed', 'website_order_changed',
               'faq_added', 'faq_updated', 'faq_removed',
               'testimonial_added', 'testimonial_updated', 'testimonial_removed',
               'gallery_photo_added', 'gallery_photo_updated', 'gallery_photo_removed']::text[];
$$;

-- 1. Website

-- A jsonb value as one level of "path → leaf": objects and lists are opened (4 levels deep), a list of
-- ids (key ending in _ids) stays one value. Paths read "items › 2 › title" (lists count from 1).
CREATE OR REPLACE FUNCTION public.website_log_flatten(p_value jsonb, p_prefix text DEFAULT NULL, p_depth integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_out jsonb := '{}'::jsonb;
  v_key text;
  v_val jsonb;
  v_n   bigint;
BEGIN
  IF p_value IS NULL THEN
    RETURN v_out;
  END IF;
  IF p_depth < 4 AND jsonb_typeof(p_value) = 'object' AND p_value <> '{}'::jsonb THEN
    FOR v_key, v_val IN SELECT e.key, e.value FROM jsonb_each(p_value) e LOOP
      v_out := v_out || public.website_log_flatten(
        v_val, CASE WHEN p_prefix IS NULL THEN v_key ELSE p_prefix || ' › ' || v_key END, p_depth + 1);
    END LOOP;
    RETURN v_out;
  END IF;
  IF p_depth < 4 AND jsonb_typeof(p_value) = 'array' AND p_value <> '[]'::jsonb
     AND coalesce(p_prefix, '') NOT LIKE '%\_ids' THEN
    FOR v_val, v_n IN SELECT e.value, e.n FROM jsonb_array_elements(p_value) WITH ORDINALITY AS e(value, n) LOOP
      v_out := v_out || public.website_log_flatten(v_val, coalesce(p_prefix || ' › ', '') || v_n::text, p_depth + 1);
    END LOOP;
    RETURN v_out;
  END IF;
  RETURN jsonb_build_object(coalesce(p_prefix, 'value'), p_value);
END;
$$;

-- A field in words, for the message (the page labels the Before / After rows itself: FIELD_LABELS in
-- logUtils.ts, which falls back on the same capitalisation).
CREATE OR REPLACE FUNCTION public.website_log_field_label(p_key text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_key
    WHEN 'shown' THEN 'Shown on Site'
    WHEN 'review_link' THEN 'Review Link'
    WHEN 'is_enabled' THEN 'Section Shown'
    ELSE initcap(replace(p_key, '_', ' '))
  END;
$$;

-- "Title, Subtitle, Items › 2 › Title + 3 more": the changed fields of a changes object, at most four.
CREATE OR REPLACE FUNCTION public.website_log_field_list(p_changes jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN count(*) = 0 THEN ''
    WHEN count(*) <= 4 THEN string_agg(label, ', ' ORDER BY k)
    ELSE array_to_string((array_agg(label ORDER BY k))[1:4], ', ') || format(' + %s more', count(*) - 4)
  END
  FROM (
    SELECT k, public.website_log_field_label(k) AS label
    FROM jsonb_object_keys(coalesce(p_changes -> 'after', '{}'::jsonb)) k
  ) f;
$$;

-- The entry's message, rebuilt on every save of a group.
CREATE OR REPLACE FUNCTION public.website_log_message(
  p_action text, p_subject text, p_changes jsonb, p_saves integer, p_first boolean
)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_action
           WHEN 'website_section_updated' THEN 'Page edited'
           WHEN 'website_section_removed' THEN 'Page section removed'
           WHEN 'website_order_changed' THEN 'Order changed'
           WHEN 'faq_added' THEN 'FAQ added'
           WHEN 'faq_updated' THEN 'FAQ changed'
           WHEN 'faq_removed' THEN 'FAQ removed'
           WHEN 'testimonial_added' THEN 'Testimonial added'
           WHEN 'testimonial_updated' THEN 'Testimonial changed'
           WHEN 'testimonial_removed' THEN 'Testimonial removed'
           WHEN 'gallery_photo_added' THEN 'Gallery photo added'
           WHEN 'gallery_photo_updated' THEN 'Gallery photo changed'
           WHEN 'gallery_photo_removed' THEN 'Gallery photo removed'
           ELSE initcap(replace(p_action, '_', ' '))
         END
      || ': ' || p_subject
      || CASE
           WHEN p_action NOT IN ('website_section_updated', 'website_order_changed', 'faq_updated',
                                 'testimonial_updated', 'gallery_photo_updated') THEN ''
           WHEN public.website_log_field_list(p_changes) = '' THEN ' · put back as it was'
           ELSE ' · ' || public.website_log_field_list(p_changes)
         END
      || CASE WHEN p_first THEN ' (first save: the page showed its built-in text before)' ELSE '' END
      || CASE WHEN coalesce(p_saves, 1) > 1 THEN format(' · %s saves', p_saves) ELSE '' END;
$$;

-- Shared by every website writer. p_group set = grouped: the same person's entry of the same
-- action and group from the last 15 minutes takes this save; nothing changed = no entry.
CREATE OR REPLACE FUNCTION public.write_website_log(
  p_action text, p_entity_type text, p_entity_id uuid, p_group text, p_subject text,
  p_before jsonb, p_after jsonb, p_first boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor   uuid := public.activity_log_account_or_null(auth.uid()::text);
  v_changes jsonb := public.activity_log_changes(p_before, p_after);
  v_subject text := left(coalesce(nullif(btrim(p_subject), ''), 'Untitled'), 80);
  v_entry   public.activity_logs%ROWTYPE;
  v_saves   integer;
BEGIN
  IF p_group IS NULL THEN
    INSERT INTO public.activity_logs (action, entity_type, entity_id, category, details)
    VALUES (p_action, p_entity_type, p_entity_id, 'website',
            jsonb_build_object('message', public.website_log_message(p_action, v_subject, v_changes, 1, false),
                               'subject', v_subject)
              || CASE WHEN v_changes -> 'after' = '{}'::jsonb THEN '{}'::jsonb ELSE v_changes END);
    RETURN;
  END IF;

  IF v_changes -> 'after' = '{}'::jsonb THEN
    RETURN;
  END IF;

  SELECT * INTO v_entry
  FROM public.activity_logs l
  WHERE l.category = 'website'
    AND l.action = p_action
    AND l.details ->> 'group' = p_group
    AND l.actor_id IS NOT DISTINCT FROM v_actor
    AND l.created_at > now() - interval '15 minutes'
  ORDER BY l.created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    -- The first Before of each field wins, the latest After wins; a field back where it started drops out.
    v_changes := public.activity_log_changes(
      (v_changes -> 'before') || coalesce(v_entry.details -> 'before', '{}'::jsonb),
      coalesce(v_entry.details -> 'after', '{}'::jsonb) || (v_changes -> 'after'));
    -- A save is a transaction: the section-order save writes every row in one, and counts once.
    v_saves := coalesce((v_entry.details ->> 'saves')::integer, 1)
               + CASE WHEN v_entry.details ->> 'txid' = txid_current()::text THEN 0 ELSE 1 END;
    UPDATE public.activity_logs
    SET details = v_entry.details
                  || v_changes
                  || jsonb_build_object(
                       'saves', v_saves,
                       'txid', txid_current()::text,
                       'last_saved_at', now(),
                       'subject', v_subject,
                       'message', public.website_log_message(
                         p_action, v_subject, v_changes, v_saves, coalesce((v_entry.details ->> 'first_save')::boolean, false)))
    WHERE id = v_entry.id;
    RETURN;
  END IF;

  INSERT INTO public.activity_logs (action, entity_type, entity_id, category, details)
  VALUES (p_action, p_entity_type, p_entity_id, 'website',
          v_changes || jsonb_build_object(
            'message', public.website_log_message(p_action, v_subject, v_changes, 1, p_first),
            'subject', v_subject,
            'group', p_group,
            'saves', 1,
            'txid', txid_current()::text,
            'first_save', p_first,
            'last_saved_at', now()));
END;
$$;

REVOKE ALL ON FUNCTION public.write_website_log(text, text, uuid, text, text, jsonb, jsonb, boolean) FROM PUBLIC, anon, authenticated;

-- "Homepage - Hero Section".
CREATE OR REPLACE FUNCTION public.website_log_section_name(p_row public.page_content)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(nullif(btrim(p_row.page_name), ''), initcap(translate(p_row.page_slug, '_-', '  ')))
      || ' — '
      || coalesce(nullif(btrim(p_row.section_name), ''), initcap(translate(p_row.section_key, '_-', '  ')));
$$;

-- What a section shows: its content field by field, and whether it is published.
CREATE OR REPLACE FUNCTION public.website_log_section_state(p_row public.page_content)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT public.website_log_flatten(coalesce(p_row.content, '{}'::jsonb))
      || jsonb_build_object('published', coalesce(p_row.is_published, true));
$$;

CREATE OR REPLACE FUNCTION public.fn_activity_log_page_content()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_name  text;
  v_page  text;
  v_after jsonb;
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.write_website_log('website_section_removed', 'page_content', OLD.id, NULL,
                                     public.website_log_section_name(OLD), public.website_log_section_state(OLD), NULL);
    RETURN OLD;
  END IF;

  v_name := public.website_log_section_name(NEW);
  v_page := coalesce(nullif(btrim(NEW.page_name), ''), initcap(translate(NEW.page_slug, '_-', '  ')));

  IF TG_OP = 'INSERT' THEN
    -- The first save of a section the editor showed with its built-in text (a virtual section).
    -- A row the section-order save creates holds no content: only its place is logged.
    v_after := public.website_log_section_state(NEW);
    IF coalesce(NEW.is_published, true) THEN
      v_after := v_after - 'published';
    END IF;
    IF v_after <> '{}'::jsonb THEN
      PERFORM public.write_website_log('website_section_updated', 'page_content', NEW.id,
                                       NEW.page_slug || '.' || NEW.section_key, v_name, '{}'::jsonb, v_after, true);
    ELSIF NEW."order" IS NOT NULL THEN
      PERFORM public.write_website_log('website_order_changed', 'page_content', NULL, NEW.page_slug || '.__order',
                                       v_page || ' sections', '{}'::jsonb,
                                       jsonb_build_object(v_name, NEW."order" + 1));
    END IF;
    RETURN NEW;
  END IF;

  PERFORM public.write_website_log('website_section_updated', 'page_content', NEW.id,
                                   NEW.page_slug || '.' || NEW.section_key, v_name,
                                   public.website_log_section_state(OLD), public.website_log_section_state(NEW));
  IF NEW."order" IS DISTINCT FROM OLD."order" THEN
    PERFORM public.write_website_log('website_order_changed', 'page_content', NULL, NEW.page_slug || '.__order',
                                     v_page || ' sections',
                                     jsonb_build_object(v_name, OLD."order" + 1),
                                     jsonb_build_object(v_name, NEW."order" + 1));
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_log_page_content ON public.page_content;
CREATE TRIGGER trg_activity_log_page_content
  AFTER INSERT OR UPDATE OR DELETE ON public.page_content
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_page_content();

-- What an FAQ, a testimonial or a gallery photo shows, by its table. Order is apart (below).
CREATE OR REPLACE FUNCTION public.website_log_item_state(p_table text, p_row jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_table
    WHEN 'faqs' THEN jsonb_build_object(
      'question', p_row -> 'question', 'answer', p_row -> 'answer', 'category', p_row -> 'category',
      'shown', p_row -> 'is_active', 'published', p_row -> 'is_published', 'featured', p_row -> 'is_featured')
    WHEN 'testimonials' THEN jsonb_build_object(
      'name', coalesce(p_row -> 'author_name', p_row -> 'student_name'), 'text', p_row -> 'content',
      'rating', p_row -> 'rating', 'photo', coalesce(p_row -> 'author_photo_url', p_row -> 'student_image'),
      'screenshot', p_row -> 'screenshot_url', 'class', p_row -> 'class_type', 'source', p_row -> 'source',
      'review_link', p_row -> 'source_review_url',
      'shown', p_row -> 'is_active', 'published', p_row -> 'is_published', 'featured', p_row -> 'is_featured')
    ELSE jsonb_build_object(
      'title', p_row -> 'title', 'description', p_row -> 'description', 'category', p_row -> 'category',
      'photo', p_row -> 'image_url', 'tags', p_row -> 'tags',
      'shown', p_row -> 'is_active', 'published', p_row -> 'is_published', 'featured', p_row -> 'is_featured')
  END;
$$;

CREATE OR REPLACE FUNCTION public.website_log_item_name(p_table text, p_row jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_table
    WHEN 'faqs' THEN coalesce(nullif(btrim(p_row ->> 'question'), ''), 'Untitled question')
    WHEN 'testimonials' THEN 'Testimonial by '
      || coalesce(nullif(btrim(p_row ->> 'author_name'), ''), nullif(btrim(p_row ->> 'student_name'), ''), 'someone')
    ELSE coalesce(nullif(btrim(p_row ->> 'title'), ''), 'Untitled photo')
  END;
$$;

CREATE OR REPLACE FUNCTION public.fn_activity_log_website_item()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_prefix text := CASE TG_TABLE_NAME WHEN 'faqs' THEN 'faq' WHEN 'testimonials' THEN 'testimonial' ELSE 'gallery_photo' END;
  v_old    jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
  v_new    jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
  v_name   text;
  v_from   integer;
  v_to     integer;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Publish to Gallery copies a session photo into the gallery's sessions/ folder: logged there.
    IF TG_TABLE_NAME = 'gallery' AND v_new ->> 'image_url' LIKE '%/gallery-photos/sessions/%' THEN
      RETURN NEW;
    END IF;
    PERFORM public.write_website_log(v_prefix || '_added', TG_TABLE_NAME, (v_new ->> 'id')::uuid, NULL,
                                     public.website_log_item_name(TG_TABLE_NAME, v_new), NULL,
                                     jsonb_strip_nulls(public.website_log_item_state(TG_TABLE_NAME, v_new)));
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.write_website_log(v_prefix || '_removed', TG_TABLE_NAME, (v_old ->> 'id')::uuid, NULL,
                                     public.website_log_item_name(TG_TABLE_NAME, v_old),
                                     jsonb_strip_nulls(public.website_log_item_state(TG_TABLE_NAME, v_old)), NULL);
    RETURN OLD;
  END IF;

  v_name := public.website_log_item_name(TG_TABLE_NAME, v_new);
  PERFORM public.write_website_log(v_prefix || '_updated', TG_TABLE_NAME, (v_new ->> 'id')::uuid,
                                   TG_TABLE_NAME || '.' || (v_new ->> 'id'), v_name,
                                   public.website_log_item_state(TG_TABLE_NAME, v_old),
                                   public.website_log_item_state(TG_TABLE_NAME, v_new));

  -- The FAQ and testimonial order (display_order, else the older order column). Not the gallery's.
  IF TG_TABLE_NAME <> 'gallery' THEN
    v_from := coalesce((v_old ->> 'display_order')::integer, (v_old ->> 'order')::integer);
    v_to := coalesce((v_new ->> 'display_order')::integer, (v_new ->> 'order')::integer);
    IF v_to IS DISTINCT FROM v_from THEN
      PERFORM public.write_website_log('website_order_changed', TG_TABLE_NAME, NULL, TG_TABLE_NAME || '.__order',
                                       CASE TG_TABLE_NAME WHEN 'faqs' THEN 'FAQ order' ELSE 'Testimonial order' END,
                                       jsonb_build_object(left(v_name, 60), v_from),
                                       jsonb_build_object(left(v_name, 60), v_to));
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_log_faqs ON public.faqs;
CREATE TRIGGER trg_activity_log_faqs
  AFTER INSERT OR UPDATE OR DELETE ON public.faqs
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_website_item();

DROP TRIGGER IF EXISTS trg_activity_log_testimonials ON public.testimonials;
CREATE TRIGGER trg_activity_log_testimonials
  AFTER INSERT OR UPDATE OR DELETE ON public.testimonials
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_website_item();

DROP TRIGGER IF EXISTS trg_activity_log_gallery ON public.gallery;
CREATE TRIGGER trg_activity_log_gallery
  AFTER INSERT OR UPDATE OR DELETE ON public.gallery
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_website_item();

-- 2. Settings

-- A setting in words, for the message (FIELD_LABELS in logUtils.ts holds the same names).
CREATE OR REPLACE FUNCTION public.settings_log_label(p_key text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_key
    WHEN 'allow_registrations' THEN 'Registration Open'
    WHEN 'class_capacity_limits' THEN 'Capacity Limits'
    WHEN 'show_ask' THEN 'Show Ask'
    WHEN 'show_help_tools' THEN 'Show Help Tools'
    WHEN 'maintenance_mode' THEN 'Maintenance Mode'
    WHEN 'admin_whatsapp_number' THEN 'Admin WhatsApp Number'
    WHEN 'whatsapp_number' THEN 'WhatsApp Number'
    WHEN 'system_go_live_date' THEN 'Go-live Date'
    WHEN 'signup_welcome' THEN 'Sign-up Welcome'
    WHEN 'allow_same_day_booking' THEN 'Same-day Booking'
    WHEN 'schedule_time_slots' THEN 'Schedule Time Slots'
    WHEN 'instagram_url' THEN 'Instagram'
    WHEN 'facebook_url' THEN 'Facebook'
    WHEN 'youtube_url' THEN 'YouTube'
    WHEN 'transfer_expiry_days' THEN 'Days to Pay by Transfer'
    WHEN 'desk_expiry_days' THEN 'Days to Collect a Desk Order'
    WHEN 'max_unpaid_orders' THEN 'Unpaid Orders Allowed'
    WHEN 'low_stock_threshold' THEN 'Low Stock At'
    WHEN 'enabled' THEN 'Switched On'
    ELSE initcap(replace(p_key, '_', ' '))
  END;
$$;

-- A site_settings value as the log shows it: "true" / "false" a switch, JSON as JSON, else the text.
CREATE OR REPLACE FUNCTION public.settings_log_value(p_value text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_value IS NULL THEN
    RETURN 'null'::jsonb;
  END IF;
  IF btrim(p_value) IN ('true', 'false') THEN
    RETURN to_jsonb(btrim(p_value)::boolean);
  END IF;
  IF left(btrim(p_value), 1) IN ('{', '[', '"') THEN
    BEGIN
      RETURN p_value::jsonb;
    EXCEPTION WHEN others THEN
      RETURN to_jsonb(p_value);
    END;
  END IF;
  RETURN to_jsonb(p_value);
END;
$$;

-- Shared by the settings writers: one entry per save. A second statement of the same save (the INSERT
-- half of an upsert) joins the entry of its transaction.
CREATE OR REPLACE FUNCTION public.write_settings_log(p_entity_type text, p_subject text, p_before jsonb, p_after jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_changes jsonb := public.activity_log_changes(p_before, p_after);
  v_entry   public.activity_logs%ROWTYPE;
  v_found   boolean;
  v_keys    text[];
  v_message text;
BEGIN
  IF v_changes -> 'after' = '{}'::jsonb THEN
    RETURN;
  END IF;

  SELECT * INTO v_entry
  FROM public.activity_logs l
  WHERE l.category = 'staff' AND l.action = 'settings_changed' AND l.entity_type = p_entity_type
    AND l.details ->> 'txid' = txid_current()::text
  ORDER BY l.created_at DESC
  LIMIT 1
  FOR UPDATE;
  v_found := FOUND;
  IF v_found THEN
    v_changes := public.activity_log_changes(
      (v_changes -> 'before') || coalesce(v_entry.details -> 'before', '{}'::jsonb),
      coalesce(v_entry.details -> 'after', '{}'::jsonb) || (v_changes -> 'after'));
  END IF;

  SELECT array_agg(k ORDER BY k) INTO v_keys FROM jsonb_object_keys(v_changes -> 'after') k;
  v_message := CASE
    WHEN cardinality(v_keys) = 1 AND jsonb_typeof(v_changes -> 'after' -> v_keys[1]) = 'boolean'
      THEN format('%s switched %s', public.settings_log_label(v_keys[1]),
                  CASE WHEN (v_changes -> 'after' ->> v_keys[1])::boolean THEN 'on' ELSE 'off' END)
    ELSE format('%s changed: %s', p_subject,
                (SELECT string_agg(public.settings_log_label(k), ', ' ORDER BY k) FROM unnest(v_keys) k))
  END;

  IF v_found THEN
    UPDATE public.activity_logs
    SET details = v_entry.details || v_changes || jsonb_build_object('message', v_message)
    WHERE id = v_entry.id;
    RETURN;
  END IF;

  INSERT INTO public.activity_logs (action, entity_type, category, details)
  VALUES ('settings_changed', p_entity_type, 'staff',
          v_changes || jsonb_build_object('message', v_message, 'subject', p_subject, 'txid', txid_current()::text));
END;
$$;

REVOKE ALL ON FUNCTION public.write_settings_log(text, text, jsonb, jsonb) FROM PUBLIC, anon, authenticated;

-- Statement triggers: Site Settings saves every key in one upsert, so one save = one entry.
CREATE OR REPLACE FUNCTION public.fn_activity_log_site_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_before jsonb;
  v_after  jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT '{}'::jsonb, jsonb_object_agg(n.setting_key, public.settings_log_value(n.setting_value))
      INTO v_before, v_after
      FROM new_rows n;
  ELSIF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(o.setting_key, public.settings_log_value(o.setting_value)),
           jsonb_object_agg(n.setting_key, public.settings_log_value(n.setting_value))
      INTO v_before, v_after
      FROM old_rows o JOIN new_rows n ON n.setting_key = o.setting_key;
  ELSE
    SELECT jsonb_object_agg(o.setting_key, public.settings_log_value(o.setting_value)), '{}'::jsonb
      INTO v_before, v_after
      FROM old_rows o;
  END IF;
  IF v_before IS NOT NULL OR v_after IS NOT NULL THEN
    PERFORM public.write_settings_log('site_settings', 'Site settings', coalesce(v_before, '{}'::jsonb), coalesce(v_after, '{}'::jsonb));
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_log_site_settings_insert ON public.site_settings;
CREATE TRIGGER trg_activity_log_site_settings_insert
  AFTER INSERT ON public.site_settings
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_activity_log_site_settings();

DROP TRIGGER IF EXISTS trg_activity_log_site_settings_update ON public.site_settings;
CREATE TRIGGER trg_activity_log_site_settings_update
  AFTER UPDATE ON public.site_settings
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_activity_log_site_settings();

DROP TRIGGER IF EXISTS trg_activity_log_site_settings_delete ON public.site_settings;
CREATE TRIGGER trg_activity_log_site_settings_delete
  AFTER DELETE ON public.site_settings
  REFERENCING OLD TABLE AS old_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_activity_log_site_settings();

CREATE OR REPLACE FUNCTION public.fn_activity_log_shop_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  PERFORM public.write_settings_log('shop_settings', 'Shop settings',
                                    to_jsonb(OLD) - ARRAY['id', 'updated_at', 'updated_by'],
                                    to_jsonb(NEW) - ARRAY['id', 'updated_at', 'updated_by']);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_log_shop_settings ON public.shop_settings;
CREATE TRIGGER trg_activity_log_shop_settings
  AFTER UPDATE ON public.shop_settings
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_shop_settings();

-- 3. Auto Notifications

-- A template's text or switch. The page shows {{class}} as [Class], as the Auto Notifications card does.
CREATE OR REPLACE FUNCTION public.fn_activity_log_automation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_changes jsonb := public.activity_log_changes(
    jsonb_build_object('title', OLD.title, 'message', OLD.message, 'enabled', OLD.enabled),
    jsonb_build_object('title', NEW.title, 'message', NEW.message, 'enabled', NEW.enabled));
  v_action  text;
  v_name    text := left(coalesce(nullif(btrim(OLD.title), ''), NEW.key), 80);
BEGIN
  IF v_changes -> 'after' = '{}'::jsonb THEN
    RETURN NEW;
  END IF;
  v_action := CASE
    WHEN (SELECT array_agg(k) FROM jsonb_object_keys(v_changes -> 'after') k) = ARRAY['enabled']
      THEN CASE WHEN NEW.enabled THEN 'auto_notification_switched_on' ELSE 'auto_notification_switched_off' END
    ELSE 'auto_notification_changed'
  END;
  INSERT INTO public.activity_logs (action, entity_type, category, details)
  VALUES (v_action, 'automation_settings', 'staff',
          v_changes || jsonb_build_object(
            'message', CASE v_action
              WHEN 'auto_notification_switched_on' THEN format('Auto notification "%s" switched on', v_name)
              WHEN 'auto_notification_switched_off' THEN format('Auto notification "%s" switched off', v_name)
              ELSE format('Auto notification "%s" changed: %s', v_name,
                          (SELECT string_agg(public.settings_log_label(k), ', ' ORDER BY k)
                           FROM jsonb_object_keys(v_changes -> 'after') k))
            END,
            'subject', v_name,
            'automation_key', NEW.key));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_log_automation ON public.automation_settings;
CREATE TRIGGER trg_activity_log_automation
  AFTER UPDATE ON public.automation_settings
  FOR EACH ROW EXECUTE FUNCTION public.fn_activity_log_automation();

-- 4. Manual send

-- One entry per send. Rows with sent_by are the two manual paths (trg_guard_notification_sent_by_insert
-- accepts only sent_by = the signed-in staff member). Compose sends in batches of 100, each its own
-- request: a batch of the same sender, title and text within 2 minutes of the last joins the entry.
CREATE OR REPLACE FUNCTION public.fn_activity_log_notification_send()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r       record;
  v_entry public.activity_logs%ROWTYPE;
  v_total integer;
BEGIN
  FOR r IN
    SELECT n.sent_by, n.title, n.message, count(*)::integer AS sent, min(n.user_id::text)::uuid AS one_user
    FROM new_rows n
    WHERE n.sent_by IS NOT NULL
    GROUP BY n.sent_by, n.title, n.message
  LOOP
    SELECT * INTO v_entry
    FROM public.activity_logs l
    WHERE l.category = 'staff'
      AND l.action = 'notification_sent'
      AND l.actor_id IS NOT DISTINCT FROM public.activity_log_account_or_null(r.sent_by::text)
      AND l.details -> 'after' ->> 'title' = r.title
      AND l.details -> 'after' ->> 'text' = r.message
      AND (l.details ->> 'last_batch_at')::timestamptz > now() - interval '2 minutes'
    ORDER BY l.created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF FOUND THEN
      v_total := coalesce((v_entry.details -> 'after' ->> 'recipients')::integer, 0) + r.sent;
      UPDATE public.activity_logs
      SET user_id = NULL,
          details = v_entry.details
                    || jsonb_build_object(
                         'message', format('Sent "%s" to %s members', left(r.title, 80), v_total),
                         'subject', format('%s members', v_total),
                         'after', (v_entry.details -> 'after') || jsonb_build_object('recipients', v_total),
                         'last_batch_at', now())
      WHERE id = v_entry.id;
    ELSE
      INSERT INTO public.activity_logs (user_id, actor_id, action, entity_type, category, details)
      VALUES (CASE WHEN r.sent = 1 THEN public.activity_log_account_or_null(r.one_user::text) END,
              r.sent_by, 'notification_sent', 'notifications', 'staff',
              jsonb_build_object(
                'message', format('Sent "%s" to %s', left(r.title, 80),
                                  CASE WHEN r.sent = 1 THEN '1 member' ELSE r.sent || ' members' END),
                'subject', CASE WHEN r.sent > 1 THEN r.sent || ' members' END,
                'before', jsonb_build_object('title', NULL, 'text', NULL, 'recipients', NULL),
                'after', jsonb_build_object('title', r.title, 'text', r.message, 'recipients', r.sent),
                'last_batch_at', now()));
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_activity_log_notification_send ON public.notifications;
CREATE TRIGGER trg_activity_log_notification_send
  AFTER INSERT ON public.notifications
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_activity_log_notification_send();

REVOKE ALL ON FUNCTION public.fn_activity_log_page_content() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_activity_log_website_item() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_activity_log_site_settings() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_activity_log_shop_settings() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_activity_log_automation() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_activity_log_notification_send() FROM PUBLIC, anon, authenticated;
