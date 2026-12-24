-- The screenshot's stored size gives the `<img>` its width/height, so the browser keeps the right
-- space before the file arrives and the page below it does not jump.
--
-- 1. Two nullable columns, written by Admin -> Testimonials when a screenshot is saved (read from
--   the uploaded file). A row without them still shows, without the reserved space.
-- 2. The three existing screenshots get their size here (read from the files); the match is on the
--   file name, so a database without them changes nothing.

ALTER TABLE public.testimonials
  ADD COLUMN IF NOT EXISTS screenshot_width integer,
  ADD COLUMN IF NOT EXISTS screenshot_height integer;

ALTER TABLE public.testimonials
  ADD CONSTRAINT testimonials_screenshot_size_check
  CHECK (
    (screenshot_width IS NULL AND screenshot_height IS NULL)
    -- IS NOT NULL spelled out: with one side NULL, `> 0` is NULL and a CHECK lets NULL pass.
    OR (screenshot_width IS NOT NULL AND screenshot_height IS NOT NULL
        AND screenshot_width > 0 AND screenshot_height > 0)
  );

COMMENT ON COLUMN public.testimonials.screenshot_width IS
  'Pixel width of screenshot_url, set when the screenshot is saved; gives the <img> its shape before it loads.';
COMMENT ON COLUMN public.testimonials.screenshot_height IS
  'Pixel height of screenshot_url, set with screenshot_width.';

UPDATE public.testimonials t
SET screenshot_width = v.w, screenshot_height = v.h
FROM (VALUES
  ('testimonials/1792488966939.webp', 1094, 293),
  ('testimonials/1792489011141.webp', 1093, 260),
  ('testimonials/1792489086497.webp', 1093, 378)
) AS v(file, w, h)
WHERE t.screenshot_url LIKE ('%/' || v.file)
  AND t.screenshot_width IS NULL;
