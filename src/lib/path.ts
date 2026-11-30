/**
 * The race's line through the course: metres run from the start -> a point of the world.
 * World: x east, y up, z south (metres). The venue's running line is the middle of the track; lanes are metres
 * out from the inner rail.
 */
import { chuteRun, heightAt, wrap, type Track, type Venue } from "./venues";

export const trackWidth = (t: Pick<Track, "surface">) => (t.surface === "Turf" ? 26 : 22);
/** Heights are drawn this many times taller, so a hill reads on screen. */
export const HILL = 2;

export interface Place { x: number; y: number; z: number; /** unit heading */ hx: number; hz: number; /** unit vector toward the inner rail */ ix: number; iz: number }

export class CoursePath {
  readonly width: number;
  readonly chute: number;
  /** loop samples every ~2 m: x, y(north), cumulative official metres */
  private xs: number[] = [];
  private ys: number[] = [];
  private step: number;
  private inner: 1 | -1;

  constructor(readonly venue: Venue, readonly track: Track, readonly distance: number) {
    this.width = trackWidth(track);
    this.chute = chuteRun(track, distance);
    this.inner = venue.direction === "left" ? 1 : -1;
    // closed Catmull-Rom through the drawn line, then resampled evenly by length
    // (points added along the long straights first: a spline through uneven points overshoots)
    const p: [number, number][] = [];
    track.line.forEach((a, i) => {
      const b = track.line[(i + 1) % track.line.length], parts = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 12));
      for (let k = 0; k < parts; k++) p.push([a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts]);
    });
    const n = p.length, fine: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
      for (let k = 0; k < 4; k++) {
        const u = k / 4, u2 = u * u, u3 = u2 * u;
        fine.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u3)) as [number, number]);
      }
    }
    const cum = [0];
    for (let i = 0; i < fine.length; i++) {
      const a = fine[i], b = fine[(i + 1) % fine.length];
      cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = cum[fine.length], count = Math.round(track.length / 2);
    this.step = track.length / count;
    let j = 0;
    for (let i = 0; i < count; i++) {
      const at = (i / count) * total;
      while (cum[j + 1] < at) j++;
      const a = fine[j], b = fine[(j + 1) % fine.length], u = (at - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
      this.xs.push(a[0] + (b[0] - a[0]) * u);
      this.ys.push(a[1] + (b[1] - a[1]) * u);
    }
  }

  /** The middle of the track at `s` metres round the loop from the post, with the heading. */
  private loop(s: number) {
    const n = this.xs.length, f = wrap(s, this.track.length) / this.step, i = Math.floor(f) % n, u = f - Math.floor(f);
    const i0 = (i + n - 1) % n, i1 = (i + 1) % n, i2 = (i + 2) % n;
    const x = this.xs[i] + (this.xs[i1] - this.xs[i]) * u, y = this.ys[i] + (this.ys[i1] - this.ys[i]) * u;
    // heading eased between the two segment directions, so a runner turns smoothly
    const ax = this.xs[i1] - this.xs[i0], ay = this.ys[i1] - this.ys[i0], bx = this.xs[i2] - this.xs[i], by = this.ys[i2] - this.ys[i];
    const tx = ax + (bx - ax) * u, ty = ay + (by - ay) * u, l = Math.hypot(tx, ty) || 1;
    return { x, y, tx: tx / l, ty: ty / l };
  }

  /** Metres round the loop from the post for `d` metres run (negative before the post, more than 0 past it). */
  sOf(d: number) { return d - this.distance; }

  /** The point `d` metres from the start, `lane` metres out from the inner rail. */
  at(d: number, lane: number): Place {
    let x: number, y: number, tx: number, ty: number, s: number;
    const c = this.track.chute;
    if (c && d < this.chute) {
      // up the chute: a straight line into the loop at `join`
      const [far, near] = c.line, l = Math.hypot(near[0] - far[0], near[1] - far[1]) || 1;
      tx = (near[0] - far[0]) / l; ty = (near[1] - far[1]) / l;
      const j = this.loop(c.join), back = this.chute - d;
      x = j.x - tx * back; y = j.y - ty * back; s = c.join;
    } else {
      s = this.sOf(d);
      ({ x, y, tx, ty } = this.loop(s));
    }
    // left of the heading (north-up) is (-ty, tx): the inside of a left-handed course
    const nx = -ty * this.inner, ny = tx * this.inner, off = this.width / 2 - lane;
    return { x: x + nx * off, y: heightAt(this.track, s) * HILL, z: -(y + ny * off), hx: tx, hz: -ty, ix: nx, iz: -ny };
  }
}
