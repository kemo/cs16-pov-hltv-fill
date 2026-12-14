// The deaths of the bomb's explosion. The game sends no death notice for them: the victims only turn dead on the
// scoreboard (ScoreAttrib) at the second of #Target_Bombed. Pure module.

import { roundStarts } from './round-starts.js';

// How long after the explosion a player who turns dead died of it.
const AFTER = 1.5;
const BEFORE = 0.2;
const ARM_SECONDS = 3;

/**
 * The kills of a timeline with the deaths of each explosion added as {t, killer: null, victim, weapon: 'c4',
 * bomb: true, ...}, where no death notice names that victim. Returns a new array sorted by time.
 */
export function withBombDeaths(timeline) {
  const kills = timeline.kills ?? [];
  const explosions = (timeline.bombs ?? []).filter((b) => b.kind === 'exploded').map((b) => b.t);
  if (!explosions.length || !timeline.attribs?.length) return kills;
  const names = new Map((timeline.players ?? []).map((p) => [p.entity, p.name]));
  const sideAt = (entity, t) => {
    let side = null;
    for (const [at, e, s] of timeline.sides ?? []) {
      if (at > t) break;
      if (e === entity) side = s;
    }
    return side;
  };
  const added = [];
  const dead = new Map();
  for (const [t, entity, flags] of timeline.attribs) {
    const now = (flags & 1) !== 0;
    const was = dead.get(entity) ?? false;
    dead.set(entity, now);
    if (!now || was) continue;
    if (!explosions.some((b) => t >= b - BEFORE && t <= b + AFTER)) continue;
    if (kills.some((k) => k.victim === entity && Math.abs(k.t - t) <= AFTER)) continue;
    added.push({
      t, killer: null, victim: entity, headshot: false, weapon: 'c4', bomb: true,
      killerTeam: null, victimTeam: sideAt(entity, t), killerName: null, victimName: names.get(entity) ?? null,
    });
  }
  return added.length ? [...kills, ...added].sort((a, b) => a.t - b.t) : kills;
}

// A defuse takes 10 seconds, 5 with the kit; one that ends in no "defused" stopped somewhere in between.
const DEFUSE_LONGEST = 10.5;
// A defuser cannot move (the game holds them still): one who moved this far from where they began has let go,
// or rose this far (a jump; ducking at the bomb lowers the origin and is no letting go).
const DEFUSE_MOVED = 24;
const DEFUSE_ROSE = 24;
// A player who runs up and presses use still slides a few dozen units while the game brings them to a stop: where
// they stand this long after the start is where they defuse.
const DEFUSE_SETTLE = 0.5;
// How long the director stays on an exploding bomb.
export const BLAST_SECONDS = 3.5;

/**
 * The defuses of a timeline: [{t0, t1, entity, done}]. The defuser's own sound (weapons/c4_disarm.wav, the
 * moment they start) gives who and when; the bomb's "defused", its explosion, the round's end, the defuser's
 * death or their first step away end it (the demo says nothing when a defuse is let go).
 */
export function defusesOf(timeline) {
  const names = timeline.soundNames ?? [];
  const id = names.indexOf('weapons/c4_disarm.wav');
  if (id < 0) return [];
  const ends = [
    ...(timeline.bombs ?? []).filter((b) => b.kind === 'defused' || b.kind === 'exploded').map((b) => ({ t: b.t, done: b.kind === 'defused' })),
    ...(timeline.rounds ?? []).filter((r) => r.kind === 'end').map((r) => ({ t: r.t, done: false })),
  ].sort((a, b) => a.t - b.t);
  const out = [];
  for (const row of timeline.sounds ?? []) {
    if (row[1] !== id) continue;
    const [t0, , entity] = row;
    const end = ends.find((e) => e.t >= t0 && e.t <= t0 + DEFUSE_LONGEST);
    const death = (timeline.kills ?? []).find((k) => k.victim === entity && k.t >= t0 && k.t <= (end?.t ?? t0 + DEFUSE_LONGEST));
    let t1 = death ? death.t : end ? end.t : t0 + DEFUSE_LONGEST;
    const away = movedAway(timeline.samples ?? [], entity, t0, t1);
    const letGo = away !== null;
    if (letGo) t1 = away;
    // A new start by the same player replaces the one before.
    const before = out.at(-1);
    if (before?.entity === entity && before.t1 > t0) before.t1 = t0;
    out.push({ t0, t1, entity, done: !death && !letGo && Boolean(end?.done) });
  }
  return out;
}

/**
 * The first second in (t0, t1) when a player stepped or jumped away from where they settled at the bomb
 * (DEFUSE_SETTLE after t0), or null.
 */
function movedAway(samples, entity, t0, t1) {
  let lo = 0;
  let hi = samples.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid][0] < t0 + DEFUSE_SETTLE) lo = mid + 1; else hi = mid;
  }
  let start = null;
  for (let i = lo; i < samples.length && samples[i][0] < t1; i++) {
    const row = samples[i];
    for (let k = 1; k < row.length; k += 6) {
      if (row[k] !== entity) continue;
      if (!start) start = [row[k + 1], row[k + 2], row[k + 3]];
      else if (Math.hypot(row[k + 1] - start[0], row[k + 2] - start[1]) > DEFUSE_MOVED || row[k + 3] - start[2] > DEFUSE_ROSE) return row[0];
      break;
    }
  }
  return null;
}

/** The explosions with the bomb's place: [{t, x, y, z}], from the planted bomb that lay until then. */
export function blastsOf(timeline) {
  const out = [];
  for (const b of timeline.bombs ?? []) {
    if (b.kind !== 'exploded') continue;
    const spot = (timeline.bombSpots ?? []).filter((s) => s.kind === 'planted' && s.t0 <= b.t && (s.t1 ?? Infinity) >= b.t - 1)
      .sort((p, q) => q.t0 - p.t0)[0];
    if (spot) out.push({ t: b.t, x: spot.x, y: spot.y, z: spot.z });
  }
  return out;
}

/**
 * The bomb rows of a timeline with one plant a round: a demo can hold the text of a plant more than once, seconds apart.
 * A second one counts only after the bomb went off or was defused, or when a round began since: its freeze time (a start
 * of 30 s or less) is over and there was time to arm.
 */
export function plantsOnce(bombs, rounds) {
  let planted = null;
  const starts = roundStarts(rounds);
  const open = (r, b) => r.t > planted && r.t + (r.seconds <= 30 ? r.seconds : 0) + ARM_SECONDS <= b.t;
  return bombs.filter((b) => {
    const again = b.kind === 'planted' && planted !== null && !starts.some((r) => open(r, b));
    if (!again) planted = b.kind === 'planted' ? b.t : null;
    return !again;
  });
}

// A bomb beeps first this long after the plant, at most.
const FIRST_BEEP = 3;

/**
 * The places of the bomb with each plant that has none: a proxy gets at most 256 entities, so an HLTV demo of a level with
 * many (de_tuscan) holds no bomb. Its first beep has its place. Returns the list of the timeline where nothing is missing.
 */
export function withPlantedSpots({ bombSpots = [], bombs = [], rounds = [], sounds = [], soundNames = [], duration = Infinity }) {
  const beeps = new Set(soundNames.flatMap((n, i) => (/^weapons\/c4_beep\d/.test(n) ? [i] : [])));
  const added = [];
  const starts = roundStarts(rounds);
  for (const b of bombs) {
    if (b.kind !== 'planted') continue;
    const end = Math.min(duration, ...bombs.filter((x) => x.t > b.t).map((x) => x.t), ...starts.filter((r) => r.t > b.t).map((r) => r.t));
    if (bombSpots.some((s) => s.kind === 'planted' && s.t0 <= end && s.t1 >= b.t - 1)) continue;
    const beep = sounds.find((s) => beeps.has(s[1]) && s[0] >= b.t - 0.1 && s[0] <= Math.min(end, b.t + FIRST_BEEP) && (s[3] || s[4] || s[5]));
    if (beep) added.push({ kind: 'planted', t0: b.t, t1: end, x: beep[3], y: beep[4], z: beep[5] });
  }
  return added.length ? [...bombSpots, ...added].sort((a, b) => a.t0 - b.t0) : bombSpots;
}
