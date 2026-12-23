import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wrap, screenFor } from '../src/menu.js';
import { loadSettings } from '../src/settings.js';

const settings = loadSettings({ getItem: () => null }, ['en']);
const context = (over = {}) => ({
  t: (key) => key,
  settings,
  canContinue: false,
  desktop: false,
  stats: { time: 75, falls: 2 },
  glyphs: {},
  ...over,
});
const ids = (name, over) => screenFor(name, context(over)).items.map((i) => i.id);

test('the focus wraps around the list', () => {
  assert.equal(wrap(0, -1, 4), 3);
  assert.equal(wrap(3, 1, 4), 0);
});

test('Continue only with a walk to continue, Quit only on desktop', () => {
  assert.deepEqual(ids('title'), ['new', 'settings', 'credits']);
  assert.deepEqual(ids('title', { canContinue: true, desktop: true }),
    ['continue', 'new', 'settings', 'credits', 'quit']);
});

test('every setting of the contract can be reached', () => {
  assert.deepEqual(ids('settings'), [
    'master', 'music', 'sfx', 'shake', 'flashes', 'seeLeap', 'language', 'fullscreen', 'back',
  ]);
});

test('every screen has something to focus', () => {
  for (const name of ['title', 'confirm', 'pause', 'settings', 'credits', 'death', 'ending']) {
    assert.ok(screenFor(name, context()).items.length > 0, name);
  }
});

test('the ending shows time and falls, and the art credit', () => {
  const html = screenFor('ending', context()).body;
  assert.match(html, /1:15/);
  assert.match(html, />2</);
  assert.match(html, /credits\.artText/);
});
