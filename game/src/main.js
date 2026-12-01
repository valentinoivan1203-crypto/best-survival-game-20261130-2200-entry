// ASHFALL — Survive the Ember Night. Boot and the one loop: input is read every
// frame, the world advances in fixed 1/60 s steps (several in a slow frame, none in
// a fast one), and the renderer paints what is there. The game moves between five
// screens: title, play, paused, game over and win.
//
// ?seed=N fixes the island. ?shot=1-dawn|2-craft|3-night|4-survive (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, stepWorld, EVENT_HIT, EVENT_OVER, EVENT_WIN } from './world.js';
import { eatFood } from './player.js';
import { craft } from './crafting.js';
import { ACTION_CONFIRM, ACTION_EAT_BERRY, ACTION_EAT_MEAL, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';
import { ensureAudio, playWin, setFireProximity } from './audio.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

// Handle for play-testing from the console / CDP: read live state, never a cheat.
window.__ashfall = { world, get state() { return world.state; } };

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, 3);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let aim = null;
  let pendingSwing = false;

  const input = createInput(canvas, (x, y) => {
    const hit = renderer.hitTestHud(x, y);
    if (!hit) return false;
    ensureAudio();
    if (hit.craft) craft(world.state, hit.craft);
    else if (hit.eat) eatFood(world.state, hit.eat);
    return true;
  });

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    ensureAudio();
    world.reset();
    accumulator = 0;
    aim = null;
    screen = SCREEN_PLAY;
    announce('Playing. Gather wood and stone before dark.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.nightsSurvived > best) {
      best = world.state.nightsSurvived;
      saveBest(best);
    }
    announce(`Game over. You survived ${world.state.nightsSurvived} nights. Best ${best}.`);
  }

  function winGame() {
    screen = SCREEN_WIN;
    best = 3;
    saveBest(best);
    playWin();
    announce('You survived! Three nights of ember wolves, and the warden still stands.');
  }

  function handleActions() {
    const actions = input.takeActions();
    // Space / click both confirms on the menu screens and swings the hatchet in play.
    const swung = input.takeSwing();
    if (swung) ensureAudio();
    if ((actions & ACTION_CONFIRM || swung) && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    if (screen === SCREEN_PLAY) {
      if (actions & ACTION_EAT_BERRY) eatFood(world.state, 'berry');
      if (actions & ACTION_EAT_MEAL) eatFood(world.state, 'meal');
      const craftKey = input.takeCraftKey();
      if (craftKey) craft(world.state, craftKey);
    }
    pendingSwing = swung && screen === SCREEN_PLAY;
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // The island idles behind the title: ash drifts, the clock holds at dawn.
      world.state.timeOfDay = 6;
      return;
    }
    const click = input.takeClickPoint();
    if (click) aim = renderer.screenToWorld(world.state, click.x, click.y);
    const swing = pendingSwing;
    pendingSwing = false;
    const events = stepWorld(world, STEP, { move: input.direction(), swing, aim });
    if (events & EVENT_OVER) endGame();
    else if (events & EVENT_WIN) winGame();
    else if (events & EVENT_HIT) announce(`A wolf bit you. Health ${Math.round(world.state.player.hp)}.`);
    // Fire crackle follows how close the warden stands to a lit fire.
    let nearest = Infinity;
    for (const fire of world.state.fires) {
      if (fire.lit) nearest = Math.min(nearest, Math.hypot(fire.x - world.state.player.x, fire.y - world.state.player.y));
    }
    setFireProximity(nearest === Infinity ? 0 : Math.max(0, 1 - nearest / 320));
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting wolves hunt unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('ASHFALL. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
