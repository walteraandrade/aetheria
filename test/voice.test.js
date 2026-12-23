import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSession } from '../src/maps/session.js';
import { stubFetch } from './support/maps.js';
import { room, boot, run, at, S, TILE } from './support/arena.js';

stubFetch();

const DOOR_AND_GRUNT = [[2, 6, 'P'], [6, 6, 'E'], [20, 9, '1'], [12, 6, 'D']];
const besideDoor = (b) => at(b.p, b.world.doors[0].x - 20 * S, b.world.doors[0].y + TILE / 2);

test('a creature waits for a door to finish its song', () => {
  const b = boot(room(DOOR_AND_GRUNT));
  const [e] = b.game.enemies;
  besideDoor(b);
  b.world.doors[0].heard = true;
  b.world.interact();
  assert.ok(b.game.voice > 0);
  at(e, b.p.x - 40 * S, b.p.y);
  Object.assign(e, { awake: true, state: 'stalk', t: 0 });
  while (b.game.voice > 0.01) {
    run(b.world, 0.005);
    assert.notEqual(e.state, 'sing');
  }
  run(b.world, 0.05);
  assert.equal(e.state, 'sing');
});

test('a door stays silent while a creature sings, even when asked', () => {
  const b = boot(room(DOOR_AND_GRUNT));
  const [e] = b.game.enemies;
  const [door] = b.world.doors;
  door.heard = true;
  besideDoor(b);
  e.state = 'sing';
  b.world.interact();
  assert.equal(b.game.activeDoor, null);
});

test('doors and bells remember how long they have been singing, so the leap can be shown', () => {
  const b = boot(room([[2, 6, 'P'], [5, 9, '1'], [12, 6, 'D']]));
  const [door] = b.world.doors;
  besideDoor(b);
  run(b.world, 0.05);
  run(b.world, 0.5);
  assert.ok(door.sungT > 0.4 && door.sungT < door.song.length);
  const [bell] = b.world.bells;
  at(b.p, bell.x, bell.y + 20 * S);
  b.world.swing();
  assert.equal(bell.sungT, 0);
});

test('a building is solid at its sides and back, and open at its door', async () => {
  const session = createSession({ urlFor: (n) => `/maps/${n}.json`, setHint: () => {}, onEnd: () => {} });
  await session.restart('overworld', undefined, { keepProgress: false });
  const { world } = session.state;
  const { w, h } = world.game.player;
  for (const portal of world.portals) {
    const x = portal.x + TILE / 2;
    const y = portal.y + TILE / 2;
    assert.equal(world.grid.blocked(x, y, w, h), false, `${portal.to}: doorway`);
    assert.equal(world.grid.blocked(x, y + TILE / 2, w, h), false, `${portal.to}: front`);
    assert.equal(world.grid.blocked(x - TILE * 0.7, y, w, h), true, `${portal.to}: left`);
    assert.equal(world.grid.blocked(x + TILE * 0.7, y, w, h), true, `${portal.to}: right`);
    assert.equal(world.grid.blocked(x, y - TILE * 0.6, w, h), true, `${portal.to}: back`);
  }
});

test('walking into a side wall does not enter the building, walking into the door does', async () => {
  const entered = [];
  const session = createSession({ urlFor: (n) => `/maps/${n}.json`, setHint: () => {}, onEnd: () => {}, onPortal: () => entered.push(1) });
  for (const [offset, enters] of [[-48, false], [48, false], [0, true]]) {
    await session.restart('overworld', undefined, { keepProgress: false });
    const { world } = session.state;
    const portal = world.portals.find((o) => o.to === 'house');
    world.game.enemies = [];
    at(world.game.player, portal.x + TILE / 2 + offset, portal.y + 2.5 * TILE);
    world.game.stick.y = -1;
    for (let i = 0; i < 200 && world.game.running; i++) world.update(1 / 60);
    assert.equal(!world.game.running, enters, `offset ${offset}`);
  }
});

test('listening again cancels the replay a wrong bell left behind', () => {
  const b = boot(room([[2, 6, 'P'], [5, 9, '2'], [12, 6, 'D']]));
  const [door] = b.world.doors;
  door.heard = true;
  door.again = 0.5;
  besideDoor(b);
  b.world.interact();
  run(b.world, door.song.length + 0.5);
  assert.ok(door.sungT > door.song.length);
});
