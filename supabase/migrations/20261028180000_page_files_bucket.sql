-- The `page-images` bucket accepts images only (5 MB), so page documents get
-- their own public bucket: PDF only, up to 20 MB. Public read, like `page-images` - the media
-- kit is meant to be downloaded by anyone. Only admins write, the same rule as
-- the page photos uploaded from Admin -> Pages.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('page-files', 'page-files', true, 20971520, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Admins can manage page files" ON storage.objects;
CREATE POLICY "Admins can manage page files" ON storage.objects
  AS PERMISSIVE FOR ALL TO authenticated
  USING ((bucket_id = 'page-files'::text) AND public.is_admin_account((SELECT auth.uid() AS uid)))
  WITH CHECK ((bucket_id = 'page-files'::text) AND public.is_admin_account((SELECT auth.uid() AS uid)));
