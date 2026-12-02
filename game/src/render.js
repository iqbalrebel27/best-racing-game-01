// Ember GP — canvas rendering: the dusk canyon, the track, the cars, the
// HUD. One job: draw the race. No game rules here, only what the eye sees.
// The camera is north-up (Micro Machines readability): the whole track
// shape stays learnable, and the cover shot reads at a glance.

import { PALETTE, TOTAL_LAPS, VIEW_H, VIEW_W } from './config.js';
import { kmh } from './physics.js';
import { fmtTime, playerPosition, standings } from './race.js';
import { pointAt } from './tracks.js';

const TAU = Math.PI * 2;

// Sky warms as the sun drops: lerp between golden-hour and ember dusk.
function skyColors(sunT) {
  const stops = [
    ['#f7b267', '#e07a3f', '#7a4a2b'], // lap 1: golden hour
    ['#ef8f4c', '#c85a33', '#5d2f24'], // lap 2: warming
    ['#d96a3a', '#93392a', '#3c1d22'], // lap 3: ember dusk
  ];
  const i = Math.min(2, Math.floor(sunT * 3));
  return stops[i];
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const state = {
    camX: 0, camY: 0, zoom: 1, shakeX: 0, shakeY: 0,
  };
  return { ctx, state };
}

function worldToScreen(state, x, y) {
  return [(x - state.camX) * state.zoom + VIEW_W / 2, (y - state.camY) * state.zoom + VIEW_H / 2];
}

/** Fit the whole track in view (cover shot + overhead camera). */
export function fitCamera(state, track, pad = 60) {
  const b = track.bounds;
  const w = b.maxX - b.minX + pad * 2;
  const h = b.maxY - b.minY + pad * 2;
  state.zoom = Math.min(VIEW_W / w, VIEW_H / h);
  state.camX = (b.minX + b.maxX) / 2;
  state.camY = (b.minY + b.maxY) / 2;
}

function drawSky(ctx, race, w, h) {
  const [top, mid, low] = skyColors(race.sunT);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, top);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, low);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // The sun: low on the horizon, dropping as laps pass. Kept to the left
  // of the frame, where the track rarely covers it.
  const sunX = w * 0.16;
  const sunY = h * (0.3 - race.sunT * 0.14);
  const sg = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
  sg.addColorStop(0, 'rgba(255, 236, 180, 0.95)');
  sg.addColorStop(0.35, 'rgba(255, 178, 92, 0.55)');
  sg.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = sg;
  ctx.fillRect(sunX - 95, sunY - 95, 190, 190);
  ctx.fillStyle = '#fff0c0';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 26, 0, TAU);
  ctx.fill();
}

function drawMesas(ctx, race, w, h) {
  // Distant canyon silhouettes, parallax-frozen (they frame the track).
  ctx.fillStyle = 'rgba(58, 26, 22, 0.55)';
  const mesas = [
    [0, 0.62, 0.24, 0.1], [0.22, 0.66, 0.3, 0.14], [0.5, 0.6, 0.26, 0.09],
    [0.74, 0.65, 0.34, 0.13],
  ];
  for (const [fx, fy, fw, fh] of mesas) {
    const x = fx * w;
    const y = fy * h;
    ctx.beginPath();
    ctx.moveTo(x, y + fh * h);
    ctx.lineTo(x, y + fh * h * 0.35);
    ctx.lineTo(x + fw * w * 0.18, y);
    ctx.lineTo(x + fw * w * 0.82, y);
    ctx.lineTo(x + fw * w, y + fh * h * 0.35);
    ctx.lineTo(x + fw * w, y + fh * h);
    ctx.closePath();
    ctx.fill();
  }
  // Sand floor.
  const g = ctx.createLinearGradient(0, h * 0.55, 0, h);
  g.addColorStop(0, PALETTE.sand);
  g.addColorStop(1, PALETTE.sandDark);
  ctx.fillStyle = g;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);
}

function trackPath(ctx, state, track, offset) {
  const pts = track.pts;
  ctx.beginPath();
  for (let i = 0; i <= pts.length; i++) {
    const p = pts[i % pts.length];
    const nx = -track.ty[i % pts.length];
    const ny = track.tx[i % pts.length];
    const [sx, sy] = worldToScreen(state, p[0] + nx * offset, p[1] + ny * offset);
    if (i === 0) ctx.moveTo(sx, sy);
    else ctx.lineTo(sx, sy);
  }
  ctx.closePath();
}

function drawTrack(ctx, state, race) {
  const track = race.track;
  // Tyre-wall shadow, then asphalt.
  ctx.fillStyle = '#241a12';
  trackPath(ctx, state, track, track.halfWidth + 7);
  ctx.fill();
  ctx.fillStyle = PALETTE.asphalt;
  trackPath(ctx, state, track, track.halfWidth);
  ctx.fill();
  ctx.fillStyle = PALETTE.asphaltDark;
  trackPath(ctx, state, track, track.halfWidth - 3.5);
  ctx.fill();
  // Edge lines.
  ctx.strokeStyle = 'rgba(242, 237, 226, 0.85)';
  ctx.lineWidth = Math.max(1, 1.6 * state.zoom);
  trackPath(ctx, state, track, track.halfWidth - 1.2);
  ctx.stroke();
  trackPath(ctx, state, track, -(track.halfWidth - 1.2));
  ctx.stroke();
  // Centre dashes.
  ctx.strokeStyle = 'rgba(255, 209, 120, 0.5)';
  ctx.setLineDash([14 * state.zoom, 18 * state.zoom]);
  ctx.lineWidth = Math.max(1, 1.4 * state.zoom);
  trackPath(ctx, state, track, 0);
  ctx.stroke();
  ctx.setLineDash([]);
  // Kerbs on the tight corners: red/white blocks where curvature is high.
  const pts = track.pts;
  for (let i = 0; i < pts.length; i += 2) {
    if (track.curve[i] < 0.0042) continue;
    const [sx, sy] = worldToScreen(state, pts[i][0], pts[i][1]);
    const nx = -track.ty[i];
    const ny = track.tx[i];
    const k = Math.floor(i / 2) % 2 === 0 ? PALETTE.kerbRed : PALETTE.kerbWhite;
    ctx.fillStyle = k;
    const w = 5.5 * state.zoom;
    const h = 2.6 * state.zoom;
    ctx.save();
    ctx.translate(sx + nx * (track.halfWidth + 1.5) * state.zoom, sy + ny * (track.halfWidth + 1.5) * state.zoom);
    ctx.rotate(Math.atan2(track.ty[i], track.tx[i]));
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
  // Start/finish gantry: a checkered band across the road.
  const p0 = pointAt(track, 0);
  const hw = track.halfWidth;
  ctx.save();
  ctx.translate((p0.x - state.camX) * state.zoom + VIEW_W / 2, (p0.y - state.camY) * state.zoom + VIEW_H / 2);
  ctx.rotate(Math.atan2(p0.ty, p0.tx));
  const bandW = hw * 2 * state.zoom;
  const bandH = 7 * state.zoom;
  const cols = 12;
  for (let c = 0; c < cols; c++) {
    ctx.fillStyle = c % 2 === 0 ? '#f5f0e4' : '#191919';
    ctx.fillRect(-bandW / 2 + (c * bandW) / cols, -bandH / 2, bandW / cols + 0.5, bandH);
  }
  // Gantry posts + banner.
  ctx.fillStyle = '#20242a';
  ctx.fillRect(-bandW / 2 - 4 * state.zoom, -26 * state.zoom, 3 * state.zoom, 26 * state.zoom);
  ctx.fillRect(bandW / 2 + 1 * state.zoom, -26 * state.zoom, 3 * state.zoom, 26 * state.zoom);
  ctx.fillStyle = PALETTE.ember;
  ctx.fillRect(-bandW / 2 - 4 * state.zoom, -30 * state.zoom, bandW + 8 * state.zoom, 5 * state.zoom);
  ctx.fillStyle = '#fff3df';
  ctx.font = `bold ${Math.max(9, 11 * state.zoom)}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EMBER GP', 0, -27.5 * state.zoom);
  ctx.restore();
}

function drawSkids(ctx, state, race) {
  ctx.lineCap = 'round';
  for (const s of race.skids) {
    const [x1, y1] = worldToScreen(state, s.x1, s.y1);
    const [x2, y2] = worldToScreen(state, s.x2, s.y2);
    ctx.strokeStyle = `rgba(20, 16, 14, ${0.55 * s.life})`;
    ctx.lineWidth = Math.max(1, 2.4 * state.zoom);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
}

function drawParticles(ctx, state, race) {
  for (const p of race.dust) {
    const [sx, sy] = worldToScreen(state, p.x, p.y);
    if (p.flame) {
      ctx.fillStyle = `rgba(255, ${140 + Math.floor(80 * p.life)}, 30, ${0.9 * p.life})`;
      ctx.beginPath();
      ctx.arc(sx, sy, (3 + 9 * p.life) * state.zoom, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(214, 178, 128, ${0.5 * p.life})`;
      ctx.beginPath();
      ctx.arc(sx, sy, p.size * state.zoom * (1.6 - p.life), 0, TAU);
      ctx.fill();
    }
  }
  for (const p of race.sparks) {
    const [sx, sy] = worldToScreen(state, p.x, p.y);
    ctx.fillStyle = `rgba(255, 220, 120, ${p.life / 0.35})`;
    ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
  }
}

// --- cars: three silhouettes, told apart by shape, not just colour ---
function drawCar(ctx, state, car) {
  const [sx, sy] = worldToScreen(state, car.x, car.y);
  // Cars never shrink below a readable size, however far the camera is.
  const z = Math.max(state.zoom, 0.8);
  const L = 4.6 * z; // half-length
  const W = 2.1 * z; // half-width
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(car.heading);
  ctx.shadowColor = 'rgba(0,0,0,0.4)';
  ctx.shadowBlur = 6 * z;
  ctx.shadowOffsetY = 3 * z;
  const def = car.def;
  ctx.fillStyle = def.color;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = Math.max(1, 1.2 * z);
  ctx.beginPath();
  if (def.silhouette === 'dart' || def.silhouette === 'needle') {
    // Long nose, tapered tail.
    ctx.moveTo(L, 0);
    ctx.lineTo(L * 0.45, -W * 0.82);
    ctx.lineTo(-L * 0.75, -W * 0.72);
    ctx.lineTo(-L, 0);
    ctx.lineTo(-L * 0.75, W * 0.72);
    ctx.lineTo(L * 0.45, W * 0.82);
    ctx.closePath();
  } else if (def.silhouette === 'coupe') {
    // Wide body with a rear spoiler.
    ctx.moveTo(L * 0.92, 0);
    ctx.lineTo(L * 0.55, -W);
    ctx.lineTo(-L * 0.6, -W);
    ctx.lineTo(-L * 0.92, -W * 0.9);
    ctx.lineTo(-L * 0.92, W * 0.9);
    ctx.lineTo(-L * 0.6, W);
    ctx.lineTo(L * 0.55, W);
    ctx.closePath();
  } else {
    // Hauler: boxy body, cab block.
    ctx.rect(-L, -W, L * 2, W * 2);
  }
  ctx.fill();
  ctx.stroke();
  ctx.shadowColor = 'transparent';
  // Canopy / cab.
  ctx.fillStyle = 'rgba(12, 20, 26, 0.85)';
  ctx.beginPath();
  if (def.silhouette === 'hauler') {
    ctx.rect(-L * 0.1, -W * 0.62, L * 0.62, W * 1.24);
  } else {
    ctx.ellipse(L * 0.05, 0, L * 0.42, W * 0.52, 0, 0, TAU);
  }
  ctx.fill();
  // Accent stripe.
  ctx.fillStyle = def.accent;
  ctx.fillRect(-L * 0.55, -W * 0.16, L * 1.1, W * 0.32);
  if (def.silhouette === 'coupe') {
    // Spoiler.
    ctx.fillStyle = def.color;
    ctx.fillRect(-L * 1.02, -W * 1.05, L * 0.14, W * 2.1);
  }
  // Brake lights.
  if (car.braking) {
    ctx.fillStyle = '#ff2a1a';
    ctx.fillRect(-L - 1, -W * 0.7, 2.4 * z, W * 0.42);
    ctx.fillRect(-L - 1, W * 0.28, 2.4 * z, W * 0.42);
  }
  // Boost flame on the tail.
  if (car.boostTime > 0) {
    ctx.fillStyle = 'rgba(255, 150, 40, 0.95)';
    ctx.beginPath();
    ctx.moveTo(-L, -W * 0.4);
    ctx.lineTo(-L - (7 + Math.random() * 5) * z, 0);
    ctx.lineTo(-L, W * 0.4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Player marker: a small chevron above the car.
  if (car.isPlayer) {
    ctx.fillStyle = '#fff3df';
    ctx.beginPath();
    ctx.moveTo(sx, sy - 26 * z);
    ctx.lineTo(sx - 6 * z, sy - 33 * z);
    ctx.lineTo(sx + 6 * z, sy - 33 * z);
    ctx.closePath();
    ctx.fill();
  }
}

function drawSpeedLines(ctx, race) {
  const player = race.player;
  const spd = Math.abs(player.speed) / player.def.topSpeed;
  if (spd < 0.68 || race.phase !== 'racing') return;
  const n = Math.floor((spd - 0.68) * 40);
  ctx.strokeStyle = 'rgba(255, 243, 223, 0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    const r = 180 + Math.random() * 320;
    const x = VIEW_W / 2 + Math.cos(a) * r;
    const y = VIEW_H / 2 + Math.sin(a) * r;
    const len = 14 + spd * 26;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    ctx.stroke();
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawMinimap(ctx, race) {
  const track = race.track;
  const b = track.bounds;
  const mw = 168;
  const mh = 118;
  const mx = VIEW_W - mw - 18;
  const my = 16;
  ctx.fillStyle = 'rgba(8, 34, 38, 0.72)';
  roundRect(ctx, mx - 6, my - 6, mw + 12, mh + 12, 8);
  ctx.fill();
  const sx = mw / (b.maxX - b.minX);
  const sy = mh / (b.maxY - b.minY);
  const s = Math.min(sx, sy);
  const ox = mx + (mw - (b.maxX - b.minX) * s) / 2;
  const oy = my + (mh - (b.maxY - b.minY) * s) / 2;
  ctx.strokeStyle = 'rgba(255, 243, 223, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= track.pts.length; i++) {
    const p = track.pts[i % track.pts.length];
    const px = ox + (p[0] - b.minX) * s;
    const py = oy + (p[1] - b.minY) * s;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.def.color;
    ctx.beginPath();
    ctx.arc(ox + (car.x - b.minX) * s, oy + (car.y - b.minY) * s, car.isPlayer ? 4.5 : 3.2, 0, TAU);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

function drawHUD(ctx, race) {
  const player = race.player;
  const pos = playerPosition(race);
  ctx.textBaseline = 'alphabetic';
  // Top-left: position + gap ticker.
  ctx.fillStyle = 'rgba(8, 34, 38, 0.72)';
  roundRect(ctx, 16, 14, 150, 64, 8);
  ctx.fill();
  ctx.fillStyle = PALETTE.hud;
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`P${pos}`, 28, 48);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(`of 4  •  ${race.trackDef.name}`, 72, 46);
  if (race.tickerT > 0 && race.ticker) {
    ctx.fillStyle = 'rgba(8, 34, 38, 0.72)';
    roundRect(ctx, 16, 86, Math.min(340, 24 + race.ticker.length * 7.4), 28, 7);
    ctx.fill();
    ctx.fillStyle = PALETTE.hud;
    ctx.font = '13px sans-serif';
    ctx.fillText(race.ticker, 26, 105);
  }
  // Top-centre: lap counter + lap time + checkpoint dots.
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8, 34, 38, 0.72)';
  roundRect(ctx, VIEW_W / 2 - 110, 14, 220, 78, 8);
  ctx.fill();
  ctx.fillStyle = PALETTE.hud;
  ctx.font = 'bold 26px sans-serif';
  const lapShown = Math.min(player.lap, TOTAL_LAPS);
  ctx.fillText(`LAP ${lapShown}/${TOTAL_LAPS}`, VIEW_W / 2, 44);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  const cur = race.phase === 'racing' ? race.time - player.lapStart : 0;
  ctx.fillText(
    `LAP ${fmtTime(cur)}   BEST ${player.bestLap == null ? '--:--.---' : fmtTime(player.bestLap)}`,
    VIEW_W / 2, 66,
  );
  // Checkpoint dots: the gates hit so far this lap (a lap needs all three).
  const dotY = 84;
  for (let i = 0; i < race.gates.length; i++) {
    const dx = VIEW_W / 2 - 52 + i * 16;
    ctx.fillStyle = i < player.nextCp ? '#19b8a6' : 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(dx, dotY, 4, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('CHECKPOINTS', VIEW_W / 2 + 2, dotY + 4);
  ctx.textAlign = 'center';
  if (race.lapFlash > 0) {
    ctx.fillStyle = '#ffcf5e';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(race.lastLapText, VIEW_W / 2, 108);
  }
  // Bottom-right: speed + boost.
  const kmhV = kmh(player);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(8, 34, 38, 0.72)';
  roundRect(ctx, VIEW_W - 196, VIEW_H - 92, 180, 76, 8);
  ctx.fill();
  ctx.fillStyle = PALETTE.hud;
  ctx.font = 'bold 40px sans-serif';
  ctx.fillText(`${kmhV}`, VIEW_W - 66, VIEW_H - 36);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('km/h', VIEW_W - 30, VIEW_H - 36);
  // Speed bar.
  const frac = Math.min(1, Math.abs(player.speed) / player.def.topSpeed);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(VIEW_W - 180, VIEW_H - 26, 148, 7);
  ctx.fillStyle = frac > 0.85 ? '#ff7a1a' : '#ffd23e';
  ctx.fillRect(VIEW_W - 180, VIEW_H - 26, 148 * frac, 7);
  // Boost meter.
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(VIEW_W - 180, VIEW_H - 14, 148, 5);
  ctx.fillStyle = player.boost >= 1 ? '#ff5e3a' : '#19b8a6';
  ctx.fillRect(VIEW_W - 180, VIEW_H - 14, 148 * player.boost, 5);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(player.boost >= 1 ? 'BOOST READY — drift out!' : 'BOOST', VIEW_W - 180, VIEW_H - 98);
  // Bottom-left: controls hint (fades after lap 1).
  if (player.lap <= 1 && race.phase === 'racing') {
    ctx.fillStyle = 'rgba(8, 34, 38, 0.6)';
    roundRect(ctx, 16, VIEW_H - 52, 320, 36, 7);
    ctx.fill();
    ctx.fillStyle = PALETTE.hud;
    ctx.font = '13px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('↑/W accelerate   ↓/S brake   ←/→ steer   SPACE drift   R restart', 26, VIEW_H - 29);
  }
  drawMinimap(ctx, race);
}

function drawCountdown(ctx, race) {
  const t = race.countdownT;
  const lit = t > 2.4 ? 0 : t > 1.2 ? 1 : t > 0 ? 2 : 3;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8, 34, 38, 0.78)';
  roundRect(ctx, VIEW_W / 2 - 150, 96, 300, 132, 10);
  ctx.fill();
  // Three light gantry.
  for (let i = 0; i < 3; i++) {
    const cx = VIEW_W / 2 - 64 + i * 64;
    ctx.fillStyle = i < lit ? '#ff2a1a' : '#3a1414';
    if (i < lit) {
      ctx.shadowColor = '#ff2a1a';
      ctx.shadowBlur = 18;
    }
    ctx.beginPath();
    ctx.arc(cx, 138, 20, 0, TAU);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.fillStyle = PALETTE.hud;
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(lit < 3 ? `${3 - lit}` : 'GO!', VIEW_W / 2, 190);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('Hold ↑ to launch — controls lock until GO', VIEW_W / 2, 216);
}

function drawResults(ctx, race) {
  const r = race.results;
  ctx.fillStyle = 'rgba(5, 18, 22, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 620;
  const h = 460;
  const x = VIEW_W / 2 - w / 2;
  const y = VIEW_H / 2 - h / 2;
  ctx.fillStyle = '#0e3a3f';
  roundRect(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = PALETTE.ember;
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 14);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hud;
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('🏁  RACE COMPLETE', VIEW_W / 2, y + 58);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText(
    `${race.trackDef.name}  •  ${TOTAL_LAPS} laps  •  ${r.playerRow.pos === 1 ? 'You won the Ember GP!' : `You finished P${r.playerRow.pos}`}`,
    VIEW_W / 2, y + 86,
  );
  // Standings table.
  const rows = r.rows;
  let ry = y + 122;
  ctx.font = 'bold 16px sans-serif';
  ctx.textAlign = 'left';
  for (const row of rows) {
    const isMe = row.isPlayer;
    if (isMe) {
      ctx.fillStyle = 'rgba(255, 122, 26, 0.25)';
      roundRect(ctx, x + 24, ry - 22, w - 48, 34, 7);
      ctx.fill();
    }
    ctx.fillStyle = row.color;
    ctx.beginPath();
    ctx.arc(x + 48, ry - 6, 8, 0, TAU);
    ctx.fill();
    ctx.fillStyle = PALETTE.hud;
    ctx.fillText(`P${row.pos}`, x + 66, ry);
    ctx.fillText(row.name + (isMe ? '  (YOU)' : ''), x + 120, ry);
    ctx.textAlign = 'right';
    ctx.fillText(fmtTime(row.total), x + w - 150, ry);
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '14px sans-serif';
    ctx.fillText(`best ${row.bestLap == null ? '--' : fmtTime(row.bestLap)}`, x + w - 40, ry);
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'left';
    ry += 40;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = '14px sans-serif';
  ctx.fillText(
    `Your best lap ${r.playerBest == null ? '--' : fmtTime(r.playerBest)}   •   Press R to race again`,
    VIEW_W / 2, y + h - 26,
  );
}

/** Main draw: background, world, cars, HUD, phase overlays. */
export function draw(renderer, race, menu) {
  const { ctx, state } = renderer;
  ctx.save();
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  // Shake (wall scrapes).
  const sh = race.shake;
  const shx = sh > 0 ? (Math.random() - 0.5) * sh * 14 : 0;
  const shy = sh > 0 ? (Math.random() - 0.5) * sh * 14 : 0;
  state.shakeX = shx;
  state.shakeY = shy;

  if (menu && race.phase === 'menu') {
    drawMenu(ctx, race, menu);
    ctx.restore();
    return;
  }

  // Camera: chase the player, pull back with speed; overhead on C.
  // In shot mode the framing is fixed per shot (see shots.js).
  const player = race.player;
  if (race.cameraMode === 'overhead' || race.shotCam === 'overhead') {
    fitCamera(state, race.track);
  } else if (race.shotMode && race.shotZoom) {
    state.zoom = race.shotZoom;
    state.camX = player.x;
    state.camY = player.y;
  } else {
    const spd = Math.abs(player.speed) / player.def.topSpeed;
    const targetZoom = 2.0 - 0.45 * Math.min(1, spd);
    state.zoom += (targetZoom - state.zoom) * 0.06;
    state.camX += (player.x - state.camX) * 0.12;
    state.camY += (player.y - state.camY) * 0.12;
  }
  state.camX += shx / Math.max(state.zoom, 0.01);
  state.camY += shy / Math.max(state.zoom, 0.01);

  drawSky(ctx, race, VIEW_W, VIEW_H);
  drawMesas(ctx, race, VIEW_W, VIEW_H);
  drawTrack(ctx, state, race);
  drawSkids(ctx, state, race);
  drawParticles(ctx, state, race);
  // Cars sorted so the player draws last (on top).
  const order = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of order) drawCar(ctx, state, car);
  drawSpeedLines(ctx, race);

  if (race.phase === 'countdown') drawCountdown(ctx, race);
  if (race.phase === 'finished') drawResults(ctx, race);
  else drawHUD(ctx, race);
  ctx.restore();
}

function drawMenu(ctx, race, menu) {
  drawSky(ctx, race, VIEW_W, VIEW_H);
  drawMesas(ctx, race, VIEW_W, VIEW_H);
  // Title.
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hud;
  ctx.font = 'bold 64px sans-serif';
  ctx.shadowColor = 'rgba(255, 122, 26, 0.6)';
  ctx.shadowBlur = 26;
  ctx.fillText('EMBER GP', VIEW_W / 2, 118);
  ctx.shadowBlur = 0;
  ctx.font = '18px sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('A dusk grand prix in the desert canyon — 3 laps, 4 cars, one trophy.', VIEW_W / 2, 152);
  // Car cards.
  const cards = menu.cars;
  const cw = 300;
  const ch = 210;
  const gap = 24;
  const totalW = cards.length * cw + (cards.length - 1) * gap;
  let cx = VIEW_W / 2 - totalW / 2;
  const cy = 190;
  cards.forEach((car, i) => {
    const sel = i === menu.carIndex;
    ctx.fillStyle = sel ? 'rgba(255, 122, 26, 0.92)' : 'rgba(8, 34, 38, 0.8)';
    roundRect(ctx, cx, cy, cw, ch, 12);
    ctx.fill();
    if (sel) {
      ctx.strokeStyle = '#fff3df';
      ctx.lineWidth = 3;
      roundRect(ctx, cx, cy, cw, ch, 12);
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.hud;
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(car.name, cx + cw / 2, cy + 40);
    ctx.font = '14px sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(car.tag, cx + cw / 2, cy + 64);
    // Silhouette preview (top-down, drawn small).
    ctx.save();
    ctx.translate(cx + cw / 2, cy + 112);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.moveTo(52, 0);
    ctx.lineTo(20, -20);
    ctx.lineTo(-42, -18);
    ctx.lineTo(-52, 0);
    ctx.lineTo(-42, 18);
    ctx.lineTo(20, 20);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(12,20,26,0.85)';
    ctx.beginPath();
    ctx.ellipse(2, 0, 20, 10, 0, 0, TAU);
    ctx.fill();
    ctx.restore();
    // Handling bars: five pips per stat, filled to the car's rating.
    const bars = [['SPD', car.bar.speed], ['ACC', car.bar.accel], ['GRP', car.bar.grip], ['DRF', car.bar.drift]];
    ctx.textAlign = 'left';
    bars.forEach(([label, v], bi) => {
      const bx = cx + 24 + bi * 68;
      ctx.fillStyle = PALETTE.hudDim;
      ctx.font = '11px sans-serif';
      ctx.fillText(label, bx, cy + 168);
      for (let s = 0; s < 5; s++) {
        ctx.fillStyle = s < v ? '#ffd23e' : 'rgba(255,255,255,0.2)';
        ctx.fillRect(bx + s * 13.5, cy + 176, 12, 5);
      }
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = '12px sans-serif';
    ctx.fillText(car.blurb, cx + cw / 2, cy + 196);
    cx += cw + gap;
  });
  // Track cards.
  const tracks = menu.tracks;
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = PALETTE.hud;
  ctx.fillText('CHOOSE YOUR CIRCUIT — ↑ ↓ or click', VIEW_W / 2, 448);
  let tx = VIEW_W / 2 - 330;
  tracks.forEach((t, i) => {
    const sel = i === menu.trackIndex;
    ctx.fillStyle = sel ? 'rgba(25, 184, 166, 0.9)' : 'rgba(8, 34, 38, 0.8)';
    roundRect(ctx, tx, 462, 300, 84, 10);
    ctx.fill();
    if (sel) {
      ctx.strokeStyle = '#fff3df';
      ctx.lineWidth = 3;
      roundRect(ctx, tx, 462, 300, 84, 10);
      ctx.stroke();
    }
    ctx.fillStyle = PALETTE.hud;
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(t.name, tx + 150, 494);
    ctx.font = '13px sans-serif';
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(t.blurb, tx + 150, 518);
    tx += 330;
  });
  ctx.fillStyle = '#fff3df';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText('ENTER or click START RACE  —  arrows/WASD + SPACE to drive', VIEW_W / 2, 596);
  ctx.font = '13px sans-serif';
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('Brake early into the hairpin. Drift the S. A full boost meter fires on corner exit.', VIEW_W / 2, 624);
  // START button (menu.startRect is set by main.js for clicks).
  ctx.fillStyle = PALETTE.ember;
  roundRect(ctx, VIEW_W / 2 - 110, 648, 220, 46, 10);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText('▶  START RACE', VIEW_W / 2, 677);
}

export { standings };
