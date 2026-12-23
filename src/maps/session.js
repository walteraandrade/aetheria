import { createGame } from '../world.js';
import { hush } from '../audio.js';
import { fromAseprite } from './fromAseprite.js';

// Holds the player across maps: which doors are open, what each door and bell
// sings, what has been slain or taken, and where a fall wakes you. Without
// this, walking into a house and back out would reshuffle every interval the
// player just memorised.

const VERSION = 1;
const START = 'overworld';
const HP = 5;
const MAPS = ['overworld', 'house', 'choir'];

const at = ({ x, y }) => `${x},${y}`;
const home = (e) => `${e.homeX},${e.homeY}`;

const snapshot = (world, previous) => ({
  doors: world.doors.map((d) => [at(d), { open: d.open, song: [...d.song], step: d.step, root: d.root, heard: d.heard }]),
  bells: world.bells.map((b) => [at(b), b.root]),
  slain: [...new Set([...(previous?.slain ?? []), ...world.game.enemies.filter((e) => e.dead).map(home)])],
  taken: world.vessels.filter((v) => v.taken).map(at),
  lit: world.shrines.filter((s) => s.lit).map(at),
});

const restore = (world, memory) => {
  if (!memory) return;
  const doors = new Map(memory.doors);
  const bells = new Map(memory.bells);
  world.doors.forEach((d) => {
    const saved = doors.get(at(d));
    if (saved) Object.assign(d, saved, { song: [...saved.song] });
  });
  world.bells.forEach((b) => {
    const saved = bells.get(at(b));
    if (saved !== undefined) b.root = saved;
  });
  world.game.enemies = world.game.enemies.filter((e) => !memory.slain.includes(home(e)));
  world.vessels.forEach((v) => { v.taken = memory.taken.includes(at(v)); });
  world.shrines.forEach((s) => { s.lit = memory.lit.includes(at(s)); });
};

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isList = (v, ok) => Array.isArray(v) && v.every(ok);
const isString = (v) => typeof v === 'string';
const isDoor = (v) => Array.isArray(v) && isObject(v[1]) && isList(v[1].song, isString)
  && typeof v[1].open === 'boolean' && Number.isInteger(v[1].step) && Number.isFinite(v[1].root);
const isMemory = (m) => isObject(m)
  && isList(m.doors, isDoor)
  && isList(m.bells, (b) => Array.isArray(b) && Number.isFinite(b[1]))
  && isList(m.slain, isString) && isList(m.taken, isString) && isList(m.lit, isString);

const isSave = (s) => isObject(s)
  && s.version === VERSION && s.completed === false
  && isObject(s.checkpoint) && MAPS.includes(s.checkpoint.map)
  && Number.isFinite(s.checkpoint.x) && Number.isFinite(s.checkpoint.y)
  && Number.isInteger(s.maxHp) && s.maxHp >= HP
  && isObject(s.stats) && Number.isFinite(s.stats.time) && Number.isFinite(s.stats.falls)
  && isList(s.lifted, isString)
  && isObject(s.maps) && Object.values(s.maps).every(isMemory);

export const createSession = ({ urlFor, textsFor, setHint, onEnd, onPortal, onEnterMap, onSave, emit }) => {
  const docs = new Map();
  const memories = new Map();
  let played = 0;

  const state = {
    world: null,
    name: null,
    hp: HP,
    maxHp: HP,
    checkpoint: { map: START, x: null, y: null },
    lifted: new Set(),
    completed: false,
    stats: {
      get time() { return state.world?.game.time ?? played; },
      falls: 0,
    },
  };

  const loadDoc = async (name) => {
    if (!docs.has(name)) {
      const url = urlFor(name);
      const res = await fetch(url);
      if (!res.ok) throw new Error(`session: ${url} -> ${res.status}`);
      // The tileset strip sits next to the JSON, so resolve it against that.
      docs.set(name, { doc: await res.json(), baseUrl: url.replace(/[^/]*$/, '') });
    }
    return docs.get(name);
  };

  const remember = () => {
    if (!state.world) return;
    const { game } = state.world;
    memories.set(state.name, snapshot(state.world, memories.get(state.name)));
    state.hp = game.player.hp;
    state.maxHp = game.player.maxHp;
    played = game.time;
  };

  const serialize = () => {
    remember();
    return JSON.parse(JSON.stringify({
      version: VERSION,
      completed: state.completed,
      checkpoint: state.checkpoint,
      maxHp: state.maxHp,
      stats: { time: state.stats.time, falls: state.stats.falls },
      lifted: [...state.lifted],
      maps: Object.fromEntries(memories),
    }));
  };

  const save = () => onSave?.(serialize());

  // Progress is saved the moment it happens, so closing the game loses nothing.
  const hear = (type, data) => {
    if (type === 'shrine') state.checkpoint = { map: state.name, x: data.x, y: data.y };
    emit?.(type, data);
    if (['shrine', 'door', 'vessel', 'kill', 'lift'].includes(type)) save();
  };

  const finish = (won) => {
    if (won) {
      state.completed = true;
    } else {
      state.stats.falls++;
    }
    save();
    onEnd?.(won);
  };

  const enter = async (name, spawnAt, position) => {
    // The main loop keeps updating the map being left while the next one
    // loads. Freeze it first and snapshot it after the load, so damage taken
    // or doors opened during the wait are not thrown away.
    if (state.world) state.world.game.running = false;
    const { doc, baseUrl } = await loadDoc(name);
    remember();
    hush();
    const { level, parsed } = fromAseprite(doc, { ...(textsFor?.(name) ?? {}), spawnAt, at: position, baseUrl });

    const world = createGame({
      level,
      parsed,
      setHint,
      onEnd: finish,
      emit: hear,
      onPortal: (portal) => {
        onPortal?.(portal);
        enter(portal.to, portal.spawn).then(save, (err) => {
          console.error('session: could not cross', err);
          world.game.running = true;
        });
      },
    });
    world.resetRun(false);
    restore(world, memories.get(name));
    world.game.lifted.forEach((id) => state.lifted.add(id));
    world.game.lifted = state.lifted;
    Object.assign(world.game.player, { hp: state.hp, maxHp: state.maxHp });
    world.game.time = played;
    world.game.running = true;

    state.world = world;
    state.name = name;
    if (state.checkpoint.x === null && name === state.checkpoint.map && !spawnAt) {
      state.checkpoint = { map: name, x: world.game.player.x, y: world.game.player.y };
    }
    onEnterMap?.(name, world);
    return world;
  };

  const drop = () => {
    state.world = null;
    state.name = null;
  };

  // Wakes the player at the last shrine, healed. Doors stay open and the slain
  // stay slain; whatever still stands is back at full health.
  const respawn = () => {
    remember();
    drop();
    state.hp = state.maxHp;
    const { map, x, y } = state.checkpoint;
    return enter(map, undefined, x === null ? undefined : { x, y });
  };

  const restart = async (name, spawnAt, { keepProgress }) => {
    // Snapshot before dropping the world: the map being restarted may hold
    // doors opened since the last time it was left.
    if (keepProgress) {
      remember();
    } else {
      memories.clear();
      played = 0;
      state.maxHp = HP;
      state.checkpoint = { map: START, x: null, y: null };
      state.lifted = new Set();
      state.completed = false;
      state.stats.falls = 0;
    }
    drop();
    state.hp = state.maxHp;
    return enter(name, spawnAt);
  };

  // False, never a throw, for anything that is not an unfinished run of ours.
  const resume = async (json) => {
    if (!isSave(json)) return false;
    const data = JSON.parse(JSON.stringify(json));
    try {
      await loadDoc(data.checkpoint.map);
    } catch {
      return false;
    }
    drop();
    memories.clear();
    Object.entries(data.maps).forEach(([name, memory]) => memories.set(name, memory));
    played = data.stats.time;
    state.stats.falls = data.stats.falls;
    state.maxHp = data.maxHp;
    state.hp = data.maxHp;
    state.lifted = new Set(data.lifted);
    state.checkpoint = data.checkpoint;
    state.completed = false;
    const { map, x, y } = data.checkpoint;
    await enter(map, undefined, { x, y });
    return true;
  };

  return { enter, restart, respawn, serialize, resume, state };
};
