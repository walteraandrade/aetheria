import { ensureAudio, setVolumes, setPaused, setMusic, sfx } from './audio.js';
import { draw } from './render.js';
import { createSession } from './maps/session.js';
import { fromAseprite } from './maps/fromAseprite.js';
import { createGame } from './world.js';
import { zoneAt } from './zones.js';
import { TILE } from './levels.js';
import { setLocale, t } from './strings.js';
import { keyCommand, readPad, pressed, createRepeat, stickDirection, glyphsFor } from './input.js';
import { loadSettings, saveSettings, stepSetting } from './settings.js';
import { createSave } from './save.js';
import { createHud, readState } from './hud.js';
import { createMenu, screenFor } from './menu.js';

const START_MAP = 'overworld';
const VIEW_HEIGHT = 704;
const desktop = window.aetheria ?? null;

// FEATURE CHECK: fx.js belongs to the renderer slice.
const fx = Object.values(import.meta.glob('./fx.js', { eager: true }))[0]?.fx ?? null;

const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');

// localStorage throws on access when storage is blocked.
const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  }
})();

let settings = loadSettings(storage, navigator.languages);
const save = createSave(storage);

// The stack of open screens. Empty means the player is walking.
let screens = ['title'];
let inRun = false;
let loading = false;
let device = 'keyboard';
let lifted = new Set();
let tally = { time: 0, falls: 0 };
let confirmAfter = 0;
let backdrop = null;
const held = {};

const hud = createHud({ root: document.getElementById('hud'), t, glyphs: glyphsFor });

const screen = () => screens.at(-1) ?? null;
const isPaused = () => inRun && screens[0] === 'pause';
const runStats = () => session.state.stats ?? tally;

const context = () => ({
  t,
  settings: desktop ? settings : { ...settings, fullscreen: Boolean(document.fullscreenElement) },
  canContinue: save.load() !== null,
  desktop: desktop !== null,
  stats: inRun ? runStats() : tally,
  glyphs: glyphsFor(device),
});

const releaseKeys = () => Object.keys(held).forEach((k) => { delete held[k]; });

const refresh = (returning = false) => {
  const name = screen();
  menu.show(name ? screenFor(name, context()) : null, returning);
  document.body.dataset.screen = name ?? 'play';
  document.body.classList.toggle('in-run', inRun);
  document.body.classList.toggle('paused', isPaused());
  setPaused(isPaused() || document.hidden);
};

const goTo = (...names) => {
  const returning = names.length < screens.length;
  screens = names;
  releaseKeys();
  // A player mashing the strike key as they fall must not skip the screen.
  confirmAfter = ['death', 'ending'].includes(screen()) ? performance.now() + 700 : 0;
  refresh(returning);
};

const unlockAudio = () => {
  if (isPaused()) return;
  ensureAudio();
  setVolumes(settings);
};

const setFullscreen = (on) => {
  if (desktop) desktop.setFullscreen(on);
  else if (on) document.documentElement.requestFullscreen?.().catch(() => {});
  else if (document.fullscreenElement) void document.exitFullscreen();
};

const applyLanguage = () => {
  setLocale(settings.language);
  document.documentElement.lang = t('lang.tag');
  document.title = t('ui.title');
  hud.relabel();
};

const changeSetting = (id, dir) => {
  const before = context().settings;
  const next = stepSetting(before, id, dir);
  settings = { ...settings, [id]: next[id] };
  saveSettings(storage, settings);
  if (id === 'language') applyLanguage();
  if (id === 'fullscreen') setFullscreen(settings.fullscreen);
  setVolumes(settings);
  sfx.ui();
  refresh();
};

// Read at map-load time rather than captured once, so switching language and
// walking into a house gets the house's copy in the new language.
const textsFor = (name) => (name === START_MAP
  ? {
    title: t('world.title'),
    intro: t('world.intro'),
    startHint: t('world.startHint'),
    winText: t('world.winText'),
  }
  : { title: t(name + '.title'), startHint: t(name + '.startHint') });

const emit = (type, data) => {
  fx?.emit(type, data);
  if (type === 'lift') lifted.add(data.zone);
};

const onEnd = (won) => {
  if (won) {
    tally = { ...runStats() };
    save.clear();
    inRun = false;
    goTo('ending');
    return;
  }
  tally.falls += 1;
  goTo('death');
};

const session = createSession({
  urlFor: (name) => `/maps/${name}.json`,
  textsFor,
  setHint: (html) => hud.hint(html),
  onEnd,
  emit,
  onSave: (json) => save.write(json, lifted),
  onEnterMap: () => fx?.reset(),
});

const enterRun = async (load) => {
  loading = true;
  inRun = true;
  hud.reset();
  goTo();
  try {
    await load();
  } catch (err) {
    console.error('shell: could not load the run', err);
    inRun = false;
    goTo('title');
  } finally {
    loading = false;
  }
};

const restart = (keepProgress) => session.restart(START_MAP, undefined, { keepProgress });

const newGame = () => {
  save.clear();
  lifted = new Set();
  tally = { time: 0, falls: 0 };
  return enterRun(() => restart(false));
};

const continueRun = () => {
  const saved = save.load();
  if (!saved) return newGame();
  lifted = new Set(saved.lifted);
  return enterRun(async () => {
    // FEATURE CHECK: session.resume belongs to the session slice.
    if (!session.resume) return restart(false);
    await session.resume(saved.data);
    if (!session.state.world) await restart(true);
  });
};

// FEATURE CHECK: session.respawn belongs to the session slice.
const wake = () => enterRun(() => (session.respawn ? session.respawn() : restart(true)));

const leaveToTitle = () => {
  const world = session.state.world;
  if (world) {
    // FEATURE CHECK: session.serialize belongs to the session slice.
    if (session.serialize && world.game.player.hp > 0) save.write(session.serialize(), lifted);
    world.game.running = false;
  }
  inRun = false;
  fx?.reset();
  goTo('title');
};

const back = () => {
  if (screens.length === 1 && ['title', 'death'].includes(screen())) return;
  sfx.uiBack();
  if (screen() === 'ending') goTo('title');
  else goTo(...screens.slice(0, -1));
};

const onAction = (id) => {
  if (loading || performance.now() < confirmAfter) return;
  if (id === 'back') {
    back();
    return;
  }
  sfx.ui();
  if (id === 'continue') void continueRun();
  else if (id === 'new') {
    if (save.load()) goTo(...screens, 'confirm');
    else void newGame();
  } else if (id === 'begin') void newGame();
  else if (id === 'settings' || id === 'credits') goTo(...screens, id);
  else if (id === 'wake') void wake();
  else if (id === 'toTitle') {
    if (screen() === 'ending') goTo('title');
    else leaveToTitle();
  } else if (id === 'quit') desktop?.quit();
};

const menu = createMenu({
  root: document.getElementById('menu'),
  onAction,
  onAdjust: changeSetting,
  onMove: () => sfx.ui(),
});

const pause = () => {
  if (!inRun || screen() || loading) return;
  goTo('pause');
};

const act = (command) => {
  const world = session.state.world;
  if (command === 'pause') pause();
  if (!world?.game.running || screen()) return;
  if (command === 'listen') world.interact();
  if (command === 'strike') world.swing();
  // FEATURE CHECK: dodge() belongs to the world slice.
  if (command === 'roll') world.dodge?.();
};

const useDevice = (next) => {
  if (next === device) return;
  device = next;
  hud.setDevice(next);
  document.body.dataset.device = next;
  if (screen() === 'pause') refresh();
};

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'F11') {
    e.preventDefault();
    if (!e.repeat) changeSetting('fullscreen', 1);
    return;
  }
  useDevice('keyboard');
  unlockAudio();
  if (screen()) {
    if (e.key.toLowerCase() === 'p' && screens[0] === 'pause') {
      e.preventDefault();
      if (!e.repeat) back();
      return;
    }
    const command = keyCommand(e.key, true);
    if (!command) return;
    e.preventDefault();
    if (e.repeat && (command === 'confirm' || command === 'back')) return;
    menu.command(command);
    return;
  }
  const command = keyCommand(e.key);
  if (e.key.startsWith('Arrow') || command) e.preventDefault();
  held[e.key.toLowerCase()] = true;
  if (!e.repeat) act(command);
});

document.addEventListener('keyup', (e) => {
  held[e.key.toLowerCase()] = false;
});

cv.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (e.button === 0) act('strike');
});
document.addEventListener('pointerdown', () => { useDevice('keyboard'); unlockAudio(); });
document.addEventListener('pointermove', () => useDevice('keyboard'));
document.addEventListener('contextmenu', (e) => e.preventDefault());

const interrupt = () => {
  releaseKeys();
  pause();
};
window.addEventListener('blur', interrupt);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) interrupt();
  setPaused(isPaused() || document.hidden);
});
window.addEventListener('gamepaddisconnected', interrupt);
document.addEventListener('fullscreenchange', () => { if (screen() === 'settings') refresh(); });

const menuRepeat = createRepeat();
let padBefore = readPad(null);
const PAD_PLAY = { a: 'listen', x: 'strike', b: 'roll', start: 'pause' };

const pollPad = (dt) => {
  const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
  const now = readPad(pad);
  const edges = pressed(padBefore, now);
  padBefore = now;
  const tilted = now.stick.x !== 0 || now.stick.y !== 0;
  if (edges.length || tilted) {
    useDevice('gamepad');
    unlockAudio();
  }
  const direction = menuRepeat(stickDirection(now.stick), dt);
  if (screen()) {
    if (direction) menu.command(stickDirection(now.stick));
    // One press, one action: a button that changes the screen is spent.
    if (edges.includes('a')) menu.command('confirm');
    else if (edges.includes('b') || (edges.includes('start') && screens[0] === 'pause')) menu.command('back');
  } else {
    edges.forEach((name) => act(PAD_PLAY[name]));
  }
  return screen() ? { x: 0, y: 0 } : now.stick;
};

const resize = () => {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(window.innerWidth * dpr);
  cv.height = Math.round(window.innerHeight * dpr);
};
window.addEventListener('resize', resize);
resize();

// FEATURE CHECK: without fx.js the renderer is the pre-contract one, which
// draws 1:1 into its canvas, so it gets a 704-tall view that is scaled up here.
const view = fx ? null : document.createElement('canvas');

const render = (world, options) => {
  if (!view) {
    draw(ctx, world, options);
    return;
  }
  const aspect = Math.max(1, Math.min(21 / 9, cv.width / cv.height));
  const width = Math.round(VIEW_HEIGHT * aspect);
  if (view.width !== width || view.height !== VIEW_HEIGHT) {
    view.width = width;
    view.height = VIEW_HEIGHT;
  }
  draw(view.getContext('2d'), world, options);
  const scale = Math.min(cv.width / view.width, cv.height / view.height);
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.drawImage(view,
    (cv.width - view.width * scale) / 2, (cv.height - view.height * scale) / 2,
    view.width * scale, view.height * scale);
};

// The title's living background: the overworld, never updated, with the camera
// (which follows the player) drifting across it and the player left unseen.
const loadBackdrop = async () => {
  const res = await fetch(`/maps/${START_MAP}.json`);
  if (!res.ok) throw new Error(`shell: backdrop -> ${res.status}`);
  const { level, parsed } = fromAseprite(await res.json(), { baseUrl: '/maps/' });
  const world = createGame({ level, parsed, setHint: () => {}, onEnd: () => {} });
  world.resetRun(false);
  backdrop = world;
};

let drift = 0;
const moveBackdrop = (dt) => {
  drift += dt;
  const { game } = backdrop;
  Object.assign(game.player, {
    x: TILE * (30 - 17 * Math.cos(drift * 0.035)),
    y: TILE * (11 - 4 * Math.cos(drift * 0.05)),
    // The renderer skips the hero on the dark half of the hurt blink.
    inv: 0.25,
    hidden: true,
  });
  game.time = drift;
};

const playMusic = (world, state) => {
  if (inRun) world.game.lifted?.forEach((id) => lifted.add(id));
  const zone = inRun ? state?.zone : zoneAt(START_MAP, TILE, TILE);
  setMusic({
    zone: zone?.id,
    mode: zone?.mode,
    layers: inRun ? Math.min(5, lifted.size) : 0,
    danger: inRun && Boolean(state?.danger),
    boss: inRun && Boolean(state?.boss),
  });
};

let last = 0;
const loop = (ts) => {
  const dt = Math.max(0, Math.min(0.05, (ts - last) / 1000));
  last = ts;
  const stick = pollPad(dt);
  const world = inRun ? session.state.world : backdrop;
  if (world) {
    let state = null;
    if (inRun) {
      world.game.keys = held;
      world.game.stick = stick;
      if (!screen() && world.game.running) {
        tally.time += dt;
        world.update(dt * (fx?.timeScale() ?? 1));
      }
      state = readState(world, session.state.name);
      hud.update(state);
    } else {
      moveBackdrop(dt);
    }
    render(world, {
      dt: isPaused() ? 0 : dt,
      seeLeap: inRun && settings.seeLeap,
      shake: settings.shake,
      flash: settings.flashes,
    });
    playMusic(world, state);
    if (!document.body.dataset.ready) document.body.dataset.ready = 'true';
  }
  requestAnimationFrame(loop);
};

document.body.dataset.device = device;
applyLanguage();
if (desktop) {
  setFullscreen(settings.fullscreen);
  unlockAudio();
}
refresh();
loadBackdrop().catch((err) => console.error(err));
requestAnimationFrame(loop);
