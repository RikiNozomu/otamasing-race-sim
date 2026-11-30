/** Edits of a project's keyframes, as pure functions (the store keeps the undo history). */
import type { CamKey, CamSpec, LaneKey, Pose, PosKey, PoseKey, Project, Runner } from "./model";
import { laneAt, poseAt, posAt } from "./motion";

export type Sel = { kind: "pos" | "lane" | "pose"; runner: string; i: number } | { kind: "cam"; i: number };
/** Times snap to the frame of a 30 fps video. */
export const snap = (t: number) => Math.round(t * 30) / 30;
/** Keys keep at least this far from their neighbours, so their order never changes under a drag. */
const GAP = 1 / 30;

export const patchRunner = (p: Project, id: string, patch: Partial<Runner>): Project =>
  ({ ...p, runners: p.runners.map((r) => (r.id === id ? { ...r, ...patch } : r)) });

type AnyKey = PosKey | LaneKey | PoseKey | CamKey;
const keysOf = (p: Project, s: Sel): AnyKey[] => (s.kind === "cam" ? p.cams : p.runners.find((r) => r.id === s.runner)?.[s.kind] ?? []);
const withKeys = (p: Project, s: Sel, keys: AnyKey[]): Project =>
  s.kind === "cam" ? { ...p, cams: keys as CamKey[] } : patchRunner(p, s.runner, { [s.kind]: keys });
export const keyAt = (p: Project, s: Sel): AnyKey | undefined => keysOf(p, s)[s.i];

/** The first key of a track is the start of the race: it stays at 0. */
const locked = (s: Sel) => s.i === 0 && (s.kind === "pos" || s.kind === "pose" || s.kind === "cam" || s.kind === "lane");

export function moveKey(p: Project, s: Sel, t: number): Project {
  const keys = keysOf(p, s), k = keys[s.i];
  if (!k || locked(s)) return p;
  const lo = (keys[s.i - 1]?.t ?? -Infinity) + GAP, hi = (keys[s.i + 1]?.t ?? Infinity) - GAP;
  const nt = Math.max(0, Math.min(hi, Math.max(lo, snap(t))));
  return nt === k.t ? p : withKeys(p, s, keys.map((x, i) => (i === s.i ? { ...x, t: nt } : x)));
}

export function patchKey(p: Project, s: Sel, patch: Partial<AnyKey>): Project {
  const keys = keysOf(p, s);
  if (!keys[s.i]) return p;
  let next = { ...keys[s.i], ...patch } as AnyKey;
  if (s.kind === "pos") {
    // a position key stays between the distances of its neighbours: no running backwards
    const lo = (keys[s.i - 1] as PosKey | undefined)?.d ?? 0, hi = (keys[s.i + 1] as PosKey | undefined)?.d ?? Infinity;
    next = { ...next, d: Math.min(hi, Math.max(lo, (next as PosKey).d)) } as PosKey;
  }
  if (s.kind === "lane") next = { ...next, v: Math.max(0.3, Math.min(40, (next as LaneKey).v)) } as LaneKey;
  return withKeys(p, s, keys.map((x, i) => (i === s.i ? next : x)));
}

export function deleteKey(p: Project, s: Sel): Project {
  const keys = keysOf(p, s);
  if (!keys[s.i] || locked(s)) return p;
  return withKeys(p, s, keys.filter((_, i) => i !== s.i));
}

/** Adds a key holding the value the track has at `t` (so nothing moves until it is edited). Returns the new selection. */
export function addKey(p: Project, kind: "pos" | "lane" | "pose", runner: string, time: number, pose?: Pose): { project: Project; sel: Sel } | null {
  const r = p.runners.find((x) => x.id === runner), t = Math.max(GAP, snap(time));
  if (!r) return null;
  const keys = r[kind] as AnyKey[];
  if (keys.some((k) => Math.abs(k.t - t) < GAP)) return null;
  const key: AnyKey = kind === "pos" ? { t, d: posAt(r.pos, t).d } : kind === "lane" ? { t, v: Math.round(laneAt(r.lane, t) * 10) / 10 } : { t, p: pose ?? poseAt(r.pose, t).pose };
  const next = [...keys, key].sort((a, b) => a.t - b.t);
  return { project: patchRunner(p, runner, { [kind]: next }), sel: { kind, runner, i: next.indexOf(key) } };
}

export function addCam(p: Project, time: number, spec: CamSpec, blend = 1.5): { project: Project; sel: Sel } {
  const t = Math.max(0, snap(time)), key: CamKey = { ...spec, t, blend };
  // a key at the same moment is replaced
  const next = [...p.cams.filter((k) => Math.abs(k.t - t) >= GAP), key].sort((a, b) => a.t - b.t);
  return { project: { ...p, cams: next }, sel: { kind: "cam", i: next.indexOf(key) } };
}

/** Average speed (km/h) into position key `i` from the key before it. */
export function speedInto(keys: PosKey[], i: number): number | null {
  const a = keys[i - 1], b = keys[i];
  return a && b && b.t > a.t ? ((b.d - a.d) / (b.t - a.t)) * 3.6 : null;
}

/** Sets that speed by moving key `i` in time; with `shift` every later key of the runner (all tracks) moves with it. */
export function setSpeedInto(p: Project, runner: string, i: number, kmh: number, shift: boolean): Project {
  const r = p.runners.find((x) => x.id === runner), a = r?.pos[i - 1], b = r?.pos[i];
  if (!r || !a || !b || !(kmh > 1)) return p;
  const t = snap(a.t + (b.d - a.d) / (kmh / 3.6)), dt = t - b.t;
  if (!dt) return p;
  if (!shift) return moveKey(p, { kind: "pos", runner, i }, t);
  const move = <T extends { t: number }>(keys: T[]) => keys.map((k) => (k.t >= b.t - 1e-6 ? { ...k, t: Math.max(a.t + GAP, k.t + dt) } : k));
  return patchRunner(p, runner, { pos: move(r.pos), lane: move(r.lane), pose: move(r.pose) });
}
