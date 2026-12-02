// Ember GP — the race itself: phases, laps, checkpoints, positions and
// results. One job: the rules. Lap counting is cheat-proof: a lap only
// counts after every checkpoint gate is crossed in order, on the track —
// cutting across the infield skips a gate and the lap never counts.

import { buildTrack, pointAt, wrapS } from './tracks.js';
import { CHECKPOINTS, TOTAL_LAPS, TRACKS } from './config.js';
import { makeCar, stepCar } from './physics.js';
import { aiInput } from './ai.js';

export function createRace(trackId, carId, carDefs) {
  const trackDef = TRACKS.find((t) => t.id === trackId) ?? TRACKS[0];
  const track = buildTrack(trackDef);
  const playerDef = carDefs.find((c) => c.id === carId) ?? carDefs[0];
  const rivalDefs = carDefs.filter((c) => c.id !== carId).slice(0, 3);
  const grid = [playerDef, ...rivalDefs];
  const cars = grid.map((def, i) => makeCar(track, def, i, i === 0));
  // Checkpoint gates: absolute arc positions within a lap.
  const gates = CHECKPOINTS.map((f) => f * track.length);
  return {
    trackDef, track, cars,
    player: cars[0],
    gates,
    phase: 'countdown', // menu | countdown | racing | finished
    countdownT: 3.6, // 3 lights, then GO
    time: 0,
    lapFlash: 0, // seconds left showing the last lap time
    lastLapText: '',
    ticker: '',
    tickerT: 0,
    _tickT: 0,
    results: null,
    skids: [], // {x1,y1,x2,y2,life} tyre marks that persist per lap
    dust: [], // {x,y,vx,vy,life,size}
    sparks: [], // {x,y,vx,vy,life}
    shake: 0,
    cameraMode: 'chase', // chase | overhead
    sunT: 0, // 0..1 across the race: the sun drops as laps pass
  };
}

/** Positions by continuous progress, best first. Returns [{car, pos}]. */
export function standings(race) {
  const order = [...race.cars].sort((a, b) => b.progress - a.progress);
  return order.map((car, i) => ({ car, pos: i + 1 }));
}

export function playerPosition(race) {
  return standings(race).find((s) => s.car.isPlayer).pos;
}

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

function gapText(a, b) {
  const gap = Math.abs(a.progress - b.progress);
  const speed = Math.max(60, Math.abs(a.speed));
  return `${(gap / speed).toFixed(1)}s`;
}

/** Did arc position s move forward across `target` this frame? Handles the
 *  wrap at the start line, ignores reversing, and ignores teleports (a
 *  nearest-point jump across the infield is not a crossing). */
function crossedForward(prevS, newS, target, L, maxJump) {
  let ds = newS - prevS;
  if (ds > L / 2) ds -= L;
  if (ds < -L / 2) ds += L;
  if (ds <= 0 || ds > maxJump) return false;
  if (newS >= prevS) return prevS < target && target <= newS;
  // Wrapped past the start line this frame.
  return target > prevS || target <= newS;
}

/** Advance one car through the checkpoint gates and lap logic.
 *  A gate counts only when the car crosses its arc position, in order,
 *  while on the road. A lap counts only when every gate was hit and the
 *  car then crosses the start/finish line. Cutting across the infield
 *  skips a gate, so the lap never counts — the car must loop around and
 *  hit the gate properly on the next lap. */
function checkGates(race, car, prevS) {
  if (car.finished) return;
  const L = race.track.length;
  const maxJump = Math.max(30, Math.abs(car.speed) * (1 / 30) * 2 + 12);
  const gateS = race.gates[car.nextCp];
  if (gateS !== undefined && crossedForward(prevS, car.s, gateS, L, maxJump)) {
    if (Math.abs(car.lateral) <= race.track.halfWidth + 12) {
      car.nextCp += 1;
    }
    // Off-track at the gate: the crossing is spent, the gate stays missed.
  }
  if (crossedForward(prevS, car.s, 0, L, maxJump)) {
    if (car.nextCp >= race.gates.length) {
      const lapTime = race.time - car.lapStart;
      car.lapTimes.push(lapTime);
      if (car.bestLap == null || lapTime < car.bestLap) car.bestLap = lapTime;
      if (car.isPlayer) {
        race.lastLapText = `LAP ${car.lap} — ${fmtTime(lapTime)}`;
        race.lapFlash = 3;
      }
      car.lap += 1;
      car.lapStart = race.time;
      if (car.lap > TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = race.time;
      }
    }
    // Either way a new lap attempt starts: gates reset.
    car.nextCp = 0;
  }
}

function buildResults(race) {
  const order = standings(race);
  const rows = order.map(({ car, pos }) => ({
    pos,
    name: car.def.name,
    color: car.def.color,
    total: car.finishTime ?? race.time,
    bestLap: car.bestLap,
    laps: car.lapTimes,
    isPlayer: car.isPlayer,
  }));
  race.results = {
    rows,
    winner: rows[0],
    playerRow: rows.find((r) => r.isPlayer),
    playerBest: race.player.bestLap,
    raceTime: race.time,
  };
}

function updateTicker(race) {
  const order = standings(race);
  const pi = order.findIndex((s) => s.car.isPlayer);
  const me = order[pi];
  if (pi > 0) {
    const ahead = order[pi - 1];
    race.ticker = `P${pi + 1} — ${ahead.car.def.name} ${gapText(ahead.car, me.car)} ahead`;
  } else if (order.length > 1) {
    const behind = order[1];
    race.ticker = `P1 — ${behind.car.def.name} ${gapText(me.car, behind.car)} behind`;
  } else {
    race.ticker = '';
  }
  race.tickerT = 2.5;
}

/** Record skid segments and dust from a car's motion this frame. */
function recordMarks(race, car, prevX, prevY, dt) {
  const moving = Math.abs(car.speed) > 40;
  if (car.skid > 0.45 && moving) {
    race.skids.push({ x1: prevX, y1: prevY, x2: car.x, y2: car.y, life: 1 });
    if (race.skids.length > 900) race.skids.splice(0, race.skids.length - 900);
  }
  if (car.offTrack && moving && Math.random() < 0.6) {
    race.dust.push({
      x: car.x, y: car.y,
      vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30,
      life: 0.7, size: 5 + Math.random() * 7,
    });
  }
  if (car.scraping) {
    for (let i = 0; i < 4; i++) {
      race.sparks.push({
        x: car.x, y: car.y,
        vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.5) * 260,
        life: 0.35,
      });
    }
    race.shake = Math.max(race.shake, 0.35);
  }
  if (car.boostTime > 0 && moving) {
    const back = Math.atan2(Math.sin(car.heading), Math.cos(car.heading)) + Math.PI;
    race.dust.push({
      x: car.x + Math.cos(back) * 3, y: car.y + Math.sin(back) * 3,
      vx: Math.cos(back) * 60, vy: Math.sin(back) * 60,
      life: 0.3, size: 4, flame: true,
    });
  }
  void dt;
}

function decayParticles(race, dt) {
  for (const p of race.dust) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  race.dust = race.dust.filter((p) => p.life > 0);
  for (const p of race.sparks) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  race.sparks = race.sparks.filter((p) => p.life > 0);
  for (const s of race.skids) s.life -= dt * 0.04;
  race.skids = race.skids.filter((s) => s.life > 0);
  race.shake = Math.max(0, race.shake - dt * 1.4);
  if (race.lapFlash > 0) race.lapFlash -= dt;
  if (race.tickerT > 0) race.tickerT -= dt;
}

/** One simulation step. `input` is the player's {throttle, brake, steer, drift}. */
export function updateRace(race, input, dt) {
  if (race.phase === 'countdown') {
    race.countdownT -= dt;
    if (race.countdownT <= 0) {
      race.phase = 'racing';
      race.time = 0;
      for (const car of race.cars) car.lapStart = 0;
    }
    return;
  }
  if (race.phase !== 'racing') return;
  race.time += dt;
  race.sunT = Math.min(1, race.time / 150);

  const player = race.player;
  const prevX = player.x;
  const prevY = player.y;
  const prevS = player.s;
  stepCar(player, input, dt, race.track);
  checkGates(race, player, prevS);
  recordMarks(race, player, prevX, prevY, dt);

  for (const car of race.cars) {
    if (car.isPlayer) continue;
    const px = car.x;
    const py = car.y;
    const ps = car.s;
    const ai = aiInput(car, race.track, player.progress);
    stepCar(car, ai, dt, race.track);
    checkGates(race, car, ps);
    recordMarks(race, car, px, py, dt);
  }

  if (race.time - (race._tickT ?? 0) > 2) {
    race._tickT = race.time;
    updateTicker(race);
  }
  decayParticles(race, dt);

  if (race.cars.every((c) => c.finished)) {
    race.phase = 'finished';
    buildResults(race);
  }
}

export { fmtTime };
