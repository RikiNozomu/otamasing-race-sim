/** Camera presets and the free (orbit) camera: where the camera stands and what it looks at, for a moment of the race. */
import * as THREE from "three";
import type { CamKey, CamSpec } from "../lib/model";
import type { CoursePath, Place } from "../lib/path";

export interface Shot { pos: THREE.Vector3; look: THREE.Vector3; up: THREE.Vector3; fov: number }
export interface Field {
  path: CoursePath;
  /** Where each runner is, by id. */
  places: Map<string, Place & { d: number; lane: number }>;
  /** The front of the field: metres run by the leader, and the middle of the first few. */
  leadD: number;
  packD: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);

/** What a camera follows: a runner, or the front of the field. */
export function anchorOf(spec: Pick<CamSpec, "runner">, f: Field): Place {
  return (spec.runner && f.places.get(spec.runner)) || f.path.at(f.packD, 4);
}

export function shotOf(spec: CamSpec, f: Field): Shot {
  const a = anchorOf(spec, f), at = v3(a), head = new THREE.Vector3(a.hx, 0, a.hz), out = new THREE.Vector3(-a.ix, 0, -a.iz);
  switch (spec.kind) {
    case "tv": {
      // from the outside of the track, a little ahead, panning with the field
      const lane = spec.runner ? f.places.get(spec.runner)?.lane ?? 4 : 4;
      const pos = at.clone().addScaledVector(out, f.path.width - lane + 16).addScaledVector(head, 10).setY(a.y + 7.5);
      return { pos, look: at.clone().setY(a.y + 1.3), up: UP, fov: 30 };
    }
    case "front": {
      const d = spec.runner ? f.places.get(spec.runner)!.d : f.leadD;
      const p = f.path.at(d + 30, 7);
      return { pos: v3(p).setY(p.y + 3.4), look: at.clone().addScaledVector(head, -4).setY(a.y + 1.5), up: UP, fov: 26 };
    }
    case "top":
      return { pos: at.clone().addScaledVector(head, -6).setY(a.y + 78), look: at.clone().addScaledVector(head, -6), up: head, fov: 32 };
    case "jockey": {
      const pos = at.clone().addScaledVector(head, 0.1).setY(a.y + 2.62);
      return { pos, look: pos.clone().addScaledVector(head, 20).setY(a.y + 1.2), up: UP, fov: 62 };
    }
    case "chase":
      return { pos: at.clone().addScaledVector(head, -8).addScaledVector(out, 1.6).setY(a.y + 3.4), look: at.clone().addScaledVector(head, 6).setY(a.y + 1.5), up: UP, fov: 46 };
    default: {
      // free: orbiting a point `off` from the anchor (or a fixed point of the course); yaw turns with the anchor's heading
      const base = spec.fixed ? new THREE.Vector3() : at, turn = spec.fixed ? 0 : Math.atan2(a.hz, a.hx);
      const look = base.clone().add(new THREE.Vector3(...spec.off));
      const yaw = spec.yaw + turn, cp = Math.cos(spec.pitch);
      const pos = look.clone().add(new THREE.Vector3(Math.cos(yaw) * cp, Math.sin(spec.pitch), Math.sin(yaw) * cp).multiplyScalar(spec.dist));
      return { pos, look, up: UP, fov: 40 };
    }
  }
}

/** The free camera that shows exactly `shot`, following the same thing as `like`. */
export function freeFrom(shot: Shot, like: Pick<CamSpec, "runner" | "fixed">, f: Field): CamSpec {
  const a = anchorOf(like, f), fixed = like.fixed;
  const base = fixed ? new THREE.Vector3() : v3(a), turn = fixed ? 0 : Math.atan2(a.hz, a.hx);
  const off = shot.look.clone().sub(base), dir = shot.pos.clone().sub(shot.look), dist = Math.max(1, dir.length());
  return {
    kind: "free", runner: like.runner, fixed, dist,
    yaw: Math.atan2(dir.z, dir.x) - turn, pitch: Math.asin(THREE.MathUtils.clamp(dir.y / dist, -1, 1)),
    off: [off.x, off.y, off.z],
  };
}

const mixShot = (a: Shot, b: Shot, u: number): Shot => ({
  pos: a.pos.clone().lerp(b.pos, u), look: a.look.clone().lerp(b.look, u), up: a.up.clone().lerp(b.up, u).normalize(), fov: a.fov + (b.fov - a.fov) * u,
});

/** The camera track at `t`: the last key before it, gliding in from the one before over its `blend` seconds. */
export function trackShot(cams: CamKey[], t: number, f: Field): Shot {
  let i = 0;
  for (let k = 0; k < cams.length && cams[k].t <= t; k++) i = k;
  const cur = cams[i];
  if (!cur) return shotOf({ kind: "tv", runner: null, fixed: false, yaw: 0, pitch: 0.3, dist: 40, off: [0, 0, 0] }, f);
  const shot = shotOf(cur, f);
  if (i === 0 || cur.blend <= 0 || t >= cur.t + cur.blend) return shot;
  const u = (t - cur.t) / cur.blend;
  return mixShot(shotOf(cams[i - 1], f), shot, u * u * (3 - 2 * u));
}
