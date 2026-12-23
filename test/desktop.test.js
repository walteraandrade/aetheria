import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';

const { resolveAsset } = createRequire(import.meta.url)('../desktop/resolve.cjs');
const root = path.resolve('/srv/app/dist');

test('the bare origin is the game page', () => {
  assert.equal(resolveAsset(root, 'app://game/'), path.join(root, 'index.html'));
});

test('absolute asset urls land inside dist', () => {
  assert.equal(resolveAsset(root, 'app://game/maps/overworld.json'), path.join(root, 'maps', 'overworld.json'));
});

test('nothing outside dist can be named', () => {
  for (const url of [
    'app://game/%2e%2e%2f%2e%2e%2fetc/passwd',
    'app://game/..%2f..%2fetc%2fpasswd',
    'app://game/%2e%2e%2fdist-other/secret',
    'app://game/a%00b',
    'app://game/%E0%A4%A',
    'app://elsewhere/index.html',
    'not a url',
  ]) assert.equal(resolveAsset(root, url), null, url);
});

test('plain dot segments are folded away before they can climb', () => {
  assert.equal(resolveAsset(root, 'app://game/../../etc/passwd'), path.join(root, 'etc', 'passwd'));
});
