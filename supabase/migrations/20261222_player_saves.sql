-- Bloom Brigade: Cloud Save table for Google Sign-In (Supabase Auth + RLS)
-- Run this once in Supabase Dashboard -> SQL Editor.

CREATE TABLE IF NOT EXISTS public.player_saves (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  save_data jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Expose table to authenticated role only (never anonymous)
REVOKE ALL ON public.player_saves FROM anon, public;
GRANT SELECT, INSERT, UPDATE ON public.player_saves TO authenticated;

-- Mandatory Row-Level Security (RLS)
ALTER TABLE public.player_saves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can read own save" ON public.player_saves;
CREATE POLICY "Users can read own save"
  ON public.player_saves
  FOR SELECT
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own save" ON public.player_saves;
CREATE POLICY "Users can insert own save"
  ON public.player_saves
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own save" ON public.player_saves;
CREATE POLICY "Users can update own save"
  ON public.player_saves
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
