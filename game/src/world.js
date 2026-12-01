// World state: the island, its resources, fires, spikes, wolves, weather and the
// day/night clock — plus the one fixed-step advance that runs the real rules.
// Player movement/gathering lives in player.js; recipes live in crafting.js.
import {
  BERRIES_PER_BUSH, BUSH_REGROW_SECONDS, CHOP_HITS_ROCK, CHOP_HITS_TREE,
  DAY_LENGTH, DAY_SECONDS, FIRE_HEAL, FIRE_RADIUS, HATCHET_DAMAGE, HATCHET_RANGE,
  HEALTH_MAX, HUNGER_DRAIN_DAY, HUNGER_DRAIN_NIGHT, HUNGER_MAX, NIGHTS_TO_WIN,
  PLAYER_RADIUS, PLAYER_SPEED, SPIKE_DAMAGE, STARVE_DAMAGE, STONE_PER_ROCK,
  SWING_SECONDS, TORCH_RADIUS, WOLF_BITE, WOLF_BITE_COOLDOWN, WOLF_HEALTH,
  WOLF_SPEED, WOOD_PER_TREE, WORLD_H, WORLD_W,
} from './config.js';
import { randInt } from './random.js';
import { movePlayer, swingHatchet } from './player.js';

export const EVENT_NONE = 0;
export const EVENT_HIT = 1;
export const EVENT_OVER = 2;
export const EVENT_WIN = 4;
export const EVENT_GATHER = 8;
export const EVENT_WOLF_DIE = 16;
export const EVENT_CRAFT = 32;

export function isNight(state) {
  return state.timeOfDay >= DAY_SECONDS;
}

/** 0..1 through the current day (0 = dawn). */
export function dayProgress(state) {
  return state.timeOfDay / DAY_LENGTH;
}

function scatter(rng, count, minX, minY, maxX, maxY, keepOut) {
  const spots = [];
  let guard = 0;
  while (spots.length < count && guard < count * 40) {
    guard += 1;
    const x = minX + rng() * (maxX - minX);
    const y = minY + rng() * (maxY - minY);
    if (keepOut && Math.hypot(x - keepOut.x, y - keepOut.y) < keepOut.r) continue;
    if (spots.some((s) => Math.hypot(s.x - x, s.y - y) < 70)) continue;
    spots.push({ x, y });
  }
  return spots;
}

export function createWorld(rng) {
  const world = {
    rng,
    state: null,
    reset() {
      const r = world.rng;
      const centre = { x: WORLD_W / 2, y: WORLD_H / 2, r: 160 };
      const trees = scatter(r, 26, 60, 60, WORLD_W - 60, WORLD_H - 60, centre)
        .map((s) => ({ ...s, hp: CHOP_HITS_TREE, alive: true, kind: 'pine' }));
      const rocks = scatter(r, 14, 60, 60, WORLD_W - 60, WORLD_H - 60, centre)
        .map((s) => ({ ...s, hp: CHOP_HITS_ROCK, alive: true }));
      const bushes = scatter(r, 16, 60, 60, WORLD_W - 60, WORLD_H - 60, centre)
        .map((s) => ({ ...s, berries: BERRIES_PER_BUSH, regrow: 0 }));
      world.state = {
        day: 1,
        timeOfDay: 6,
        rng: r,
        nightsSurvived: 0,
        player: {
          x: WORLD_W / 2, y: WORLD_H / 2, dirX: 0, dirY: 1,
          hp: HEALTH_MAX, hunger: HUNGER_MAX,
          wood: 0, stone: 0, berries: 0, meals: 0, torches: 0, pelts: 0,
          swingT: 0, hurtT: 0, torchLit: false, faceX: 0, faceY: 1,
        },
        trees, rocks, bushes,
        fires: [],
        spikes: [],
        wolves: [],
        ash: [],
        rain: [],
        weather: { rain: 0, rainTimer: 30 + r() * 40, rainLength: 0 },
        kills: 0,
        nightSpawned: 0,
        gathered: 0,
        built: 0,
        message: 'Gather wood and stone before dark.',
        messageT: 6,
        over: false,
        won: false,
        wolfGrowled: false,
      };
      for (let i = 0; i < 70; i += 1) {
        world.state.ash.push({
          x: r() * WORLD_W, y: r() * WORLD_H,
          vx: -6 - r() * 10, vy: 8 + r() * 14, size: 1 + r() * 2.2,
        });
      }
    },
  };
  world.reset();
  return world;
}

/** Nearest living resource of any kind within range of (x, y). */
export function nearestResource(state, x, y, range) {
  let best = null;
  let bestD = range;
  const consider = (list, kind) => {
    for (const item of list) {
      if (!item.alive && kind !== 'bush') continue;
      if (kind === 'bush' && item.berries <= 0) continue;
      const d = Math.hypot(item.x - x, item.y - y);
      if (d < bestD) {
        bestD = d;
        best = { kind, item, dist: d };
      }
    }
  };
  consider(state.trees, 'tree');
  consider(state.rocks, 'rock');
  consider(state.bushes, 'bush');
  return best;
}

function nearestFire(state, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const fire of state.fires) {
    if (!fire.lit) continue;
    const d = Math.hypot(fire.x - x, fire.y - y);
    if (d < bestD) {
      bestD = d;
      best = fire;
    }
  }
  return best ? { fire: best, dist: bestD } : null;
}

/** Is (x, y) inside any lit fire's safe radius (rain shrinks it a little)? */
export function inFirelight(state, x, y) {
  const rainShrink = 1 - state.weather.rain * 0.25;
  for (const fire of state.fires) {
    if (fire.lit && Math.hypot(fire.x - x, fire.y - y) < FIRE_RADIUS * rainShrink) return true;
  }
  return false;
}

function spawnWolves(state) {
  const night = isNight(state);
  const want = night ? Math.min(2 + state.day, 6) : 0;
  const r = state.rng;
  // One finite pack per night: slain wolves are not replaced until tomorrow.
  while (state.wolves.length < want && state.nightSpawned < want) {
    const edge = randInt(r, 0, 3);
    let x;
    let y;
    if (edge === 0) { x = 40; y = 60 + r() * (WORLD_H - 120); }
    else if (edge === 1) { x = WORLD_W - 40; y = 60 + r() * (WORLD_H - 120); }
    else if (edge === 2) { y = 40; x = 60 + r() * (WORLD_W - 120); }
    else { y = WORLD_H - 40; x = 60 + r() * (WORLD_W - 120); }
    // Wolves slip in from the dark edge, away from the player's firelight.
    if (inFirelight(state, x, y)) continue;
    state.nightSpawned += 1;
    state.wolves.push({
      x, y, hp: WOLF_HEALTH, biteT: 0, spikeT: 0, dartT: 2 + r() * 4,
      phase: r() * Math.PI * 2, howlT: 0,
    });
    if (!state.wolfGrowled) {
      state.wolfGrowled = true;
      state.message = 'Ember wolves hunt at night — stay near the fire!';
      state.messageT = 5;
    }
  }
}

function stepWolves(state, dt) {
  const p = state.player;
  const rainShrink = 1 - state.weather.rain * 0.25;
  for (let i = state.wolves.length - 1; i >= 0; i -= 1) {
    const wolf = state.wolves[i];
    wolf.biteT = Math.max(0, wolf.biteT - dt);
    wolf.spikeT = Math.max(0, wolf.spikeT - dt);
    wolf.dartT -= dt;
    if (wolf.hp <= 0) {
      p.pelts += 1 + (state.rng() < 0.5 ? 1 : 0);
      state.kills += 1;
      state.wolves.splice(i, 1);
      continue;
    }
    const dx = p.x - wolf.x;
    const dy = p.y - wolf.y;
    const dist = Math.hypot(dx, dy) || 1;
    const playerLit = inFirelight(state, p.x, p.y);
    const torchKeepsOff = p.torchLit ? TORCH_RADIUS * 0.7 : 0;
    // Wolves circle the firelight's edge and only dart in when the moment is right.
    const keepOff = Math.max(playerLit ? FIRE_RADIUS * rainShrink : 0, torchKeepsOff);
    let speed = WOLF_SPEED;
    let mx = dx / dist;
    let my = dy / dist;
    if (keepOff > 0 && dist < keepOff + 26) {
      if (wolf.dartT <= 0 && dist > keepOff * 0.55) {
        wolf.dartT = 3 + state.rng() * 4;
      } else {
        // Circle the light, waiting.
        const tx = -my;
        const ty = mx;
        mx = tx * 0.8 + (dx / dist) * 0.2;
        my = ty * 0.8 + (dy / dist) * 0.2;
        speed = WOLF_SPEED * 0.55;
        if (dist < keepOff * 0.6) {
          mx = -dx / dist;
          my = -dy / dist;
        }
      }
    }
    wolf.x += mx * speed * dt;
    wolf.y += my * speed * dt;
    wolf.x = Math.max(24, Math.min(WORLD_W - 24, wolf.x));
    wolf.y = Math.max(24, Math.min(WORLD_H - 24, wolf.y));
    // Spikes wound wolves that blunder onto them.
    for (const spike of state.spikes) {
      if (wolf.spikeT <= 0 && Math.hypot(wolf.x - spike.x, wolf.y - spike.y) < 26) {
        wolf.hp -= SPIKE_DAMAGE;
        wolf.spikeT = 0.8;
        wolf.x -= mx * 26;
        wolf.y -= my * 26;
      }
    }
    if (dist < 30 && wolf.biteT <= 0) {
      wolf.biteT = WOLF_BITE_COOLDOWN;
      p.hp -= WOLF_BITE;
      p.hurtT = 0.6;
      state.message = 'A wolf bit you! Fight back or reach the fire.';
      state.messageT = 3;
      return EVENT_HIT;
    }
  }
  return EVENT_NONE;
}

function stepWeather(state, dt) {
  const w = state.weather;
  w.rainTimer -= dt;
  if (w.rainTimer <= 0) {
    if (w.rain > 0) {
      w.rain = 0;
      w.rainTimer = 25 + state.rng() * 45;
    } else {
      w.rain = 0.5 + state.rng() * 0.5;
      w.rainLength = 8 + state.rng() * 12;
      w.rainTimer = w.rainLength;
      state.message = 'Rain — the fires burn a little dimmer.';
      state.messageT = 4;
    }
  }
  // Drifting ash, always; rain streaks while it rains.
  for (const mote of state.ash) {
    mote.x += mote.vx * dt;
    mote.y += mote.vy * dt;
    if (mote.y > WORLD_H + 10) {
      mote.y = -10;
      mote.x = state.rng() * WORLD_W;
    }
    if (mote.x < -10) mote.x = WORLD_W + 10;
  }
  if (w.rain > 0) {
    while (state.rain.length < 90) {
      state.rain.push({ x: state.rng() * WORLD_W, y: state.rng() * WORLD_H, v: 420 + state.rng() * 160 });
    }
    for (const drop of state.rain) {
      drop.y += drop.v * dt;
      drop.x -= 60 * dt;
      if (drop.y > WORLD_H) {
        drop.y = -10;
        drop.x = state.rng() * WORLD_W;
      }
    }
  } else {
    state.rain.length = 0;
  }
}

/**
 * Advance the world one fixed step. `input` is { move, swing, aim } where aim is a
 * world point the player clicked (the hatchet swings toward it). Returns an event mask.
 */
export function stepWorld(world, dt, input) {
  const state = world.state;
  if (state.over || state.won) return EVENT_NONE;
  let events = EVENT_NONE;

  // The clock: day rolls into night, night rolls into a new day.
  const wasNight = isNight(state);
  state.timeOfDay += dt;
  if (state.timeOfDay >= DAY_LENGTH) {
    state.timeOfDay -= DAY_LENGTH;
    state.day += 1;
    if (wasNight) {
      state.nightsSurvived += 1;
      state.nightSpawned = 0;
      state.wolfGrowled = false;
      if (state.nightsSurvived >= NIGHTS_TO_WIN) {
        state.won = true;
        state.message = 'Dawn breaks on the fourth morning. You survived the Ember Night!';
        state.messageT = 8;
        return EVENT_WIN;
      }
      state.message = `Day ${state.day} — you survived the night. Gather and rebuild.`;
      state.messageT = 5;
    }
  }
  if (!wasNight && isNight(state)) {
    state.message = 'Night falls. The ember wolves are coming.';
    state.messageT = 5;
  }

  // Fires burn down; rain hurries them.
  for (const fire of state.fires) {
    if (!fire.lit) continue;
    fire.fuel -= dt * (0.45 + state.weather.rain * 0.5);
    fire.flicker = state.rng();
    if (fire.fuel <= 0) {
      fire.lit = false;
      state.message = 'A campfire burned out.';
      state.messageT = 3;
    }
  }

  // Berry bushes regrow.
  for (const bush of state.bushes) {
    if (bush.berries < BERRIES_PER_BUSH) {
      bush.regrow += dt;
      if (bush.regrow >= BUSH_REGROW_SECONDS) {
        bush.berries = BERRIES_PER_BUSH;
        bush.regrow = 0;
      }
    }
  }

  movePlayer(state, dt, input.move, input.aim);
  if (input.swing) {
    const ev = swingHatchet(state);
    events |= ev;
    if (ev & EVENT_GATHER) state.gathered += 1;
  }

  const p = state.player;
  p.swingT = Math.max(0, p.swingT - dt);
  p.hurtT = Math.max(0, p.hurtT - dt);

  // Hunger drains faster at night; starving hurts; a fed warden heals by the fire.
  const drain = (isNight(state) ? HUNGER_DRAIN_NIGHT : HUNGER_DRAIN_DAY) * dt;
  p.hunger = Math.max(0, p.hunger - drain);
  if (p.hunger <= 0) {
    p.hp -= STARVE_DAMAGE * dt;
  } else if (inFirelight(state, p.x, p.y) && p.hp < HEALTH_MAX) {
    p.hp = Math.min(HEALTH_MAX, p.hp + FIRE_HEAL * dt);
  }

  spawnWolves(state);
  events |= stepWolves(state, dt);
  // Wolves melt away at dawn.
  if (!isNight(state)) {
    for (const wolf of state.wolves) wolf.hp -= 26 * dt;
  }
  stepWeather(state, dt);

  if (state.messageT > 0) state.messageT -= dt;
  if (p.hp <= 0) {
    p.hp = 0;
    state.over = true;
    return events | EVENT_OVER;
  }
  return events;
}

export { nearestFire, HATCHET_DAMAGE, HATCHET_RANGE, WOOD_PER_TREE, STONE_PER_ROCK, BERRIES_PER_BUSH };
