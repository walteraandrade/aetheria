import { zoneAt } from './zones.js';

// ponytail: the fallbacks for maxHp, awake and game.zone cover a world.js that
// predates the steam demo contract; drop them once it is merged.
export const readState = (world, mapId) => {
  const { game } = world;
  const p = game.player;
  const alive = game.enemies.filter((e) => !e.dead);
  const awake = alive.filter((e) => e.awake ?? e.state !== 'patrol');
  const boss = awake.find((e) => e.boss);
  return {
    hp: p.hp,
    maxHp: p.maxHp ?? 3,
    zone: game.zone ?? zoneAt(mapId, p.x, p.y),
    boss: boss ? { kind: boss.kind, ratio: Math.max(0, boss.hp / boss.hpMax) } : null,
    danger: awake.length > 0,
    stone: world.stones?.find((s) => s.near)?.id ?? null,
  };
};

export const formatTime = (seconds) => {
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

const HEART = '<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21 2.6 11.8C-.2 9 .1 4.3 3.200 2.1 6-.1 9.9.5 12 3.6 14.1.5 18-.1 20.800 2.100c3.100 2.200 3.400 6.900.600 9.700Z"/></svg>';

// Every write is guarded by the value it last wrote: update() is called each
// frame but the DOM only hears about changes.
export const createHud = ({ root, t, glyphs }) => {
  root.innerHTML = `
    <div class="hearts" role="img"></div>
    <ul class="legend"></ul>
    <div class="boss" hidden><div class="boss-name"></div><div class="boss-track"><div class="boss-fill"></div></div></div>
    <div class="zone-card" aria-live="polite"></div>
    <p class="stone" hidden></p>
    <div class="toast" aria-live="polite"></div>`;
  const el = (name) => root.querySelector('.' + name);
  const [hearts, legend, boss, bossName, bossFill, card, stone, toast] =
    ['hearts', 'legend', 'boss', 'boss-name', 'boss-fill', 'zone-card', 'stone', 'toast'].map(el);

  let shown = {};
  let device = 'keyboard';
  let hintHtml = '';

  const changed = (key, value) => {
    if (shown[key] === value) return false;
    shown[key] = value;
    return true;
  };

  const restart = (node) => {
    node.classList.remove('show');
    void node.offsetWidth;
    node.classList.add('show');
  };

  const drawLegend = () => {
    const g = glyphs(device);
    legend.innerHTML = ['listen', 'strike', 'roll', 'pause']
      .map((c) => `<li><kbd>${g[c] === 'Space' ? t('key.space') : g[c]}</kbd>${t('control.' + c)}</li>`).join('');
  };

  const update = (state) => {
    if (changed('hearts', `${state.hp}/${state.maxHp}`)) {
      hearts.innerHTML = Array.from({ length: state.maxHp },
        (_, i) => `<span class="heart${i < state.hp ? '' : ' empty'}">${HEART}</span>`).join('');
      hearts.setAttribute('aria-label', `${state.hp}/${state.maxHp}`);
    }
    const kind = state.boss?.kind ?? null;
    if (changed('boss', kind)) {
      boss.hidden = !kind;
      if (kind) bossName.textContent = t('boss.' + kind);
    }
    if (kind && changed('bossRatio', state.boss.ratio)) bossFill.style.transform = `scaleX(${state.boss.ratio})`;
    const zone = state.zone?.id ?? null;
    if (zone && changed('zone', zone)) {
      card.textContent = t('zone.' + zone);
      restart(card);
    }
    if (changed('stone', state.stone)) {
      stone.hidden = !state.stone;
      if (state.stone) stone.textContent = t('stone.' + state.stone);
      root.classList.toggle('reading', Boolean(state.stone));
    }
  };

  const hint = (html) => {
    if (html === hintHtml && toast.classList.contains('show')) return;
    hintHtml = html;
    toast.innerHTML = html;
    toast.classList.remove('show');
    if (html) restart(toast);
  };
  toast.addEventListener('animationend', () => toast.classList.remove('show'));

  // A new run: forget what is on screen, so the first zone announces itself.
  const reset = () => {
    shown = {};
    hint('');
    card.classList.remove('show');
    stone.hidden = true;
    boss.hidden = true;
    root.classList.remove('reading');
  };

  const setDevice = (next) => {
    if (next === device) return;
    device = next;
    drawLegend();
  };

  const relabel = () => {
    const { boss: kind, zone, stone: id } = shown;
    if (kind) bossName.textContent = t('boss.' + kind);
    if (zone) card.textContent = t('zone.' + zone);
    if (id) stone.textContent = t('stone.' + id);
    hint('');
    drawLegend();
  };

  drawLegend();
  return { update, hint, reset, setDevice, relabel };
};
