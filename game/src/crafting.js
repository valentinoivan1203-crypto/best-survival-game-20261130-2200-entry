// Crafting: the four recipes and where their results land.
// 1 Campfire — wood + stone, built at the warden's feet, gives light and a safe
//   radius where wolves will not bite and health slowly returns.
// 2 Spikes — wood, a ring of sharpened stakes that wound wolves stepping on them.
// 3 Torch — wood, a portable light the warden carries into the dark.
// 4 Cook meal — 3 berries cooked into a meal, only beside a lit campfire.
import { RECIPES } from './config.js';
import { playCraft } from './audio.js';

export function canCraft(state, key) {
  const p = state.player;
  if (key === '1') return p.wood >= RECIPES.fire.wood && p.stone >= RECIPES.fire.stone;
  if (key === '2') return p.wood >= RECIPES.spikes.wood;
  if (key === '3') return p.wood >= RECIPES.torch.wood;
  if (key === '4') {
    if (p.berries < RECIPES.meal.berries) return false;
    return state.fires.some((f) => f.lit && Math.hypot(f.x - p.x, f.y - p.y) < 170);
  }
  return false;
}

/** Why a recipe cannot be made right now, for the on-screen hint. */
export function craftBlockReason(state, key) {
  const p = state.player;
  if (key === '1') {
    if (p.wood < RECIPES.fire.wood) return `Need ${RECIPES.fire.wood - p.wood} more wood for a campfire.`;
    if (p.stone < RECIPES.fire.stone) return `Need ${RECIPES.fire.stone - p.stone} more stone for a campfire.`;
  }
  if (key === '2' && p.wood < RECIPES.spikes.wood) return `Need ${RECIPES.spikes.wood - p.wood} more wood for spikes.`;
  if (key === '3' && p.wood < RECIPES.torch.wood) return `Need ${RECIPES.torch.wood - p.wood} more wood for a torch.`;
  if (key === '4') {
    if (p.berries < RECIPES.meal.berries) return `Need ${RECIPES.meal.berries - p.berries} more berries to cook a meal.`;
    return 'Stand beside a lit campfire to cook.';
  }
  return '';
}

/**
 * Build the recipe named by key ('1'..'4'). Returns true when something was made.
 * Fires and spikes are placed around the warden so they guard the spot they stand on.
 */
export function craft(state, key) {
  const p = state.player;
  if (!canCraft(state, key)) {
    state.message = craftBlockReason(state, key);
    state.messageT = 3;
    return false;
  }
  if (key === '1') {
    p.wood -= RECIPES.fire.wood;
    p.stone -= RECIPES.fire.stone;
    state.fires.push({
      x: p.x + p.faceX * 34, y: p.y + p.faceY * 34,
      lit: true, fuel: 100, flicker: 0.5,
    });
    state.built += 1;
    state.message = 'Campfire lit. Its light keeps the wolves back.';
    state.messageT = 4;
  } else if (key === '2') {
    p.wood -= RECIPES.spikes.wood;
    const bx = p.x + p.faceX * 44;
    const by = p.y + p.faceY * 44;
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      state.spikes.push({ x: bx + Math.cos(a) * 16, y: by + Math.sin(a) * 16 });
    }
    state.built += 1;
    state.message = 'Wooden spikes set. Wolves that step on them are hurt.';
    state.messageT = 4;
  } else if (key === '3') {
    p.wood -= RECIPES.torch.wood;
    p.torches += 1;
    p.torchLit = true;
    state.message = 'Torch lit. Carry the light with you.';
    state.messageT = 4;
  } else if (key === '4') {
    p.berries -= RECIPES.meal.berries;
    p.meals += 1;
    state.message = 'Cooked a meal over the fire. Press Q to eat it.';
    state.messageT = 4;
  }
  playCraft();
  return true;
}
