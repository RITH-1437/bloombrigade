-- Bloom Brigade: Backfill all auth.users into public.player_saves + auto-create row on signup
-- Run this once in Supabase Dashboard -> SQL Editor.

-- 1. Backfill any user in auth.users who does not yet have a row in public.player_saves
INSERT INTO public.player_saves (user_id, display_name, email, avatar_url, save_data)
SELECT
  u.id,
  COALESCE(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name', split_part(u.email, '@', 1)),
  u.email,
  COALESCE(u.raw_user_meta_data ->> 'avatar_url', u.raw_user_meta_data ->> 'picture'),
  '{}'::jsonb
FROM auth.users AS u
LEFT JOIN public.player_saves AS ps ON ps.user_id = u.id
WHERE ps.user_id IS NULL
ON CONFLICT (user_id) DO NOTHING;

-- 2. Auto-create a player_saves row the instant any new user signs in (stored in private schema)
CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.handle_new_player()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.player_saves (user_id, display_name, email, avatar_url, save_data)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', split_part(NEW.email, '@', 1)),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', NEW.raw_user_meta_data ->> 'picture'),
    '{}'::jsonb
  )
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.handle_new_player() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created_player_save ON auth.users;
CREATE TRIGGER on_auth_user_created_player_save
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.handle_new_player();
