// A way between two known places that the walk graph does not join in the time there is: a jump over a gap or onto a
// box, a boost, a floor that the graph does not have. The player walks the graph from both ends and crosses where the
// two parts lie nearest to each other.

import { RUN, nodeAt, secondsFrom } from './graph.js';

// Cells of 32 units between the two parts, at most: a wider gap is no jump and no ledge.
const GAP_CELLS = 8;
// What a unit of height costs in a gap: a door of the level is across, and a ceiling is no way.
const UP_COST = 3;
// What a unit of the way costs beside a unit of the gap: a long way round means that the graph misses the short one.
const WAY_COST = 0.1;
// A way longer than this many times the distance and these units is another way round, and the player did not take it.
const ROUND_MOST = 2.5;
const ROUND_FREE = 200;
// How much faster than a run the way may be, tried in this order: the edges of a jump and of a ladder are slow.
const SPEEDS = [1.05, 1.3];
// Cells around a known place in which its floor lies, at most: on a high box the floor beside it counts.
const FLOOR_CELLS = 8;

/**
 * The places from `a` to `b` ({t, x, y, z}), both in: over the gap that costs least, where the way fits the time and is
 * no long way round. Null where no gap joins them.
 */
export function bridgeOf(nav, a, b) {
  for (const speed of SPEEDS) {
    const points = within(nav, a, b, (b.t - a.t) * speed);
    if (points) return points;
  }
  return null;
}

function within(nav, a, b, limit) {
  const from = nodeAt(nav, [a.x, a.y, a.z], FLOOR_CELLS);
  const to = nodeAt(nav, [b.x, b.y, b.z], FLOOR_CELLS);
  if (from < 0 || to < 0) return null;
  const { xyz } = nav;
  const out = secondsFrom(nav, from, { limit });
  const back = secondsFrom(nav, to, { back: true, limit });
  const reached = [];
  for (let i = 0; i < nav.count; i++) if (out[i] < Infinity) reached.push(i);
  let best = null;
  // No gap of a ring costs less than the cells up to it: the search stops where the best one is cheaper.
  const least = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) * WAY_COST;
  for (let ring = 0; ring <= GAP_CELLS && !(best && best.cost <= (ring - 1) * 32 + least); ring++) {
    for (const u of reached) {
      const cx = Math.floor(xyz[u * 3] / 32 + 0.5);
      const cy = Math.floor(xyz[u * 3 + 1] / 32 + 0.5);
      for (let dx = -ring; dx <= ring; dx++) {
        for (let dy = -ring; dy <= ring; dy += Math.abs(dx) === ring ? 1 : Math.max(1, ring * 2)) {
          for (const v of nav.cells.get((cx + dx) * 65536 + cy + dy) ?? []) {
            if (back[v] === Infinity) continue;
            const across = Math.hypot(xyz[u * 3] - xyz[v * 3], xyz[u * 3 + 1] - xyz[v * 3 + 1]);
            const up = Math.abs(xyz[u * 3 + 2] - xyz[v * 3 + 2]);
            const gap = across + up * UP_COST;
            const seconds = out[u] + Math.hypot(across, up) / RUN + back[v];
            const cost = gap + seconds * RUN * WAY_COST;
            if (seconds <= limit && gap <= GAP_CELLS * 32 && (!best || cost < best.cost || (cost === best.cost && seconds < best.seconds))) best = { u, v, cost, gap: Math.hypot(across, up), seconds };
          }
        }
      }
    }
  }
  if (!best) return null;
  const nodes = [...chain(nav, out, best.u, false).reverse(), ...chain(nav, back, best.v, true)];
  const points = [[a.x, a.y, a.z], ...nodes.map((n) => [xyz[n * 3], xyz[n * 3 + 1], xyz[n * 3 + 2]]), [b.x, b.y, b.z]];
  const apart = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  return lengthsOf(points).at(-1) <= apart * ROUND_MOST + ROUND_FREE ? points : null;
}

/** The units from the first of `points` to each of them. */
export function lengthsOf(points) {
  const out = [0];
  for (let i = 1; i < points.length; i++) out.push(out[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1], points[i][2] - points[i - 1][2]));
  return out;
}

/** The nodes from `node` to the source of the seconds `at` (secondsFrom()), `node` first. */
function chain(nav, at, node, back) {
  const t = nav.fillTimes;
  const [offsets, ends, seconds] = back ? [nav.offsets, nav.to, t.seconds] : [t.backOffsets, t.backFrom, t.backSeconds];
  const out = [node];
  while (at[node] > 0) {
    let next = -1;
    let least = Infinity;
    for (let e = offsets[node]; e < offsets[node + 1]; e++) {
      const d = at[ends[e]] + seconds[e];
      if (d < least) [least, next] = [d, ends[e]];
    }
    if (next < 0 || at[next] >= at[node]) break;
    out.push(node = next);
  }
  return out;
}
