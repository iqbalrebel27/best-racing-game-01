// Ember GP — bootstrap: menu, game loop, shot mode, wiring.
// One job: own the page lifecycle. The race rules live in race.js, the
// drawing in render.js, the sound in audio.js.

import { CARS, TRACKS, VIEW_H, VIEW_W } from './config.js';
import { createInput, attachInput, driveInput, endFrame } from './input.js';
import { createRace, updateRace, playerPosition } from './race.js';
import { createRenderer, draw } from './render.js';
import { applyShot } from './shots.js';
import {
  createAudio, unlockAudio, setMuted, updateAudio,
  playCountdownBeep, playGoBeep, playBoostWhoosh, playFinishJingle,
} from './audio.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const statusEl = document.getElementById('status');

const renderer = createRenderer(canvas);
const input = createInput();
attachInput(input, canvas);
const audio = createAudio();

const SELECTABLE_CARS = CARS.filter((c) => c.id !== 'vex');
const menu = {
  cars: SELECTABLE_CARS,
  tracks: TRACKS,
  carIndex: 0,
  trackIndex: 0,
};

let race = null;
let lastLight = -1;
let wasBoosting = false;
let jinglePlayed = false;

function startRace() {
  race = createRace(menu.tracks[menu.trackIndex].id, menu.cars[menu.carIndex].id, CARS);
  race.phase = 'countdown';
  race.countdownT = 3.6;
  lastLight = -1;
  wasBoosting = false;
  jinglePlayed = false;
  // Chase camera starts on the player, zoomed in on the grid.
  renderer.state.camX = race.player.x;
  renderer.state.camY = race.player.y;
  renderer.state.zoom = 1.05;
  setStatus(`Race started on ${race.trackDef.name} in the ${race.player.def.name}.`);
}

function setStatus(text) {
  if (statusEl) statusEl.textContent = text;
}

/** Menu hit areas — must match the layout drawMenu paints in render.js. */
function menuHitAreas() {
  const cw = 300;
  const ch = 210;
  const gap = 24;
  const totalW = menu.cars.length * cw + (menu.cars.length - 1) * gap;
  const cx0 = VIEW_W / 2 - totalW / 2;
  const carCards = menu.cars.map((_, i) => ({
    x: cx0 + i * (cw + gap), y: 190, w: cw, h: ch, index: i,
  }));
  const trackCards = menu.tracks.map((_, i) => ({
    x: VIEW_W / 2 - 330 + i * 330, y: 462, w: 300, h: 84, index: i,
  }));
  return {
    carCards, trackCards,
    startButton: { x: VIEW_W / 2 - 110, y: 648, w: 220, h: 46 },
  };
}

function inside(r, x, y) {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

function updateMenu() {
  if (input.pressed.has('left')) {
    menu.carIndex = (menu.carIndex + menu.cars.length - 1) % menu.cars.length;
    unlockAudio(audio);
  }
  if (input.pressed.has('right')) {
    menu.carIndex = (menu.carIndex + 1) % menu.cars.length;
    unlockAudio(audio);
  }
  if (input.pressed.has('up')) {
    menu.trackIndex = (menu.trackIndex + menu.tracks.length - 1) % menu.tracks.length;
  }
  if (input.pressed.has('down')) {
    menu.trackIndex = (menu.trackIndex + 1) % menu.tracks.length;
  }
  if (input.mouse.clicked) {
    const areas = menuHitAreas();
    const { clickX, clickY } = input.mouse;
    for (const c of areas.carCards) {
      if (inside(c, clickX, clickY)) menu.carIndex = c.index;
    }
    for (const t of areas.trackCards) {
      if (inside(t, clickX, clickY)) menu.trackIndex = t.index;
    }
    if (inside(areas.startButton, clickX, clickY)) {
      unlockAudio(audio);
      startRace();
      return;
    }
  }
  if (input.pressed.has('enter')) {
    unlockAudio(audio);
    startRace();
  }
}

function updateGame(dt) {
  if (!race) return;
  if (input.pressed.has('restart')) {
    startRace();
    return;
  }
  if (input.pressed.has('camera')) {
    race.cameraMode = race.cameraMode === 'chase' ? 'overhead' : 'chase';
  }
  if (input.pressed.has('mute')) setMuted(audio, !audio.muted);

  const locked = race.phase === 'countdown';
  if (race.phase === 'countdown') {
    // Countdown beeps: one per light, a higher one for GO.
    const t = race.countdownT;
    const light = t > 2.4 ? 0 : t > 1.2 ? 1 : t > 0 ? 2 : 3;
    if (light !== lastLight) {
      if (light < 3) playCountdownBeep(audio, light);
      else playGoBeep(audio);
      lastLight = light;
    }
  }
  const wasBoost = race.player.boostTime > 0;
  updateRace(race, driveInput(input, locked), dt);
  if (!wasBoost && race.player.boostTime > 0) playBoostWhoosh(audio);
  if (race.phase === 'finished' && !jinglePlayed) {
    jinglePlayed = true;
    playFinishJingle(audio);
    setStatus(`Finished P${playerPosition(race)} of 4 on ${race.trackDef.name}. Press R to race again.`);
  }
  const racing = race.phase === 'racing';
  updateAudio(
    audio,
    racing ? Math.abs(race.player.speed) / race.player.def.topSpeed : 0,
    racing ? race.player.skid : 0,
    racing,
  );
}

let lastT = performance.now();
function frame(now) {
  const dt = Math.min(1 / 30, Math.max(0, (now - lastT) / 1000));
  lastT = now;
  if (race && race.shotMode) {
    // Frozen still frame: render only, never simulate.
    draw(renderer, race, null);
  } else if (!race) {
    updateMenu();
    // A preview race idles behind the menu so the backdrop is alive.
    draw(renderer, { phase: 'menu', sunT: 0.1, player: null }, menu);
  } else {
    updateGame(dt);
    draw(renderer, race, null);
  }
  endFrame(input);
  requestAnimationFrame(frame);
}

// --- shot mode: ?shot=cover|race|start|finish&seed=1 ---
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
if (shotName) {
  const seed = Number(params.get('seed') ?? 1) || 1;
  race = createRace('ember', 'komet', CARS);
  applyShot(race, shotName, seed);
  renderer.state.camX = race.player.x;
  renderer.state.camY = race.player.y;
  renderer.state.zoom = 1.05;
  setStatus(`Ember GP screenshot staging: ${shotName}.`);
} else {
  setStatus('Ember GP — pick a car and a circuit, then start the race.');
}

// Test hook: the play-test harness reads race state through this.
window.__ember = {
  get race() { return race; },
  get menu() { return menu; },
  startRace,
  version: 'ember-gp-1.0.0',
};

requestAnimationFrame(frame);
