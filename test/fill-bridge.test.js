// The way over a gap of the walk graph (src/fill/bridge.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bridgeOf, lengthsOf } from '../src/fill/bridge.js';
import { gridNav } from './fill-world.js';

const at = (c, r, t) => ({ t, x: c * 32, y: r * 32, z: 0 });

test('two rooms with no way between them: the way goes over the thinnest wall', () => {
  // The wall is three cells thick, and one cell in the third row.
  const { nav } = gridNav(['....###....', '....###....', '......#....', '....###....']);
  const points = bridgeOf(nav, at(0, 0, 0), at(10, 0, 5));
  assert.deepEqual([points[0], points.at(-1)], [[0, 0, 0], [320, 0, 0]]);
  const steps = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  assert.equal(Math.max(...steps), 64, 'one step over the wall, the others from floor to floor');
  assert.ok(points.some((p) => p[0] === 160 && p[1] === 64) && points.some((p) => p[0] === 224 && p[1] === 64));
  assert.equal(lengthsOf(points).at(-1), steps.reduce((sum, d) => sum + d, 0));
});

test('no way where the wall is too thick, and none where the time is too short', () => {
  const thick = gridNav([`..${'#'.repeat(12)}..`]).nav;
  assert.equal(bridgeOf(thick, at(0, 0, 0), at(15, 0, 9)), null);
  const thin = gridNav(['....#....']).nav;
  assert.equal(bridgeOf(thin, at(0, 0, 0), at(8, 0, 0.5)), null, '256 units in half a second');
  assert.ok(bridgeOf(thin, at(0, 0, 0), at(8, 0, 1.2)));
});

test('a long way round is no way: the player did not go there', () => {
  const wall = '.'.repeat(4) + '#'.repeat(10) + '.'.repeat(4);
  const { nav } = gridNav([wall, ...Array.from({ length: 24 }, () => wall), '.'.repeat(18)]);
  assert.equal(bridgeOf(nav, at(3, 0, 0), at(14, 0, 20)), null);
  assert.ok(bridgeOf(nav, at(3, 22, 0), at(14, 22, 20)), 'near the opening it is short');
});
