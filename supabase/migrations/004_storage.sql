-- =============================================================================
-- Sala do Templo (time-chamber) — 004_storage.sql
-- Bucket question-images com leitura publica e escrita restrita ao ADMIN
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'question-images',
  'question-images',
  TRUE,
  5242880,
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.private_is_admin_storage_request()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $fn$
DECLARE
  v_headers JSONB;
  v_token TEXT;
BEGIN
  v_headers := COALESCE(
    NULLIF(current_setting('request.headers', TRUE), ''),
    '{}'
  )::JSONB;
  v_token := trim(COALESCE(v_headers ->> 'x-session-token', ''));

  IF length(v_token) = 0 THEN
    RETURN FALSE;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_sessions s
    JOIN public.users u ON u.id = s.user_id
    WHERE s.token = v_token
      AND s.expires_at > now()
      AND u.active = TRUE
      AND u.role = 'ADMIN'
  );
END;
$fn$;

REVOKE ALL ON FUNCTION public.private_is_admin_storage_request() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.private_is_admin_storage_request() TO anon, authenticated;

DROP POLICY IF EXISTS "question_images_public_read" ON storage.objects;
CREATE POLICY "question_images_public_read"
  ON storage.objects
  FOR SELECT
  TO anon, authenticated
  USING (bucket_id = 'question-images');

DROP POLICY IF EXISTS "question_images_admin_insert" ON storage.objects;
CREATE POLICY "question_images_admin_insert"
  ON storage.objects
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    bucket_id = 'question-images'
    AND public.private_is_admin_storage_request()
  );

DROP POLICY IF EXISTS "question_images_admin_update" ON storage.objects;
CREATE POLICY "question_images_admin_update"
  ON storage.objects
  FOR UPDATE
  TO anon, authenticated
  USING (
    bucket_id = 'question-images'
    AND public.private_is_admin_storage_request()
  )
  WITH CHECK (
    bucket_id = 'question-images'
    AND public.private_is_admin_storage_request()
  );

DROP POLICY IF EXISTS "question_images_admin_delete" ON storage.objects;
CREATE POLICY "question_images_admin_delete"
  ON storage.objects
  FOR DELETE
  TO anon, authenticated
  USING (
    bucket_id = 'question-images'
    AND public.private_is_admin_storage_request()
  );
