import { hush, singInterval, sfx } from './audio.js';
import { INTERVALS, randomRoot } from './intervals.js';
import { TILE, SCALE as S } from './levels.js';
import { ZONES, zoneAt } from './zones.js';
import { t } from './strings.js';
import { buildDeco } from './deco.js';
import { createGrid } from './physics.js';
import { footprint } from './buildings.js';
import { createEnemyAI, spawnEnemy, phaseOf, silence, wind } from './enemies.js';
import { createCombat } from './combat.js';

const HALF = TILE / 2;

const ENEMY_CHARS = { E: 'grunt', S: 'scout', A: 'archer', M: 'monk', B: 'boss', Q: 'mother' };

export const parseMap = (level) => {
  const solids = [];
  const bells = [];
  const doors = [];
  const portals = [];
  const enemySpawns = [];
  const shrines = [];
  const vessels = [];
  const stones = [];
  let playerSpawn = null;
  level.map.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      const x = c * TILE;
      const y = r * TILE;
      const center = { x: x + HALF, y: y + HALF };
      if (ch === '#') solids.push({ x, y, w: TILE, h: TILE });
      const door = level.doors?.[ch];
      if (door) {
        doors.push({
          x, y, w: TILE, h: TILE, open: false, cooldown: 0,
          pool: door.pool, chain: door.chain ?? 1, song: [], step: 0, root: null,
        });
      }
      const portal = level.portals?.[ch];
      if (portal) {
        portals.push({
          x, y, w: TILE, h: TILE,
          to: portal.to, spawn: portal.spawn, id: portal.id ?? null, sealed: portal.sealed === true,
        });
      }
      if (ENEMY_CHARS[ch]) enemySpawns.push({ ...center, kind: ENEMY_CHARS[ch] });
      if (ch === 'P') playerSpawn = center;
      if (ch === 'H') shrines.push(center);
      if (ch === 'V') vessels.push(center);
      if (level.stones?.[ch]) stones.push({ ...center, id: level.stones[ch] });
      if (ch >= '1' && ch <= '9') bells.push({ ...center, key: level.bellKeys[+ch - 1], cooldown: 0 });
    });
  });
  return { solids, bells, doors, portals, enemySpawns, shrines, vessels, stones, playerSpawn };
};

const SPEED = 150 * S;
// Reaches full speed in under a tenth of a second: weight without mush.
const ACCEL = 1900 * S;
const ROLL_SPEED = 420 * S;
const ROLL_TIME = 0.2;
const ROLL_COOLDOWN = 0.55;
const MAX_STEP = 1 / 120;
const HP = 5;

const good = (text) => '<span class="good">' + text + '</span>';
const bad = (text) => '<span class="bad">' + text + '</span>';

const middle = (o) => ({ x: o.x + HALF, y: o.y + HALF });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export const createGame = ({ level, parsed, setHint, onEnd, onPortal, emit = () => {} }) => {
  const bundle = parsed ?? parseMap(level);
  const { solids, bells, doors, enemySpawns, playerSpawn } = bundle;
  const deco = buildDeco(level, { ...bundle, portals: bundle.portals ?? [] });
  const grid = createGrid({ level, solids, doors, blocks: (bundle.portals ?? []).flatMap(footprint) });
  const zones = ZONES[level.id] ?? [];

  const game = {
    running: false,
    player: null,
    enemies: [],
    bolts: [],
    ripples: [],
    flash: 0,
    activeDoor: null,
    zone: null,
    lifted: new Set(),
    time: 0,
    grace: 0,
    // Seconds left of a door's song. One voice at a time: creatures wait for it,
    // and doors wait for creatures.
    voice: 0,
    win: false,
    keys: {},
    stick: { x: 0, y: 0 },
    portalLock: false,
  };

  const bossAlive = () => game.enemies.some((e) => e.boss && !e.dead);
  const portals = (bundle.portals ?? []).map((o) => ({
    ...o,
    get open() { return !this.sealed || !bossAlive(); },
  }));
  const shrines = (bundle.shrines ?? []).map((o) => ({ ...o, lit: false, near: false }));
  const vessels = (bundle.vessels ?? []).map((o) => ({ ...o, taken: false }));
  const stones = (bundle.stones ?? []).map((o) => ({ ...o, near: false }));

  const pan = (x) => Math.max(-1, Math.min(1, (x - game.player.x) / (320 * S)));

  const ripple = (x, y, color, max = 90 * S) => game.ripples.push({ x, y, r: 8 * S, max, color });

  const overlaps = (p, o) =>
    p.x - p.w / 2 < o.x + o.w && p.x + p.w / 2 > o.x && p.y - p.h / 2 < o.y + o.h && p.y + p.h / 2 > o.y;

  // Brushing a building's wall is not walking in: the body's middle must be in
  // the doorway.
  const portalUnder = (p) => portals.find((o) => p.x > o.x && p.x < o.x + o.w && overlaps(p, o));

  const endRun = (won) => {
    if (!game.running) return;
    game.running = false;
    hush();
    game.win = won;
    if (won) sfx.victory();
    onEnd(won);
  };

  const hurtPlayer = (key) => {
    const p = game.player;
    if (p.inv > 0 || !game.running) return;
    p.hp--;
    p.inv = 1;
    game.flash = 0.25;
    sfx.hurt();
    emit('hurt', { x: p.x, y: p.y });
    setHint(bad(t(key)));
    if (p.hp <= 0) endRun(false);
  };

  const kill = (e) => {
    const p = game.player;
    if (e.state === 'sing') hush(e.kind);
    e.dead = true;
    silence(e);
    sfx.enemyDie(pan(e.x));
    ripple(e.x, e.y, '#e0b45c', (e.boss ? 220 : 130) * S);
    if (p.hp < p.maxHp) {
      p.hp++;
      sfx.heal();
    }
    setHint(good(t('hint.enemyDies')));
    emit('kill', { x: e.x, y: e.y, kind: e.kind });
    if (!e.boss) return;
    const sealed = portals.filter((o) => o.sealed);
    if (!sealed.length) {
      endRun(true);
      return;
    }
    if (bossAlive()) return;
    unsealed = true;
    setHint(good(t('hint.unsealed')));
    sealed.forEach((o) => emit('unseal', middle(o)));
  };

  const damage = (e, amount) => {
    const singing = e.state === 'sing';
    e.hp -= amount;
    e.flash = 0.2;
    sfx.hitEnemy(pan(e.x));
    emit('hit', { x: e.x, y: e.y, boss: e.boss });
    if (e.hp <= 0) {
      kill(e);
      return;
    }
    if (e.kind === 'monk' && singing) {
      hush(e.kind);
      wind(e);
      setHint(good(t('hint.silenced')));
    }
    if (phaseOf(e) > e.phase) {
      e.phase = phaseOf(e);
      sfx.roar(pan(e.x));
      emit('phase', { x: e.x, y: e.y });
    }
  };

  const quiet = () => game.enemies.every((e) => e.dead || (e.state !== 'sing' && !e.queue.length));

  const doorSing = (door) => {
    if (door.open) return;
    door.step = 0;
    door.again = 0;
    door.cooldown = door.song.length + 0.3;
    door.sungT = 0;
    game.voice = door.song.length;
    game.activeDoor = door;
    const at = middle(door);
    const gain = Math.max(0.08, 0.26 - dist(game.player, at) / (1200 * S));
    door.song.forEach((key, i) =>
      singInterval(INTERVALS[key].semitones, door.root, 'door', gain, pan(at.x), i));
    ripple(at.x, at.y, '#d05a5a', 120 * S);
  };

  const ringBell = (bell) => {
    if (bell.cooldown > 0) return;
    bell.cooldown = 0.9;
    bell.sungT = 0;
    singInterval(INTERVALS[bell.key].semitones, bell.root, 'bell', 0.2, pan(bell.x));
    ripple(bell.x, bell.y, '#8f7fd4');
  };

  // A struck bell answers the last door that sang, however far away it is.
  const answer = (bell) => {
    const door = game.activeDoor;
    if (!door || door.open) {
      ringBell(bell);
      setHint(t('hint.bellRung'));
      return;
    }
    if (bell.cooldown > 0) return;
    ringBell(bell);
    // A phrase may ask for the same bell twice, as fast as the sword allows.
    bell.cooldown = 0.3;
    if (bell.key !== door.song[door.step]) {
      door.step = 0;
      const p = game.player;
      // The wrong bell bites but never kills.
      if (p.hp > 1) {
        p.hp--;
        game.flash = 0.25;
        emit('hurt', { x: p.x, y: p.y });
      }
      sfx.wrongBell();
      setHint(bad(t('hint.wrongBell')));
      door.again = 1.1;
      return;
    }
    door.step++;
    door.again = 0;
    if (door.step < door.song.length) {
      setHint(good(t('hint.doorStep')));
      return;
    }
    door.open = true;
    const at = middle(door);
    sfx.doorOpen(pan(at.x));
    ripple(at.x, at.y, '#7cc48a', 140 * S);
    setHint(good(t('hint.doorOpened')));
    emit('door', at);
  };

  const context = { game, level, bells, grid, pan, hurtPlayer, ripple, setHint, emit, damage, ringBell: answer };
  const updateEnemy = createEnemyAI(context);
  const combat = createCombat(context);

  // Lifted zones only ever accumulate: nothing puts the mist back.
  const clear = (zone) =>
    !doors.some((d) => !d.open && zoneAt(level.id, d.x, d.y)?.id === zone.id)
    && !game.enemies.some((e) => !e.dead && e.zone === zone.id);

  let unsealed = false;
  const liftZones = () => zones.forEach((zone) => {
    if (game.lifted.has(zone.id) || !clear(zone)) return;
    game.lifted.add(zone.id);
    sfx.lift();
    // The same blow can break a seal and lift the mist; the seal is the news.
    if (!unsealed) setHint(good(t('hint.lifted')));
    emit('lift', { zone: zone.id });
  });

  const resetRun = (keepDoors) => {
    game.player = {
      x: playerSpawn.x, y: playerSpawn.y, w: 18 * S, h: 18 * S, hp: HP, maxHp: HP,
      inv: 0, fx: 1, fy: 0, vx: 0, vy: 0, moving: false, stride: 0,
      sword: 0, swordCd: 0, dodge: 0, dodgeCd: 0,
    };
    game.enemies = enemySpawns.map(spawnEnemy(level.id));
    game.bolts = [];
    game.ripples = [];
    game.win = false;
    game.activeDoor = null;
    game.grace = 2;
    game.voice = 0;
    game.stick = { x: 0, y: 0 };
    // Landing on a portal must not bounce the player straight back through it.
    game.portalLock = portalUnder(game.player) !== undefined;
    game.zone = zoneAt(level.id, game.player.x, game.player.y);
    bells.forEach((b) => { b.root = randomRoot(); });
    doors.forEach((d) => {
      if (!keepDoors) {
        d.open = false;
        d.heard = false;
      }
      d.again = 0;
      if (!d.open) {
        d.song = Array.from({ length: d.chain }, () => d.pool[Math.floor(Math.random() * d.pool.length)]);
        d.step = 0;
        d.root = randomRoot();
      }
    });
    // A zone with nothing to clear was never drowned.
    game.lifted = new Set(zones.filter(clear).map((z) => z.id));
    setHint(level.startHint);
  };

  const interact = () => {
    if (!game.running) return;
    const p = game.player;
    const bell = bells.find((b) => dist(p, b) < 34 * S);
    if (bell) {
      ringBell(bell);
      setHint(t('hint.bellRung'));
      return;
    }
    const door = doors.find((d) => !d.open && dist(p, middle(d)) < 44 * S);
    if (door && door.cooldown <= 0 && quiet()) {
      doorSing(door);
      setHint(t('hint.doorSang'));
    }
  };

  const swing = () => {
    if (game.running) combat.swing();
  };

  const heading = () => {
    const { keys, stick } = game;
    let x = (keys.arrowright || keys.d ? 1 : 0) - (keys.arrowleft || keys.a ? 1 : 0);
    let y = (keys.arrowdown || keys.s ? 1 : 0) - (keys.arrowup || keys.w ? 1 : 0);
    if (!x && !y) ({ x, y } = stick);
    const n = Math.hypot(x, y);
    return n > 1 ? { x: x / n, y: y / n } : { x, y };
  };

  const dodge = () => {
    const p = game.player;
    if (!game.running || p.dodgeCd > 0) return;
    const to = heading();
    const n = Math.hypot(to.x, to.y);
    if (n) {
      p.fx = to.x / n;
      p.fy = to.y / n;
    }
    p.dodge = ROLL_TIME;
    p.dodgeCd = ROLL_COOLDOWN;
    sfx.dodge();
    emit('dodge', { x: p.x, y: p.y, fx: p.fx, fy: p.fy });
  };

  const movePlayer = (dt) => {
    const p = game.player;
    const to = heading();
    const n = Math.hypot(to.x, to.y);
    p.moving = n > 0.05;
    const x = p.x;
    const y = p.y;
    if (p.dodge > 0) {
      const slice = Math.min(dt, p.dodge);
      p.dodge = Math.max(0, p.dodge - dt);
      if (p.dodge < 1e-9) p.dodge = 0;
      grid.walk(p, p.fx * ROLL_SPEED * slice, p.fy * ROLL_SPEED * slice);
      p.vx = p.fx * SPEED;
      p.vy = p.fy * SPEED;
      return;
    }
    if (p.moving) {
      p.fx = to.x / n;
      p.fy = to.y / n;
    }
    const tx = p.moving ? to.x * SPEED : 0;
    const ty = p.moving ? to.y * SPEED : 0;
    const gap = Math.hypot(tx - p.vx, ty - p.vy);
    const k = gap ? Math.min(1, (ACCEL * dt) / gap) : 0;
    p.vx += (tx - p.vx) * k;
    p.vy += (ty - p.vy) * k;
    if (p.vx || p.vy) grid.walk(p, p.vx * dt, p.vy * dt);
    p.stride += Math.hypot(p.x - x, p.y - y);
    if (p.stride > 36 * S) {
      p.stride = 0;
      sfx.step();
    }
  };

  const visit = () => {
    const p = game.player;
    shrines.forEach((shrine) => {
      const near = dist(p, shrine) < 28 * S;
      if (near && !shrine.near) {
        shrine.lit = true;
        p.hp = p.maxHp;
        sfx.shrine();
        ripple(shrine.x, shrine.y, '#7cdcdc', 120 * S);
        setHint(good(t('hint.shrine')));
        emit('shrine', { x: shrine.x, y: shrine.y });
      }
      shrine.near = near;
    });
    vessels.forEach((vessel) => {
      if (vessel.taken || dist(p, vessel) >= 24 * S) return;
      vessel.taken = true;
      p.maxHp++;
      p.hp = p.maxHp;
      sfx.vessel();
      setHint(good(t('hint.vessel')));
      emit('vessel', { x: vessel.x, y: vessel.y });
    });
    stones.forEach((stone) => {
      const near = dist(p, stone) < 30 * S;
      if (near && !stone.near) {
        emit('stone', { id: stone.id });
      }
      stone.near = near;
    });
    // The world sings on its own, but never over a creature's voice.
    const door = quiet() && game.voice <= 0 && doors.find((d) => !d.open && !d.heard && dist(p, middle(d)) < 110 * S);
    if (door) {
      door.heard = true;
      doorSing(door);
      setHint(t('hint.doorSang'));
    }
  };

  const enterPortals = () => {
    const portal = portalUnder(game.player);
    if (!portal) {
      game.portalLock = false;
      return;
    }
    if (game.portalLock) return;
    game.portalLock = true;
    if (!portal.open) {
      setHint(t('hint.sealed'));
      return;
    }
    onPortal?.(portal);
  };

  const step = (dt) => {
    const p = game.player;
    game.time += dt;
    game.grace = Math.max(0, game.grace - dt);
    game.flash = Math.max(0, game.flash - dt);
    p.inv = Math.max(0, p.inv - dt);
    p.sword = Math.max(0, p.sword - dt);
    p.swordCd = Math.max(0, p.swordCd - dt);
    p.dodgeCd = Math.max(0, p.dodgeCd - dt);
    game.voice = Math.max(0, game.voice - dt);
    bells.forEach((b) => {
      b.cooldown = Math.max(0, b.cooldown - dt);
      b.sungT = (b.sungT ?? Infinity) + dt;
    });
    doors.forEach((d) => {
      d.cooldown = Math.max(0, d.cooldown - dt);
      d.sungT = (d.sungT ?? Infinity) + dt;
      if (d.again <= 0) return;
      d.again -= dt;
      if (d.again > 0) return;
      if (quiet() && game.voice <= 0) doorSing(d);
      else d.again = 0.1;
    });

    movePlayer(dt);
    game.enemies.forEach((e) => updateEnemy(e, dt));
    if (game.running) combat.flyBolts(dt);
    game.ripples.forEach((r) => { r.r += 130 * S * dt; });
    game.ripples = game.ripples.filter((r) => r.r < r.max);
    if (!game.running) return;
    visit();
    enterPortals();
  };

  const update = (dt) => {
    const steps = Math.ceil(dt / MAX_STEP);
    const running = game.running;
    for (let i = 0; i < steps; i++) {
      // A death, a win or a portal mid-frame ends the frame there.
      if (running && !game.running) return;
      step(dt / steps);
    }
    game.zone = zoneAt(level.id, game.player.x, game.player.y);
    liftZones();
    unsealed = false;
  };

  return {
    game, level, grid, solids, bells, doors, deco, portals, shrines, vessels, stones,
    update, interact, swing, dodge, resetRun,
  };
};
