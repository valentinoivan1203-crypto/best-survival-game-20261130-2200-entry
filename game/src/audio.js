// Synthesised WebAudio sounds only — no audio files. The context is created on the
// first player gesture (browsers block audio before that) and every call is a no-op
// until then, so screenshot scenes stay silent.
let ctx = null;
let crackleGain = null;
let crackleOn = false;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    startCrackle();
  } catch {
    ctx = null;
  }
}

function tone(freq, dur, type, vol, slideTo) {
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + dur);
  gain.gain.setValueAtTime(vol, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

function noiseBurst(dur, vol, lowpass) {
  if (!ctx) return;
  const now = ctx.currentTime;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = lowpass;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  src.connect(filter).connect(gain).connect(ctx.destination);
  src.start(now);
}

/** Looping fire crackle: quiet filtered noise whose gain follows firelight. */
function startCrackle() {
  const len = ctx.sampleRate * 2;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.02 * white) / 1.02;
    data[i] = last * 3;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  crackleGain = ctx.createGain();
  crackleGain.gain.value = 0;
  src.connect(filter).connect(crackleGain).connect(ctx.destination);
  src.start();
}

/** 0..1: how close the player stands to a lit fire; drives the crackle volume. */
export function setFireProximity(amount) {
  if (!ctx || !crackleGain) return;
  const target = amount > 0 ? 0.05 + 0.1 * amount : 0;
  crackleGain.gain.setTargetAtTime(target, ctx.currentTime, 0.4);
  crackleOn = target > 0;
}

export function playChop() {
  noiseBurst(0.09, 0.5, 700);
  tone(90, 0.08, 'triangle', 0.35, 55);
}

export function playPickup() {
  tone(620, 0.09, 'sine', 0.25, 940);
}

export function playCraft() {
  tone(520, 0.07, 'square', 0.12, 520);
  setTimeout(() => tone(780, 0.1, 'square', 0.12, 780), 70);
}

export function playGrowl() {
  tone(72, 0.7, 'sawtooth', 0.16, 48);
  noiseBurst(0.5, 0.1, 300);
}

export function playHurt() {
  tone(220, 0.18, 'sawtooth', 0.3, 110);
}

export function playEat() {
  tone(300, 0.08, 'sine', 0.25, 420);
  setTimeout(() => tone(360, 0.08, 'sine', 0.2, 500), 90);
}

export function playWolfDie() {
  tone(160, 0.4, 'sawtooth', 0.25, 40);
  noiseBurst(0.25, 0.2, 500);
}

export function playWin() {
  [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'triangle', 0.25), i * 140));
}

export function isCrackling() {
  return crackleOn;
}
