// Canvas drawing: the pine island, its day/night light, the warden, the wolves and
// the HUD — all in the same hand-drawn style. The camera follows the warden; night
// is a darkness layer with holes punched out around every light.
import {
  DAY_LENGTH, DAY_SECONDS, FIRE_RADIUS, HATCHET_RANGE, HEALTH_MAX, HUNGER_MAX,
  NIGHTS_TO_WIN, PLAYER_RADIUS, RECIPES, SWING_SECONDS, TORCH_RADIUS, WORLD_H, WORLD_W,
} from './config.js';
import { dayProgress, isNight } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_WIN = 'win';

// Deterministic speckles: the same ground tuft at the same world spot every frame.
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function drawHeart(ctx, x, y, size, filled) {
  ctx.beginPath();
  ctx.moveTo(x, y + size * 0.35);
  ctx.bezierCurveTo(x - size, y - size * 0.45, x - size * 0.45, y - size, x, y - size * 0.35);
  ctx.bezierCurveTo(x + size * 0.45, y - size, x + size, y - size * 0.45, x, y + size * 0.35);
  ctx.closePath();
  ctx.fillStyle = filled ? '#e5484d' : '#3a2b2b';
  ctx.fill();
  ctx.strokeStyle = '#1c1214';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawPine(ctx, x, y, scale, stump) {
  if (stump) {
    ctx.fillStyle = '#6b4a2f';
    ctx.beginPath();
    ctx.ellipse(x, y, 12 * scale, 7 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8a6242';
    ctx.beginPath();
    ctx.ellipse(x, y - 2, 8 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.fillStyle = '#5d3d24';
  ctx.fillRect(x - 4 * scale, y - 6 * scale, 8 * scale, 14 * scale);
  const layers = [[0, -52, 30], [0, -34, 38], [0, -14, 46]];
  for (const [dx, top, w] of layers) {
    ctx.fillStyle = '#2c5233';
    ctx.beginPath();
    ctx.moveTo(x + dx, y + top * scale);
    ctx.lineTo(x - (w / 2) * scale, y + (top + 34) * scale);
    ctx.lineTo(x + (w / 2) * scale, y + (top + 34) * scale);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = '#3a6b44';
  ctx.beginPath();
  ctx.moveTo(x, y - 52 * scale);
  ctx.lineTo(x - 12 * scale, y - 22 * scale);
  ctx.lineTo(x + 12 * scale, y - 22 * scale);
  ctx.closePath();
  ctx.fill();
}

function drawWolf(ctx, wolf, time) {
  const bob = Math.sin(time * 6 + wolf.phase) * 2;
  ctx.save();
  ctx.translate(wolf.x, wolf.y + bob);
  // A faint ember glow so the threat reads in the dark before it arrives.
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 44);
  glow.addColorStop(0, 'rgba(255,110,20,0.22)');
  glow.addColorStop(1, 'rgba(255,110,20,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fill();
  // Ember wolf: a dark silhouette with glowing orange eyes and ember-tipped fur.
  ctx.fillStyle = '#1b1620';
  ctx.beginPath();
  ctx.ellipse(0, 0, 24, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  const hx = wolf.phase > Math.PI ? -20 : 20;
  ctx.beginPath();
  ctx.ellipse(hx, -8, 11, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx - 8, -14);
  ctx.lineTo(hx - 11, -26);
  ctx.lineTo(hx - 2, -17);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx + 3, -15);
  ctx.lineTo(hx + 8, -26);
  ctx.lineTo(hx + 10, -14);
  ctx.closePath();
  ctx.fill();
  // Tail with an ember tip.
  ctx.strokeStyle = '#1b1620';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-hx, 0);
  ctx.quadraticCurveTo(-hx * 1.6, -14, -hx * 1.9, -4);
  ctx.stroke();
  ctx.fillStyle = '#ff7a1a';
  ctx.beginPath();
  ctx.arc(-hx * 1.9, -4, 3.5, 0, Math.PI * 2);
  ctx.fill();
  // Legs.
  ctx.strokeStyle = '#1b1620';
  ctx.lineWidth = 5;
  for (const lx of [-14, -5, 6, 15]) {
    ctx.beginPath();
    ctx.moveTo(lx, 6);
    ctx.lineTo(lx + Math.sin(time * 9 + lx) * 4, 14);
    ctx.stroke();
  }
  // Glowing eyes.
  ctx.fillStyle = '#ffb020';
  ctx.beginPath();
  ctx.arc(hx + 4, -10, 2.4, 0, Math.PI * 2);
  ctx.arc(hx + 9, -10, 2.4, 0, Math.PI * 2);
  ctx.fill();
  // Health bar when hurt.
  if (wolf.hp < 68) {
    ctx.fillStyle = '#00000088';
    ctx.fillRect(-20, -34, 40, 5);
    ctx.fillStyle = '#e5484d';
    ctx.fillRect(-20, -34, 40 * Math.max(0, wolf.hp / 68), 5);
  }
  ctx.restore();
}

function drawWarden(ctx, p, time) {
  const swing = p.swingT > 0 ? 1 - p.swingT / SWING_SECONDS : 0;
  const bob = Math.sin(time * 8) * 1.5;
  ctx.save();
  ctx.translate(p.x, p.y + bob);
  if (p.hurtT > 0 && Math.floor(time * 12) % 2 === 0) ctx.globalAlpha = 0.45;
  // Cloak.
  ctx.fillStyle = '#7a5c2e';
  ctx.beginPath();
  ctx.moveTo(0, -26);
  ctx.quadraticCurveTo(15, -6, 12, 12);
  ctx.lineTo(-12, 12);
  ctx.quadraticCurveTo(-15, -6, 0, -26);
  ctx.fill();
  // Hooded head.
  ctx.fillStyle = '#8a6a35';
  ctx.beginPath();
  ctx.arc(0, -24, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c98a';
  ctx.beginPath();
  ctx.arc(p.faceX * 3, -23, 6.5, 0, Math.PI * 2);
  ctx.fill();
  // Hatchet, swinging when the player works.
  const armAngle = Math.atan2(p.faceY, p.faceX) + (swing > 0 ? -1.2 + swing * 1.6 : -0.4);
  const hx = Math.cos(armAngle) * 20;
  const hy = Math.sin(armAngle) * 20 - 8;
  ctx.strokeStyle = '#6b4a2f';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, -8);
  ctx.lineTo(hx, hy);
  ctx.stroke();
  ctx.fillStyle = '#c8ccd4';
  ctx.beginPath();
  ctx.arc(hx + Math.cos(armAngle) * 6, hy + Math.sin(armAngle) * 6, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8b64c';
  ctx.beginPath();
  ctx.arc(0, -24, 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const lightCanvas = document.createElement('canvas');
  const lightCtx = lightCanvas.getContext('2d');
  let hudButtons = [];
  let time = 0;

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    lightCanvas.width = canvas.width;
    lightCanvas.height = canvas.height;
  }

  function drawWorld(state, screen) {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const p = state.player;
    const camX = Math.max(0, Math.min(WORLD_W - w, p.x - w / 2));
    const camY = Math.max(0, Math.min(WORLD_H - h, p.y - h / 2));
    const night = isNight(state);
    const progress = dayProgress(state);
    // Sky-tinted ground: warm at dawn, green by day, deep blue at night.
    const ground = night ? '#1d2b22' : progress < 0.12 ? '#4a5a33' : '#3f6b3a';
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(-camX, -camY);
    // Grass tufts and stones, deterministic by position.
    const x0 = Math.floor(camX / 46) * 46;
    const y0 = Math.floor(camY / 46) * 46;
    for (let gx = x0; gx < camX + w + 46; gx += 46) {
      for (let gy = y0; gy < camY + h + 46; gy += 46) {
        const r = hash(gx, gy);
        if (r < 0.4) {
          ctx.strokeStyle = night ? '#2c4630' : '#2f5a2e';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(gx + 10, gy + 20);
          ctx.lineTo(gx + 14, gy + 8);
          ctx.moveTo(gx + 18, gy + 20);
          ctx.lineTo(gx + 20, gy + 10);
          ctx.stroke();
        } else if (r > 0.92) {
          ctx.fillStyle = '#5c5c50';
          ctx.beginPath();
          ctx.ellipse(gx + 20, gy + 22, 7, 5, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // Island edge: water hems the pine island.
    ctx.strokeStyle = '#274b5e';
    ctx.lineWidth = 26;
    ctx.strokeRect(13, 13, WORLD_W - 26, WORLD_H - 26);
    // Resources.
    for (const bush of state.bushes) {
      ctx.fillStyle = '#2f6b2f';
      ctx.beginPath();
      ctx.arc(bush.x, bush.y, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3f8a3f';
      ctx.beginPath();
      ctx.arc(bush.x - 6, bush.y - 5, 10, 0, Math.PI * 2);
      ctx.arc(bush.x + 7, bush.y - 3, 9, 0, Math.PI * 2);
      ctx.fill();
      if (bush.berries > 0) {
        ctx.fillStyle = '#ff5a3c';
        for (let i = 0; i < bush.berries; i += 1) {
          const a = (i / 3) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(bush.x + Math.cos(a) * 10, bush.y + Math.sin(a) * 8, 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    for (const rock of state.rocks) {
      if (!rock.alive) continue;
      ctx.fillStyle = '#7d7d74';
      ctx.beginPath();
      ctx.ellipse(rock.x, rock.y, 20, 15, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#9a9a8e';
      ctx.beginPath();
      ctx.ellipse(rock.x - 5, rock.y - 5, 9, 6, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const tree of state.trees) drawPine(ctx, tree.x, tree.y, 1, !tree.alive);
    // Spikes.
    for (const spike of state.spikes) {
      ctx.fillStyle = '#a9803e';
      ctx.beginPath();
      ctx.moveTo(spike.x, spike.y - 14);
      ctx.lineTo(spike.x - 7, spike.y + 6);
      ctx.lineTo(spike.x + 7, spike.y + 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#6b4a2f';
      ctx.fillRect(spike.x - 8, spike.y + 4, 16, 4);
    }
    // Campfires.
    for (const fire of state.fires) {
      ctx.fillStyle = '#6e6e66';
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(fire.x + Math.cos(a) * 16, fire.y + Math.sin(a) * 12, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      if (fire.lit) {
        const flick = 1 + (fire.flicker - 0.5) * 0.3;
        const glow = ctx.createRadialGradient(fire.x, fire.y, 4, fire.x, fire.y, FIRE_RADIUS * 0.7);
        glow.addColorStop(0, 'rgba(255,150,40,0.35)');
        glow.addColorStop(1, 'rgba(255,150,40,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(fire.x, fire.y, FIRE_RADIUS * 0.7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff7a1a';
        ctx.beginPath();
        ctx.moveTo(fire.x, fire.y - 26 * flick);
        ctx.quadraticCurveTo(fire.x + 12, fire.y - 4, fire.x, fire.y + 8);
        ctx.quadraticCurveTo(fire.x - 12, fire.y - 4, fire.x, fire.y - 26 * flick);
        ctx.fill();
        ctx.fillStyle = '#ffd23c';
        ctx.beginPath();
        ctx.moveTo(fire.x, fire.y - 15 * flick);
        ctx.quadraticCurveTo(fire.x + 7, fire.y - 2, fire.x, fire.y + 6);
        ctx.quadraticCurveTo(fire.x - 7, fire.y - 2, fire.x, fire.y - 15 * flick);
        ctx.fill();
      } else {
        ctx.strokeStyle = '#3a3a32';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(fire.x - 10, fire.y - 6);
        ctx.lineTo(fire.x + 10, fire.y + 6);
        ctx.moveTo(fire.x + 10, fire.y - 6);
        ctx.lineTo(fire.x - 10, fire.y + 6);
        ctx.stroke();
      }
    }
    // Gather hint: the nearest resource in reach glows.
    const p2 = state.player;
    if (screen === SCREEN_PLAY) {
      let nearest = null;
      let nd = 84;
      const lists = [state.trees, state.rocks, state.bushes];
      for (const list of lists) {
        for (const item of list) {
          if (list === state.bushes ? item.berries <= 0 : !item.alive) continue;
          const d = Math.hypot(item.x - p2.x, item.y - p2.y);
          if (d < nd) {
            nd = d;
            nearest = item;
          }
        }
      }
      if (nearest) {
        ctx.strokeStyle = '#ffd23c';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.arc(nearest.x, nearest.y, 30 + Math.sin(time * 5) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    for (const wolf of state.wolves) drawWolf(ctx, wolf, time);
    drawWarden(ctx, p, time);
    // Torch glow around the warden.
    if (p.torchLit) {
      const glow = ctx.createRadialGradient(p.x, p.y, 4, p.x, p.y, TORCH_RADIUS);
      glow.addColorStop(0, 'rgba(255,180,60,0.28)');
      glow.addColorStop(1, 'rgba(255,180,60,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, TORCH_RADIUS, 0, Math.PI * 2);
      ctx.fill();
    }
    // Ash motes and rain.
    ctx.fillStyle = 'rgba(220,220,210,0.5)';
    for (const mote of state.ash) {
      ctx.fillRect(mote.x, mote.y, mote.size, mote.size);
    }
    if (state.weather.rain > 0) {
      ctx.strokeStyle = 'rgba(170,200,230,0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const drop of state.rain) {
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x - 4, drop.y + 14);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Night darkness: punch light holes around fires, the torch and the warden.
    const nightAlpha = night
      ? 0.62
      : progress < 0.12
        ? 0.18 * (1 - progress / 0.12)
        : progress > 0.92
          ? 0.3 * ((progress - 0.92) / 0.08)
          : 0;
    if (nightAlpha > 0.01) {
      lightCtx.setTransform(1, 0, 0, 1, 0, 0);
      lightCtx.clearRect(0, 0, lightCanvas.width, lightCanvas.height);
      const dpr = canvas.width / w;
      lightCtx.fillStyle = `rgba(6,8,24,${nightAlpha})`;
      lightCtx.fillRect(0, 0, lightCanvas.width, lightCanvas.height);
      lightCtx.globalCompositeOperation = 'destination-out';
      const punch = (wx, wy, radius) => {
        const sx = (wx - camX) * dpr;
        const sy = (wy - camY) * dpr;
        const g = lightCtx.createRadialGradient(sx, sy, 10, sx, sy, radius * dpr);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(0.7, 'rgba(0,0,0,0.85)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        lightCtx.fillStyle = g;
        lightCtx.beginPath();
        lightCtx.arc(sx, sy, radius * dpr, 0, Math.PI * 2);
        lightCtx.fill();
      };
      for (const fire of state.fires) if (fire.lit) punch(fire.x, fire.y, FIRE_RADIUS * (1 - state.weather.rain * 0.2));
      if (p.torchLit) punch(p.x, p.y, TORCH_RADIUS);
      punch(p.x, p.y, 70);
      lightCtx.globalCompositeOperation = 'source-over';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(lightCanvas, 0, 0);
      ctx.setTransform(canvas.width / w, 0, 0, canvas.width / w, 0, 0);
    }
    // Dawn/dusk warmth.
    if (!night && (progress < 0.1 || progress > 0.55)) {
      ctx.fillStyle = 'rgba(255,120,40,0.07)';
      ctx.fillRect(0, 0, w, h);
    }
  }

  function drawHud(state, screen, best) {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const p = state.player;
    const night = isNight(state);
    hudButtons = [];
    ctx.save();
    // Top bar.
    ctx.fillStyle = 'rgba(12,16,12,0.72)';
    ctx.fillRect(0, 0, w, 64);
    // Hearts.
    const hearts = Math.ceil(p.hp / (HEALTH_MAX / 5));
    for (let i = 0; i < 5; i += 1) drawHeart(ctx, 28 + i * 30, 32, 11, i < hearts);
    // Hunger bar.
    ctx.fillStyle = '#241a10';
    ctx.fillRect(180, 20, 170, 24);
    ctx.fillStyle = p.hunger > 30 ? '#e8a13c' : '#e5484d';
    ctx.fillRect(182, 22, 166 * (p.hunger / HUNGER_MAX), 20);
    ctx.strokeStyle = '#0f0c08';
    ctx.lineWidth = 2;
    ctx.strokeRect(180, 20, 170, 24);
    ctx.fillStyle = '#fff3d6';
    ctx.font = 'bold 13px Trebuchet MS, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('HUNGER', 188, 32);
    // Day counter + day/night dial (dial left of its label, never overlapping it).
    const cx = w / 2;
    ctx.fillStyle = '#fff3d6';
    ctx.font = 'bold 20px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`DAY ${state.day}  •  NIGHT ${state.nightsSurvived}/${NIGHTS_TO_WIN} SURVIVED`, cx, 20);
    const dialX = cx - 108;
    const dialY = 46;
    ctx.beginPath();
    ctx.arc(dialX, dialY, 10, 0, Math.PI * 2);
    ctx.fillStyle = night ? '#1b2340' : '#ffe9a8';
    ctx.fill();
    ctx.strokeStyle = '#fff3d6';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = night ? '#ffd23c' : '#ff7a1a';
    ctx.beginPath();
    ctx.arc(dialX + (night ? 3 : -3), dialY + (night ? -3 : 3), 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '13px Trebuchet MS, sans-serif';
    ctx.fillStyle = '#fff3d6';
    ctx.textAlign = 'left';
    ctx.fillText(night ? 'NIGHT — wolves hunt' : 'DAY — gather and build', dialX + 16, dialY);
    // Top-right: pelts and kills.
    ctx.textAlign = 'right';
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.fillText(`Pelts ${p.pelts}   •   Wolves slain ${state.kills}`, w - 16, 24);
    ctx.font = '13px Trebuchet MS, sans-serif';
    ctx.fillText(`Best: ${best} night${best === 1 ? '' : 's'} survived`, w - 16, 44);

    // Message line.
    if (state.messageT > 0 && state.message) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 16px Trebuchet MS, sans-serif';
      const mw = ctx.measureText(state.message).width + 28;
      ctx.fillStyle = 'rgba(12,16,12,0.72)';
      ctx.fillRect(cx - mw / 2, 74, mw, 30);
      ctx.fillStyle = '#ffe9a8';
      ctx.fillText(state.message, cx, 90);
    }

    // Inventory hotbar (bottom centre).
    const items = [
      { label: 'Wood', count: p.wood, color: '#a9803e' },
      { label: 'Stone', count: p.stone, color: '#9a9a8e' },
      { label: 'Berries', count: p.berries, color: '#ff5a3c' },
      { label: 'Meal', count: p.meals, color: '#e8b64c' },
      { label: 'Torch', count: p.torches, color: '#ff9a2a' },
      { label: 'Pelts', count: p.pelts, color: '#c96a1e' },
    ];
    const bw = 74;
    const bh = 58;
    const bx = cx - (items.length * bw) / 2;
    const by = h - bh - 14;
    items.forEach((item, i) => {
      const x = bx + i * bw;
      ctx.fillStyle = 'rgba(12,16,12,0.78)';
      ctx.fillRect(x + 2, by, bw - 4, bh);
      ctx.strokeStyle = '#5c4a2a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 2, by, bw - 4, bh);
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(x + bw / 2, by + 15, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff3d6';
      ctx.font = 'bold 15px Trebuchet MS, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(item.count), x + bw / 2, by + 34);
      ctx.font = '11px Trebuchet MS, sans-serif';
      ctx.fillStyle = '#cbb98a';
      ctx.fillText(item.label, x + bw / 2, by + 49);
    });

    // Craft buttons (bottom right) — clickable.
    const craftKeys = ['1', '2', '3', '4'];
    const names = ['Campfire', 'Spikes', 'Torch', 'Cook meal'];
    const costs = ['4 wood 2 stone', '3 wood', '2 wood', '3 berries'];
    const cbw = 118;
    const cbh = 46;
    const cbx = w - cbw - 14;
    let cby = h - cbh * 4 - 14 - 8;
    craftKeys.forEach((key, i) => {
      const y = cby + i * (cbh + 6);
      const affordable = key === '1'
        ? p.wood >= RECIPES.fire.wood && p.stone >= RECIPES.fire.stone
        : key === '2'
          ? p.wood >= RECIPES.spikes.wood
          : key === '3'
            ? p.wood >= RECIPES.torch.wood
            : p.berries >= RECIPES.meal.berries;
      ctx.fillStyle = affordable ? 'rgba(58,90,44,0.9)' : 'rgba(30,30,26,0.85)';
      ctx.fillRect(cbx, y, cbw, cbh);
      ctx.strokeStyle = affordable ? '#8ab06a' : '#4a4436';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cbx, y, cbw, cbh);
      ctx.fillStyle = '#fff3d6';
      ctx.font = 'bold 13px Trebuchet MS, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`[${key}] ${names[i]}`, cbx + 8, y + 17);
      ctx.font = '11px Trebuchet MS, sans-serif';
      ctx.fillStyle = '#cbb98a';
      ctx.fillText(costs[i], cbx + 8, y + 34);
      hudButtons.push({ x: cbx, y, w: cbw, h: cbh, craft: key });
    });
    // Eat buttons under the hotbar's left side.
    const ebw = 92;
    const ebx = 14;
    const eby = h - 52 - 12;
    ctx.fillStyle = p.berries > 0 ? 'rgba(120,60,30,0.9)' : 'rgba(30,30,26,0.85)';
    ctx.fillRect(ebx, eby, ebw, 52);
    ctx.strokeStyle = '#8a5a3a';
    ctx.strokeRect(ebx, eby, ebw, 52);
    ctx.fillStyle = '#fff3d6';
    ctx.font = 'bold 13px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('[E] Eat berry', ebx + ebw / 2, eby + 21);
    ctx.font = '11px Trebuchet MS, sans-serif';
    ctx.fillText(`have ${p.berries}`, ebx + ebw / 2, eby + 38);
    hudButtons.push({ x: ebx, y: eby, w: ebw, h: 52, eat: 'berry' });
    ctx.fillStyle = p.meals > 0 ? 'rgba(120,90,20,0.9)' : 'rgba(30,30,26,0.85)';
    ctx.fillRect(ebx + ebw + 8, eby, ebw, 52);
    ctx.strokeStyle = '#8a7a3a';
    ctx.strokeRect(ebx + ebw + 8, eby, ebw, 52);
    ctx.fillStyle = '#fff3d6';
    ctx.font = 'bold 13px Trebuchet MS, sans-serif';
    ctx.fillText('[Q] Eat meal', ebx + ebw / 2 + ebw + 8, eby + 21);
    ctx.font = '11px Trebuchet MS, sans-serif';
    ctx.fillText(`have ${p.meals}`, ebx + ebw / 2 + ebw + 8, eby + 38);
    hudButtons.push({ x: ebx + ebw + 8, y: eby, w: ebw, h: 52, eat: 'meal' });
    ctx.restore();
  }

  function drawOverlay(state, screen, best) {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    ctx.save();
    ctx.textAlign = 'center';
    if (screen === SCREEN_TITLE) {
      ctx.fillStyle = 'rgba(8,10,8,0.55)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffb020';
      ctx.font = 'bold 64px Trebuchet MS, sans-serif';
      ctx.fillText('ASHFALL', w / 2, h / 2 - 70);
      ctx.fillStyle = '#fff3d6';
      ctx.font = 'bold 22px Trebuchet MS, sans-serif';
      ctx.fillText('Survive the Ember Night', w / 2, h / 2 - 32);
      ctx.font = '16px Trebuchet MS, sans-serif';
      ctx.fillStyle = '#e8dcc0';
      ctx.fillText('Gather wood, stone and berries by day. Build a campfire before dark.', w / 2, h / 2 + 8);
      ctx.fillText('Ember wolves hunt at night — firelight and spikes hold them off.', w / 2, h / 2 + 32);
      ctx.fillText('Survive 3 nights to win. WASD / arrows to walk, click or Space to chop and fight,', w / 2, h / 2 + 56);
      ctx.fillText('1-4 to craft, E to eat a berry, Q to eat a cooked meal.', w / 2, h / 2 + 80);
      ctx.fillStyle = '#ffd23c';
      ctx.font = 'bold 20px Trebuchet MS, sans-serif';
      ctx.fillText('Press Space or click to begin', w / 2, h / 2 + 126);
    } else if (screen === SCREEN_PAUSED) {
      ctx.fillStyle = 'rgba(8,10,8,0.6)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff3d6';
      ctx.font = 'bold 44px Trebuchet MS, sans-serif';
      ctx.fillText('Paused', w / 2, h / 2);
      ctx.font = '16px Trebuchet MS, sans-serif';
      ctx.fillText('Press P to carry on.', w / 2, h / 2 + 34);
    } else if (screen === SCREEN_OVER) {
      ctx.fillStyle = 'rgba(20,6,6,0.72)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ff6a5a';
      ctx.font = 'bold 52px Trebuchet MS, sans-serif';
      ctx.fillText('THE EMBERS TOOK YOU', w / 2, h / 2 - 30);
      ctx.fillStyle = '#fff3d6';
      ctx.font = '20px Trebuchet MS, sans-serif';
      ctx.fillText(`You survived ${state.nightsSurvived} night${state.nightsSurvived === 1 ? '' : 's'} and slew ${state.kills} wolves.`, w / 2, h / 2 + 12);
      ctx.fillText('Press Space or click to try again.', w / 2, h / 2 + 44);
    } else if (screen === SCREEN_WIN) {
      ctx.fillStyle = 'rgba(10,18,10,0.45)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffd23c';
      ctx.font = 'bold 52px Trebuchet MS, sans-serif';
      ctx.fillText('YOU SURVIVED!', w / 2, h / 2 - 60);
      ctx.fillStyle = '#fff3d6';
      ctx.font = '22px Trebuchet MS, sans-serif';
      ctx.fillText('Dawn breaks on the fourth morning. Three nights of ember wolves —', w / 2, h / 2 - 16);
      ctx.fillText('and the warden still stands by the fire.', w / 2, h / 2 + 12);
      ctx.font = '18px Trebuchet MS, sans-serif';
      ctx.fillText(`Wolves slain: ${state.kills}   •   Pelts: ${state.player.pelts}   •   Best: ${best} nights`, w / 2, h / 2 + 48);
      ctx.fillStyle = '#ffd23c';
      ctx.font = 'bold 18px Trebuchet MS, sans-serif';
      ctx.fillText('Press Space or click to play again.', w / 2, h / 2 + 88);
    }
    ctx.restore();
  }

  return {
    draw(state, screen, best) {
      resize();
      time = performance.now() / 1000;
      drawWorld(state, screen);
      drawHud(state, screen, best);
      if (screen !== SCREEN_PLAY) drawOverlay(state, screen, best);
    },
    /** Which HUD button (if any) sits under canvas point (x, y). */
    hitTestHud(x, y) {
      for (const b of hudButtons) {
        if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
      }
      return null;
    },
    /** Camera helpers for turning a canvas click into a world point. */
    screenToWorld(state, x, y) {
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      const p = state.player;
      const camX = Math.max(0, Math.min(WORLD_W - w, p.x - w / 2));
      const camY = Math.max(0, Math.min(WORLD_H - h, p.y - h / 2));
      return { x: x + camX, y: y + camY };
    },
  };
}
