const PANTRY_KEY           = 'dem-pantry';
const PANTRY_HIGHLIGHT_KEY = 'dem-pantry-highlight';

export function getPantryHighlight(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(PANTRY_HIGHLIGHT_KEY) === 'true';
}

export function setPantryHighlight(v: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(PANTRY_HIGHLIGHT_KEY, v ? 'true' : 'false');
}

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export interface PantryItem {
  id: string;
  name: string;
  mealTypes: MealType[];
  addedAt: string;
}

// ─── Keyword classifier ───────────────────────────────────────────────────────

const MEAL_KEYWORDS: Record<MealType, string[]> = {
  breakfast: ['egg','oat','oatmeal','cereal','toast','waffle','pancake','yogurt','granola','muffin','bagel',
              'bacon','sausage','coffee','juice','milk','smoothie','crepe','biscuit','hash brown','french toast'],
  snack:     ['nut','almond','cashew','walnut','peanut','chip','cracker','popcorn','pretzel','apple','orange',
              'grape','candy','chocolate','hummus','celery','carrot','string cheese','raisin','dried fruit','trail mix'],
  lunch:     ['salad','sandwich','wrap','soup','sushi','taco','burrito','quesadilla','panini','deli',
              'ham','turkey','lettuce','tomato','cucumber','pita','falafel','noodle soup','ramen'],
  dinner:    ['chicken','beef','steak','salmon','fish','shrimp','pork','lamb','tofu','pasta','rice','noodle',
              'broccoli','potato','garlic','onion','curry','roast','grill','bake','casserole','stew','chili',
              'meatball','burger','pizza','lasagna','fillet','loin','chop'],
};

export function classifyMealTypes(name: string): MealType[] {
  const lower = name.toLowerCase();
  const matches = (Object.keys(MEAL_KEYWORDS) as MealType[]).filter(type =>
    MEAL_KEYWORDS[type].some(kw => lower.includes(kw))
  );
  return matches.length > 0 ? matches : [];
}

// ─── CRUD ─────────────────────────────────────────────────────────────────────

export function loadPantry(): PantryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const stored = localStorage.getItem(PANTRY_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch { return []; }
}

export function savePantry(items: PantryItem[]): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(PANTRY_KEY, JSON.stringify(items));
}

// ─── Non-food / inappropriate input guard ────────────────────────────────────
// Pantry items are free text and get inserted directly into the AI recipe prompt
// as "available ingredients" — reject obvious non-food, profane, or unethical entries
// here so the recipe prompt never even sees them (the prompt itself also ignores
// anything non-food as a second layer, see app/api/ai-meal/route.ts). This is a
// blocklist, not a true food-recognition check — it will never catch everything
// (creative misspellings, leetspeak, terms not listed). The prompt-level instruction
// is the actual robust backstop; this just gives immediate, free feedback on the
// obvious cases before they ever reach the AI.
const BLOCKED_PANTRY_TERMS = [
  // Non-food objects/materials
  'pencil', 'eraser', 'lead', 'crayon', 'marker', 'pen', 'paper', 'glue', 'staple',
  'plastic', 'metal', 'glass', 'rock', 'rubber', 'battery', 'soap', 'detergent', 'bleach',
  // Body parts / human remains / bodily fluids & waste
  'body part', 'corpse', 'cadaver', 'human', 'blood', 'organ', 'flesh', 'bone',
  'butt', 'ass', 'poop', 'crap', 'shit', 'turd', 'feces', 'pee', 'piss', 'urine',
  'vomit', 'puke', 'snot', 'mucus', 'phlegm', 'boogers', 'sperm', 'semen', 'genital',
  'penis', 'vagina', 'testicle', 'nipple', 'anus', 'rectum',
  // Harmful substances
  'poison', 'drug', 'pill', 'medication', 'chemical',
  // Common profanity/slurs (kept minimal — the prompt-level filter is the real backstop)
  'fuck', 'bitch', 'cunt', 'dick', 'cock', 'whore', 'slut', 'nigger', 'faggot', 'retard',
];

export function isBlockedPantryItem(name: string): boolean {
  const lower = name.trim().toLowerCase();
  if (!lower) return false;
  return BLOCKED_PANTRY_TERMS.some(term => {
    // Multi-word phrases ("body part") are safe as plain substrings — real food names
    // don't collide with them. Single words need a word-boundary match, otherwise
    // "butt"/"ass"/"cock" would wrongly flag "butter"/"bass"/"cocktail"/"coconut".
    if (term.includes(' ')) return lower.includes(term);
    return new RegExp(`\\b${term}\\b`).test(lower);
  });
}

export function addPantryItem(name: string, mealTypes: MealType[]): PantryItem[] {
  const items = loadPantry();
  const trimmed = name.trim();
  if (!trimmed) return items;
  if (items.some(i => i.name.toLowerCase() === trimmed.toLowerCase())) return items;
  const updated = [...items, { id: crypto.randomUUID(), name: trimmed, mealTypes, addedAt: new Date().toISOString() }];
  savePantry(updated);
  return updated;
}

export function removePantryItem(id: string): PantryItem[] {
  const updated = loadPantry().filter(i => i.id !== id);
  savePantry(updated);
  return updated;
}

/** Returns pantry item names that belong to a given meal slot */
export function getPantryForMeal(mealType: MealType): string[] {
  return loadPantry()
    .filter(i => (i.mealTypes ?? []).includes(mealType))
    .map(i => i.name);
}
