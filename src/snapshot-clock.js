// How many frames the offset between the two clocks is the median of, and how many it needs before it is trusted.
const WINDOW = 101;
const WARM = 9;
// A snapshot cannot be later than the frame that brought it: one that is, by more than this, is a glitch.
const AHEAD = 0.1;

/**
 * The time of a frame's snapshot on the frame clock. A demo stamps a frame when the proxy wrote it, but the
 * proxy writes in bunches: two frames 0.01 s apart can carry snapshots 0.055 s apart, and positions on the frame
 * clock jump, then wait. The server time of the snapshot (svc_time) spaces them right; the median of
 * (frame time - server time) moves it onto the frame clock, which the messages of the demo keep.
 *
 * The proxy shows a headshot in slow motion (svc_timescale 0.5 for some seconds). In a demo that the proxy wrote, the
 * frame clock then runs at the server's speed divided by that scale; in one of a viewer it runs on. The server time is
 * stretched by the scale where that keeps it nearer to the median.
 */
export class SnapshotClock {
  constructor() {
    // The window in arrival order, and the same values sorted.
    this.offsets = [];
    this.sorted = [];
    this.last = null;
    // What the slow motions before this one stretched, what this one would add, and what it adds.
    this.stretched = 0;
    this.slow = 0;
    this.added = 0;
    // The median before the window started again: it places the frames until the new window is warm.
    this.kept = null;
  }

  /**
   * The snapshot's time, or null for a snapshot that cannot be placed (a server time ahead of its frame). `scale` is the
   * speed of the demo since the snapshot before.
   */
  at(frameTime, server, scale = 1) {
    if (scale === 1) {
      // The proxy starts and ends the slow motion a frame off its message: the median starts again after it.
      if (this.added) {
        this.kept = this.sorted[this.sorted.length >> 1] ?? this.kept;
        [this.offsets, this.sorted] = [[], []];
      }
      this.stretched += this.added;
      this.slow = this.added = 0;
    } else if (this.last !== null && server > this.last) {
      this.slow += (server - this.last) * (1 / scale - 1);
      const middle = this.sorted[this.sorted.length >> 1] ?? 0;
      const late = frameTime - server - this.stretched - middle;
      this.added = late > this.slow / 2 ? Math.min(late, this.slow) : 0;
    }
    this.last = server;
    const serverTime = server + this.stretched + this.added;
    const offset = frameTime - serverTime;
    this.offsets.push(offset);
    this.sorted.splice(lowerBound(this.sorted, offset), 0, offset);
    if (this.offsets.length > WINDOW) this.sorted.splice(lowerBound(this.sorted, this.offsets.shift()), 1);
    const warm = this.offsets.length >= WARM;
    if (!warm && this.kept === null) return frameTime;
    const at = serverTime + (warm ? this.sorted[this.sorted.length >> 1] : this.kept);
    return at > frameTime + AHEAD ? null : at;
  }
}

/** The first index of a sorted list whose value is not below `value`. */
function lowerBound(sorted, value) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
