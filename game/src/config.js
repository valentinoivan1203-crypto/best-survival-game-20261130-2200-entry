// ASHFALL — Survive the Ember Night: all tuning in one place.
// One day is DAY_LENGTH seconds; the first DAY_SECONDS are daylight, the rest night.
// Survive NIGHTS_TO_WIN nights and dawn breaks on the win screen.
export const STEP = 1 / 60;
export const WORLD_W = 1600;
export const WORLD_H = 1200;
export const DAY_LENGTH = 120;
export const DAY_SECONDS = 72;
export const NIGHTS_TO_WIN = 3;

export const PLAYER_SPEED = 175;
export const PLAYER_RADIUS = 16;
export const GATHER_RANGE = 84;
export const CHOP_HITS_TREE = 3;
export const CHOP_HITS_ROCK = 3;
export const WOOD_PER_TREE = 4;
export const STONE_PER_ROCK = 3;
export const BERRIES_PER_BUSH = 3;
export const BUSH_REGROW_SECONDS = 40;
export const SWING_SECONDS = 0.45;

export const HUNGER_MAX = 100;
export const HEALTH_MAX = 100;
export const HUNGER_DRAIN_DAY = 0.35;
export const HUNGER_DRAIN_NIGHT = 0.7;
export const BERRY_FOOD = 14;
export const MEAL_FOOD = 48;
export const STARVE_DAMAGE = 3;
export const WOLF_BITE = 12;
export const WOLF_BITE_COOLDOWN = 1.1;
export const FIRE_HEAL = 2.5;
export const FIRE_RADIUS = 150;
export const TORCH_RADIUS = 95;
export const SPIKE_DAMAGE = 14;
export const HATCHET_DAMAGE = 34;
export const HATCHET_RANGE = 64;
export const WOLF_SPEED = 118;
export const WOLF_HEALTH = 68;

// Recipes: what each craft costs and what it gives.
export const RECIPES = {
  fire: { key: '1', name: 'Campfire', wood: 4, stone: 2, desc: 'Light + safe radius' },
  spikes: { key: '2', name: 'Spikes', wood: 3, stone: 0, desc: 'Hurt wolves that step on them' },
  torch: { key: '3', name: 'Torch', wood: 2, stone: 0, desc: 'Portable light' },
  meal: { key: '4', name: 'Cook meal', wood: 0, stone: 0, berries: 3, desc: 'Cook 3 berries at a fire' },
};

export const BEST_KEY = 'ashfall-best-nights';
