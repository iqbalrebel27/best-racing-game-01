// Ember GP — sound: WebAudio synthesis only, no audio files, no network.
// One job: engine hum pitched to speed, skid noise, boost whoosh, countdown
// beeps and a finish jingle. M mutes; everything starts on first input.

export function createAudio() {
  const audio = {
    ctx: null, master: null, engine: null, engineGain: null,
    skid: null, skidGain: null, muted: false, started: false,
  };
  return audio;
}

function ensureCtx(audio) {
  if (audio.ctx) return true;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return false;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(audio.ctx.destination);
    // Engine: a sawtooth through a lowpass, pitch follows speed.
    audio.engine = audio.ctx.createOscillator();
    audio.engine.type = 'sawtooth';
    audio.engine.frequency.value = 55;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engine.connect(filter);
    filter.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engine.start();
    // Skid: looped noise through a bandpass.
    const len = audio.ctx.sampleRate * 1;
    const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    audio.skid = audio.ctx.createBufferSource();
    audio.skid.buffer = buf;
    audio.skid.loop = true;
    const band = audio.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.8;
    audio.skidGain = audio.ctx.createGain();
    audio.skidGain.gain.value = 0;
    audio.skid.connect(band);
    band.connect(audio.skidGain);
    audio.skidGain.connect(audio.master);
    audio.skid.start();
    audio.started = true;
    return true;
  } catch {
    return false;
  }
}

/** Call on any key/click: unlocks audio (browsers require a gesture). */
export function unlockAudio(audio) {
  if (!ensureCtx(audio)) return;
  if (audio.ctx.state === 'suspended') void audio.ctx.resume();
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master) audio.master.gain.value = muted ? 0 : 0.5;
}

/** Per-frame: engine pitch from speed, skid gain from sliding. */
export function updateAudio(audio, speedFrac, skid, racing) {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  if (audio.muted) {
    // Muted means silent, even if the gains were mid-ramp.
    audio.engineGain.gain.setTargetAtTime(0, t, 0.02);
    audio.skidGain.gain.setTargetAtTime(0, t, 0.02);
    return;
  }
  const target = racing ? 0.05 + 0.075 * speedFrac : 0;
  audio.engineGain.gain.setTargetAtTime(target, t, 0.08);
  audio.engine.frequency.setTargetAtTime(58 + speedFrac * 165, t, 0.06);
  audio.skidGain.gain.setTargetAtTime(racing ? skid * 0.11 : 0, t, 0.05);
}

function beep(audio, freq, dur, when = 0, type = 'square', vol = 0.22) {
  if (!audio.ctx || audio.muted) return;
  const t0 = audio.ctx.currentTime + when;
  const o = audio.ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = audio.ctx.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(g);
  g.connect(audio.master);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export function playCountdownBeep(audio, step) {
  unlockAudio(audio);
  beep(audio, step === 3 ? 880 : 440, 0.16);
}

export function playGoBeep(audio) {
  unlockAudio(audio);
  beep(audio, 880, 0.35, 0, 'square', 0.28);
  beep(audio, 1320, 0.3, 0.02, 'sine', 0.16);
}

export function playBoostWhoosh(audio) {
  if (!audio.ctx || audio.muted) return;
  const t0 = audio.ctx.currentTime;
  const len = audio.ctx.sampleRate * 0.5;
  const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = audio.ctx.createBufferSource();
  src.buffer = buf;
  const f = audio.ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(500, t0);
  f.frequency.exponentialRampToValueAtTime(3200, t0 + 0.4);
  const g = audio.ctx.createGain();
  g.gain.value = 0.25;
  src.connect(f);
  f.connect(g);
  g.connect(audio.master);
  src.start(t0);
}

export function playFinishJingle(audio) {
  unlockAudio(audio);
  const notes = [523, 659, 784, 1047];
  notes.forEach((n, i) => beep(audio, n, 0.28, i * 0.14, 'triangle', 0.24));
}
