import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSave } from '../src/save.js';

const memoryStorage = (entries = {}) => ({
  getItem: (k) => entries[k] ?? null,
  setItem: (k, v) => { entries[k] = String(v); },
  removeItem: (k) => { delete entries[k]; },
});

test('a fresh install has nothing to continue', () => {
  assert.equal(createSave(memoryStorage()).load(), null);
});

test('what the session wrote comes back, with the lifted zones', () => {
  const storage = memoryStorage();
  createSave(storage).write({ checkpoint: { map: 'overworld', x: 1, y: 2 } }, new Set(['clearing']));
  assert.deepEqual(createSave(storage).load(), {
    data: { checkpoint: { map: 'overworld', x: 1, y: 2 } },
    lifted: ['clearing'],
  });
});

test('a finished run offers no continue', () => {
  const save = createSave(memoryStorage());
  save.write({ completed: true }, []);
  assert.equal(save.load(), null);
});

test('garbage, or a save from another version, is ignored', () => {
  for (const text of ['{nope', 'null', '{"v":99,"data":{}}', '{"v":1}']) {
    assert.equal(createSave(memoryStorage({ 'aetheria.save': text })).load(), null, text);
  }
});

test('a damaged list of zones does not lose the walk', () => {
  const storage = memoryStorage({ 'aetheria.save': '{"v":1,"data":{"a":1},"lifted":5}' });
  assert.deepEqual(createSave(storage).load(), { data: { a: 1 }, lifted: [] });
});

test('clear forgets the walk', () => {
  const save = createSave(memoryStorage());
  save.write({ a: 1 }, []);
  save.clear();
  assert.equal(save.load(), null);
});

test('a storage that throws does not stop the game', () => {
  const save = createSave({
    getItem: () => { throw new Error('denied'); },
    setItem: () => { throw new Error('full'); },
    removeItem: () => { throw new Error('denied'); },
  });
  assert.equal(save.load(), null);
  assert.doesNotThrow(() => { save.write({}, []); save.clear(); });
});
