-- Bloom Brigade: Add player identity columns to public.player_saves
-- Run this once in Supabase Dashboard -> SQL Editor.
-- Note: display_name / email / avatar_url are for visibility only (never used for authorization).

ALTER TABLE public.player_saves
  ADD COLUMN IF NOT EXISTS display_name text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS avatar_url text;

-- Backfill existing rows from auth.users so current players show up immediately
UPDATE public.player_saves AS ps
SET
  display_name = COALESCE(
    u.raw_user_meta_data ->> 'full_name',
    u.raw_user_meta_data ->> 'name',
    split_part(u.email, '@', 1)
  ),
  email = u.email,
  avatar_url = COALESCE(
    u.raw_user_meta_data ->> 'avatar_url',
    u.raw_user_meta_data ->> 'picture'
  )
FROM auth.users AS u
WHERE ps.user_id = u.id;
