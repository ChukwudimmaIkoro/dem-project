import { AppState, UserProfile, ThreeDayPlan } from '@/types';

const STORAGE_KEY = 'dem-app-state';
const ENERGY_MODAL_KEY = 'dem-energy-modal-shown';
const AI_CACHE_KEY = 'dem-ai-cache';
const RETURNING_USER_KEY = 'dem-returning-user';

// Set once on first successful sign-in/sign-up and never cleared (not even by
// clearAppState on sign-out) — lets the auth screen default to Sign In instead of
// Sign Up when this device has an account history, rather than always assuming new.
export function markReturningUser(): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(RETURNING_USER_KEY, 'true');
}

export function isReturningUser(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(RETURNING_USER_KEY) === 'true';
}

export interface CachedRecipe {
  name: string;
  tagline: string;
  prepTime: string;
  ingredients: { item: string; amount: string }[];
  steps: string[];
  nutrition: { protein: string; carbs: string; fats: string; calories: string };
  tip: string;
}

export interface CachedInsight {
  trend: 'improving' | 'stable' | 'declining' | 'insufficient_data';
  insight: string;
  patientMessage: string;
  careNote: string;
  alerts: { severity: string; type: string; message: string; recommendation: string }[];
}

export interface CachedExerciseCoach {
  cue: string;
  steps: string[];
  formTips: string[];
  modification: string;
  searchQuery: string;
}

export interface CachedMentalityGuide {
  rationale: string;
  steps: string[];
  noticePrompt: string;
  whenToUse: string;
}

export interface AICache {
  planId: string;
  recipes: Record<string, CachedRecipe>;
  insights: Record<string, CachedInsight>;
  exercises: Record<string, CachedExerciseCoach>;
  mentality?: Record<string, CachedMentalityGuide>;
}

// App State
export function loadAppState(): AppState {
  if (typeof window === 'undefined') return getDefaultState();
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : getDefaultState();
  } catch { return getDefaultState(); }
}

export function saveAppState(state: AppState): void {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch (e) { console.error('Error saving app state:', e); }
}

function getDefaultState(): AppState {
  return { user: null, currentPlan: null, hasCompletedOnboarding: false };
}

export function saveUserProfile(user: UserProfile): void {
  const state = loadAppState();
  state.user = user;
  state.hasCompletedOnboarding = true;
  saveAppState(state);
}

export function saveCurrentPlan(plan: ThreeDayPlan): void {
  const state = loadAppState();
  state.currentPlan = plan;
  saveAppState(state);
}

export function updatePlan(updater: (plan: ThreeDayPlan) => ThreeDayPlan): void {
  const state = loadAppState();
  if (state.currentPlan) {
    state.currentPlan = updater(state.currentPlan);
    saveAppState(state);
  }
}

// Energy Modal
export function saveEnergyModalShown(dayNumber: number): void {
  if (typeof window === 'undefined') return;
  try {
    const stored = localStorage.getItem(ENERGY_MODAL_KEY);
    const shown = stored ? JSON.parse(stored) : {};
    shown[dayNumber] = true;
    localStorage.setItem(ENERGY_MODAL_KEY, JSON.stringify(shown));
  } catch (e) { console.error(e); }
}

export function hasShownEnergyModal(dayNumber: number): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const stored = localStorage.getItem(ENERGY_MODAL_KEY);
    const shown = stored ? JSON.parse(stored) : {};
    return !!shown[dayNumber];
  } catch { return false; }
}

// AI Cache
function getEmptyCache(): AICache {
  const state = loadAppState();
  return { planId: state.currentPlan?.id ?? '', recipes: {}, insights: {}, exercises: {} };
}

function loadAICache(): AICache {
  if (typeof window === 'undefined') return getEmptyCache();
  try {
    const stored = localStorage.getItem(AI_CACHE_KEY);
    if (!stored) return getEmptyCache();
    const cache: AICache = JSON.parse(stored);
    const currentPlanId = loadAppState().currentPlan?.id ?? '';
    if (cache.planId !== currentPlanId) {
      localStorage.removeItem(AI_CACHE_KEY);
      return getEmptyCache();
    }
    return cache;
  } catch { return getEmptyCache(); }
}

function saveAICache(cache: AICache): void {
  if (typeof window === 'undefined') return;
  try { localStorage.setItem(AI_CACHE_KEY, JSON.stringify(cache)); }
  catch (e) { console.error('Error saving AI cache:', e); }
}

export function getCachedRecipe(dayNumber: number, mealType: string): CachedRecipe | null {
  return loadAICache().recipes[`${dayNumber}-${mealType}`] ?? null;
}

export function setCachedRecipe(dayNumber: number, mealType: string, recipe: CachedRecipe): void {
  const cache = loadAICache();
  cache.recipes[`${dayNumber}-${mealType}`] = recipe;
  saveAICache(cache);
}

export function getCachedInsight(dayNumber: number): CachedInsight | null {
  return loadAICache().insights[`${dayNumber}`] ?? null;
}

export function setCachedInsight(dayNumber: number, insight: CachedInsight): void {
  const cache = loadAICache();
  cache.insights[`${dayNumber}`] = insight;
  saveAICache(cache);
}

export function getCachedExerciseCoach(exerciseId: string, energyLevel: string): CachedExerciseCoach | null {
  const cache = loadAICache();
  return (cache.exercises ?? {})[`${exerciseId}-${energyLevel}`] ?? null;
}

export function setCachedExerciseCoach(exerciseId: string, energyLevel: string, coaching: CachedExerciseCoach): void {
  const cache = loadAICache();
  if (!cache.exercises) cache.exercises = {};
  cache.exercises[`${exerciseId}-${energyLevel}`] = coaching;
  saveAICache(cache);
}

export function getCachedMentalityGuide(checkId: string, energyLevel: string): CachedMentalityGuide | null {
  const cache = loadAICache();
  return (cache.mentality ?? {})[`${checkId}-${energyLevel}`] ?? null;
}

export function setCachedMentalityGuide(checkId: string, energyLevel: string, guide: CachedMentalityGuide): void {
  const cache = loadAICache();
  if (!cache.mentality) cache.mentality = {};
  cache.mentality[`${checkId}-${energyLevel}`] = guide;
  saveAICache(cache);
}

export function clearAppState(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(ENERGY_MODAL_KEY);
  // AI cache preserved intentionally — validated by planId on load
}

export function incrementUserStat(
  field: 'totalDaysCompleted' | 'totalRecipesGenerated' | 'totalExerciseTipsGenerated'
): void {
  const state = loadAppState();
  if (!state.user) return;
  state.user = { ...state.user, [field]: (state.user[field] ?? 0) + 1 };
  saveAppState(state);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('user-stat-updated'));
}