'use client';

import { useEffect, useState, useCallback } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { loadAppState, saveUserProfile, saveCurrentPlan, clearAppState, markReturningUser } from '@/lib/storage';
import { loadUserProfile, loadActivePlan, loadPantryFromCloud, loadTreatsFromCloud, syncTreats, syncUserProfile, syncPlan } from '@/lib/supabaseStorage';
import { savePantry } from '@/lib/pantry';
import { restoreTreatsFromCloud, clearTreatsLocally } from '@/lib/thinkyTreats';
import { restoreTutorialsSeen } from '@/hooks/useTutorial';
import AuthScreen from '@/components/AuthScreen';
import OnboardingFlow from '@/components/OnboardingFlow';
import PlanView from '@/components/PlanView';
import WaitlistLanding from '@/components/WaitlistLanding';

type Screen = 'loading' | 'landing' | 'auth' | 'onboarding' | 'app';

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'linear-gradient(160deg, #f0fdf4 0%, #eff6ff 100%)' }}>
      <div className="text-center">
        <div className="text-6xl mb-4">💪</div>
        <h1 className="text-3xl font-black text-dem-green-600">Dem</h1>
        <p className="text-gray-500 mt-2 text-sm">Loading...</p>
      </div>
    </div>
  );
}

export default function Home() {
  const [screen,   setScreen]   = useState<Screen>('loading');
  const [authUser, setAuthUser] = useState<User | null>(null);

  // Pull cloud data into localStorage, then decide which screen to show.
  // Called on every successful auth (sign-in, sign-up, session restore).
  const bootstrap = useCallback(async (user: User) => {
    setAuthUser(user);
    markReturningUser();

    // Restore cloud data → localStorage. Use allSettled so a Supabase hiccup on one
    // call doesn't block the others or leave the user stuck on the loading screen.
    const [userResult, planResult, , pantryResult, treatsResult] = await Promise.allSettled([
      loadUserProfile(),
      loadActivePlan(),
      restoreTutorialsSeen(),
      loadPantryFromCloud(),
      loadTreatsFromCloud(),
    ]);
    const cloudUser   = userResult.status   === 'fulfilled' ? userResult.value   : null;
    const cloudPlan   = planResult.status   === 'fulfilled' ? planResult.value   : null;
    const cloudPantry = pantryResult.status === 'fulfilled' ? pantryResult.value : null;
    const cloudTreats = treatsResult.status === 'fulfilled' ? treatsResult.value : null;

    // Multi-device merge: pick whichever side (local cache vs. cloud) actually has
    // the more recent update_at timestamp instead of always trusting the cloud —
    // otherwise a device that's behind (e.g. was never signed out, or was reopened
    // after another device pushed newer changes) can silently clobber newer progress.
    if (cloudUser) {
      const localState = loadAppState();
      const localUser = localState.user;
      const cloudTime = cloudUser.updatedAt ? new Date(cloudUser.updatedAt).getTime() : 0;
      const localTime = localUser?.updatedAt ? new Date(localUser.updatedAt).getTime() : 0;
      const localIsNewer = !!localUser && localTime > cloudTime;
      const mergedUser = {
        ...(localIsNewer ? localUser! : cloudUser),
        // Streaks are monotonic ratchets — never let a recency pick lose progress
        longestStreak:    Math.max(cloudUser.longestStreak ?? 0,    localUser?.longestStreak ?? 0),
        historicalStreak: Math.max(cloudUser.historicalStreak ?? 0, localUser?.historicalStreak ?? 0),
      };
      saveUserProfile(mergedUser);
      // Push back up if local won, or a ratcheted streak advanced past what the cloud had
      const streakAdvanced = mergedUser.longestStreak > (cloudUser.longestStreak ?? 0)
        || mergedUser.historicalStreak > (cloudUser.historicalStreak ?? 0);
      if (localIsNewer || streakAdvanced) syncUserProfile(mergedUser).catch(() => {});
    }
    if (cloudPlan) {
      const localState = loadAppState();
      const localPlan = localState.currentPlan;
      const cloudTime = cloudPlan.updatedAt ? new Date(cloudPlan.updatedAt).getTime() : 0;
      const localTime = localPlan?.updatedAt ? new Date(localPlan.updatedAt).getTime() : 0;
      if (localPlan && localTime > cloudTime) {
        // Local device has newer, unsynced progress — push it up instead of discarding it
        syncPlan(localPlan).catch(() => {});
      } else {
        saveCurrentPlan(cloudPlan);
      }
    }
    if (cloudPantry) savePantry(cloudPantry);
    // Only swap treats if cloud actually returned data — avoids wiping local
    // treats when Supabase is paused/unreachable and cloudTreats comes back null.
    if (cloudTreats !== null) {
      clearTreatsLocally();
      restoreTreatsFromCloud(cloudTreats);
    }

    // Cloud plan is authoritative for new users, but fall back to local if
    // Supabase was paused/unreachable (cloudPlan null despite existing local data).
    const local = loadAppState();
    setScreen(cloudPlan ? 'app' : local.currentPlan ? 'app' : 'onboarding');
  }, []);

  const initAuth = useCallback(() => {
    // If local state already has a plan + user, show the app instantly while
    // auth verifies — avoids a full reload flash on resume. Always still run
    // bootstrap() in the background afterward: skipping it whenever local cache
    // existed used to mean a device that was force-quit and reopened (or just
    // never signed out) would never notice newer changes made on another device.
    const local = loadAppState();
    if (local.user && local.currentPlan) {
      setScreen('app');
    }
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setAuthUser(data.user);
        bootstrap(data.user);
      } else {
        setScreen('auth');
      }
    });
  }, [bootstrap]);

  const handleContinueToAlpha = useCallback(() => {
    localStorage.setItem('dem-skip-landing', 'true');
    setScreen('loading');
    initAuth();
  }, [initAuth]);

  useEffect(() => {
    // Show landing page until user explicitly continues to the app
    // DEV: waitlist bypassed for testing — re-enable before public launch
    if (false && !localStorage.getItem('dem-skip-landing')) {
      setScreen('landing');
      return;
    }

    // Check existing session on mount
    initAuth();

    // Only handle explicit sign-in / sign-out events — not INITIAL_SESSION
    // (initAuth() above already handles the session-restore case)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session?.user) {
        bootstrap(session.user);
      } else if (event === 'SIGNED_OUT') {
        clearAppState();
        setAuthUser(null);
        setScreen('auth');
      }
    });

    const syncOnUse = () => syncTreats().catch(() => {});
    window.addEventListener('treats-updated', syncOnUse);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('treats-updated', syncOnUse);
    };
  }, [bootstrap, initAuth]);

  if (screen === 'loading') return <LoadingScreen />;

  if (screen === 'landing') return <WaitlistLanding onContinueToAlpha={handleContinueToAlpha} />;

  if (screen === 'auth') {
    return <AuthScreen onAuth={user => bootstrap(user)} />;
  }

  if (screen === 'onboarding') {
    const userName = authUser?.user_metadata?.name || '';
    return (
      <OnboardingFlow
        userName={userName}
        onComplete={() => setScreen('app')}
      />
    );
  }

  return (
    <PlanView
      onReset={() => setScreen('onboarding')}
      onSignOut={async () => {
        await supabase.auth.signOut();
        // onAuthStateChange fires and handles clearAppState + screen reset
      }}
      authUserEmail={authUser?.email ?? ''}
      authUserName={authUser?.user_metadata?.name ?? ''}
    />
  );
}
