-- Dem App - Supabase Schema

-- User profiles (extends auth.users)

CREATE TABLE IF NOT EXISTS user_profiles (
  id                      UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  name                    TEXT NOT NULL DEFAULT '',
  goals                   TEXT[] DEFAULT '{}',
  selected_foods          TEXT[] DEFAULT '{}',
  selected_exercises      TEXT[] DEFAULT '{}',
  selected_mentality      TEXT[] DEFAULT '{}',
  no_food_preference      BOOLEAN DEFAULT FALSE,
  no_exercise_preference  BOOLEAN DEFAULT FALSE,
  no_mentality_preference BOOLEAN DEFAULT FALSE,
  historical_streak       INTEGER DEFAULT 0,
  dummy_currency          INTEGER DEFAULT 0,
  longest_streak          INTEGER DEFAULT 0,
  tutorials_seen          TEXT[] DEFAULT '{}',
  dem_plus_habit                TEXT,
  mascot_items                  TEXT[] DEFAULT '{}',
  subscription_tier             TEXT DEFAULT 'basic',
  total_days_completed          INTEGER DEFAULT 0,
  total_recipes_generated       INTEGER DEFAULT 0,
  total_exercise_tips_generated INTEGER DEFAULT 0,
  has_ever_subscribed           BOOLEAN DEFAULT FALSE,
  has_waitlisted                BOOLEAN DEFAULT FALSE,
  created_at                    TIMESTAMPTZ DEFAULT NOW()
);

-- Run these on existing databases that predate the above columns:
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS dem_plus_habit TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS mascot_items TEXT[] DEFAULT '{}';
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS subscription_tier TEXT DEFAULT 'basic';
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS total_days_completed INTEGER DEFAULT 0;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS total_recipes_generated INTEGER DEFAULT 0;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS total_exercise_tips_generated INTEGER DEFAULT 0;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS has_ever_subscribed BOOLEAN DEFAULT FALSE;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS has_waitlisted BOOLEAN DEFAULT FALSE;
ALTER TABLE user_profiles ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own profile"
  ON user_profiles FOR SELECT
  USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON user_profiles FOR INSERT
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can update own profile"
  ON user_profiles FOR UPDATE
  USING (auth.uid() = id);

-- Plans (stored as JSONB)

CREATE TABLE IF NOT EXISTS user_plans (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  plan_data  JSONB NOT NULL,
  is_active  BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Run on existing databases that predate this column:
ALTER TABLE user_plans ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

CREATE INDEX IF NOT EXISTS user_plans_user_id_idx ON user_plans (user_id);
CREATE INDEX IF NOT EXISTS user_plans_active_idx  ON user_plans (user_id, is_active);

ALTER TABLE user_plans ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own plans"
  ON user_plans FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own plans"
  ON user_plans FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own plans"
  ON user_plans FOR UPDATE
  USING (auth.uid() = user_id);

-- AI cache

CREATE TABLE IF NOT EXISTS ai_cache (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  plan_id     UUID REFERENCES user_plans(id) ON DELETE CASCADE,
  cache_key   TEXT NOT NULL,
  cache_value JSONB NOT NULL,
  created_at  TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, cache_key)
);

CREATE INDEX IF NOT EXISTS ai_cache_user_key_idx ON ai_cache (user_id, cache_key);

ALTER TABLE ai_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own cache"
  ON ai_cache FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own cache"
  ON ai_cache FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own cache"
  ON ai_cache FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own cache"
  ON ai_cache FOR DELETE
  USING (auth.uid() = user_id);

-- Waitlist emails (stored server-side so signup trigger can check them)

CREATE TABLE IF NOT EXISTS waitlist_emails (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email      TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE waitlist_emails ENABLE ROW LEVEL SECURITY;
-- No client-facing policies — only accessible via service role key (API routes + trigger)

-- Auto-create profile row on sign-up, and mark has_waitlisted if email was on the list

CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.user_profiles (id, name, has_waitlisted)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'name', ''),
    EXISTS(SELECT 1 FROM public.waitlist_emails WHERE email = LOWER(NEW.email))
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- Auto-bump updated_at on every row update — multi-device sync (PlanView/page.tsx
-- bootstrap merge) compares this against the local copy's cached updated_at to decide
-- which side is newer, instead of blindly trusting whichever device wrote last.

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS user_profiles_set_updated_at ON user_profiles;
CREATE TRIGGER user_profiles_set_updated_at
  BEFORE UPDATE ON user_profiles
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS user_plans_set_updated_at ON user_plans;
CREATE TRIGGER user_plans_set_updated_at
  BEFORE UPDATE ON user_plans
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
