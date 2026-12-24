-- A homepage section with no `page_content` row has no place in the saved order, so the
-- homepage puts it last, just above the footer (Index.tsx, mergeSectionOrder). The carousel
-- belongs near the top: this gives it a row right after Schedule and moves the sections below
-- down one place. It can be moved or hidden in Admin → Homepage like any other.
--
-- Content stays empty: the page falls back to COMING_UP_SECTION_FALLBACKS
-- (src/lib/homepageSectionFallbacks.ts). A database without a homepage Schedule row (a fresh
-- one) gets nothing here, and the section simply shows last.

DO $$
DECLARE
  v_after integer;
BEGIN
  IF EXISTS (SELECT 1 FROM public.page_content WHERE page_slug = 'homepage' AND section_key = 'coming_up') THEN
    RETURN;
  END IF;

  SELECT "order" INTO v_after
    FROM public.page_content
   WHERE page_slug = 'homepage' AND section_key = 'schedule' AND "order" IS NOT NULL
   LIMIT 1;
  IF v_after IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.page_content
     SET "order" = "order" + 1
   WHERE page_slug = 'homepage' AND "order" > v_after;

  INSERT INTO public.page_content (page_slug, section_key, page_name, section_name, content, is_published, "order")
  VALUES ('homepage', 'coming_up', 'Homepage', 'Coming Up', '{}'::jsonb, true, v_after + 1);
END;
$$;
