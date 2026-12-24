-- News & Events: one content list (news_items: news | event | competition | announcement), competitions
-- with their divisions and entries, and the people an item features (news_item_tags).
-- Staff write through the RPCs below (can_write_admin_table); members only through member_* RPCs.
-- Rules kept whoever writes: a scheduled item goes live at publish_at; a person whose photo consent is
-- off cannot be tagged, and an item tagging one cannot be published; a member's claim or result waits
-- for staff and counts only once confirmed.
-- Reads decide privacy inside the RPC: public reads return Public items and athlete counts only; portal
-- reads add Members-only items and names (class-list privacy; a child by first name, with consent).

-- 1. Tables

CREATE TABLE IF NOT EXISTS public.competitions (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name                  text NOT NULL,
  organiser             text,
  level                 text,
  starts_on             date NOT NULL,
  ends_on               date,
  venue                 text,
  city                  text,
  registration_url      text,
  registration_deadline date,
  fee_text              text,
  rules_url             text,
  poster_url            text,
  description           text,
  origin                text NOT NULL DEFAULT 'admin',
  approval              text NOT NULL DEFAULT 'approved',
  merged_into           uuid REFERENCES public.competitions(id) ON DELETE RESTRICT,
  created_by            uuid REFERENCES public.users(id) ON DELETE SET NULL,
  approved_by           uuid REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at           timestamptz,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competitions_name_length CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  CONSTRAINT competitions_organiser_length CHECK (organiser IS NULL OR char_length(organiser) <= 120),
  CONSTRAINT competitions_level_check CHECK (level IS NULL OR level IN ('local', 'national', 'international')),
  CONSTRAINT competitions_dates CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT competitions_venue_length CHECK (venue IS NULL OR char_length(venue) <= 200),
  CONSTRAINT competitions_city_length CHECK (city IS NULL OR char_length(city) <= 120),
  CONSTRAINT competitions_registration_url CHECK (registration_url IS NULL OR registration_url ~* '^https?://\S+$'),
  CONSTRAINT competitions_rules_url CHECK (rules_url IS NULL OR rules_url ~* '^https?://\S+$'),
  CONSTRAINT competitions_fee_length CHECK (fee_text IS NULL OR char_length(fee_text) <= 200),
  CONSTRAINT competitions_poster_length CHECK (poster_url IS NULL OR char_length(poster_url) <= 1000),
  CONSTRAINT competitions_description_length CHECK (description IS NULL OR char_length(description) <= 100000),
  CONSTRAINT competitions_origin_check CHECK (origin IN ('admin', 'member')),
  CONSTRAINT competitions_approval_check CHECK (approval IN ('pending', 'approved', 'merged')),
  CONSTRAINT competitions_merge CHECK ((approval = 'merged') = (merged_into IS NOT NULL) AND merged_into IS DISTINCT FROM id)
);

COMMENT ON TABLE public.competitions IS
  'The one structure for competition data. Added by an admin (origin admin, approved) or by a member (origin member, pending until an admin approves it or merges it into an existing one). A competition item in news_items points at it; a member-added one has no item.';

CREATE TABLE IF NOT EXISTS public.competition_divisions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  format         text NOT NULL,
  belt           text NOT NULL DEFAULT 'any',
  age_group      text NOT NULL,
  weight_class   text NOT NULL,
  origin         text NOT NULL DEFAULT 'admin',
  approval       text NOT NULL DEFAULT 'approved',
  merged_into    uuid REFERENCES public.competition_divisions(id) ON DELETE RESTRICT,
  created_by     uuid REFERENCES public.users(id) ON DELETE SET NULL,
  approved_by    uuid REFERENCES public.users(id) ON DELETE SET NULL,
  approved_at    timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competition_divisions_id_competition UNIQUE (id, competition_id),
  CONSTRAINT competition_divisions_format_check CHECK (format IN ('gi', 'nogi')),
  CONSTRAINT competition_divisions_belt_check CHECK (belt IN ('any', 'white', 'grey', 'yellow', 'orange', 'green', 'blue', 'purple', 'brown', 'black')),
  CONSTRAINT competition_divisions_age_length CHECK (char_length(btrim(age_group)) BETWEEN 1 AND 40),
  CONSTRAINT competition_divisions_weight_length CHECK (char_length(btrim(weight_class)) BETWEEN 1 AND 40),
  CONSTRAINT competition_divisions_origin_check CHECK (origin IN ('admin', 'member')),
  CONSTRAINT competition_divisions_approval_check CHECK (approval IN ('pending', 'approved', 'merged')),
  CONSTRAINT competition_divisions_merge CHECK ((approval = 'merged') = (merged_into IS NOT NULL) AND merged_into IS DISTINCT FROM id)
);

COMMENT ON TABLE public.competition_divisions IS
  'A competition''s own division list: Gi/No-Gi · belt (a belt_color_key or any) · age group · weight class (Absolute is a weight class). A member may add one (pending until approved or merged into an existing division).';

-- One live division per key in a competition; a merged one keeps its row for history.
CREATE UNIQUE INDEX IF NOT EXISTS competition_divisions_key
  ON public.competition_divisions (competition_id, format, belt, lower(btrim(age_group)), lower(btrim(weight_class)))
  WHERE approval <> 'merged';

CREATE TABLE IF NOT EXISTS public.news_items (
  id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind                   text NOT NULL,
  title                  text NOT NULL,
  slug                   text,
  summary                text,
  body                   text,
  cover_image_url        text,
  audience               text NOT NULL DEFAULT 'public',
  status                 text NOT NULL DEFAULT 'draft',
  publish_at             timestamptz,
  starts_at              timestamptz,
  ends_at                timestamptz,
  venue                  text,
  external_url           text,
  in_bar                 boolean NOT NULL DEFAULT false,
  bar_starts_at          timestamptz,
  bar_ends_at            timestamptz,
  bar_label              text,
  bar_order              integer NOT NULL DEFAULT 0,
  send_notification      boolean NOT NULL DEFAULT false,
  is_important           boolean NOT NULL DEFAULT false,
  special_class_id       uuid UNIQUE REFERENCES public.special_classes(id) ON DELETE CASCADE,
  competition_id         uuid REFERENCES public.competitions(id) ON DELETE RESTRICT,
  legacy_announcement_id uuid UNIQUE,
  created_by             uuid REFERENCES public.users(id) ON DELETE SET NULL,
  updated_by             uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT news_items_kind_check CHECK (kind IN ('news', 'event', 'competition', 'announcement')),
  CONSTRAINT news_items_title_length CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  CONSTRAINT news_items_slug_format CHECK (slug IS NULL OR (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 120)),
  CONSTRAINT news_items_slug_needed CHECK (kind = 'announcement' OR slug IS NOT NULL),
  CONSTRAINT news_items_summary_length CHECK (summary IS NULL OR char_length(summary) <= 500),
  CONSTRAINT news_items_body_length CHECK (body IS NULL OR char_length(body) <= 100000),
  -- The body is the editor's sanitised HTML; a script or an event attribute never gets in.
  CONSTRAINT news_items_body_safe CHECK (body IS NULL OR body !~* '(<\s*/?\s*(script|iframe|object|embed|style)\M|javascript:|<[^>]*\son[a-z]+\s*=)'),
  CONSTRAINT news_items_cover_length CHECK (cover_image_url IS NULL OR char_length(cover_image_url) <= 1000),
  CONSTRAINT news_items_audience_check CHECK (audience IN ('public', 'members')),
  CONSTRAINT news_items_status_check CHECK (status IN ('draft', 'scheduled', 'published', 'hidden')),
  CONSTRAINT news_items_scheduled_has_date CHECK (status <> 'scheduled' OR publish_at IS NOT NULL),
  CONSTRAINT news_items_event_dates CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at >= starts_at),
  CONSTRAINT news_items_venue_length CHECK (venue IS NULL OR char_length(venue) <= 200),
  CONSTRAINT news_items_external_url CHECK (external_url IS NULL OR external_url ~* '^https?://\S+$'),
  CONSTRAINT news_items_bar_dates CHECK (bar_ends_at IS NULL OR bar_starts_at IS NULL OR bar_ends_at > bar_starts_at),
  CONSTRAINT news_items_bar_label_length CHECK (bar_label IS NULL OR char_length(bar_label) <= 40),
  CONSTRAINT news_items_announcement_in_bar CHECK (kind <> 'announcement' OR in_bar),
  -- plain news never notifies.
  CONSTRAINT news_items_news_never_notifies CHECK (kind <> 'news' OR NOT (send_notification OR is_important)),
  CONSTRAINT news_items_competition_kind CHECK (competition_id IS NULL OR kind IN ('competition', 'news')),
  CONSTRAINT news_items_competition_needs_record CHECK (kind <> 'competition' OR competition_id IS NOT NULL)
);

COMMENT ON TABLE public.news_items IS
  'News & Events: the one content list. Kinds news | event | competition | announcement (announcement = bar, portal ribbon and notifications only, no slug). Visible when status = published, or scheduled with publish_at <= now (news_is_live). Read through get_public_* / get_portal_* only.';
COMMENT ON COLUMN public.news_items.special_class_id IS
  'Set on the announcement item a special class writes itself (sync_special_class_announcement); never by hand.';
COMMENT ON COLUMN public.news_items.legacy_announcement_id IS
  'The announcements row this item was copied from by 20261030160000.';

CREATE UNIQUE INDEX IF NOT EXISTS news_items_slug_key ON public.news_items (slug) WHERE slug IS NOT NULL;
CREATE INDEX IF NOT EXISTS news_items_live ON public.news_items (status, publish_at DESC);
CREATE INDEX IF NOT EXISTS news_items_competition ON public.news_items (competition_id) WHERE competition_id IS NOT NULL;

-- `id` is there for Backup & Restore, which pages every table by id.
CREATE TABLE IF NOT EXISTS public.news_item_tags (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id    uuid NOT NULL REFERENCES public.news_items(id) ON DELETE CASCADE,
  member_id  uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  show_name  boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT news_item_tags_item_member UNIQUE (item_id, member_id)
);

COMMENT ON TABLE public.news_item_tags IS
  'The people an item features. A person whose photo consent is off cannot be tagged, and an item tagging one cannot be published. show_name = false keeps them unnamed.';
CREATE INDEX IF NOT EXISTS news_item_tags_member ON public.news_item_tags (member_id);

CREATE TABLE IF NOT EXISTS public.competition_entries (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id      uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  division_id         uuid NOT NULL,
  member_id           uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  user_id             uuid REFERENCES public.users(id) ON DELETE SET NULL,
  status              text NOT NULL DEFAULT 'waiting',
  decline_reason      text,
  result              text,
  result_status       text,
  proof_path          text,
  proof_url           text,
  added_by            uuid REFERENCES public.users(id) ON DELETE SET NULL,
  confirmed_by        uuid REFERENCES public.users(id) ON DELETE SET NULL,
  confirmed_at        timestamptz,
  result_added_by     uuid REFERENCES public.users(id) ON DELETE SET NULL,
  result_confirmed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  result_confirmed_at timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT competition_entries_division FOREIGN KEY (division_id, competition_id)
    REFERENCES public.competition_divisions (id, competition_id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT competition_entries_one_per_division UNIQUE (division_id, member_id),
  CONSTRAINT competition_entries_status_check CHECK (status IN ('waiting', 'confirmed', 'declined')),
  CONSTRAINT competition_entries_decline_reason_length CHECK (decline_reason IS NULL OR char_length(decline_reason) <= 300),
  CONSTRAINT competition_entries_result_check CHECK (result IS NULL OR result IN ('gold', 'silver', 'bronze', 'participated')),
  CONSTRAINT competition_entries_result_status_check CHECK (result_status IS NULL OR result_status IN ('waiting', 'confirmed')),
  CONSTRAINT competition_entries_result_pair CHECK ((result IS NULL) = (result_status IS NULL)),
  CONSTRAINT competition_entries_proof_path CHECK (proof_path IS NULL OR proof_path LIKE 'competition-proofs/%'),
  CONSTRAINT competition_entries_proof_url CHECK (proof_url IS NULL OR proof_url ~* '^https?://\S+$')
);

COMMENT ON TABLE public.competition_entries IS
  'An athlete (member, child or coach — member_id always, user_id = the athlete''s own account when they have one) in one division of a competition. One per athlete per division. waiting → confirmed / declined by staff. A result counts only with result_status = confirmed.';
CREATE INDEX IF NOT EXISTS competition_entries_competition ON public.competition_entries (competition_id, status);
CREATE INDEX IF NOT EXISTS competition_entries_member ON public.competition_entries (member_id);

-- 2. Helpers

-- Live = published, or scheduled and its moment has come.
CREATE OR REPLACE FUNCTION public.news_is_live(p_status text, p_publish_at timestamptz)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT p_status = 'published' OR (p_status = 'scheduled' AND p_publish_at <= now());
$$;

-- A child for naming and consent: a child member, someone under 18, or a member with no login.
CREATE OR REPLACE FUNCTION public.news_member_is_child(p_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT coalesce((
    SELECT m.member_type = 'child'
        OR (m.date_of_birth IS NOT NULL AND date_part('year', age(public.jakarta_today(), m.date_of_birth)) < 18)
        OR (m.account_id IS NULL AND m.legacy_user_id IS NULL)
      FROM public.members m WHERE m.id = p_member_id), true);
$$;

-- Photo consent: an adult unless they switched Photos and video off (member_media_opt_out);
-- a child only with the guardian's active `photo` consent.
CREATE OR REPLACE FUNCTION public.member_photo_consent_ok(p_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN public.news_member_is_child(p_member_id) THEN EXISTS (
      SELECT 1 FROM public.consent_records c
       WHERE c.member_id = p_member_id AND c.consent_type = 'photo' AND c.withdrawn_at IS NULL)
    ELSE NOT public.member_media_opt_out(p_member_id)
  END;
$$;

-- Why a person cannot be tagged, or NULL when they can.
CREATE OR REPLACE FUNCTION public.news_tag_refusal(p_member_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN m.id IS NULL THEN 'That person was not found.'
    WHEN public.member_photo_consent_ok(m.id) THEN NULL
    WHEN public.news_member_is_child(m.id) THEN
      btrim(m.full_name) || ' cannot be featured: their guardian has not given photo consent.'
    ELSE btrim(m.full_name) || ' cannot be featured: they switched off Photos and video.'
  END
  FROM (SELECT p_member_id AS id) k
  LEFT JOIN public.members m ON m.id = k.id;
$$;

-- The Public name format: first name + initial of the last name; a child is never named.
CREATE OR REPLACE FUNCTION public.news_public_name(p_member_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN public.news_member_is_child(m.id) THEN NULL
    WHEN array_length(p.parts, 1) > 1
      THEN p.parts[1] || ' ' || upper(left(p.parts[array_length(p.parts, 1)], 1)) || '.'
    ELSE p.parts[1]
  END
  FROM public.members m
  CROSS JOIN LATERAL (SELECT regexp_split_to_array(btrim(m.full_name), '\s+') AS parts) p
  WHERE m.id = p_member_id;
$$;

COMMENT ON FUNCTION public.news_public_name(uuid) IS
  'The one Public name format for News & Events: "Budi S." for an adult, NULL for a child (never named on a public page). The automatic drafts use it too.';

-- What a member sees of another member's name in the portal: their own and those they manage, staff see
-- all; otherwise the class-list switch ("Show me in class lists", privacy item `lists`), as class lists do.
CREATE OR REPLACE FUNCTION public.news_name_visible(p_member_id uuid, p_viewer uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_viewer IS NOT NULL AND (
       public.is_admin_account(p_viewer)
    OR EXISTS (SELECT 1 FROM public.members m
                WHERE m.id = p_member_id
                  AND (m.account_id = p_viewer
                       OR coalesce(public.privacy_setting(coalesce(m.account_id, m.legacy_user_id), 'lists'), 'true')::boolean))
    OR EXISTS (SELECT 1 FROM public.guardian_relationships g
                WHERE g.member_id = p_member_id AND g.guardian_account_id = p_viewer AND g.verification_status = 'verified'));
$$;

-- A member may join competitions: a member account or an active coach (never staff).
CREATE OR REPLACE FUNCTION public.can_join_competitions(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT p_user_id IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = p_user_id)
     AND (public.is_member_account(p_user_id) OR public.is_active_coach(p_user_id));
$$;

CREATE OR REPLACE FUNCTION public.competition_division_label(p_format text, p_belt text, p_age_group text, p_weight_class text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT concat_ws(' · ',
    CASE p_format WHEN 'gi' THEN 'Gi' ELSE 'No-Gi' END,
    CASE WHEN p_belt IS NULL OR p_belt = 'any' THEN 'All belts' ELSE initcap(p_belt) END,
    nullif(btrim(p_age_group), ''),
    nullif(btrim(p_weight_class), ''));
$$;

CREATE OR REPLACE FUNCTION public.competition_result_label(p_result text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_result WHEN 'gold' THEN 'Gold' WHEN 'silver' THEN 'Silver' WHEN 'bronze' THEN 'Bronze'
                       WHEN 'participated' THEN 'Participated' END;
$$;

CREATE OR REPLACE FUNCTION public.news_kind_label(p_kind text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT CASE p_kind WHEN 'news' THEN 'News' WHEN 'event' THEN 'Event' WHEN 'competition' THEN 'Competition'
                     WHEN 'announcement' THEN 'Announcement' END;
$$;

CREATE OR REPLACE FUNCTION public.news_slug_base(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(nullif(btrim(left(btrim(regexp_replace(lower(coalesce(p_text, '')), '[^a-z0-9]+', '-', 'g'), '-'), 80), '-'), ''), 'item');
$$;

-- Confirmed athletes of a competition (each person once), the number the public pages show.
CREATE OR REPLACE FUNCTION public.competition_athlete_count(p_competition_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT count(DISTINCT e.member_id)::integer
    FROM public.competition_entries e
    JOIN public.competition_divisions d ON d.id = e.division_id
   WHERE e.competition_id = p_competition_id AND e.status = 'confirmed' AND d.approval <> 'merged';
$$;

-- A proof file reference: `competition-proofs/<path>`, the file already uploaded; a member only from their
-- own folder.
CREATE OR REPLACE FUNCTION public.competition_proof_ref(p_path text, p_staff boolean)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v text := regexp_replace(btrim(coalesce(p_path, '')), '^competition-proofs/', '');
BEGIN
  IF v = '' THEN
    RETURN NULL;
  END IF;
  IF (NOT p_staff AND split_part(v, '/', 1) IS DISTINCT FROM auth.uid()::text)
     OR NOT EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id = 'competition-proofs' AND o.name = v) THEN
    RAISE EXCEPTION 'Attach the proof photo again.';
  END IF;
  RETURN 'competition-proofs/' || v;
END;
$$;

CREATE OR REPLACE FUNCTION public.news_clean_url(p_url text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v text := nullif(btrim(coalesce(p_url, '')), '');
BEGIN
  IF v IS NOT NULL AND v !~* '^https?://\S+$' THEN
    RAISE EXCEPTION 'A link must start with http:// or https://.';
  END IF;
  RETURN v;
END;
$$;

-- One Activity Log entry (category website).
CREATE OR REPLACE FUNCTION public.news_log(p_action text, p_entity_type text, p_entity_id uuid, p_user_id uuid, p_details jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.activity_logs (user_id, action, entity_type, entity_id, details, category)
  VALUES (public.activity_log_account_or_null(p_user_id::text), p_action, p_entity_type, p_entity_id, p_details, 'website');
END;
$$;

-- Set inside a call that changes many division / entry rows (a merge), so it logs once.
CREATE OR REPLACE FUNCTION public.news_bulk_on()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public, pg_temp
AS $$
  SELECT coalesce(current_setting('credence.news_bulk', true), '') = 'on';
$$;

-- 3. Item rules (triggers)

-- The first tagged person whose consent is now off, or NULL.
CREATE OR REPLACE FUNCTION public.news_item_consent_blocker(p_item_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT btrim(m.full_name)
    FROM public.news_item_tags t
    JOIN public.members m ON m.id = t.member_id
   WHERE t.item_id = p_item_id AND NOT public.member_photo_consent_ok(t.member_id)
   ORDER BY m.full_name
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.fn_news_item_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_base    text;
  v_slug    text;
  v_n       integer := 2;
  v_blocker text;
BEGIN
  NEW.title := btrim(coalesce(NEW.title, ''));
  IF NEW.title = '' THEN
    RAISE EXCEPTION 'Enter a title.';
  END IF;
  NEW.summary := nullif(btrim(coalesce(NEW.summary, '')), '');
  NEW.body := nullif(btrim(coalesce(NEW.body, '')), '');
  NEW.venue := nullif(btrim(coalesce(NEW.venue, '')), '');
  NEW.bar_label := nullif(btrim(coalesce(NEW.bar_label, '')), '');
  NEW.cover_image_url := nullif(btrim(coalesce(NEW.cover_image_url, '')), '');
  NEW.external_url := public.news_clean_url(NEW.external_url);

  -- An announcement lives only in the bar, the ribbon and notifications: no detail page.
  IF NEW.kind = 'announcement' THEN
    NEW.slug := NULL;
    NEW.in_bar := true;
  ELSIF TG_OP = 'INSERT' OR NEW.slug IS DISTINCT FROM OLD.slug OR NEW.slug IS NULL THEN
    v_base := public.news_slug_base(coalesce(nullif(btrim(coalesce(NEW.slug, '')), ''), NEW.title));
    v_slug := v_base;
    WHILE EXISTS (SELECT 1 FROM public.news_items i WHERE i.slug = v_slug AND i.id <> NEW.id) LOOP
      v_slug := v_base || '-' || v_n;
      v_n := v_n + 1;
    END LOOP;
    NEW.slug := v_slug;
  END IF;
  IF NEW.kind = 'news' THEN
    NEW.send_notification := false;
    NEW.is_important := false;
  END IF;

  -- Scheduled whose moment has passed is published; published keeps its first publish time.
  IF NEW.status = 'scheduled' AND NEW.publish_at IS NULL THEN
    RAISE EXCEPTION 'Pick the date and time to publish it.';
  END IF;
  IF NEW.status = 'scheduled' AND NEW.publish_at <= now() THEN
    NEW.status := 'published';
  END IF;
  IF NEW.status = 'published' AND (NEW.publish_at IS NULL OR NEW.publish_at > now()) THEN
    NEW.publish_at := now();
  END IF;

  -- an item that features someone without photo consent is not published.
  IF TG_OP = 'UPDATE' AND NEW.status IN ('published', 'scheduled') THEN
    v_blocker := public.news_item_consent_blocker(NEW.id);
    IF v_blocker IS NOT NULL THEN
      RAISE EXCEPTION 'This cannot be published while it features %: their photo consent is off. Remove them first.', v_blocker;
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
    NEW.updated_by := coalesce(auth.uid(), NEW.created_by);
  ELSE
    NEW.created_by := OLD.created_by;
    NEW.created_at := OLD.created_at;
    NEW.updated_by := coalesce(auth.uid(), NEW.updated_by);
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_news_item_defaults ON public.news_items;
CREATE TRIGGER trg_news_item_defaults
  BEFORE INSERT OR UPDATE ON public.news_items
  FOR EACH ROW EXECUTE FUNCTION public.fn_news_item_defaults();

CREATE OR REPLACE FUNCTION public.fn_news_item_tag_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_refusal text := public.news_tag_refusal(NEW.member_id);
BEGIN
  IF v_refusal IS NOT NULL THEN
    RAISE EXCEPTION '%', v_refusal;
  END IF;
  NEW.created_by := coalesce(NEW.created_by, auth.uid());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_news_item_tag_guard ON public.news_item_tags;
CREATE TRIGGER trg_news_item_tag_guard
  BEFORE INSERT OR UPDATE OF member_id ON public.news_item_tags
  FOR EACH ROW EXECUTE FUNCTION public.fn_news_item_tag_guard();

-- 4. Competition, division and entry rules (triggers)

CREATE OR REPLACE FUNCTION public.fn_competition_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.name := btrim(coalesce(NEW.name, ''));
  IF char_length(NEW.name) < 2 THEN
    RAISE EXCEPTION 'Enter the competition name.';
  END IF;
  IF NEW.starts_on IS NULL THEN
    RAISE EXCEPTION 'Enter the date the competition starts.';
  END IF;
  IF NEW.ends_on IS NOT NULL AND NEW.ends_on < NEW.starts_on THEN
    RAISE EXCEPTION 'The end date is before the start date.';
  END IF;
  IF NEW.level IS NOT NULL AND NEW.level NOT IN ('local', 'national', 'international') THEN
    RAISE EXCEPTION 'Pick the level: local, national or international.';
  END IF;
  NEW.organiser := nullif(btrim(coalesce(NEW.organiser, '')), '');
  NEW.venue := nullif(btrim(coalesce(NEW.venue, '')), '');
  NEW.city := nullif(btrim(coalesce(NEW.city, '')), '');
  NEW.fee_text := nullif(btrim(coalesce(NEW.fee_text, '')), '');
  NEW.description := nullif(btrim(coalesce(NEW.description, '')), '');
  NEW.poster_url := nullif(btrim(coalesce(NEW.poster_url, '')), '');
  NEW.registration_url := public.news_clean_url(NEW.registration_url);
  NEW.rules_url := public.news_clean_url(NEW.rules_url);
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
  ELSE
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_defaults ON public.competitions;
CREATE TRIGGER trg_competition_defaults
  BEFORE INSERT OR UPDATE ON public.competitions
  FOR EACH ROW EXECUTE FUNCTION public.fn_competition_defaults();

CREATE OR REPLACE FUNCTION public.fn_competition_division_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.format := CASE WHEN lower(replace(btrim(coalesce(NEW.format, '')), '-', '')) IN ('nogi', 'no gi') THEN 'nogi'
                     WHEN lower(btrim(coalesce(NEW.format, ''))) = 'gi' THEN 'gi'
                     ELSE NEW.format END;
  IF NEW.format IS NULL OR NEW.format NOT IN ('gi', 'nogi') THEN
    RAISE EXCEPTION 'Pick Gi or No-Gi.';
  END IF;
  NEW.belt := CASE WHEN lower(btrim(coalesce(NEW.belt, ''))) IN ('', 'any', 'all', 'all belts') THEN 'any'
                   ELSE coalesce(public.belt_color_key(NEW.belt), 'any') END;
  NEW.age_group := btrim(coalesce(NEW.age_group, ''));
  NEW.weight_class := btrim(coalesce(NEW.weight_class, ''));
  IF NEW.age_group = '' THEN
    RAISE EXCEPTION 'Enter the age group (for example Adult or Master 1).';
  END IF;
  IF NEW.weight_class = '' THEN
    RAISE EXCEPTION 'Enter the weight class (for example -76 kg or Absolute).';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.competition_divisions d
     WHERE d.competition_id = NEW.competition_id AND d.id <> NEW.id AND d.approval <> 'merged'
       AND d.format = NEW.format AND d.belt = NEW.belt
       AND lower(d.age_group) = lower(NEW.age_group) AND lower(d.weight_class) = lower(NEW.weight_class))
     AND NEW.approval <> 'merged' THEN
    RAISE EXCEPTION 'This division is already on the list.';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.created_by := coalesce(NEW.created_by, auth.uid());
  ELSE
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_division_defaults ON public.competition_divisions;
CREATE TRIGGER trg_competition_division_defaults
  BEFORE INSERT OR UPDATE ON public.competition_divisions
  FOR EACH ROW EXECUTE FUNCTION public.fn_competition_division_defaults();

-- The two keys of an entry, held together as on bookings: member_id always; user_id = the member's own
-- account (NULL for a child, who has none).
CREATE OR REPLACE FUNCTION public.fn_competition_entry_defaults()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.member_id IS NULL AND NEW.user_id IS NOT NULL THEN
    SELECT m.id INTO NEW.member_id
      FROM public.members m
     WHERE m.legacy_user_id = NEW.user_id OR m.account_id = NEW.user_id
     ORDER BY (m.account_id = NEW.user_id) DESC NULLS LAST
     LIMIT 1;
  END IF;
  IF NEW.user_id IS NULL THEN
    SELECT m.account_id INTO NEW.user_id FROM public.members m WHERE m.id = NEW.member_id;
  END IF;
  IF NEW.result IS NULL THEN
    NEW.result_status := NULL;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.added_by := coalesce(NEW.added_by, auth.uid());
  ELSE
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_entry_defaults ON public.competition_entries;
CREATE TRIGGER trg_competition_entry_defaults
  BEFORE INSERT OR UPDATE ON public.competition_entries
  FOR EACH ROW EXECUTE FUNCTION public.fn_competition_entry_defaults();

DROP TRIGGER IF EXISTS trg_assert_member_matches_user ON public.competition_entries;
CREATE CONSTRAINT TRIGGER trg_assert_member_matches_user
  AFTER INSERT OR UPDATE OF user_id, member_id ON public.competition_entries
  FOR EACH ROW EXECUTE FUNCTION public.fn_assert_member_matches_user();

-- 5. Row-level security
-- Staff read and write directly (admin all; a moderator whose grant covers the table selects, inserts and
-- updates; DELETE admin only). Nobody else reads a table: members and guests go through the read RPCs.

ALTER TABLE public.competitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_divisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.competition_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_item_tags ENABLE ROW LEVEL SECURITY;

DO $policies$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['competitions', 'competition_divisions', 'competition_entries', 'news_items', 'news_item_tags'] LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);

    EXECUTE format('DROP POLICY IF EXISTS "Admin select %1$s" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Admin select %1$s" ON public.%1$I FOR SELECT TO authenticated USING (public.is_admin_account((select auth.uid())))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Admin insert %1$s" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Admin insert %1$s" ON public.%1$I FOR INSERT TO authenticated WITH CHECK (public.is_admin_account((select auth.uid())))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Admin update %1$s" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Admin update %1$s" ON public.%1$I FOR UPDATE TO authenticated USING (public.is_admin_account((select auth.uid()))) WITH CHECK (public.is_admin_account((select auth.uid())))', t);
    EXECUTE format('DROP POLICY IF EXISTS "Admin delete %1$s" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Admin delete %1$s" ON public.%1$I FOR DELETE TO authenticated USING (public.is_admin_account((select auth.uid())))', t);

    EXECUTE format('DROP POLICY IF EXISTS "Moderator select %1$s" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Moderator select %1$s" ON public.%1$I FOR SELECT TO authenticated USING (public.moderator_can_write((select auth.uid()), %2$L))', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "Moderator insert %1$s" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Moderator insert %1$s" ON public.%1$I FOR INSERT TO authenticated WITH CHECK (public.moderator_can_write((select auth.uid()), %2$L))', t, t);
    EXECUTE format('DROP POLICY IF EXISTS "Moderator update %1$s" ON public.%1$I', t);
    EXECUTE format('CREATE POLICY "Moderator update %1$s" ON public.%1$I FOR UPDATE TO authenticated USING (public.moderator_can_write((select auth.uid()), %2$L)) WITH CHECK (public.moderator_can_write((select auth.uid()), %2$L))', t, t);
  END LOOP;
END
$policies$;

-- 6. Notifications

INSERT INTO public.automation_settings (key, enabled, title, message, category) VALUES
  ('news_published', true, 'New {{kind}}', '{{title}}{{when}}. Open it to read more.', 'news_events'),
  ('news_important', true, '{{title}}', '{{summary}}', NULL),
  ('competition_entry_confirmed', true, 'Competition Entry Confirmed',
   'The academy confirmed {{whose}} entry in {{competition}} ({{division}}). See the team list in News & Events.', NULL),
  ('competition_result_confirmed', true, 'Competition Result',
   'Congratulations! The academy confirmed {{whose}} result at {{competition}} ({{division}}): {{result}}.', NULL),
  ('competition_claim_to_review', true, 'Competition Claim to Review',
   '{{who}} {{claim}} {{competition}}. Open News & Events to review it.', NULL)
ON CONFLICT (key) DO NOTHING;

-- Who receives a member notice: accounts that finished registering, members and active coaches, never staff
-- (the shop_broadcast() rule, without incomplete_registrations()'s staff-only gate, so a cron run counts the
-- same people as a staff click).
CREATE OR REPLACE FUNCTION public.news_member_recipients()
RETURNS TABLE (user_id uuid)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT u.id
    FROM public.users u
   WHERE public.can_join_competitions(u.id)
     AND NOT EXISTS (
       SELECT 1 FROM auth.users au
        WHERE au.id = u.id
          AND coalesce(au.raw_app_meta_data ->> 'provisioned_by', '') <> 'admin'
          AND coalesce(au.raw_app_meta_data ->> 'account_type', '') <> 'coach'
          AND coalesce(au.raw_user_meta_data ->> 'signup_flow', '') = '2'
          AND NOT EXISTS (SELECT 1 FROM public.notification_dispatch_log l
                           WHERE l.kind = 'registration_completed' AND l.ref = u.id::text));
$$;

-- A published item with Send to members / Send as notification / Important tells every member once.
CREATE OR REPLACE FUNCTION public.news_dispatch_item(p_item_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  i       public.news_items%ROWTYPE;
  v_key   text;
  v_when  date;
  v       jsonb;
  v_sent  integer := 0;
BEGIN
  SELECT * INTO i FROM public.news_items WHERE id = p_item_id;
  IF NOT FOUND OR i.status <> 'published' OR NOT (i.send_notification OR i.is_important) THEN
    RETURN 0;
  END IF;
  INSERT INTO public.notification_dispatch_log (kind, ref) VALUES ('news_item_published', i.id::text)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  v_key := CASE WHEN i.is_important THEN 'news_important' ELSE 'news_published' END;
  IF i.kind = 'event' THEN
    v_when := (i.starts_at AT TIME ZONE 'Asia/Jakarta')::date;
  ELSIF i.kind = 'competition' THEN
    SELECT c.starts_on INTO v_when FROM public.competitions c WHERE c.id = i.competition_id;
  END IF;
  v := public.render_automation(v_key, jsonb_build_object(
    'kind', public.news_kind_label(i.kind),
    'title', i.title,
    'summary', coalesce(i.summary, i.title),
    'when', coalesce(' · ' || to_char(v_when, 'Mon DD, YYYY'), '')));
  IF NOT coalesce((v ->> 'enabled')::boolean, false) THEN
    RETURN 0;
  END IF;

  INSERT INTO public.notifications (user_id, title, message, link_to, category, automation_key)
  SELECT r.user_id, v ->> 'title', v ->> 'message',
         CASE WHEN i.slug IS NOT NULL THEN '/user/news/' || i.slug ELSE '/dashboard' END,
         CASE WHEN i.is_important THEN NULL ELSE 'news_events' END,
         v_key
    FROM public.news_member_recipients() r;
  GET DIAGNOSTICS v_sent = ROW_COUNT;
  RETURN v_sent;
END;
$$;

-- An athlete's notice (entry confirmed, result confirmed): the athlete's account, or a child's verified
-- guardians; never staff. Once per entry.
CREATE OR REPLACE FUNCTION public.news_notify_entry(p_entry_id uuid, p_key text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r        record;
  v_link   text;
  v_rcpt   uuid;
  v        jsonb;
  v_sent   integer := 0;
BEGIN
  SELECT e.id, e.member_id, e.result, m.account_id, m.full_name, c.id AS competition_id, c.name AS competition,
         public.competition_division_label(d.format, d.belt, d.age_group, d.weight_class) AS division
    INTO r
    FROM public.competition_entries e
    JOIN public.members m ON m.id = e.member_id
    JOIN public.competitions c ON c.id = e.competition_id
    JOIN public.competition_divisions d ON d.id = e.division_id
   WHERE e.id = p_entry_id;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  INSERT INTO public.notification_dispatch_log (kind, ref) VALUES (p_key, p_entry_id::text) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN 0;
  END IF;

  SELECT '/user/news/' || i.slug INTO v_link
    FROM public.news_items i
   WHERE i.competition_id = r.competition_id AND i.kind = 'competition' AND i.slug IS NOT NULL
     AND public.news_is_live(i.status, i.publish_at)
   ORDER BY i.publish_at DESC LIMIT 1;
  v_link := coalesce(v_link, '/user/progress/achievements');

  FOR v_rcpt IN SELECT a.account_id FROM public.member_recipient_accounts(r.member_id) a
                 WHERE public.can_join_competitions(a.account_id) LOOP
    v := public.render_automation(p_key, jsonb_build_object(
      'whose', CASE WHEN v_rcpt = r.account_id THEN 'your' ELSE split_part(btrim(r.full_name), ' ', 1) || '''s' END,
      'competition', r.competition,
      'division', r.division,
      'result', coalesce(public.competition_result_label(r.result), '')));
    EXIT WHEN NOT coalesce((v ->> 'enabled')::boolean, false);
    INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
    VALUES (v_rcpt, v ->> 'title', v ->> 'message', v_link, p_key);
    v_sent := v_sent + 1;
  END LOOP;
  RETURN v_sent;
END;
$$;

-- The staff alert for a waiting claim: admins and active moderators whose grant covers the entries
-- (shop_notify_staff()'s pattern, rendered from the editable template), never the person who acted.
CREATE OR REPLACE FUNCTION public.news_notify_staff_claim(p_claim text, p_competition_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v       jsonb;
BEGIN
  v := public.render_automation('competition_claim_to_review', jsonb_build_object(
    'who', coalesce((SELECT nullif(btrim(u.full_name), '') FROM public.users u WHERE u.id = v_actor), 'A member'),
    'claim', p_claim,
    'competition', coalesce((SELECT c.name FROM public.competitions c WHERE c.id = p_competition_id), 'a competition')));
  IF NOT coalesce((v ->> 'enabled')::boolean, false) THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications (user_id, title, message, link_to, automation_key)
  SELECT s.user_id, v ->> 'title', v ->> 'message', '/admin/news?competition=' || p_competition_id::text,
         'competition_claim_to_review'
    FROM (SELECT ur.user_id FROM public.user_roles ur WHERE ur.role = 'admin'
          UNION
          SELECT ama.user_id FROM public.admin_managed_accounts ama WHERE ama.is_active) s
   WHERE public.can_write_admin_table(s.user_id, 'competition_entries')
     AND s.user_id IS DISTINCT FROM v_actor;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'news_notify_staff_claim: % (%)', SQLERRM, SQLSTATE;
END;
$$;

-- Cron `publish-scheduled-news`: a scheduled item whose moment has come becomes published (its
-- notification goes out through the trigger below). Reads already show it from publish_at.
CREATE OR REPLACE FUNCTION public.publish_due_news_items()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_n integer;
BEGIN
  UPDATE public.news_items SET status = 'published' WHERE status = 'scheduled' AND publish_at <= now();
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END;
$$;

SELECT cron.schedule('publish-scheduled-news', '*/5 * * * *', 'SELECT public.publish_due_news_items()');

-- 7. Activity Log + notifications on change (triggers)

CREATE OR REPLACE FUNCTION public.fn_news_item_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r        public.news_items%ROWTYPE := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  v_action text;
BEGIN
  -- A special class's own bar item is written automatically: the special class's log covers it.
  IF r.special_class_id IS NOT NULL THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'DELETE' THEN
    v_action := 'news_item_deleted';
  ELSIF TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    v_action := CASE NEW.status
      WHEN 'published' THEN 'news_item_published'
      WHEN 'scheduled' THEN 'news_item_scheduled'
      WHEN 'hidden' THEN 'news_item_hidden'
      ELSE CASE WHEN TG_OP = 'INSERT' THEN 'news_item_created' ELSE 'news_item_unpublished' END
    END;
  ELSIF (to_jsonb(NEW) - 'updated_at' - 'updated_by') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at' - 'updated_by') THEN
    v_action := 'news_item_updated';
  END IF;

  IF v_action IS NOT NULL THEN
    PERFORM public.news_log(v_action, 'news_items', r.id, NULL, jsonb_build_object(
      'title', r.title, 'kind', r.kind, 'audience', r.audience, 'status', r.status, 'publish_at', r.publish_at,
      'message', public.news_kind_label(r.kind) || ' “' || r.title || '”'));
  END IF;

  IF TG_OP <> 'DELETE' AND NEW.status = 'published' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'published') THEN
    BEGIN
      PERFORM public.news_dispatch_item(NEW.id);
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'news_dispatch_item: % (%)', SQLERRM, SQLSTATE;
    END;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_news_item_after ON public.news_items;
CREATE TRIGGER trg_news_item_after
  AFTER INSERT OR UPDATE OR DELETE ON public.news_items
  FOR EACH ROW EXECUTE FUNCTION public.fn_news_item_after();

CREATE OR REPLACE FUNCTION public.fn_competition_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r        public.competitions%ROWTYPE := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  v_action text;
  v_into   text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_action := 'competition_deleted';
  ELSIF TG_OP = 'INSERT' THEN
    v_action := CASE NEW.origin WHEN 'member' THEN 'competition_submitted' ELSE 'competition_added' END;
  ELSIF NEW.approval IS DISTINCT FROM OLD.approval THEN
    v_action := CASE NEW.approval WHEN 'approved' THEN 'competition_approved' WHEN 'merged' THEN 'competition_merged' END;
    SELECT c.name INTO v_into FROM public.competitions c WHERE c.id = NEW.merged_into;
  ELSIF (to_jsonb(NEW) - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'updated_at') THEN
    v_action := 'competition_updated';
  END IF;
  IF v_action IS NOT NULL THEN
    PERFORM public.news_log(v_action, 'competitions', r.id, CASE WHEN r.origin = 'member' THEN r.created_by END,
      jsonb_build_object('name', r.name, 'starts_on', r.starts_on, 'city', r.city, 'origin', r.origin,
                         'approval', r.approval, 'merged_into', r.merged_into, 'merged_into_name', v_into,
                         'message', r.name || CASE WHEN v_into IS NOT NULL THEN ' → ' || v_into ELSE '' END));
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_after ON public.competitions;
CREATE TRIGGER trg_competition_after
  AFTER INSERT OR UPDATE OR DELETE ON public.competitions
  FOR EACH ROW EXECUTE FUNCTION public.fn_competition_after();

CREATE OR REPLACE FUNCTION public.fn_competition_division_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r        public.competition_divisions%ROWTYPE := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  v_action text;
BEGIN
  IF public.news_bulk_on() THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    v_action := 'competition_division_deleted';
  ELSIF TG_OP = 'INSERT' THEN
    v_action := CASE NEW.origin WHEN 'member' THEN 'competition_division_submitted' ELSE 'competition_division_added' END;
  ELSIF NEW.approval IS DISTINCT FROM OLD.approval THEN
    v_action := CASE NEW.approval WHEN 'approved' THEN 'competition_division_approved' WHEN 'merged' THEN 'competition_division_merged' END;
  ELSIF (NEW.format, NEW.belt, NEW.age_group, NEW.weight_class) IS DISTINCT FROM (OLD.format, OLD.belt, OLD.age_group, OLD.weight_class) THEN
    v_action := 'competition_division_updated';
  END IF;
  IF v_action IS NOT NULL THEN
    PERFORM public.news_log(v_action, 'competition_divisions', r.id, CASE WHEN r.origin = 'member' THEN r.created_by END,
      jsonb_build_object('competition_id', r.competition_id,
                         'competition', (SELECT c.name FROM public.competitions c WHERE c.id = r.competition_id),
                         'division', public.competition_division_label(r.format, r.belt, r.age_group, r.weight_class),
                         'message', public.competition_division_label(r.format, r.belt, r.age_group, r.weight_class)));
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_division_after ON public.competition_divisions;
CREATE TRIGGER trg_competition_division_after
  AFTER INSERT OR UPDATE OR DELETE ON public.competition_divisions
  FOR EACH ROW EXECUTE FUNCTION public.fn_competition_division_after();

CREATE OR REPLACE FUNCTION public.fn_competition_entry_after()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  r          public.competition_entries%ROWTYPE := CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  v_actions  text[] := '{}';
  v_action   text;
  v_ends     date;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'confirmed' THEN v_actions := array_append(v_actions, 'competition_entry_added'); END IF;
    IF NEW.result_status = 'confirmed' THEN v_actions := array_append(v_actions, 'competition_result_confirmed'); END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'confirmed' THEN
      v_actions := array_append(v_actions, 'competition_entry_confirmed');
    ELSIF NEW.status IS DISTINCT FROM OLD.status AND NEW.status = 'declined' THEN
      v_actions := array_append(v_actions, 'competition_entry_declined');
    END IF;
    IF NEW.result_status = 'confirmed'
       AND (OLD.result_status IS DISTINCT FROM 'confirmed' OR NEW.result IS DISTINCT FROM OLD.result) THEN
      v_actions := array_append(v_actions, 'competition_result_confirmed');
    END IF;
  ELSE
    v_actions := ARRAY['competition_entry_removed'];
  END IF;

  IF NOT public.news_bulk_on() THEN
    FOREACH v_action IN ARRAY v_actions LOOP
      PERFORM public.news_log(v_action, 'competition_entries', r.id, r.user_id, jsonb_build_object(
        'competition_id', r.competition_id,
        'competition', (SELECT c.name FROM public.competitions c WHERE c.id = r.competition_id),
        'division', (SELECT public.competition_division_label(d.format, d.belt, d.age_group, d.weight_class)
                       FROM public.competition_divisions d WHERE d.id = r.division_id),
        'athlete', (SELECT btrim(m.full_name) FROM public.members m WHERE m.id = r.member_id),
        'member_id', r.member_id,
        'result', public.competition_result_label(r.result),
        'reason', r.decline_reason,
        'message', (SELECT btrim(m.full_name) FROM public.members m WHERE m.id = r.member_id)
                   || ' · ' || (SELECT c.name FROM public.competitions c WHERE c.id = r.competition_id)
                   || coalesce(' · ' || public.competition_result_label(CASE WHEN r.result_status = 'confirmed' THEN r.result END), '')));
    END LOOP;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    BEGIN
      -- A confirmation for a competition long over (an old one entered for the record) says nothing new.
      IF 'competition_entry_confirmed' = ANY (v_actions) OR 'competition_entry_added' = ANY (v_actions) THEN
        SELECT coalesce(c.ends_on, c.starts_on) INTO v_ends FROM public.competitions c WHERE c.id = NEW.competition_id;
        IF v_ends >= public.jakarta_today() THEN
          PERFORM public.news_notify_entry(NEW.id, 'competition_entry_confirmed');
        END IF;
      END IF;
      IF 'competition_result_confirmed' = ANY (v_actions) AND NEW.status = 'confirmed' THEN
        PERFORM public.news_notify_entry(NEW.id, 'competition_result_confirmed');
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'news_notify_entry: % (%)', SQLERRM, SQLSTATE;
    END;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_competition_entry_after ON public.competition_entries;
CREATE TRIGGER trg_competition_entry_after
  AFTER INSERT OR UPDATE OR DELETE ON public.competition_entries
  FOR EACH ROW EXECUTE FUNCTION public.fn_competition_entry_after();

-- 8. Staff RPCs

-- Create (p_id NULL) or change an item. p_item holds the columns to set; `tags` (when present) replaces
-- the tagged people: [{"member_id": "…", "show_name": true}]. Returns the item id.
CREATE OR REPLACE FUNCTION public.admin_save_news_item(p_id uuid, p_item jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  c_fixed CONSTANT text[] := ARRAY['id', 'created_by', 'created_at', 'updated_by', 'updated_at',
                                   'special_class_id', 'legacy_announcement_id', 'tags'];
  v_old   public.news_items%ROWTYPE;
  v_row   public.news_items%ROWTYPE;
  v_tags  jsonb := p_item -> 'tags';
  v_tag   jsonb;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'news_items') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  IF p_item IS NULL OR jsonb_typeof(p_item) <> 'object' THEN
    RAISE EXCEPTION 'Nothing to save.';
  END IF;

  IF p_id IS NULL THEN
    v_row := jsonb_populate_record(NULL::public.news_items,
      jsonb_build_object('audience', 'public', 'status', 'draft', 'in_bar', false, 'bar_order', 0,
                         'send_notification', false, 'is_important', false)
      || (p_item - c_fixed));
    -- The status is set after the tags, so the consent rule sees them.
    INSERT INTO public.news_items (kind, title, slug, summary, body, cover_image_url, audience, status, publish_at,
                                   starts_at, ends_at, venue, external_url, in_bar, bar_starts_at, bar_ends_at,
                                   bar_label, bar_order, send_notification, is_important, competition_id)
    VALUES (v_row.kind, v_row.title, v_row.slug, v_row.summary, v_row.body, v_row.cover_image_url, v_row.audience,
            CASE WHEN v_row.status IN ('published', 'scheduled') AND v_tags IS NOT NULL THEN 'draft' ELSE v_row.status END,
            CASE WHEN v_row.status IN ('published', 'scheduled') AND v_tags IS NOT NULL THEN NULL ELSE v_row.publish_at END,
            v_row.starts_at, v_row.ends_at, v_row.venue, v_row.external_url, v_row.in_bar, v_row.bar_starts_at,
            v_row.bar_ends_at, v_row.bar_label, v_row.bar_order, v_row.send_notification, v_row.is_important,
            v_row.competition_id)
    RETURNING * INTO v_old;
  ELSE
    SELECT * INTO v_old FROM public.news_items WHERE id = p_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'That item was not found.';
    END IF;
    v_row := jsonb_populate_record(v_old, p_item - c_fixed);
  END IF;

  IF v_tags IS NOT NULL THEN
    IF jsonb_typeof(v_tags) <> 'array' THEN
      RAISE EXCEPTION 'Tags must be a list.';
    END IF;
    DELETE FROM public.news_item_tags t
     WHERE t.item_id = v_old.id
       AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(v_tags) x WHERE (x ->> 'member_id')::uuid = t.member_id);
    FOR v_tag IN SELECT * FROM jsonb_array_elements(v_tags) LOOP
      INSERT INTO public.news_item_tags (item_id, member_id, show_name)
      VALUES (v_old.id, (v_tag ->> 'member_id')::uuid, coalesce((v_tag ->> 'show_name')::boolean, true))
      ON CONFLICT (item_id, member_id) DO UPDATE SET show_name = EXCLUDED.show_name;
    END LOOP;
  END IF;

  UPDATE public.news_items SET
    kind = v_row.kind, title = v_row.title, slug = v_row.slug, summary = v_row.summary, body = v_row.body,
    cover_image_url = v_row.cover_image_url, audience = v_row.audience, status = v_row.status,
    publish_at = v_row.publish_at, starts_at = v_row.starts_at, ends_at = v_row.ends_at, venue = v_row.venue,
    external_url = v_row.external_url, in_bar = v_row.in_bar, bar_starts_at = v_row.bar_starts_at,
    bar_ends_at = v_row.bar_ends_at, bar_label = v_row.bar_label, bar_order = v_row.bar_order,
    send_notification = v_row.send_notification, is_important = v_row.is_important,
    competition_id = v_row.competition_id
  WHERE id = v_old.id
    AND (p_id IS NOT NULL OR v_tags IS NOT NULL);

  RETURN v_old.id;
END;
$$;

COMMENT ON FUNCTION public.admin_save_news_item(uuid, jsonb) IS
  'Creates or changes a News & Events item. Staff: admin, or a moderator whose grant covers news_items. p_item = the columns to set (+ optional tags: [{member_id, show_name}], replacing the list). Refused while it would publish an item featuring someone whose photo consent is off.';

-- Publish now, schedule, hide or back to draft.
CREATE OR REPLACE FUNCTION public.admin_set_news_item_status(p_id uuid, p_status text, p_publish_at timestamptz DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.can_write_admin_table(auth.uid(), 'news_items') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  IF p_status NOT IN ('draft', 'scheduled', 'published', 'hidden') THEN
    RAISE EXCEPTION 'Unknown status.';
  END IF;
  UPDATE public.news_items
     SET status = p_status,
         publish_at = CASE WHEN p_status = 'scheduled' THEN p_publish_at
                           WHEN p_status = 'published' THEN publish_at
                           ELSE publish_at END
   WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That item was not found.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_news_item(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin_account(auth.uid()) THEN
    RAISE EXCEPTION 'Only an admin can delete. Hide it instead.';
  END IF;
  DELETE FROM public.news_items WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That item was not found.';
  END IF;
END;
$$;

-- Create (p_id NULL) or change a competition record. An admin's competition is approved at once.
CREATE OR REPLACE FUNCTION public.admin_save_competition(p_id uuid, p_values jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  c_fixed CONSTANT text[] := ARRAY['id', 'origin', 'approval', 'merged_into', 'created_by', 'approved_by',
                                   'approved_at', 'created_at', 'updated_at'];
  v_row   public.competitions%ROWTYPE;
  v_id    uuid;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'competitions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  IF p_id IS NULL THEN
    v_row := jsonb_populate_record(NULL::public.competitions, coalesce(p_values, '{}'::jsonb) - c_fixed);
    INSERT INTO public.competitions (name, organiser, level, starts_on, ends_on, venue, city, registration_url,
                                     registration_deadline, fee_text, rules_url, poster_url, description,
                                     origin, approval, approved_by, approved_at)
    VALUES (v_row.name, v_row.organiser, v_row.level, v_row.starts_on, v_row.ends_on, v_row.venue, v_row.city,
            v_row.registration_url, v_row.registration_deadline, v_row.fee_text, v_row.rules_url, v_row.poster_url,
            v_row.description, 'admin', 'approved', v_actor, now())
    RETURNING id INTO v_id;
    RETURN v_id;
  END IF;

  SELECT * INTO v_row FROM public.competitions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That competition was not found.';
  END IF;
  v_row := jsonb_populate_record(v_row, coalesce(p_values, '{}'::jsonb) - c_fixed);
  UPDATE public.competitions SET
    name = v_row.name, organiser = v_row.organiser, level = v_row.level, starts_on = v_row.starts_on,
    ends_on = v_row.ends_on, venue = v_row.venue, city = v_row.city, registration_url = v_row.registration_url,
    registration_deadline = v_row.registration_deadline, fee_text = v_row.fee_text, rules_url = v_row.rules_url,
    poster_url = v_row.poster_url, description = v_row.description
  WHERE id = p_id;
  RETURN p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_competition(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin_account(auth.uid()) THEN
    RAISE EXCEPTION 'Only an admin can delete a competition.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.news_items i WHERE i.competition_id = p_id) THEN
    RAISE EXCEPTION 'Delete its News & Events item first.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.competition_entries e WHERE e.competition_id = p_id) THEN
    RAISE EXCEPTION 'Remove its athletes first, or merge it into another competition.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.competitions c WHERE c.merged_into = p_id) THEN
    RAISE EXCEPTION 'Another competition was merged into this one, so it is kept.';
  END IF;
  DELETE FROM public.competition_divisions WHERE competition_id = p_id AND approval = 'merged';
  DELETE FROM public.competitions WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That competition was not found.';
  END IF;
END;
$$;

-- Create (p_id NULL) or change a division. An admin's division is approved at once.
CREATE OR REPLACE FUNCTION public.admin_save_competition_division(p_id uuid, p_competition_id uuid, p_values jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_id    uuid;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'competition_divisions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  IF p_id IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public.competitions c WHERE c.id = p_competition_id AND c.approval <> 'merged') THEN
      RAISE EXCEPTION 'That competition was not found.';
    END IF;
    INSERT INTO public.competition_divisions (competition_id, format, belt, age_group, weight_class, origin, approval,
                                              approved_by, approved_at)
    VALUES (p_competition_id, p_values ->> 'format', p_values ->> 'belt', p_values ->> 'age_group',
            p_values ->> 'weight_class', 'admin', 'approved', v_actor, now())
    RETURNING id INTO v_id;
    RETURN v_id;
  END IF;
  UPDATE public.competition_divisions SET
    format = coalesce(p_values ->> 'format', format),
    belt = coalesce(p_values ->> 'belt', belt),
    age_group = coalesce(p_values ->> 'age_group', age_group),
    weight_class = coalesce(p_values ->> 'weight_class', weight_class)
  WHERE id = p_id AND approval <> 'merged';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That division was not found.';
  END IF;
  RETURN p_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_competition_division(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin_account(auth.uid()) THEN
    RAISE EXCEPTION 'Only an admin can delete a division.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.competition_entries e WHERE e.division_id = p_id) THEN
    RAISE EXCEPTION 'Move or remove its athletes first.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.competition_divisions d WHERE d.merged_into = p_id) THEN
    RAISE EXCEPTION 'Another division was merged into this one, so it is kept.';
  END IF;
  DELETE FROM public.competition_divisions WHERE id = p_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That division was not found.';
  END IF;
END;
$$;

-- Moves the entries of one division into another; an athlete already in the target keeps that entry.
CREATE OR REPLACE FUNCTION public.news_move_division_entries(p_from uuid, p_to uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public.competition_entries s
   WHERE s.division_id = p_from
     AND EXISTS (SELECT 1 FROM public.competition_entries t WHERE t.division_id = p_to AND t.member_id = s.member_id);
  UPDATE public.competition_entries
     SET division_id = p_to,
         competition_id = (SELECT d.competition_id FROM public.competition_divisions d WHERE d.id = p_to)
   WHERE division_id = p_from;
END;
$$;

-- A member-added competition: approve it (with the divisions the member entered) or merge it into an
-- existing approved one - its divisions join that competition's matching division, or move over.
CREATE OR REPLACE FUNCTION public.admin_review_competition(p_id uuid, p_action text, p_merge_into uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_comp  public.competitions%ROWTYPE;
  d       public.competition_divisions%ROWTYPE;
  v_match uuid;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'competitions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  SELECT * INTO v_comp FROM public.competitions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That competition was not found.';
  END IF;
  IF v_comp.approval <> 'pending' THEN
    RAISE EXCEPTION 'This competition was already reviewed.';
  END IF;

  PERFORM set_config('credence.news_bulk', 'on', true);
  IF p_action = 'approve' THEN
    UPDATE public.competitions SET approval = 'approved', approved_by = v_actor, approved_at = now() WHERE id = p_id;
    UPDATE public.competition_divisions SET approval = 'approved', approved_by = v_actor, approved_at = now()
     WHERE competition_id = p_id AND approval = 'pending';
  ELSIF p_action = 'merge' THEN
    IF p_merge_into IS NULL OR p_merge_into = p_id OR NOT EXISTS (
         SELECT 1 FROM public.competitions c WHERE c.id = p_merge_into AND c.approval = 'approved') THEN
      RAISE EXCEPTION 'Pick an approved competition to merge it into.';
    END IF;
    PERFORM 1 FROM public.competitions WHERE id = p_merge_into FOR UPDATE;
    FOR d IN SELECT * FROM public.competition_divisions WHERE competition_id = p_id AND approval <> 'merged' LOOP
      SELECT t.id INTO v_match
        FROM public.competition_divisions t
       WHERE t.competition_id = p_merge_into AND t.approval <> 'merged'
         AND t.format = d.format AND t.belt = d.belt
         AND lower(t.age_group) = lower(d.age_group) AND lower(t.weight_class) = lower(d.weight_class);
      IF v_match IS NOT NULL THEN
        PERFORM public.news_move_division_entries(d.id, v_match);
        UPDATE public.competition_divisions SET approval = 'merged', merged_into = v_match,
               approved_by = v_actor, approved_at = now()
         WHERE id = d.id;
      ELSE
        -- Moving the division carries its entries along (ON UPDATE CASCADE on the entry's division key).
        UPDATE public.competition_divisions SET competition_id = p_merge_into WHERE id = d.id;
      END IF;
    END LOOP;
    UPDATE public.competitions SET approval = 'merged', merged_into = p_merge_into, approved_by = v_actor,
           approved_at = now()
     WHERE id = p_id;
  ELSE
    RAISE EXCEPTION 'Choose approve or merge.';
  END IF;
  PERFORM set_config('credence.news_bulk', 'off', true);
END;
$$;

-- A member-added division: approve it, or merge it into an existing division of the same competition.
CREATE OR REPLACE FUNCTION public.admin_review_competition_division(p_id uuid, p_action text, p_merge_into uuid DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_div   public.competition_divisions%ROWTYPE;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'competition_divisions') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  SELECT * INTO v_div FROM public.competition_divisions WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That division was not found.';
  END IF;
  IF v_div.approval <> 'pending' THEN
    RAISE EXCEPTION 'This division was already reviewed.';
  END IF;
  IF p_action = 'approve' THEN
    UPDATE public.competition_divisions SET approval = 'approved', approved_by = v_actor, approved_at = now() WHERE id = p_id;
  ELSIF p_action = 'merge' THEN
    IF p_merge_into IS NULL OR p_merge_into = p_id OR NOT EXISTS (
         SELECT 1 FROM public.competition_divisions t
          WHERE t.id = p_merge_into AND t.competition_id = v_div.competition_id AND t.approval = 'approved') THEN
      RAISE EXCEPTION 'Pick an approved division of the same competition to merge it into.';
    END IF;
    PERFORM set_config('credence.news_bulk', 'on', true);
    PERFORM public.news_move_division_entries(p_id, p_merge_into);
    PERFORM set_config('credence.news_bulk', 'off', true);
    UPDATE public.competition_divisions SET approval = 'merged', merged_into = p_merge_into, approved_by = v_actor,
           approved_at = now()
     WHERE id = p_id;
  ELSE
    RAISE EXCEPTION 'Choose approve or merge.';
  END IF;
END;
$$;

-- An entry is confirmed only in an approved competition and division.
CREATE OR REPLACE FUNCTION public.news_entry_target_refusal(p_competition_id uuid, p_division_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT CASE
    WHEN c.id IS NULL OR d.id IS NULL OR d.competition_id <> c.id THEN 'That division was not found.'
    WHEN c.approval = 'merged' OR d.approval = 'merged' THEN 'That competition or division was merged into another one.'
    WHEN c.approval <> 'approved' THEN 'Approve or merge the competition first.'
    WHEN d.approval <> 'approved' THEN 'Approve or merge the division first.'
  END
  FROM (SELECT 1) one
  LEFT JOIN public.competitions c ON c.id = p_competition_id
  LEFT JOIN public.competition_divisions d ON d.id = p_division_id;
$$;

-- Staff add an athlete directly (confirmed at once); a waiting claim for the same division is confirmed.
CREATE OR REPLACE FUNCTION public.admin_add_competition_entry(p_competition_id uuid, p_division_id uuid, p_member_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_refusal text;
  v_id      uuid;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'competition_entries') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  v_refusal := public.news_entry_target_refusal(p_competition_id, p_division_id);
  IF v_refusal IS NOT NULL THEN
    RAISE EXCEPTION '%', v_refusal;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.members m WHERE m.id = p_member_id) THEN
    RAISE EXCEPTION 'That athlete was not found.';
  END IF;
  INSERT INTO public.competition_entries (competition_id, division_id, member_id, status, confirmed_by, confirmed_at)
  VALUES (p_competition_id, p_division_id, p_member_id, 'confirmed', v_actor, now())
  ON CONFLICT (division_id, member_id) DO UPDATE
     SET status = 'confirmed', decline_reason = NULL,
         confirmed_by = CASE WHEN competition_entries.status = 'confirmed' THEN competition_entries.confirmed_by ELSE EXCLUDED.confirmed_by END,
         confirmed_at = CASE WHEN competition_entries.status = 'confirmed' THEN competition_entries.confirmed_at ELSE EXCLUDED.confirmed_at END
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_decide_competition_entry(p_entry_id uuid, p_decision text, p_reason text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor   uuid := auth.uid();
  v_entry   public.competition_entries%ROWTYPE;
  v_refusal text;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'competition_entries') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  SELECT * INTO v_entry FROM public.competition_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That entry was not found.';
  END IF;
  IF p_decision = 'confirmed' THEN
    v_refusal := public.news_entry_target_refusal(v_entry.competition_id, v_entry.division_id);
    IF v_refusal IS NOT NULL THEN
      RAISE EXCEPTION '%', v_refusal;
    END IF;
    UPDATE public.competition_entries
       SET status = 'confirmed', decline_reason = NULL, confirmed_by = v_actor, confirmed_at = now()
     WHERE id = p_entry_id AND status <> 'confirmed';
  ELSIF p_decision = 'declined' THEN
    UPDATE public.competition_entries
       SET status = 'declined', decline_reason = nullif(btrim(coalesce(p_reason, '')), ''),
           confirmed_by = v_actor, confirmed_at = now()
     WHERE id = p_entry_id;
  ELSE
    RAISE EXCEPTION 'Choose confirmed or declined.';
  END IF;
END;
$$;

-- Staff set (or correct) and confirm a result; NULL clears it. A proof given replaces the old one.
CREATE OR REPLACE FUNCTION public.admin_set_competition_result(p_entry_id uuid, p_result text,
                                                              p_proof_path text DEFAULT NULL, p_proof_url text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_entry public.competition_entries%ROWTYPE;
BEGIN
  IF NOT public.can_write_admin_table(v_actor, 'competition_entries') THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  SELECT * INTO v_entry FROM public.competition_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That entry was not found.';
  END IF;
  IF v_entry.status <> 'confirmed' THEN
    RAISE EXCEPTION 'Confirm the athlete first.';
  END IF;
  IF p_result IS NOT NULL AND p_result NOT IN ('gold', 'silver', 'bronze', 'participated') THEN
    RAISE EXCEPTION 'Pick Gold, Silver, Bronze or Participated.';
  END IF;
  UPDATE public.competition_entries
     SET result = p_result,
         result_status = CASE WHEN p_result IS NULL THEN NULL ELSE 'confirmed' END,
         result_added_by = CASE WHEN p_result IS NULL THEN NULL ELSE coalesce(result_added_by, v_actor) END,
         result_confirmed_by = CASE WHEN p_result IS NULL THEN NULL ELSE v_actor END,
         result_confirmed_at = CASE WHEN p_result IS NULL THEN NULL ELSE now() END,
         proof_path = coalesce(public.competition_proof_ref(p_proof_path, true), proof_path),
         proof_url = coalesce(public.news_clean_url(p_proof_url), proof_url)
   WHERE id = p_entry_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_remove_competition_entry(p_entry_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin_account(auth.uid()) THEN
    RAISE EXCEPTION 'Only an admin can remove an athlete. Decline a waiting claim instead.';
  END IF;
  DELETE FROM public.competition_entries WHERE id = p_entry_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That entry was not found.';
  END IF;
END;
$$;

-- What waits on staff: a live item featuring someone whose consent is now off (replace the photo),
-- and every waiting claim - entry, result, member-added competition or division.
CREATE OR REPLACE FUNCTION public.admin_news_attention()
RETURNS TABLE (kind text, item_id uuid, competition_id uuid, division_id uuid, entry_id uuid, member_id uuid,
               title text, detail text, since timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT (public.can_write_admin_table(auth.uid(), 'news_items')
          OR public.can_write_admin_table(auth.uid(), 'competition_entries')) THEN
    RAISE EXCEPTION 'Not permitted: you need admin access, or a sub-admin grant covering News & Events.';
  END IF;
  RETURN QUERY
    SELECT 'consent'::text, i.id, i.competition_id, NULL::uuid, NULL::uuid, t.member_id, i.title,
           btrim(m.full_name) || ' switched off photo consent after it was published.', i.publish_at
      FROM public.news_item_tags t
      JOIN public.news_items i ON i.id = t.item_id
      JOIN public.members m ON m.id = t.member_id
     WHERE public.news_is_live(i.status, i.publish_at) AND NOT public.member_photo_consent_ok(t.member_id)
    UNION ALL
    SELECT 'competition'::text, NULL, c.id, NULL, NULL, NULL, c.name, 'Added by a member, waiting for approval.', c.created_at
      FROM public.competitions c WHERE c.approval = 'pending'
    UNION ALL
    SELECT 'division'::text, NULL, d.competition_id, d.id, NULL, NULL, c.name,
           public.competition_division_label(d.format, d.belt, d.age_group, d.weight_class), d.created_at
      FROM public.competition_divisions d JOIN public.competitions c ON c.id = d.competition_id
     WHERE d.approval = 'pending' AND c.approval <> 'pending'
    UNION ALL
    SELECT 'entry'::text, NULL, e.competition_id, e.division_id, e.id, e.member_id, c.name,
           btrim(m.full_name) || ' · ' || public.competition_division_label(d.format, d.belt, d.age_group, d.weight_class),
           e.created_at
      FROM public.competition_entries e
      JOIN public.competitions c ON c.id = e.competition_id
      JOIN public.competition_divisions d ON d.id = e.division_id
      JOIN public.members m ON m.id = e.member_id
     WHERE e.status = 'waiting'
    UNION ALL
    SELECT 'result'::text, NULL, e.competition_id, e.division_id, e.id, e.member_id, c.name,
           btrim(m.full_name) || ' · ' || public.competition_result_label(e.result), e.updated_at
      FROM public.competition_entries e
      JOIN public.competitions c ON c.id = e.competition_id
      JOIN public.members m ON m.id = e.member_id
     WHERE e.result_status = 'waiting' AND e.status <> 'declined';
END;
$$;

-- 9. Member RPCs

-- Adds a competition no admin posted: the same fields as the admin's, plus its divisions ([{format,
-- belt, age_group, weight_class}]). It waits for approval; returns its id.
CREATE OR REPLACE FUNCTION public.member_add_competition(p_values jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_row   public.competitions%ROWTYPE;
  v_id    uuid;
  v_div   jsonb;
BEGIN
  IF NOT public.can_join_competitions(v_actor) THEN
    RAISE EXCEPTION 'Only members and coaches can add a competition.';
  END IF;
  v_row := jsonb_populate_record(NULL::public.competitions, coalesce(p_values, '{}'::jsonb)
           - ARRAY['id', 'origin', 'approval', 'merged_into', 'created_by', 'approved_by', 'approved_at',
                   'created_at', 'updated_at', 'divisions']);
  INSERT INTO public.competitions (name, organiser, level, starts_on, ends_on, venue, city, registration_url,
                                   registration_deadline, fee_text, rules_url, poster_url, description,
                                   origin, approval, created_by)
  VALUES (v_row.name, v_row.organiser, v_row.level, v_row.starts_on, v_row.ends_on, v_row.venue, v_row.city,
          v_row.registration_url, v_row.registration_deadline, v_row.fee_text, v_row.rules_url, v_row.poster_url,
          v_row.description, 'member', 'pending', v_actor)
  RETURNING id INTO v_id;

  IF jsonb_typeof(p_values -> 'divisions') = 'array' THEN
    FOR v_div IN SELECT * FROM jsonb_array_elements(p_values -> 'divisions') LOOP
      INSERT INTO public.competition_divisions (competition_id, format, belt, age_group, weight_class, origin, approval, created_by)
      VALUES (v_id, v_div ->> 'format', v_div ->> 'belt', v_div ->> 'age_group', v_div ->> 'weight_class', 'member', 'pending', v_actor);
    END LOOP;
  END IF;

  PERFORM public.news_notify_staff_claim('added the competition', v_id);
  RETURN v_id;
END;
$$;

-- "I'm competing": the athlete (self, or a verified child) in one or more divisions -
-- approved ones, or ones this person added - and optionally a division not on the list yet
-- ({format, belt, age_group, weight_class}, waiting for staff). Allowed after the competition too.
-- Returns the number of new entries; one staff alert per call.
CREATE OR REPLACE FUNCTION public.member_claim_competition_entries(p_competition_id uuid, p_member_id uuid,
                                                                  p_division_ids uuid[] DEFAULT '{}',
                                                                  p_new_division jsonb DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor  uuid := auth.uid();
  v_comp   public.competitions%ROWTYPE;
  v_ids    uuid[] := coalesce(p_division_ids, '{}');
  v_new    uuid;
  v_id     uuid;
  v_n      integer := 0;
  v_one    integer;
  v_name   text;
BEGIN
  IF NOT public.can_join_competitions(v_actor) THEN
    RAISE EXCEPTION 'Only members and coaches can say they compete.';
  END IF;
  IF p_member_id IS NULL OR NOT public.can_manage_member(p_member_id) THEN
    RAISE EXCEPTION 'You can only enter yourself, or a child whose guardian link is verified.';
  END IF;
  SELECT * INTO v_comp FROM public.competitions WHERE id = p_competition_id;
  IF NOT FOUND OR v_comp.approval = 'merged'
     OR (v_comp.approval = 'pending' AND v_comp.created_by IS DISTINCT FROM v_actor) THEN
    RAISE EXCEPTION 'That competition was not found.';
  END IF;

  IF p_new_division IS NOT NULL AND jsonb_typeof(p_new_division) = 'object' THEN
    -- The same division typed again is the one already on the list.
    SELECT d.id INTO v_new
      FROM public.competition_divisions d
     WHERE d.competition_id = p_competition_id AND d.approval <> 'merged'
       AND d.format = CASE WHEN lower(replace(btrim(coalesce(p_new_division ->> 'format', '')), '-', '')) IN ('nogi', 'no gi') THEN 'nogi' ELSE lower(btrim(coalesce(p_new_division ->> 'format', ''))) END
       AND d.belt = CASE WHEN lower(btrim(coalesce(p_new_division ->> 'belt', ''))) IN ('', 'any', 'all', 'all belts') THEN 'any'
                         ELSE coalesce(public.belt_color_key(p_new_division ->> 'belt'), 'any') END
       AND lower(d.age_group) = lower(btrim(coalesce(p_new_division ->> 'age_group', '')))
       AND lower(d.weight_class) = lower(btrim(coalesce(p_new_division ->> 'weight_class', '')));
    IF v_new IS NULL THEN
      INSERT INTO public.competition_divisions (competition_id, format, belt, age_group, weight_class, origin, approval, created_by)
      VALUES (p_competition_id, p_new_division ->> 'format', p_new_division ->> 'belt', p_new_division ->> 'age_group',
              p_new_division ->> 'weight_class', 'member', 'pending', v_actor)
      RETURNING id INTO v_new;
    END IF;
    v_ids := v_ids || v_new;
  END IF;

  IF cardinality(v_ids) = 0 THEN
    RAISE EXCEPTION 'Pick at least one division.';
  END IF;

  FOREACH v_id IN ARRAY v_ids LOOP
    IF NOT EXISTS (
      SELECT 1 FROM public.competition_divisions d
       WHERE d.id = v_id AND d.competition_id = p_competition_id
         AND (d.approval = 'approved' OR (d.approval = 'pending' AND d.created_by = v_actor))) THEN
      RAISE EXCEPTION 'That division was not found.';
    END IF;
    IF EXISTS (SELECT 1 FROM public.competition_entries e
                WHERE e.division_id = v_id AND e.member_id = p_member_id AND e.status = 'declined') THEN
      RAISE EXCEPTION 'The academy declined this entry. Contact the academy if it is a mistake.';
    END IF;
    INSERT INTO public.competition_entries (competition_id, division_id, member_id, status, added_by)
    VALUES (p_competition_id, v_id, p_member_id, 'waiting', v_actor)
    ON CONFLICT (division_id, member_id) DO NOTHING;
    GET DIAGNOSTICS v_one = ROW_COUNT;
    v_n := v_n + v_one;
  END LOOP;

  IF v_n > 0 OR v_new IS NOT NULL THEN
    SELECT CASE WHEN m.account_id = v_actor THEN 'says they compete in'
                ELSE 'says ' || split_part(btrim(m.full_name), ' ', 1) || ' competes in' END
      INTO v_name FROM public.members m WHERE m.id = p_member_id;
    PERFORM public.news_notify_staff_claim(v_name, p_competition_id);
  END IF;
  RETURN v_n;
END;
$$;

-- The athlete's own result, with an optional proof photo (uploaded to competition-proofs/<own id>/)
-- or link. It waits for staff, and counts only once confirmed; after that only staff change it.
CREATE OR REPLACE FUNCTION public.member_set_competition_result(p_entry_id uuid, p_result text,
                                                               p_proof_path text DEFAULT NULL, p_proof_url text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_entry public.competition_entries%ROWTYPE;
BEGIN
  SELECT * INTO v_entry FROM public.competition_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND OR NOT public.can_manage_member(v_entry.member_id) OR NOT public.can_join_competitions(v_actor) THEN
    RAISE EXCEPTION 'That entry was not found.';
  END IF;
  IF v_entry.status = 'declined' THEN
    RAISE EXCEPTION 'The academy declined this entry.';
  END IF;
  IF v_entry.result_status = 'confirmed' THEN
    RAISE EXCEPTION 'The academy already confirmed this result. Contact the academy to change it.';
  END IF;
  IF p_result IS NOT NULL AND p_result NOT IN ('gold', 'silver', 'bronze', 'participated') THEN
    RAISE EXCEPTION 'Pick Gold, Silver, Bronze or Participated.';
  END IF;
  UPDATE public.competition_entries
     SET result = p_result,
         result_status = CASE WHEN p_result IS NULL THEN NULL ELSE 'waiting' END,
         result_added_by = CASE WHEN p_result IS NULL THEN NULL ELSE v_actor END,
         proof_path = CASE WHEN p_result IS NULL THEN NULL ELSE public.competition_proof_ref(p_proof_path, false) END,
         proof_url = CASE WHEN p_result IS NULL THEN NULL ELSE public.news_clean_url(p_proof_url) END
   WHERE id = p_entry_id;
  IF p_result IS NOT NULL THEN
    PERFORM public.news_notify_staff_claim('entered a result for', v_entry.competition_id);
  END IF;
END;
$$;

-- A waiting entry may be withdrawn by the athlete (or guardian); a confirmed one only staff remove.
CREATE OR REPLACE FUNCTION public.member_withdraw_competition_entry(p_entry_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_entry public.competition_entries%ROWTYPE;
BEGIN
  SELECT * INTO v_entry FROM public.competition_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND OR NOT public.can_manage_member(v_entry.member_id) THEN
    RAISE EXCEPTION 'That entry was not found.';
  END IF;
  IF v_entry.status <> 'waiting' THEN
    RAISE EXCEPTION 'Only a waiting entry can be withdrawn. Contact the academy to remove it.';
  END IF;
  DELETE FROM public.competition_entries WHERE id = p_entry_id;
END;
$$;

-- 10. Reads

-- One item as a card (and with p_detail its body and featured people). p_portal = the portal's rules.
CREATE OR REPLACE FUNCTION public.news_item_json(p_item_id uuid, p_portal boolean, p_detail boolean)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT jsonb_build_object(
    'id', i.id, 'kind', i.kind, 'title', i.title, 'slug', i.slug, 'summary', i.summary,
    'cover_image_url', coalesce(i.cover_image_url, c.poster_url), 'audience', i.audience,
    'publish_at', i.publish_at, 'starts_at', i.starts_at, 'ends_at', i.ends_at, 'venue', i.venue,
    'external_url', i.external_url, 'special_class_id', i.special_class_id,
    'competition', CASE WHEN c.id IS NOT NULL THEN jsonb_build_object(
      'id', c.id, 'name', c.name, 'organiser', c.organiser, 'level', c.level, 'starts_on', c.starts_on,
      'ends_on', c.ends_on, 'venue', c.venue, 'city', c.city, 'registration_url', c.registration_url,
      'registration_deadline', c.registration_deadline, 'fee_text', c.fee_text, 'rules_url', c.rules_url,
      'poster_url', c.poster_url, 'athlete_count', public.competition_athlete_count(c.id))
      || CASE WHEN p_detail THEN jsonb_build_object('description', c.description) ELSE '{}'::jsonb END
    END)
  || CASE WHEN p_detail THEN jsonb_build_object(
       'body', i.body,
       -- Featured people: never one whose consent is off, never one the admin left unnamed; Public items
       -- name adults as "Budi S." and never a child; Members-only items follow the portal's name rule.
       'people', coalesce((
         SELECT jsonb_agg(p.name ORDER BY p.name)
           FROM (SELECT CASE
                          WHEN i.audience = 'public' OR NOT p_portal THEN public.news_public_name(t.member_id)
                          WHEN public.news_member_is_child(t.member_id) THEN
                            CASE WHEN public.can_manage_member(t.member_id) THEN btrim(m.full_name)
                                 WHEN EXISTS (SELECT 1 FROM public.consent_records cr
                                               WHERE cr.member_id = t.member_id AND cr.consent_type = 'public_recognition'
                                                 AND cr.withdrawn_at IS NULL)
                                   THEN split_part(btrim(m.full_name), ' ', 1) END
                          WHEN public.news_name_visible(t.member_id, auth.uid()) THEN btrim(m.full_name)
                        END AS name
                   FROM public.news_item_tags t
                   JOIN public.members m ON m.id = t.member_id
                  WHERE t.item_id = i.id AND t.show_name AND public.member_photo_consent_ok(t.member_id)) p
          WHERE p.name IS NOT NULL), '[]'::jsonb))
     ELSE '{}'::jsonb END
  FROM public.news_items i
  LEFT JOIN public.competitions c ON c.id = i.competition_id
  WHERE i.id = p_item_id;
$$;

-- The list behind /news, the carousel and the portal's News & Events. p_kind narrows to one kind;
-- p_when = 'upcoming' (events / competitions not over yet, nearest first), 'past', or 'all' (newest first).
-- Announcements are not listed.
CREATE OR REPLACE FUNCTION public.news_list(p_portal boolean, p_kind text, p_when text, p_limit integer, p_offset integer)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  WITH live AS (
    SELECT i.id, i.publish_at,
           CASE i.kind WHEN 'event' THEN (coalesce(i.ends_at, i.starts_at) AT TIME ZONE 'Asia/Jakarta')::date
                       WHEN 'competition' THEN coalesce(c.ends_on, c.starts_on) END AS ends_on,
           CASE i.kind WHEN 'event' THEN i.starts_at
                       WHEN 'competition' THEN c.starts_on::timestamp AT TIME ZONE 'Asia/Jakarta' END AS starts_at
      FROM public.news_items i
      LEFT JOIN public.competitions c ON c.id = i.competition_id
     WHERE i.kind <> 'announcement'
       AND public.news_is_live(i.status, i.publish_at)
       AND (i.audience = 'public' OR p_portal)
       AND (p_kind IS NULL OR i.kind = p_kind)
  ), picked AS (
    SELECT l.*,
           CASE WHEN coalesce(p_when, 'all') = 'upcoming' THEN row_number() OVER (ORDER BY l.starts_at ASC, l.publish_at DESC)
                ELSE row_number() OVER (ORDER BY l.publish_at DESC) END AS pos
      FROM live l
     WHERE CASE coalesce(p_when, 'all')
             WHEN 'upcoming' THEN l.ends_on >= public.jakarta_today()
             WHEN 'past' THEN l.ends_on IS NULL OR l.ends_on < public.jakarta_today()
             ELSE true END
  )
  SELECT coalesce(jsonb_agg(public.news_item_json(p.id, p_portal, false) ORDER BY p.pos), '[]'::jsonb)
    FROM (SELECT * FROM picked
           ORDER BY pos
           LIMIT least(greatest(coalesce(p_limit, 50), 1), 200)
          OFFSET greatest(coalesce(p_offset, 0), 0)) p;
$$;

CREATE OR REPLACE FUNCTION public.get_public_news(p_kind text DEFAULT NULL, p_when text DEFAULT 'all',
                                                  p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.news_list(false, p_kind, p_when, p_limit, p_offset);
$$;

COMMENT ON FUNCTION public.get_public_news(text, text, integer, integer) IS
  'Public News & Events list: live Public items only, never announcements, athlete counts only.';

CREATE OR REPLACE FUNCTION public.get_portal_news(p_kind text DEFAULT NULL, p_when text DEFAULT 'all',
                                                  p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  RETURN public.news_list(true, p_kind, p_when, p_limit, p_offset);
END;
$$;

COMMENT ON FUNCTION public.get_portal_news(text, text, integer, integer) IS
  'Portal News & Events list: live Public and Members-only items for a signed-in member or coach.';

-- One Public item by slug, or NULL (a Members-only slug is NULL here: the page asks a guest to sign in).
CREATE OR REPLACE FUNCTION public.get_public_news_item(p_slug text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.news_item_json(i.id, false, true)
    FROM public.news_items i
   WHERE i.slug = p_slug AND i.audience = 'public' AND public.news_is_live(i.status, i.publish_at);
$$;

-- Whether a slug is a live Members-only item (so the public page asks a guest to sign in instead of 404).
CREATE OR REPLACE FUNCTION public.news_item_needs_sign_in(p_slug text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (SELECT 1 FROM public.news_items i
                  WHERE i.slug = p_slug AND i.audience = 'members' AND public.news_is_live(i.status, i.publish_at));
$$;

CREATE OR REPLACE FUNCTION public.get_portal_news_item(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  RETURN (SELECT public.news_item_json(i.id, true, true)
            FROM public.news_items i
           WHERE i.slug = p_slug AND public.news_is_live(i.status, i.publish_at));
END;
$$;

-- The announcement bar (public) and the portal ribbon: live items shown in the bar inside their window.
CREATE OR REPLACE FUNCTION public.news_bar(p_portal boolean)
RETURNS TABLE (id uuid, kind text, title text, summary text, slug text, bar_label text, special_class_id uuid,
               is_important boolean, bar_order integer, publish_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT i.id, i.kind, i.title, i.summary, i.slug, i.bar_label, i.special_class_id, i.is_important, i.bar_order, i.publish_at
    FROM public.news_items i
   WHERE i.in_bar
     AND public.news_is_live(i.status, i.publish_at)
     AND (i.audience = 'public' OR p_portal)
     AND (i.bar_starts_at IS NULL OR i.bar_starts_at <= now())
     AND (i.bar_ends_at IS NULL OR i.bar_ends_at > now())
   ORDER BY i.bar_order DESC, i.publish_at DESC
   LIMIT 10;
$$;

CREATE OR REPLACE FUNCTION public.get_public_announcements()
RETURNS TABLE (id uuid, kind text, title text, summary text, slug text, bar_label text, special_class_id uuid,
               is_important boolean, bar_order integer, publish_at timestamptz)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT * FROM public.news_bar(false);
$$;

CREATE OR REPLACE FUNCTION public.get_portal_announcements()
RETURNS TABLE (id uuid, kind text, title text, summary text, slug text, bar_label text, special_class_id uuid,
               is_important boolean, bar_order integer, publish_at timestamptz)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  RETURN QUERY SELECT * FROM public.news_bar(true);
END;
$$;

-- A competition in the portal: its data, divisions and athletes. Approved competitions (an
-- admin's or an approved member-added one), or one this person added and is still waiting.
-- Athletes: confirmed ones, plus the viewer's own and their children's at any status. Names by the portal
-- rule (news_name_visible; a child by first name only with public_recognition; a coach flagged); the
-- others are counted (hidden_members / hidden_children). A result shows once confirmed (the viewer's own
-- also while waiting).
CREATE OR REPLACE FUNCTION public.get_portal_competition(p_competition_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid   uuid := auth.uid();
  v_staff boolean;
  v_comp  public.competitions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  v_staff := public.can_write_admin_table(v_uid, 'competition_entries');
  SELECT * INTO v_comp FROM public.competitions WHERE id = p_competition_id;
  IF NOT FOUND OR NOT (v_comp.approval = 'approved' OR v_staff
                       OR (v_comp.approval = 'pending' AND v_comp.created_by = v_uid)) THEN
    RETURN NULL;
  END IF;

  RETURN (
    WITH ent AS (
      SELECT e.id, e.division_id, e.member_id, e.status, e.result, e.result_status,
             m.full_name, public.news_member_is_child(m.id) AS is_child,
             public.can_manage_member(m.id) AS mine,
             EXISTS (SELECT 1 FROM public.coaches co WHERE co.user_id = m.account_id AND co.is_active) AS is_coach
        FROM public.competition_entries e
        JOIN public.members m ON m.id = e.member_id
       WHERE e.competition_id = v_comp.id
    ), shown AS (
      SELECT ent.*,
             CASE
               WHEN mine OR v_staff THEN btrim(full_name)
               WHEN is_coach THEN btrim(full_name)
               WHEN is_child THEN CASE WHEN EXISTS (
                      SELECT 1 FROM public.consent_records cr
                       WHERE cr.member_id = ent.member_id AND cr.consent_type = 'public_recognition'
                         AND cr.withdrawn_at IS NULL) THEN split_part(btrim(full_name), ' ', 1) END
               WHEN public.news_name_visible(member_id, v_uid) THEN btrim(full_name)
             END AS name
        FROM ent
       WHERE status = 'confirmed' OR mine
    ), divs AS (
      SELECT d.id, d.format, d.belt, d.age_group, d.weight_class, d.approval,
             public.competition_division_label(d.format, d.belt, d.age_group, d.weight_class) AS label
        FROM public.competition_divisions d
       WHERE d.competition_id = v_comp.id
         AND (d.approval = 'approved' OR v_staff OR (d.approval = 'pending' AND d.created_by = v_uid))
    )
    SELECT jsonb_build_object(
      'id', v_comp.id, 'name', v_comp.name, 'organiser', v_comp.organiser, 'level', v_comp.level,
      'starts_on', v_comp.starts_on, 'ends_on', v_comp.ends_on, 'venue', v_comp.venue, 'city', v_comp.city,
      'registration_url', v_comp.registration_url, 'registration_deadline', v_comp.registration_deadline,
      'fee_text', v_comp.fee_text, 'rules_url', v_comp.rules_url, 'poster_url', v_comp.poster_url,
      'description', v_comp.description, 'origin', v_comp.origin, 'approval', v_comp.approval,
      'athlete_count', public.competition_athlete_count(v_comp.id),
      'item_slug', (SELECT i.slug FROM public.news_items i
                     WHERE i.competition_id = v_comp.id AND i.kind = 'competition'
                       AND public.news_is_live(i.status, i.publish_at)
                     ORDER BY i.publish_at DESC LIMIT 1),
      'divisions', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
                 'id', dv.id, 'label', dv.label, 'format', dv.format, 'belt', dv.belt, 'age_group', dv.age_group,
                 'weight_class', dv.weight_class, 'approval', dv.approval,
                 'athletes', coalesce((
                   SELECT jsonb_agg(jsonb_build_object(
                            'entry_id', CASE WHEN s.mine OR v_staff THEN s.id END,
                            'name', s.name, 'is_coach', s.is_coach, 'is_mine', s.mine,
                            'status', CASE WHEN s.mine OR v_staff THEN s.status ELSE 'confirmed' END,
                            'result', CASE WHEN s.result_status = 'confirmed' OR s.mine OR v_staff THEN s.result END,
                            'result_status', CASE WHEN s.mine OR v_staff THEN s.result_status
                                                  WHEN s.result_status = 'confirmed' THEN 'confirmed' END)
                          ORDER BY s.mine DESC, s.name)
                     FROM shown s WHERE s.division_id = dv.id AND s.name IS NOT NULL), '[]'::jsonb),
                 'hidden_members', (SELECT count(*) FROM shown s WHERE s.division_id = dv.id AND s.name IS NULL AND NOT s.is_child),
                 'hidden_children', (SELECT count(*) FROM shown s WHERE s.division_id = dv.id AND s.name IS NULL AND s.is_child))
               ORDER BY dv.format, dv.belt, dv.age_group, dv.weight_class)
          FROM divs dv), '[]'::jsonb))
  );
END;
$$;

-- The entries of the people this account manages (self, verified children), for Achievements and the
-- I'm competing dialog: every status, with the result's status.
CREATE OR REPLACE FUNCTION public.get_my_competition_entries()
RETURNS TABLE (entry_id uuid, competition_id uuid, competition_name text, starts_on date, ends_on date, city text,
               competition_approval text, division_id uuid, division_label text, member_id uuid, athlete_name text,
               status text, decline_reason text, result text, result_status text, proof_path text, proof_url text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Your session has expired. Please sign in again.';
  END IF;
  RETURN QUERY
    SELECT e.id, c.id, c.name, c.starts_on, c.ends_on, c.city, c.approval, d.id,
           public.competition_division_label(d.format, d.belt, d.age_group, d.weight_class),
           m.id, btrim(m.full_name), e.status, e.decline_reason, e.result, e.result_status, e.proof_path, e.proof_url
      FROM public.competition_entries e
      JOIN public.competitions c ON c.id = e.competition_id
      JOIN public.competition_divisions d ON d.id = e.division_id
      JOIN public.members m ON m.id = e.member_id
     WHERE public.can_manage_member(e.member_id)
     ORDER BY c.starts_on DESC, d.format, d.belt;
END;
$$;

-- 11. Grants

-- Internal helpers: no client calls them.
REVOKE ALL ON FUNCTION public.news_member_is_child(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.member_photo_consent_ok(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_tag_refusal(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_public_name(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_name_visible(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.can_join_competitions(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.competition_athlete_count(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.competition_proof_ref(text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_log(text, text, uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_item_consent_blocker(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_member_recipients() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_dispatch_item(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_notify_entry(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_notify_staff_claim(text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.publish_due_news_items() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_move_division_entries(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_entry_target_refusal(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_item_json(uuid, boolean, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_list(boolean, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.news_bar(boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_news_item_defaults() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_news_item_tag_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_competition_defaults() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_competition_division_defaults() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_competition_entry_defaults() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_news_item_after() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_competition_after() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_competition_division_after() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_competition_entry_after() FROM PUBLIC, anon, authenticated;

-- Pure label helpers, harmless to anyone.
GRANT EXECUTE ON FUNCTION public.news_is_live(text, timestamptz) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.competition_division_label(text, text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.competition_result_label(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.news_kind_label(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.news_slug_base(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.news_clean_url(text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.news_bulk_on() FROM PUBLIC, anon, authenticated;

-- Public reads: guests and signed-in people.
REVOKE ALL ON FUNCTION public.get_public_news(text, text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_news(text, text, integer, integer) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_public_news_item(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_news_item(text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.news_item_needs_sign_in(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.news_item_needs_sign_in(text) TO anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.get_public_announcements() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_announcements() TO anon, authenticated, service_role;

-- Signed-in only: portal reads, member writes, staff writes (each checks who calls).
DO $grants$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.get_portal_news(text, text, integer, integer)',
    'public.get_portal_news_item(text)',
    'public.get_portal_announcements()',
    'public.get_portal_competition(uuid)',
    'public.get_my_competition_entries()',
    'public.member_add_competition(jsonb)',
    'public.member_claim_competition_entries(uuid, uuid, uuid[], jsonb)',
    'public.member_set_competition_result(uuid, text, text, text)',
    'public.member_withdraw_competition_entry(uuid)',
    'public.admin_save_news_item(uuid, jsonb)',
    'public.admin_set_news_item_status(uuid, text, timestamptz)',
    'public.admin_delete_news_item(uuid)',
    'public.admin_save_competition(uuid, jsonb)',
    'public.admin_delete_competition(uuid)',
    'public.admin_save_competition_division(uuid, uuid, jsonb)',
    'public.admin_delete_competition_division(uuid)',
    'public.admin_review_competition(uuid, text, uuid)',
    'public.admin_review_competition_division(uuid, text, uuid)',
    'public.admin_add_competition_entry(uuid, uuid, uuid)',
    'public.admin_decide_competition_entry(uuid, text, text)',
    'public.admin_set_competition_result(uuid, text, text, text)',
    'public.admin_remove_competition_entry(uuid)',
    'public.admin_news_attention()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', f);
  END LOOP;
END
$grants$;

-- 12. Announcements → announcement items

-- The copy is not a staff action: its log trigger is off while it runs.
ALTER TABLE public.news_items DISABLE TRIGGER trg_news_item_after;

INSERT INTO public.news_items (kind, title, summary, audience, status, publish_at, in_bar, bar_starts_at, bar_ends_at,
                               bar_label, bar_order, special_class_id, legacy_announcement_id, created_by, created_at)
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
       a.special_class_id,
       a.id,
       (SELECT u.id FROM public.users u WHERE u.id = a.created_by),
       a.created_at
  FROM public.announcements a
 WHERE a.is_active AND a.archived_at IS NULL AND (a.expires_at IS NULL OR a.expires_at > now())
ON CONFLICT DO NOTHING;

ALTER TABLE public.news_items ENABLE TRIGGER trg_news_item_after;

-- A special class writes its announcement item (and its announcements row).
-- Body as in the baseline, plus the item.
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
    UPDATE public.announcements
       SET expires_at = least(v_ends, now()), updated_at = now()
     WHERE special_class_id = r.id
       AND (starts_at IS NULL OR starts_at < least(v_ends, now()));
    UPDATE public.news_items
       SET bar_ends_at = least(v_ends, now())
     WHERE special_class_id = r.id
       AND (bar_starts_at IS NULL OR bar_starts_at < least(v_ends, now()));
    RETURN;
  END IF;

  INSERT INTO public.announcements
    (title, content, priority_label, display_order, is_active, starts_at, expires_at, special_class_id)
  VALUES
    (left(v_title, 200),
     coalesce(nullif(btrim(r.description), ''), r.title),
     'Special Class', 0, true, NULL, v_ends, r.id)
  ON CONFLICT (special_class_id) DO UPDATE
     SET title      = EXCLUDED.title,
         content    = EXCLUDED.content,
         expires_at = EXCLUDED.expires_at,
         updated_at = now();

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

-- 13. Storage: proof photos

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('competition-proofs', 'competition-proofs', false, 10485760,
        ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Members upload own competition proofs" ON storage.objects;
CREATE POLICY "Members upload own competition proofs" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'competition-proofs' AND (storage.foldername(name))[1] = (select auth.uid())::text);

DROP POLICY IF EXISTS "Members view own competition proofs" ON storage.objects;
CREATE POLICY "Members view own competition proofs" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'competition-proofs' AND (storage.foldername(name))[1] = (select auth.uid())::text);

DROP POLICY IF EXISTS "Staff view competition proofs" ON storage.objects;
CREATE POLICY "Staff view competition proofs" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'competition-proofs' AND public.can_write_admin_table((select auth.uid()), 'competition_entries'));

DROP POLICY IF EXISTS "Admin deletes competition proofs" ON storage.objects;
CREATE POLICY "Admin deletes competition proofs" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'competition-proofs' AND public.is_admin_account((select auth.uid())));
