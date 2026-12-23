import { sfx } from './audio.js';
import { SCALE as S } from './levels.js';
import { MAX_RANGE } from './enemies.js';
import { t } from './strings.js';

// The sword's arc and the flying notes: everything that resolves by touch.

const BLADE = 34 * S;
const BOLT_REACH = 40 * S;
const BELL_REACH = 34 * S;
const KNOCK = 260 * S;
const OPENING = 2;

// Forgiving: a wide cone in front, and anything already pressed against the
// player on that side.
const inArc = (p, o, reach, spread) => {
  const dx = o.x - p.x;
  const dy = o.y - p.y;
  const d = Math.hypot(dx, dy);
  if (d > reach) return false;
  return d < p.w / 2 || (dx * p.fx + dy * p.fy) / d >= spread;
};

const face = (p, o) => {
  const d = Math.hypot(o.x - p.x, o.y - p.y);
  if (!d) return;
  p.fx = (o.x - p.x) / d;
  p.fy = (o.y - p.y) / d;
};

export const createCombat = ({ game, bells, grid, pan, hurtPlayer, damage, ringBell, setHint, emit }) => {
  const returnBolt = (b) => {
    const p = game.player;
    const to = b.owner.dead ? { x: b.x + p.fx, y: b.y + p.fy } : b.owner;
    const d = Math.hypot(to.x - b.x, to.y - b.y) || 1;
    const speed = 260 * S;
    b.vx = ((to.x - b.x) / d) * speed;
    b.vy = ((to.y - b.y) / d) * speed;
    b.returned = true;
    b.travelled = 0;
    sfx.deflect(pan(b.x));
    setHint(t('hint.deflect'));
    emit('deflect', { x: b.x, y: b.y });
  };

  const swing = () => {
    const p = game.player;
    if (p.swordCd > 0) return;
    p.swordCd = 0.35;
    p.sword = 0.15;
    sfx.sword();
    emit('swing', { x: p.x, y: p.y, fx: p.fx, fy: p.fy });

    const notes = game.bolts.filter((b) => !b.returned && inArc(p, b, BOLT_REACH + b.r, -0.2));
    notes.forEach(returnBolt);

    const foes = game.enemies.filter((e) => !e.dead && inArc(p, e, BLADE + e.w / 2, 0.3));
    foes.forEach((e) => {
      const d = Math.hypot(e.x - p.x, e.y - p.y) || 1;
      // A boss is only open while winded, and each opening is worth two hits;
      // otherwise the blade glances off. Surviving the song earns the next one.
      if (e.boss && (e.state !== 'recover' || e.opened >= OPENING)) {
        sfx.deflect(pan(e.x));
        if (e.state !== 'recover') setHint(t('hint.glance'));
        return;
      }
      const force = KNOCK * (e.boss ? 0.12 : 1);
      if (e.state !== 'dash') {
        e.kx = ((e.x - p.x) / d) * force;
        e.ky = ((e.y - p.y) / d) * force;
      }
      e.opened++;
      damage(e, 1);
    });
    if (notes.length || foes.length) return;

    const bell = bells.find((b) => Math.hypot(b.x - p.x, b.y - p.y) < BELL_REACH);
    if (!bell) return;
    face(p, bell);
    ringBell(bell);
  };

  const flyBolts = (dt) => {
    const p = game.player;
    game.bolts = game.bolts.filter((b) => {
      if (b.returned && !b.owner.dead) {
        const d = Math.hypot(b.owner.x - b.x, b.owner.y - b.y) || 1;
        const speed = Math.hypot(b.vx, b.vy);
        b.vx = ((b.owner.x - b.x) / d) * speed;
        b.vy = ((b.owner.y - b.y) / d) * speed;
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.travelled += Math.hypot(b.vx, b.vy) * dt;
      if (b.travelled > MAX_RANGE || grid.blocked(b.x, b.y, 1, 1)) return false;
      if (b.returned) {
        const foe = game.enemies.find((e) => !e.dead && Math.hypot(e.x - b.x, e.y - b.y) < e.w / 2 + b.r);
        if (foe) damage(foe, 2);
        return !foe;
      }
      if (Math.abs(b.x - p.x) >= p.w / 2 + b.r || Math.abs(b.y - p.y) >= p.h / 2 + b.r) return true;
      hurtPlayer('hint.hurtBolt');
      return false;
    });
  };

  return { swing, flyBolts };
};
