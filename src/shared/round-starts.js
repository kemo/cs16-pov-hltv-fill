// The start rows of a timeline that begin a round. A row whose clock only goes on from the row before (a dead POV
// recorder that gets the clock again, a repeat of RoundTime) begins none; fill/rounds.js has the same rule.

/** The most seconds between the clock that goes on and the clock of the row, for the row to go on. */
export const GOES_ON = 2.5;

/** The start rows of `rounds` that begin a round, in order. */
export function roundStarts(rounds) {
  const out = [];
  let clock = null;
  for (const r of rounds ?? []) {
    if (r.kind !== 'start') continue;
    const goesOn = clock !== null && Math.abs(Math.max(0, clock.seconds - (r.t - clock.t)) - r.seconds) <= GOES_ON;
    clock = r;
    if (!goesOn) out.push(r);
  }
  return out;
}
