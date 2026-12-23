import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, LOCALES } from '../src/strings.js';
import { ZONES } from '../src/zones.js';
import { MAPS } from '../src/levels.js';

const HINTS = [
  'bellRung', 'doorSang', 'doorStep', 'doorOpened', 'wrongBell', 'enemySings', 'bossSings', 'enemyDies',
  'hurtDash', 'hurtRing', 'hurtSweep', 'hurtBolt', 'deflect', 'mended', 'silenced', 'shrine', 'vessel',
  'sealed', 'unsealed', 'lifted',
];

const required = [
  ...HINTS.map((h) => 'hint.' + h),
  ...Object.values(ZONES).flat().map((z) => 'zone.' + z.id),
  ...MAPS.flatMap((m) => Object.values(m.stones ?? {})).map((id) => 'stone.' + id),
  'boss.boss', 'boss.mother',
];

test('both locales speak exactly the same keys', () => {
  assert.deepEqual(LOCALES, ['en', 'pt-br']);
  assert.deepEqual(Object.keys(STRINGS['pt-br']).sort(), Object.keys(STRINGS.en).sort());
});

for (const locale of ['en', 'pt-br']) {
  test(`${locale}: every hint, zone, stone and boss has copy`, () => {
    assert.deepEqual(required.filter((key) => !STRINGS[locale][key]), []);
  });

  test(`${locale}: only hints carry markup, and nothing names an interval`, () => {
    for (const [key, text] of Object.entries(STRINGS[locale])) {
      if (!key.startsWith('hint.') && !key.endsWith('.startHint')) assert.doesNotMatch(text, /</, key);
      assert.doesNotMatch(text, /(fifth|third|fourth|octave|tritone|quinta|terça|quarta|oitava|trítono)\b/i, key);
    }
  });
}
