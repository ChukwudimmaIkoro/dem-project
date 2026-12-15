// Main Data Types:

export type EnergyLevel = 'low' | 'medium' | 'high';
export type FoodCategory = 'fruit' | 'vegetable' | 'grain' | 'protein' | 'dairy' | 'healthy-fat';

export interface Food {
  id: string;
  name: string;
  category: FoodCategory;
  emoji: string;
  mealTiming?: ('breakfast' | 'lunch' | 'dinner' | 'snack')[]; // Which meals this food is good for
}

export type ExerciseIntensity = 'light' | 'moderate' | 'intense';
export type ExerciseType = 'cardio' | 'strength' | 'flexibility' | 'rest';
export type MuscleGroup = 'lower' | 'upper' | 'core' | 'full' | 'cardio';

export interface Exercise {
  id: string;
  name: string;
  type: ExerciseType;
  intensity: ExerciseIntensity;
  muscleGroup: MuscleGroup;
  emoji: string;
  description: string;
  duration: string; // e.g. "20 min", "3 sets"
}

export type MentalityType = 'affirmation' | 'breathing' | 'reflection' | 'gratitude' | 'meditation';
export type MentalityPillar = 'mindfulness' | 'physical' | 'emotional' | 'sensory';

export type MentalityProtocol = 'CBT' | 'DBT' | 'Somatic' | 'Positive Psychology';

export interface MentalityCheck {
  id: string;
  type: MentalityType;
  pillar: MentalityPillar;
  protocol: MentalityProtocol;
  emoji: string;
  title: string;
  content: string;
  duration: string;
}


// User Data:

export type SubscriptionTier = 'basic' | 'plus' | 'premium';

export interface UserProfile {
  name: string;
  goals: string[];                 // goal IDs selected during onboarding
  selectedFoods: string[];         // food IDs; empty array = no preference (use all foods)
  selectedExercises: string[];     // exercise IDs; empty array = no preference
  selectedMentality: string[];     // mentality check IDs; empty array = no preference
  noFoodPreference?: boolean;      // true = skip food selection, rotate from full database
  noExercisePreference?: boolean;  // true = skip exercise selection
  noMentalityPreference?: boolean; // true = skip mentality selection
  longestStreak?: number;          // highest streak ever reached — never reset on streak loss
  historicalStreak?: number;       // highest total-completed-plan-cycles ever reached — permanent unlock for 5/7/14/30-day goals, never reset (mirrors longestStreak)
  demPlusHabit?: string;           // Dem+ single habit the user is building
  mascotItems?: string[];          // [hatId, eyewearId, badgeId] — any slot can be ''
  subscriptionTier?: SubscriptionTier;
  hasEverSubscribed?: boolean;     // true once user has had any paid subscription (for future permanent unlocks)
  hasWaitlisted?: boolean;         // true if user joined the waitlist (for future permanent unlocks)
  totalDaysCompleted?: number;
  totalRecipesGenerated?: number;
  totalExerciseTipsGenerated?: number;
  createdAt: string;
  updatedAt?: string;               // server-assigned recency timestamp — used to resolve multi-device sync conflicts, never set by client logic
}

// Plan Data:

export interface DietPlan {
  focus: string; //ex. "Balanced nutrition"
  meals: {
    breakfast: string[];
    lunch: string[];
    dinner: string[];
    snack?: string[];
  };
  macroBalance: {
    fruit: number;
    vegetable: number;
    grain: number;
    protein: number;
  };
}

export interface ExercisePlan {
  focus: string; // e.g., "Light cardio"
  exercises: Exercise[];
  totalDuration: string;
}

export interface MentalityPlan {
  check: MentalityCheck;
}

export interface DayPlan {
  dayNumber: number;
  date: string;
  energyLevel: EnergyLevel;
  energyLocked: boolean;   // true once all 3 pillars are completed — energy can't be changed
  diet: DietPlan;
  exercise: ExercisePlan;
  mentality: MentalityPlan;
  completed: {
    diet: boolean;
    exercise: boolean;
    mentality: boolean;
    habit?: boolean;
  };
}

export interface ThreeDayPlan {
  id: string;
  createdAt: string;
  startDate: string;                      // when the streak clock started (used for real-time day calc)
  planLength: 3 | 5 | 7 | 14 | 30;       // number of days in this streak
  days: DayPlan[];
  currentDay: number;
  streak: number;
  historicalStreak: number;               // total completed plan cycles
  carryOverStreak: number;                // total days carried over from all previous plans (for display)
  dummyCurrency: number;                  // placeholder for future monetization
  updatedAt?: string;                     // server-assigned recency timestamp — used to resolve multi-device sync conflicts, never set by client logic
}

// App State:

export interface AppState {
  user: UserProfile | null;
  currentPlan: ThreeDayPlan | null;
  hasCompletedOnboarding: boolean;
}