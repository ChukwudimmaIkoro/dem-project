// Supabase storage layer. Mirrors lib/storage.ts interface for authenticated users.

import { supabase } from './supabase';
import { UserProfile, ThreeDayPlan } from '@/types';
import {
  CachedRecipe, CachedInsight, CachedExerciseCoach,
  saveUserProfile as lsSaveUserProfile,
  saveCurrentPlan as lsSaveCurrentPlan,
} from './storage';
import { PantryItem, savePantry } from './pantry';
import { getTreatsCloudPayload, restoreTreatsFromCloud, TREATS_CLOUD_KEY } from './thinkyTreats';

// User profile

export async function syncUserProfile(user: UserProfile): Promise<string | null> {
  const { data: { user: authUser } } = await supabase.auth.getUser();
  if (!authUser) return null;

  const { data } = await supabase.from('user_profiles').upsert({
    id:                             authUser.id,
    name:                           user.name,
    goals:                          user.goals ?? [],
    selected_foods:                 user.selectedFoods ?? [],
    selected_exercises:             user.selectedExercises ?? [],
    selected_mentality:             user.selectedMentality ?? [],
    no_food_preference:             user.noFoodPreference ?? false,
    no_exercise_preference:         user.noExercisePreference ?? false,
    no_mentality_preference:        user.noMentalityPreference ?? false,
    longest_streak:                 user.longestStreak ?? 0,
    historical_streak:              user.historicalStreak ?? 0,
    dem_plus_habit:                 user.demPlusHabit ?? null,
    mascot_items:                   user.mascotItems ?? [],
    subscription_tier:              user.subscriptionTier ?? 'basic',
    total_days_completed:           user.totalDaysCompleted ?? 0,
    total_recipes_generated:        user.totalRecipesGenerated ?? 0,
    total_exercise_tips_generated:  user.totalExerciseTipsGenerated ?? 0,
    has_ever_subscribed:            user.hasEverSubscribed ?? false,
    has_waitlisted:                 user.hasWaitlisted ?? false,
    created_at:                     user.createdAt,
  }).select('updated_at').single();

  // Keep localStorage in sync too, stamped with the server's recency timestamp
  // so a later multi-device merge knows how fresh this copy actually is.
  const updatedAt = data?.updated_at ?? null;
  lsSaveUserProfile(updatedAt ? { ...user, updatedAt } : user);
  return updatedAt;
}

export async function loadUserProfile(): Promise<UserProfile | null> {
  const { data: { user: authUser } } = await supabase.auth.getUser();
  if (!authUser) return null;

  const { data } = await supabase
    .from('user_profiles')
    .select('*')
    .eq('id', authUser.id)
    .single();

  if (!data) return null;

  return {
    name:                        data.name,
    goals:                       data.goals ?? [],
    selectedFoods:               data.selected_foods ?? [],
    selectedExercises:           data.selected_exercises ?? [],
    selectedMentality:           data.selected_mentality ?? [],
    noFoodPreference:            data.no_food_preference ?? false,
    noExercisePreference:        data.no_exercise_preference ?? false,
    noMentalityPreference:       data.no_mentality_preference ?? false,
    longestStreak:               data.longest_streak ?? 0,
    historicalStreak:            data.historical_streak ?? 0,
    demPlusHabit:                data.dem_plus_habit ?? undefined,
    mascotItems:                 data.mascot_items ?? [],
    subscriptionTier:            data.subscription_tier ?? 'basic',
    totalDaysCompleted:          data.total_days_completed ?? 0,
    totalRecipesGenerated:       data.total_recipes_generated ?? 0,
    totalExerciseTipsGenerated:  data.total_exercise_tips_generated ?? 0,
    hasEverSubscribed:           data.has_ever_subscribed ?? false,
    hasWaitlisted:               data.has_waitlisted ?? false,
    createdAt:                   data.created_at,
    updatedAt:                   data.updated_at ?? undefined,
  };
}

// Plan

export async function syncPlan(plan: ThreeDayPlan): Promise<string | null> {
  const { data: { user: authUser } } = await supabase.auth.getUser();
  if (!authUser) return null;

  // Deactivate any previous active plans
  await supabase
    .from('user_plans')
    .update({ is_active: false })
    .eq('user_id', authUser.id)
    .eq('is_active', true)
    .neq('id', plan.id);

  const { data } = await supabase.from('user_plans').upsert({
    id:        plan.id,
    user_id:   authUser.id,
    plan_data: plan,
    is_active: true,
  }).select('updated_at').single();

  // Keep localStorage in sync, stamped with the server's recency timestamp
  const updatedAt = data?.updated_at ?? null;
  lsSaveCurrentPlan(updatedAt ? { ...plan, updatedAt } : plan);
  return updatedAt;
}

export async function deactivateCloudPlan(): Promise<void> {
  const { data: { user: authUser } } = await supabase.auth.getUser();
  if (!authUser) return;
  await supabase
    .from('user_plans')
    .update({ is_active: false })
    .eq('user_id', authUser.id)
    .eq('is_active', true);
}

export async function loadActivePlan(): Promise<ThreeDayPlan | null> {
  const { data: { user: authUser } } = await supabase.auth.getUser();
  if (!authUser) return null;

  const { data } = await supabase
    .from('user_plans')
    .select('plan_data, updated_at')
    .eq('user_id', authUser.id)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .single();

  if (!data) return null;
  return { ...(data.plan_data as ThreeDayPlan), updatedAt: data.updated_at ?? undefined };
}

// AI cache

async function getAuthUserId(): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser();
  return user?.id ?? null;
}

async function getCachedValue<T>(key: string): Promise<T | null> {
  const userId = await getAuthUserId();
  if (!userId) return null;

  const { data } = await supabase
    .from('ai_cache')
    .select('cache_value')
    .eq('user_id', userId)
    .eq('cache_key', key)
    .single();

  return data ? (data.cache_value as T) : null;
}

async function setCachedValue(key: string, value: object, planId?: string): Promise<void> {
  const userId = await getAuthUserId();
  if (!userId) return;

  await supabase.from('ai_cache').upsert({
    user_id:     userId,
    plan_id:     planId ?? null,
    cache_key:   key,
    cache_value: value,
  }, { onConflict: 'user_id,cache_key' });
}

// Recipe/insight cache keys are scoped by planId so a cached recipe from an old
// (expired or completed) plan never leaks into a new plan that happens to reuse the
// same dayNumber — e.g. returning after weeks of inactivity, where a fresh plan's
// "Day 1 breakfast" would otherwise show a stale cached recipe from the old plan.
// Exercise coaching is intentionally NOT plan-scoped: it's generic advice keyed by
// exercise + energy level, not tied to any specific day's ingredient pool, so reusing
// it across plans is correct and saves a treat.

export async function getCloudCachedRecipe(planId: string, dayNumber: number, mealType: string): Promise<CachedRecipe | null> {
  return getCachedValue<CachedRecipe>(`recipe-${planId}-${dayNumber}-${mealType}`);
}

export async function setCloudCachedRecipe(planId: string, dayNumber: number, mealType: string, recipe: CachedRecipe): Promise<void> {
  return setCachedValue(`recipe-${planId}-${dayNumber}-${mealType}`, recipe, planId);
}

export async function getCloudCachedInsight(planId: string, dayNumber: number): Promise<CachedInsight | null> {
  return getCachedValue<CachedInsight>(`insight-${planId}-${dayNumber}`);
}

export async function setCloudCachedInsight(planId: string, dayNumber: number, insight: CachedInsight): Promise<void> {
  return setCachedValue(`insight-${planId}-${dayNumber}`, insight, planId);
}

export async function getCloudCachedExercise(exerciseId: string, energyLevel: string): Promise<CachedExerciseCoach | null> {
  return getCachedValue<CachedExerciseCoach>(`exercise-${exerciseId}-${energyLevel}`);
}

export async function setCloudCachedExercise(exerciseId: string, energyLevel: string, coaching: CachedExerciseCoach): Promise<void> {
  return setCachedValue(`exercise-${exerciseId}-${energyLevel}`, coaching);
}

// Pantry

export async function syncPantry(items: PantryItem[]): Promise<void> {
  return setCachedValue('pantry-items', { items });
}

export async function loadPantryFromCloud(): Promise<PantryItem[] | null> {
  const result = await getCachedValue<{ items: PantryItem[] }>('pantry-items');
  return result?.items ?? null;
}

// Thinky Treats usage (synced so treats don't reset on new device/rebuild)

export async function syncTreats(): Promise<void> {
  return setCachedValue(TREATS_CLOUD_KEY, getTreatsCloudPayload());
}

export async function loadTreatsFromCloud(): Promise<{ date: string; used: number } | null> {
  return getCachedValue<{ date: string; used: number }>(TREATS_CLOUD_KEY);
}

// Migration: push localStorage data to Supabase on first sign-in
export async function migrateLocalDataToSupabase(
  localUser: UserProfile,
  localPlan: ThreeDayPlan,
): Promise<void> {
  await Promise.all([
    syncUserProfile(localUser),
    syncPlan(localPlan),
  ]);
}
