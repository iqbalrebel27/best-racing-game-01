// Ember GP — keyboard + mouse input. One job: turn device events into a
// clean, debounced input state the race loop reads each frame.

export function createInput() {
  return {
    keys: new Set(),
    pressed: new Set(), // keys pressed since the last frame (edge-triggered)
    mouse: { x: 0, y: 0, clicked: false, clickX: 0, clickY: 0 },
  };
}

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'drift',
  Enter: 'enter',
  KeyR: 'restart',
  KeyM: 'mute',
  KeyC: 'camera',
  Escape: 'escape',
};

export function attachInput(input, canvas) {
  window.addEventListener('keydown', (e) => {
    const name = KEYMAP[e.code];
    if (!name) return;
    if (['up', 'down', 'left', 'right', 'drift'].includes(name)) e.preventDefault();
    if (!input.keys.has(name)) input.pressed.add(name);
    input.keys.add(name);
  });
  window.addEventListener('keyup', (e) => {
    const name = KEYMAP[e.code];
    if (name) input.keys.delete(name);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.pressed.clear(); // a press held across a blur must not fire later
  });
  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.x = ((e.clientX - r.left) / r.width) * 1280;
    input.mouse.y = ((e.clientY - r.top) / r.height) * 720;
  });
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouse.clickX = ((e.clientX - r.left) / r.width) * 1280;
    input.mouse.clickY = ((e.clientY - r.top) / r.height) * 720;
    input.mouse.clicked = true;
  });
}

/** Driving input for the physics step (0 during countdown — locked). */
export function driveInput(input, locked) {
  if (locked) return { throttle: 0, brake: 0, steer: 0, drift: false };
  const throttle = input.keys.has('up') ? 1 : 0;
  const brake = input.keys.has('down') ? 1 : 0;
  const steer = (input.keys.has('right') ? 1 : 0) - (input.keys.has('left') ? 1 : 0);
  return { throttle, brake, steer, drift: input.keys.has('drift') };
}

/** Clear edge-triggered presses at the end of each frame. */
export function endFrame(input) {
  input.pressed.clear();
  input.mouse.clicked = false;
}
