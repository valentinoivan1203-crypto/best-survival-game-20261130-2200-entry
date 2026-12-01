// Keyboard + mouse input. Movement is WASD or arrows; Space (or click) swings the
// hatchet / gathers; 1-4 craft, E eats a berry, Q eats a cooked meal, P pauses.
// Clicks on the canvas HUD buttons are reported as actions too (see render.hitTestHud).
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_EAT_BERRY = 4;
export const ACTION_EAT_MEAL = 8;

const MOVE_KEYS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export function createInput(canvas, onHudClick) {
  const keys = new Set();
  let actions = 0;
  let swingQueued = false;
  let craftKey = null;
  let clickPoint = null;

  function keyDown(event) {
    if (event.code === 'Space') {
      swingQueued = true;
      event.preventDefault();
      return;
    }
    if (event.code === 'Enter') {
      actions |= ACTION_CONFIRM;
      return;
    }
    if (event.code === 'KeyP' || event.code === 'Escape') {
      actions |= ACTION_PAUSE;
      return;
    }
    if (event.code === 'KeyE') {
      actions |= ACTION_EAT_BERRY;
      return;
    }
    if (event.code === 'KeyQ') {
      actions |= ACTION_EAT_MEAL;
      return;
    }
    if (event.code === 'Digit1' || event.code === 'Digit2' || event.code === 'Digit3' || event.code === 'Digit4') {
      craftKey = event.code.slice(-1);
      return;
    }
    keys.add(event.code);
    if (MOVE_KEYS[event.code]) event.preventDefault();
  }

  function keyUp(event) {
    keys.delete(event.code);
  }

  function pointerDown(event) {
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (onHudClick && onHudClick(x, y)) return;
    clickPoint = { x, y };
    swingQueued = true;
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('pointerdown', pointerDown);

  return {
    /** Normalised movement vector from held keys, or null when idle. */
    direction() {
      let x = 0;
      let y = 0;
      for (const code of keys) {
        const d = MOVE_KEYS[code];
        if (d) {
          x += d[0];
          y += d[1];
        }
      }
      if (x === 0 && y === 0) return null;
      const len = Math.hypot(x, y);
      return { x: x / len, y: y / len };
    },
    /** True once per Space/click since the last read. */
    takeSwing() {
      const s = swingQueued;
      swingQueued = false;
      return s;
    },
    /** Craft key ('1'..'4') pressed since the last read, else null. */
    takeCraftKey() {
      const k = craftKey;
      craftKey = null;
      return k;
    },
    /** Click point in canvas pixels since the last read, else null. */
    takeClickPoint() {
      const p = clickPoint;
      clickPoint = null;
      return p;
    },
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
  };
}
