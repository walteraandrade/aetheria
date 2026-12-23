// Pure input mapping. main.js owns the DOM listeners and the gamepad polling.

const PLAY_KEYS = {
  ' ': 'listen', x: 'strike', j: 'strike', shift: 'roll', k: 'roll', p: 'pause', escape: 'pause',
};

const MENU_KEYS = {
  arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down',
  arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
  enter: 'confirm', ' ': 'confirm', escape: 'back', backspace: 'back',
};

export const keyCommand = (key, inMenu = false) =>
  (inMenu ? MENU_KEYS : PLAY_KEYS)[key.toLowerCase()] ?? null;

// Indices of the W3C "standard" gamepad layout.
const BUTTONS = { a: 0, b: 1, x: 2, y: 3, start: 9, up: 12, down: 13, left: 14, right: 15 };

const DEADZONE = 0.22;

// Radial, rescaled so that walking starts from zero just past the deadzone.
const shape = (x, y) => {
  const length = Math.hypot(x, y);
  if (length < DEADZONE) return { x: 0, y: 0 };
  const scale = Math.min(1, (length - DEADZONE) / (1 - DEADZONE)) / length;
  return { x: x * scale, y: y * scale };
};

export const readPad = (pad) => {
  if (!pad) return { down: [], stick: { x: 0, y: 0 } };
  const down = Object.keys(BUTTONS).filter((name) => pad.buttons[BUTTONS[name]]?.pressed);
  const dx = Number(down.includes('right')) - Number(down.includes('left'));
  const dy = Number(down.includes('down')) - Number(down.includes('up'));
  const n = Math.hypot(dx, dy);
  return { down, stick: n ? { x: dx / n, y: dy / n } : shape(pad.axes[0] ?? 0, pad.axes[1] ?? 0) };
};

export const pressed = (before, now) => now.down.filter((name) => !before.down.includes(name));

export const stickDirection = ({ x, y }) => {
  if (Math.max(Math.abs(x), Math.abs(y)) < 0.5) return null;
  if (Math.abs(x) > Math.abs(y)) return x < 0 ? 'left' : 'right';
  return y < 0 ? 'up' : 'down';
};

// Returns true on the frames a held direction should move the menu.
export const createRepeat = (delay = 0.38, rate = 0.13) => {
  let held = null;
  let wait = 0;
  return (direction, dt) => {
    if (direction !== held) {
      held = direction;
      wait = delay;
      return direction !== null;
    }
    if (direction === null) return false;
    wait -= dt;
    if (wait > 1e-9) return false;
    wait = rate;
    return true;
  };
};

const GLYPHS = {
  keyboard: { move: 'WASD', listen: 'Space', strike: 'J', roll: 'Shift', pause: 'Esc', confirm: 'Enter', back: 'Esc' },
  gamepad: { move: 'L', listen: 'A', strike: 'X', roll: 'B', pause: 'Start', confirm: 'A', back: 'B' },
};

export const glyphsFor = (device) => GLYPHS[device] ?? GLYPHS.keyboard;
