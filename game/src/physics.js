// Ember GP — car physics: an arcade friction-circle model.
// One job: turn inputs into motion. Braking and turning draw from the same
// grip budget, so braking EARLY is the fast line; a committed slide charges
// a boost that fires on corner exit. No rendering, no race rules here.

import { nearestOnTrack, pointAt, wrapS } from './tracks.js';

const WHEELBASE = 5.2; // world units between the axles (sets the yaw rate)
const GRIP_BASE = 240; // friction-circle budget at grip 1.0 (units/s^2)
const DRAG = 0.02; // speed-proportional drag (small: the engine taper is the limiter)
const ROLLING = 6; // constant rolling drag
const OFFTRACK_DRAG = 90; // extra drag on the sand — going wide costs time
const WALL_MARGIN = 2.6; // car half-width past the white line before the wall
const MAX_REVERSE = 70;

export function makeCar(track, def, slot, isPlayer) {
  // Grid slots sit just behind the start line, staggered two by two.
  const back = 26 + Math.floor(slot / 2) * 13;
  const side = slot % 2 === 0 ? -4.2 : 4.2;
  const p = pointAt(track, track.length - back);
  const x = p.x + p.nx * side;
  const y = p.y + p.ny * side;
  return {
    def, isPlayer,
    x, y, heading: Math.atan2(p.ty, p.tx),
    speed: 0, latVel: 0,
    s: wrapS(track, track.length - back),
    lateral: side,
    progress: -back, // continuous race distance (can go negative pre-start)
    prevProgress: -back,
    lap: 1, nextCp: 0, lapStart: 0,
    lapTimes: [], bestLap: null, finishTime: null, finished: false,
    drift: false, driftTime: 0, boost: 0, boostTime: 0,
    offTrack: false, braking: false, scraping: false,
    skid: 0, // 0..1 how hard the tyres are sliding (for sound + smoke)
    steerVis: 0,
    gridSlot: slot,
    aiNoise: 0,
  };
}

/**
 * One physics step. `input` is {throttle 0..1, brake 0..1, steer -1..1,
 * drift bool}. `dt` in seconds. Mutates the car and returns events the
 * race layer records (skid segments, dust, sparks).
 */
export function stepCar(car, input, dt, track) {
  const def = car.def;
  const top = def.topSpeed * (car.boostTime > 0 ? 1.22 : 1);
  const fwdX = Math.cos(car.heading);
  const fwdY = Math.sin(car.heading);
  const rightX = -fwdY;
  const rightY = fwdX;

  // --- longitudinal: engine, brakes, drag ---
  let accel = 0;
  if (input.throttle > 0) {
    accel += def.accel * input.throttle * Math.max(0, 1 - car.speed / top);
  }
  car.braking = false;
  if (input.brake > 0) {
    if (car.speed > 8) {
      accel -= 330 * input.brake;
      car.braking = true;
    } else {
      accel -= 95 * input.brake; // reverse out of trouble
    }
  }
  if (car.boostTime > 0) {
    accel += 190;
    car.boostTime -= dt;
  }
  // Drag: a constant rolling term plus speed-squared drag, then the extra
  // drag of running on sand when off the road.
  accel -= Math.sign(car.speed) * (ROLLING + DRAG * Math.abs(car.speed));
  if (car.offTrack) accel -= Math.sign(car.speed) * OFFTRACK_DRAG;
  car.speed += accel * dt;
  if (car.speed < -MAX_REVERSE) car.speed = -MAX_REVERSE;
  if (Math.abs(car.speed) < 1.5 && input.throttle === 0 && input.brake === 0) car.speed = 0;

  // --- lateral: the friction circle ---
  // Steering authority grows with speed, then tapers so the car is not
  // twitchy flat-out. Full lock at speed turns a radius of ~90 units —
  // tighter than any corner on either track, so the car can oversteer,
  // but it cannot spin on a straight.
  const spd = Math.abs(car.speed);
  const steerAuthority = 0.085 * def.steer * Math.min(1, spd / 60) * (1 - 0.45 * Math.min(1, spd / top));
  const steerAngle = input.steer * steerAuthority;
  const yawRate = (car.speed / WHEELBASE) * Math.tan(steerAngle);
  // How much lateral grip this turn asks for.
  const lateralDemand = Math.abs(yawRate * car.speed);
  const budget = GRIP_BASE * def.grip;
  const slip = Math.max(0, lateralDemand - budget) / budget;

  const turningHard = Math.abs(input.steer) > 0.25 || Math.abs(yawRate) > 0.9;
  const wantDrift = input.drift && spd > 95 && turningHard;
  if (wantDrift) {
    // A committed slide: the rear steps out, grip drops, boost charges.
    car.drift = true;
    car.driftTime += dt;
    const slideTarget = input.steer * 92 * def.driftBoost;
    car.latVel += (slideTarget - car.latVel) * Math.min(1, 5.5 * dt);
    car.boost = Math.min(1, car.boost + dt * 0.85 * def.driftBoost);
    car.skid = 1;
  } else {
    car.drift = false;
    if (slip > 0.25) {
      // Tyres over the limit: slide out, scrub speed, leave a mark.
      car.latVel += Math.sign(yawRate || input.steer || 1) * slip * 160 * dt;
      car.skid = Math.min(1, slip);
      car.speed -= slip * 26 * dt;
    } else {
      car.skid = Math.max(0, car.skid - dt * 4);
    }
    // Grip pulls the slide back in.
    car.latVel *= Math.exp(-(2.6 * def.grip) * dt);
  }
  if (car.driftTime > 0.05 && !car.drift && car.boost >= 1 && car.boostTime <= 0) {
    // A full meter fires the boost on corner exit.
    car.boostTime = 0.85;
    car.boost = 0;
    car.driftTime = 0;
  }
  if (car.boostTime > 0) car.boost = 0;
  car.heading += yawRate * dt * (car.speed >= 0 ? 1 : -1);
  car.steerVis += (input.steer - car.steerVis) * Math.min(1, 10 * dt);

  // --- integrate ---
  car.x += (fwdX * car.speed + rightX * car.latVel) * dt;
  car.y += (fwdY * car.speed + rightY * car.latVel) * dt;

  // --- track limits: sand drag, then the tyre wall ---
  const near = nearestOnTrack(track, car.x, car.y);
  car.s = near.s;
  car.lateral = near.lateral;
  const half = track.halfWidth;
  car.offTrack = Math.abs(near.lateral) > half - 0.5;
  car.scraping = false;
  if (Math.abs(near.lateral) > half + WALL_MARGIN) {
    const side = Math.sign(near.lateral);
    // Push the car back inside the wall and scrub the slide.
    const p = pointAt(track, near.s);
    const targetLat = side * (half + WALL_MARGIN - 0.2);
    car.x = p.x + p.nx * targetLat;
    car.y = p.y + p.ny * targetLat;
    car.latVel *= -0.25;
    if (Math.abs(car.speed) > 60) {
      car.speed *= 0.72;
      car.scraping = true;
    }
  }

  // --- continuous race progress (clamped per step so a teleport across
  // the infield can never jump the standings or the lap logic) ---
  let ds = car.s - (car.prevS ?? car.s);
  const L = track.length;
  if (ds > L / 2) ds -= L;
  if (ds < -L / 2) ds += L;
  const maxStep = Math.abs(car.speed) * dt * 1.6 + 6;
  ds = Math.max(-maxStep, Math.min(maxStep, ds));
  car.progress += ds;
  car.prevS = car.s;
  return car;
}

/** Speed in km/h for the HUD (display scale from config). */
export function kmh(car) {
  return Math.round((Math.abs(car.speed) / 322) * 248);
}
