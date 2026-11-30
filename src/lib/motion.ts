/** Where a runner is at a time, from its keyframes. */
import type { LaneKey, Pose, PosKey, PoseKey, Runner } from "./model";

/**
 * Monotone cubic through the position keys (Fritsch–Carlson): distance never goes back between two keys that go
 * forward. Returns the distance and the speed (m/s). Before the first key and after the last the runner stands.
 */
export function posAt(keys: PosKey[], t: number): { d: number; v: number } {
  const n = keys.length;
  if (!n) return { d: 0, v: 0 };
  if (t <= keys[0].t) return { d: keys[0].d, v: 0 };
  if (t >= keys[n - 1].t) return { d: keys[n - 1].d, v: 0 };
  let i = 0;
  while (keys[i + 1].t <= t) i++;
  const slope = (k: number) => (keys[k + 1].d - keys[k].d) / Math.max(1e-6, keys[k + 1].t - keys[k].t);
  // tangent at key k: harmonic mean of the slopes either side (0 at a turning point); one-sided at the ends
  const tan = (k: number) => {
    if (k === 0) return n > 2 ? Math.max(0, Math.min(slope(0) * 0.25, 3 * slope(0))) : slope(0);
    if (k === n - 1) return slope(n - 2);
    const a = slope(k - 1), b = slope(k);
    if (a * b <= 0) return 0;
    const h0 = keys[k].t - keys[k - 1].t, h1 = keys[k + 1].t - keys[k].t;
    const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
    return (w1 + w2) / (w1 / a + w2 / b);
  };
  const h = keys[i + 1].t - keys[i].t, u = (t - keys[i].t) / h;
  const m0 = tan(i) * h, m1 = tan(i + 1) * h, p0 = keys[i].d, p1 = keys[i + 1].d;
  const u2 = u * u, u3 = u2 * u;
  const d = (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * m1;
  const v = ((6 * u2 - 6 * u) * p0 + (3 * u2 - 4 * u + 1) * m0 + (-6 * u2 + 6 * u) * p1 + (3 * u2 - 2 * u) * m1) / h;
  return { d, v };
}

/** Metres from the rail: eased between the lane keys. */
export function laneAt(keys: LaneKey[], t: number): number {
  const n = keys.length;
  if (!n) return 2;
  if (t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  let i = 0;
  while (keys[i + 1].t <= t) i++;
  const u = (t - keys[i].t) / Math.max(1e-6, keys[i + 1].t - keys[i].t), e = u * u * (3 - 2 * u);
  return keys[i].v + (keys[i + 1].v - keys[i].v) * e;
}

/** Seconds a pose takes to blend in. */
export const POSE_BLEND = 0.35;
/** The pose at `t`, the one before it and how far the blend is (0..1). */
export function poseAt(keys: PoseKey[], t: number): { pose: Pose; from: Pose; mix: number } {
  let i = -1;
  for (let k = 0; k < keys.length && keys[k].t <= t; k++) i = k;
  if (i < 0) return { pose: "sit", from: "sit", mix: 1 };
  return { pose: keys[i].p, from: i > 0 ? keys[i - 1].p : "sit", mix: Math.min(1, (t - keys[i].t) / POSE_BLEND) };
}

/** The time a runner reaches `d` metres (bisection on the position keys); null when it never does. */
export function timeAt(keys: PosKey[], d: number): number | null {
  if (!keys.length || keys.at(-1)!.d < d) return null;
  let lo = keys[0].t, hi = keys.at(-1)!.t;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (posAt(keys, mid).d < d) lo = mid; else hi = mid;
  }
  return hi;
}

/** Runners in running order at `t`: by distance run, then (past the post) by who got there first. */
export function orderAt(runners: Runner[], t: number, distance: number): Runner[] {
  return runners
    .map((r) => {
      const d = posAt(r.pos, t).d;
      return { r, d: Math.min(d, distance), fin: d >= distance ? timeAt(r.pos, distance) ?? Infinity : Infinity };
    })
    .sort((a, b) => b.d - a.d || a.fin - b.fin)
    .map((x) => x.r);
}

export interface Clash { t: number; a: string; b: string }
/** Moments where two runners overlap (same place on the track within a horse's length and width). */
export function clashes(runners: Runner[], duration: number, step = 0.5): Clash[] {
  const out: Clash[] = [];
  for (let t = 3; t < duration; t += step) {
    const st = runners.map((r) => ({ id: r.id, d: posAt(r.pos, t).d, l: laneAt(r.lane, t) }));
    for (let i = 0; i < st.length; i++) for (let j = i + 1; j < st.length; j++) {
      if (Math.abs(st[i].d - st[j].d) < 2.2 && Math.abs(st[i].l - st[j].l) < 0.8) out.push({ t, a: st[i].id, b: st[j].id });
    }
  }
  return out;
}

const sorted = <T extends { t: number }>(keys: T[]) => [...keys].sort((a, b) => a.t - b.t);
/** Keys in time order after an edit. */
export const sortKeys = sorted;
