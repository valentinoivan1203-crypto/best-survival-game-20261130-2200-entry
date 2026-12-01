// The warden: movement, the hatchet swing (chop / mine / pick / fight) and eating.
// Gathering works on the nearest resource in reach; fighting works on the nearest
// wolf in hatchet range, so one button does the right thing in the moment.
import {
  BERRIES_PER_BUSH, BERRY_FOOD, GATHER_RANGE, HATCHET_DAMAGE, HATCHET_RANGE,
  HEALTH_MAX, HUNGER_MAX, MEAL_FOOD, PLAYER_RADIUS, PLAYER_SPEED, STONE_PER_ROCK,
  SWING_SECONDS, WOOD_PER_TREE, WORLD_H, WORLD_W,
} from './config.js';
import { nearestResource } from './world.js';
import { playChop, playEat, playPickup, playWolfDie } from './audio.js';

export const EVENT_GATHER = 8;
export const EVENT_WOLF_DIE = 16;
export const EVENT_HIT = 1;

/** Walk the player; aim (a clicked world point) turns the warden to face it. */
export function movePlayer(state, dt, move, aim) {
  const p = state.player;
  if (move) {
    p.x += move.x * PLAYER_SPEED * dt;
    p.y += move.y * PLAYER_SPEED * dt;
    p.faceX = move.x;
    p.faceY = move.y;
  }
  if (aim) {
    const dx = aim.x - p.x;
    const dy = aim.y - p.y;
    const len = Math.hypot(dx, dy);
    if (len > 4) {
      p.faceX = dx / len;
      p.faceY = dy / len;
    }
  }
  p.x = Math.max(PLAYER_RADIUS + 8, Math.min(WORLD_W - PLAYER_RADIUS - 8, p.x));
  p.y = Math.max(PLAYER_RADIUS + 8, Math.min(WORLD_H - PLAYER_RADIUS - 8, p.y));
}

/**
 * One hatchet swing: nearest wolf in range takes a hit, else the nearest resource
 * in reach is worked (tree, rock or berry bush). Returns an event mask.
 */
export function swingHatchet(state) {
  const p = state.player;
  if (p.swingT > 0) return 0;
  p.swingT = SWING_SECONDS;
  // Fight first: a wolf in hatchet range is the danger that matters.
  let wolf = null;
  let wolfD = HATCHET_RANGE;
  for (const w of state.wolves) {
    const d = Math.hypot(w.x - p.x, w.y - p.y);
    if (d < wolfD) {
      wolfD = d;
      wolf = w;
    }
  }
  if (wolf) {
    wolf.hp -= HATCHET_DAMAGE;
    wolf.x += p.faceX * 22;
    wolf.y += p.faceY * 22;
    playChop();
    if (wolf.hp <= 0) {
      playWolfDie();
      return EVENT_WOLF_DIE;
    }
    return 0;
  }
  const target = nearestResource(state, p.x, p.y, GATHER_RANGE);
  if (!target) return 0;
  playChop();
  if (target.kind === 'tree') {
    target.item.hp -= 1;
    if (target.item.hp <= 0) {
      target.item.alive = false;
      p.wood += WOOD_PER_TREE;
      state.message = `Chopped a pine: +${WOOD_PER_TREE} wood.`;
      state.messageT = 3;
      playPickup();
      return EVENT_GATHER;
    }
    return 0;
  }
  if (target.kind === 'rock') {
    target.item.hp -= 1;
    if (target.item.hp <= 0) {
      target.item.alive = false;
      p.stone += STONE_PER_ROCK;
      state.message = `Mined a stone: +${STONE_PER_ROCK} stone.`;
      state.messageT = 3;
      playPickup();
      return EVENT_GATHER;
    }
    return 0;
  }
  // Berry bush: pick the whole bush at once.
  p.berries += target.item.berries;
  state.message = `Picked ${target.item.berries} emberberries.`;
  state.messageT = 3;
  target.item.berries = 0;
  target.item.regrow = 0;
  playPickup();
  return EVENT_GATHER;
}

/** Eat a berry (E) or a cooked meal (Q). Returns true when something was eaten. */
export function eatFood(state, kind) {
  const p = state.player;
  if (kind === 'berry' && p.berries > 0 && p.hunger < HUNGER_MAX) {
    p.berries -= 1;
    p.hunger = Math.min(HUNGER_MAX, p.hunger + BERRY_FOOD);
    playEat();
    return true;
  }
  if (kind === 'meal' && p.meals > 0 && p.hunger < HUNGER_MAX) {
    p.meals -= 1;
    p.hunger = Math.min(HUNGER_MAX, p.hunger + MEAL_FOOD);
    p.hp = Math.min(HEALTH_MAX, p.hp + 8);
    playEat();
    state.message = 'A warm cooked meal. Hunger restored.';
    state.messageT = 3;
    return true;
  }
  return false;
}
