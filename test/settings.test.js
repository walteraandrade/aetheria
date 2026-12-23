import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectLocale, loadSettings, saveSettings, stepSetting } from '../src/settings.js';

const memoryStorage = (entries = {}) => ({
  getItem: (k) => entries[k] ?? null,
  setItem: (k, v) => { entries[k] = String(v); },
  removeItem: (k) => { delete entries[k]; },
});

test('a Portuguese browser starts in pt-br, anything else in English', () => {
  assert.equal(detectLocale(['pt-BR', 'en']), 'pt-br');
  assert.equal(detectLocale(['pt']), 'pt-br');
  assert.equal(detectLocale(['fr-FR', 'pt']), 'en');
  assert.equal(detectLocale(undefined), 'en');
});

test('first run: hearing option off, shake and flashes on', () => {
  const s = loadSettings(memoryStorage(), ['pt-BR']);
  assert.equal(s.seeLeap, false);
  assert.equal(s.shake, true);
  assert.equal(s.flashes, true);
  assert.equal(s.fullscreen, true);
  assert.equal(s.language, 'pt-br');
});

test('settings persist', () => {
  const storage = memoryStorage();
  saveSettings(storage, { ...loadSettings(storage, ['en']), music: 0.3, language: 'pt-br' });
  const again = loadSettings(storage, ['en']);
  assert.equal(again.music, 0.3);
  assert.equal(again.language, 'pt-br');
});

test('a damaged or hostile store falls back to sane values', () => {
  assert.equal(loadSettings(memoryStorage({ 'aetheria.settings': '{nope' }), ['en']).master, 0.8);
  const s = loadSettings(memoryStorage({
    'aetheria.settings': JSON.stringify({ master: 7, music: 'loud', shake: 'no', language: 'xx' }),
  }), ['en']);
  assert.equal(s.master, 1);
  assert.equal(s.music, 0.7);
  assert.equal(s.shake, true);
  assert.equal(s.language, 'en');
});

test('a storage that throws does not break the game', () => {
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
  const s = loadSettings(broken, ['en']);
  assert.doesNotThrow(() => saveSettings(broken, s));
});

test('volumes step by a tenth and stop at the ends', () => {
  const s = loadSettings(memoryStorage(), ['en']);
  assert.equal(stepSetting(s, 'master', 1).master, 0.9);
  assert.equal(stepSetting({ ...s, master: 1 }, 'master', 1).master, 1);
  assert.equal(stepSetting({ ...s, master: 0.05 }, 'master', -1).master, 0);
});

test('toggles flip and the language cycles', () => {
  const s = loadSettings(memoryStorage(), ['en']);
  assert.equal(stepSetting(s, 'shake', 1).shake, false);
  assert.equal(stepSetting(s, 'language', 1).language, 'pt-br');
  assert.equal(stepSetting(s, 'language', -1).language, 'pt-br');
});
