import { formatTime } from './hud.js';

export const wrap = (index, dir, count) => (index + dir + count) % count;

const button = (id, label) => ({ id, label, kind: 'button' });

const stats = (pairs) =>
  `<dl class="stats">${pairs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

const credits = (t) => stats(['art', 'type', 'sound'].map((c) => [t('credits.' + c), t(`credits.${c}Text`)]));

const settingsItems = ({ t, settings }) => [
  ...['master', 'music', 'sfx'].map((id) => (
    { id, label: t('settings.' + id), kind: 'slider', value: settings[id] })),
  ...['shake', 'flashes', 'seeLeap'].map((id) => ({
    id,
    label: t('settings.' + id),
    kind: 'choice',
    value: t(settings[id] ? 'settings.on' : 'settings.off'),
    note: id === 'seeLeap' ? t('settings.seeLeapNote') : undefined,
  })),
  { id: 'language', label: t('settings.language'), kind: 'choice', value: t('lang.name') },
  {
    id: 'fullscreen',
    label: t('settings.fullscreen'),
    kind: 'choice',
    value: t(settings.fullscreen ? 'settings.on' : 'settings.off'),
  },
  button('back', t('menu.back')),
];

const legend = ({ t, glyphs }) =>
  `<ul class="legend">${['move', 'listen', 'strike', 'roll', 'pause']
    .map((c) => `<li><kbd>${glyphs[c] === 'Space' ? t('key.space') : glyphs[c]}</kbd>${t('control.' + c)}</li>`).join('')}</ul>`;

const SCREENS = {
  title: ({ t, canContinue, desktop }) => ({
    title: t('ui.title'),
    body: `<p class="tagline">${t('ui.tagline')}</p>`,
    items: [
      ...(canContinue ? [button('continue', t('menu.continue'))] : []),
      button('new', t('menu.new')),
      button('settings', t('menu.settings')),
      button('credits', t('menu.credits')),
      ...(desktop ? [button('quit', t('menu.quit'))] : []),
    ],
  }),
  confirm: ({ t }) => ({
    title: t('confirm.title'),
    body: `<p>${t('confirm.text')}</p>`,
    items: [button('back', t('confirm.no')), button('begin', t('confirm.yes'))],
  }),
  pause: (ctx) => ({
    title: ctx.t('pause.title'),
    body: `<p>${ctx.t('pause.note')}</p>${legend(ctx)}`,
    items: [
      button('back', ctx.t('menu.resume')),
      button('settings', ctx.t('menu.settings')),
      button('toTitle', ctx.t('menu.toTitle')),
    ],
  }),
  settings: (ctx) => ({ title: ctx.t('settings.title'), body: '', items: settingsItems(ctx) }),
  credits: ({ t }) => ({
    title: t('credits.title'),
    body: `<p>${t('credits.gameText')}</p>${credits(t)}`,
    items: [button('back', t('menu.back'))],
  }),
  death: ({ t }) => ({
    title: t('death.title'),
    body: `<p>${t('death.text')}</p>`,
    items: [button('wake', t('death.wake'))],
  }),
  ending: ({ t, stats: run }) => ({
    title: t('end.title'),
    body: `<p>${t('world.winText')}</p>`
      + stats([[t('end.time'), formatTime(run.time)], [t('end.falls'), run.falls]])
      + credits(t),
    items: [button('toTitle', t('end.again'))],
  }),
};

export const screenFor = (name, context) => ({ name, ...SCREENS[name](context) });

// One screen at a time, one item always focused. The DOM's own focus is the
// cursor, so keyboard, gamepad, mouse and screen readers agree on where it is.
export const createMenu = ({ root, onAction, onAdjust, onMove }) => {
  let screen = null;
  let index = 0;
  // Where the cursor was on each screen, so backing out returns to it.
  const left = new Map();

  const items = () => [...root.querySelectorAll('.item')];

  const focus = (next, silent = false) => {
    const list = items();
    if (!list.length) return;
    if (next !== index && !silent) onMove();
    index = next;
    list[index].focus({ preventScroll: true });
    list[index].scrollIntoView({ block: 'nearest' });
  };

  const itemHtml = (item, i) => {
    let value = '';
    if (item.kind === 'slider') {
      const pct = Math.round(item.value * 100);
      value = `<span class="stepper"><i class="step" data-dir="-1">&#8249;</i>`
        + `<span class="meter"><span style="width:${pct}%"></span></span>`
        + `<i class="step" data-dir="1">&#8250;</i><output>${pct}</output></span>`;
    } else if (item.kind === 'choice') {
      value = `<span class="stepper"><i class="step" data-dir="-1">&#8249;</i>`
        + `<output>${item.value}</output><i class="step" data-dir="1">&#8250;</i></span>`;
    }
    const note = item.note ? `<small>${item.note}</small>` : '';
    return `<button type="button" class="item ${item.kind}" data-i="${i}" data-id="${item.id}">`
      + `<span class="label">${item.label}</span>${value}${note}</button>`;
  };

  const show = (next, returning = false) => {
    if (screen) left.set(screen.name, index);
    const keep = next && (returning || screen?.name === next.name) ? left.get(next.name) ?? 0 : 0;
    screen = next;
    root.hidden = !next;
    if (!next) {
      root.innerHTML = '';
      return;
    }
    root.dataset.screen = next.name;
    root.innerHTML = `<div class="sheet"><h1>${next.title}</h1><div class="body">${next.body}</div>`
      + `<nav>${next.items.map(itemHtml).join('')}</nav></div>`;
    index = keep;
    focus(keep, true);
  };

  const adjust = (dir) => {
    const item = screen.items[index];
    if (item.kind !== 'button') onAdjust(item.id, dir);
  };

  const command = (name) => {
    if (!screen) return;
    const count = screen.items.length;
    if (name === 'up') focus(wrap(index, -1, count));
    else if (name === 'down') focus(wrap(index, 1, count));
    else if (name === 'left') adjust(-1);
    else if (name === 'right') adjust(1);
    else if (name === 'back') onAction('back');
    else if (name === 'confirm') {
      const item = screen.items[index];
      if (item.kind === 'button') onAction(item.id);
      else if (item.kind === 'choice') adjust(1);
    }
  };

  root.addEventListener('click', (e) => {
    const target = e.target.closest('.item');
    if (!target) {
      focus(index, true);
      return;
    }
    focus(Number(target.dataset.i), true);
    const step = e.target.closest('.step');
    if (step) adjust(Number(step.dataset.dir));
    else command('confirm');
  });
  root.addEventListener('pointerover', (e) => {
    const target = e.target.closest('.item');
    if (target) focus(Number(target.dataset.i));
  });
  root.addEventListener('focusin', (e) => {
    const target = e.target.closest('.item');
    if (target) index = Number(target.dataset.i);
  });
  // Clicking empty space must not leave the menu without a cursor.
  root.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.item')) e.preventDefault();
  });

  return { show, command, refocus: () => focus(index, true) };
};
