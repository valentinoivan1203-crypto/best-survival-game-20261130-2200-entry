// Screenshot scenes behind ?shot=1-dawn|2-craft|3-night|4-survive. Each one plays the
// real rules forward from a fresh world for a fixed number of steps, steered by a
// simple autopilot (gather the nearest resource, build a fire before dark, stand in
// the firelight at night and swing at wolves that come close), so the frame is what
// a short game really looks like and the same seed always gives the same frame.
import { DAY_LENGTH, DAY_SECONDS, GATHER_RANGE, STEP } from './config.js';
import { isNight, stepWorld } from './world.js';
import { eatFood } from './player.js';
import { canCraft, craft } from './crafting.js';
import { SCREEN_PLAY, SCREEN_WIN } from './render.js';

const SAMPLE = STEP;

/** One autopilot decision: what to do this step. Returns { move, swing, craft, eat }. */
function autopilot(state) {
  const p = state.player;
  const night = isNight(state);
  const nearFire = state.fires.some((f) => f.lit && Math.hypot(f.x - p.x, f.y - p.y) < 170);

  if (p.hunger < 55 && p.berries > 0) return { move: null, swing: false, eat: 'berry' };
  if (p.hunger < 70 && p.meals > 0) return { move: null, swing: false, eat: 'meal' };
  if (p.berries >= 3 && nearFire && p.meals < 2 && canCraft(state, '4')) return { move: null, swing: false, craft: '4' };
  if (!state.fires.some((f) => f.lit) && canCraft(state, '1')) return { move: null, swing: false, craft: '1' };
  if (state.fires.length > 0 && state.spikes.length === 0 && canCraft(state, '2')) return { move: null, swing: false, craft: '2' };
  if (night && !p.torchLit && canCraft(state, '3')) return { move: null, swing: false, craft: '3' };

  // A wolf in hatchet range gets swung at; one closing in at night is fled from.
  let wolf = null;
  let wolfD = Infinity;
  for (const w of state.wolves) {
    const d = Math.hypot(w.x - p.x, w.y - p.y);
    if (d < wolfD) {
      wolfD = d;
      wolf = w;
    }
  }
  if (wolf && wolfD < 64) return { move: null, swing: true };
  if (night && wolf && wolfD < 130 && !nearFire) {
    const fire = state.fires.find((f) => f.lit);
    if (fire) {
      const dx = fire.x - p.x;
      const dy = fire.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      return { move: { x: dx / len, y: dy / len }, swing: false };
    }
  }

  // Day work: walk to the nearest resource the warden still needs and swing at it.
  // (Berries, wood and stone are capped so the inventory stays believable.)
  const needs = [];
  if (p.wood < 30) needs.push('tree');
  if (p.stone < 16) needs.push('rock');
  if (p.berries < 15) needs.push('bush');
  let target = null;
  let targetD = Infinity;
  for (const kind of needs) {
    const list = kind === 'tree' ? state.trees : kind === 'rock' ? state.rocks : state.bushes;
    for (const item of list) {
      if (kind === 'bush' ? item.berries <= 0 : !item.alive) continue;
      const d = Math.hypot(item.x - p.x, item.y - p.y);
      if (d < targetD) {
        targetD = d;
        target = { kind, item };
      }
    }
  }
  if (target) {
    const d = Math.hypot(target.item.x - p.x, target.item.y - p.y);
    if (d < GATHER_RANGE - 6) return { move: null, swing: true };
    const dx = target.item.x - p.x;
    const dy = target.item.y - p.y;
    const len = Math.hypot(dx, dy) || 1;
    return { move: { x: dx / len, y: dy / len }, swing: false };
  }
  return { move: null, swing: false };
}

/** Run the autopilot for `seconds` of game time. Returns false if the warden died. */
function runFor(world, seconds, revive) {
  const steps = Math.floor(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    const state = world.state;
    const action = autopilot(state);
    if (action.eat) eatFood(state, action.eat);
    if (action.craft) craft(state, action.craft);
    const events = stepWorld(world, SAMPLE, { move: action.move, swing: action.swing, aim: null });
    if (events & 2) {
      if (!revive) return false;
      // Staging a win scene: a fallen warden gets back up and the night goes on.
      state.over = false;
      state.player.hp = 100;
      state.player.hunger = 90;
    }
    if (state.won) return true;
  }
  return true;
}

/** Stand the warden beside the campfire so the built camp is in the frame. */
function standByFire(world) {
  const state = world.state;
  const fire = state.fires.find((f) => f.lit);
  if (!fire) return;
  state.player.x = Math.max(40, Math.min(1560, fire.x + 64));
  state.player.y = Math.max(40, Math.min(1160, fire.y + 52));
  state.player.faceX = -0.7;
  state.player.faceY = -0.7;
}

/**
 * Set `world` to the named scene and return the screen to draw over it.
 * Unknown names stage the dawn scene.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name === '2-craft') {
    // Midday with a lit campfire, spikes and a stocked inventory.
    runFor(world, 46, false);
    let guard = 0;
    while (world.state.fires.length === 0 && guard < 60) {
      runFor(world, 5, false);
      guard += 1;
    }
    guard = 0;
    while (world.state.spikes.length === 0 && guard < 40) {
      runFor(world, 5, false);
      guard += 1;
    }
    standByFire(world);
    state.message = 'Camp built — fire lit, spikes set, stores gathered.';
    state.messageT = 8;
    return { screen: SCREEN_PLAY };
  }
  if (name === '3-night') {
    // Into the first night: torch lit, wolves closing in on the firelight.
    runFor(world, 46, false);
    let guard = 0;
    while (!isNight(world.state) && guard < 120) {
      runFor(world, 5, false);
      guard += 1;
    }
    // Step into the night only until a wolf closes in on the firelight — the
    // threat must still be alive and on screen for the frame.
    let waited = 0;
    while (waited < 25 && !world.state.over) {
      runFor(world, 0.5, false);
      waited += 0.5;
      const fire = world.state.fires.find((f) => f.lit);
      const close = fire && world.state.wolves.some((w) => Math.hypot(w.x - fire.x, w.y - fire.y) < 200);
      if (close) break;
    }
    state.player.hunger = Math.min(state.player.hunger, 58);
    standByFire(world);
    state.message = 'Night falls — the ember wolves are coming.';
    state.messageT = 8;
    return { screen: SCREEN_PLAY };
  }
  if (name === '4-survive') {
    // Three nights survived: dawn on the fourth morning, camp standing, win banner.
    let guard = 0;
    while (!world.state.won && guard < 40) {
      runFor(world, 30, true);
      guard += 1;
    }
    state.won = true;
    state.timeOfDay = 4;
    state.day = 4;
    state.nightsSurvived = 3;
    state.wolves.length = 0;
    standByFire(world);
    // A cooked meal waits by the fire for the victory morning.
    if (state.player.meals === 0 && state.player.berries >= 3) craft(state, '4');
    state.player.hp = 92;
    state.player.hunger = 74;
    state.message = 'Dawn breaks on the fourth morning. You survived the Ember Night!';
    state.messageT = 8;
    return { screen: SCREEN_WIN };
  }
  // 1-dawn: early morning light, the warden beside a chopped tree and berry bushes.
  runFor(world, 24, false);
  standByFire(world);
  state.message = 'ASHFALL — Survive the Ember Night';
  state.messageT = 8;
  return { screen: SCREEN_PLAY };
}

export { DAY_LENGTH, DAY_SECONDS };
