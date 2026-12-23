-- Bloom Brigade: Leaderboards table for Endless Survival and Daily Challenges
-- Primary key (board, user_id) stores each player's personal best per board.

CREATE TABLE IF NOT EXISTS public.leaderboards (
  board text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL DEFAULT 'Player',
  avatar_url text,
  score integer NOT NULL DEFAULT 0 CHECK (score >= 0),
  time_sec double precision NOT NULL DEFAULT 0 CHECK (time_sec >= 0),
  stage_id text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (board, user_id)
);

-- Indexes for fast top-N queries (endless: score desc, time desc; daily: score desc, time asc)
CREATE INDEX IF NOT EXISTS leaderboards_board_score_desc_time_desc_idx
  ON public.leaderboards (board, score DESC, time_sec DESC);

CREATE INDEX IF NOT EXISTS leaderboards_board_score_desc_time_asc_idx
  ON public.leaderboards (board, score DESC, time_sec ASC);

CREATE INDEX IF NOT EXISTS leaderboards_user_id_idx
  ON public.leaderboards (user_id);

-- Permissions: public read, authenticated write for own rows only
REVOKE ALL ON public.leaderboards FROM anon, public;
GRANT SELECT ON public.leaderboards TO anon, authenticated;
GRANT INSERT, UPDATE ON public.leaderboards TO authenticated;

-- Mandatory Row-Level Security (RLS)
ALTER TABLE public.leaderboards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Leaderboards are publicly readable" ON public.leaderboards;
CREATE POLICY "Leaderboards are publicly readable"
  ON public.leaderboards
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Users can insert own leaderboard entry" ON public.leaderboards;
CREATE POLICY "Users can insert own leaderboard entry"
  ON public.leaderboards
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own leaderboard entry" ON public.leaderboards;
CREATE POLICY "Users can update own leaderboard entry"
  ON public.leaderboards
  FOR UPDATE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id)
  WITH CHECK ((SELECT auth.uid()) = user_id);
