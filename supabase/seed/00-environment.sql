-- Local database only (supabase start / supabase db reset).
-- Database functions call the edge functions of this Docker stack, never the live project's.
-- `kong` is the API gateway's name inside the Docker network.
UPDATE public.app_environment
   SET value = 'http://kong:8000/functions/v1'
 WHERE key = 'edge_functions_url';
