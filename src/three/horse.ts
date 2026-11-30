/**
 * A horse and its jockey built from simple shapes (no model files): legs gallop with the distance run, the jockey
 * takes a pose preset. Local axes: +x forward, +y up, origin on the ground under the saddle.
 */
import * as THREE from "three";
import { COATS, type Coat, type Face, type Pose } from "../lib/model";

export interface Look {
  coat: Coat;
  face: Face;
  socks: readonly [boolean, boolean, boolean, boolean];
  number: number;
  /** Saddle cloth trim and (when caps follow the draw) the cap. */
  cap: string;
  /** Jacket: a picture for the body, one for the sleeves (shoulder to cuff), or plain colours. */
  body: THREE.Texture | string;
  sleeve: THREE.Texture | string;
}

const WHITE = "#F4F1EA", SKIN = "#E0B08C", BOOT = "#1A1A1E", BREECHES = "#F1EFE8", LEATHER = "#3A2618";
/** Metres run per gallop stride. */
const STRIDE = 6.8;

// shared shapes (never disposed: they live as long as the page)
const cyl = (r0: number, r1: number, len: number) => new THREE.CylinderGeometry(r0, r1, len, 8).translate(0, -len / 2, 0);
const G = {
  barrel: new THREE.CapsuleGeometry(0.3, 0.95, 4, 10).rotateZ(Math.PI / 2),
  chest: new THREE.SphereGeometry(0.34, 10, 8),
  rump: new THREE.SphereGeometry(0.36, 10, 8),
  neck: new THREE.CylinderGeometry(0.115, 0.2, 0.8, 8).translate(0, 0.4, 0),
  head: new THREE.BoxGeometry(0.5, 0.2, 0.19).translate(0.2, 0, 0),
  muzzle: new THREE.BoxGeometry(0.14, 0.16, 0.15).translate(0.5, -0.01, 0),
  ear: new THREE.ConeGeometry(0.035, 0.11, 5),
  mane: new THREE.BoxGeometry(0.07, 0.68, 0.05).translate(-0.15, 0.42, 0),
  tail: new THREE.CylinderGeometry(0.03, 0.09, 0.75, 6).translate(0, 0.375, 0),
  upper: cyl(0.1, 0.065, 0.5),
  hindUpper: cyl(0.13, 0.07, 0.5),
  lower: cyl(0.05, 0.04, 0.48),
  hoof: new THREE.BoxGeometry(0.13, 0.1, 0.1).translate(0.015, -0.05, 0),
  cloth: new THREE.BoxGeometry(0.56, 0.05, 0.68),
  panel: new THREE.PlaneGeometry(0.36, 0.3),
  saddle: new THREE.BoxGeometry(0.34, 0.06, 0.3),
  star: new THREE.BoxGeometry(0.09, 0.012, 0.09),
  stripe: new THREE.BoxGeometry(0.4, 0.012, 0.045),
  blaze: new THREE.BoxGeometry(0.5, 0.012, 0.12),
  torso: new THREE.BoxGeometry(0.2, 0.5, 0.34).translate(0, 0.25, 0),
  skull: new THREE.SphereGeometry(0.105, 10, 8),
  helmet: new THREE.SphereGeometry(0.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
  peak: new THREE.BoxGeometry(0.12, 0.015, 0.16).translate(0.14, 0, 0),
  goggles: new THREE.BoxGeometry(0.03, 0.045, 0.17).translate(0.1, -0.01, 0),
  arm: cyl(0.055, 0.045, 0.3),
  fore: cyl(0.045, 0.04, 0.28),
  hand: new THREE.SphereGeometry(0.05, 6, 5),
  thigh: cyl(0.085, 0.065, 0.4),
  shin: cyl(0.06, 0.05, 0.4),
  boot: new THREE.BoxGeometry(0.2, 0.08, 0.09).translate(0.05, -0.04, 0),
  whip: new THREE.CylinderGeometry(0.008, 0.012, 0.62, 5).translate(0, -0.31, 0),
  shadow: new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2),
};

/** A jockey pose: lean of the body (0 upright, more = lower over the neck), lift off the saddle, and the arms. */
interface Joints {
  lean: number; lift: number; turn: number;
  /** arm angle from hanging straight down, swinging forward (π = straight up); out = away from the body; elbow bend */
  l: [swing: number, out: number, elbow: number];
  r: [swing: number, out: number, elbow: number];
  whip: number;
}

/** The joints of a pose at time `t` (s) and stride phase `ph` (0..1); `g` 0..1 = how hard the horse is going. */
function joints(pose: Pose, t: number, ph: number, g: number): Joints {
  const s = Math.sin(ph * Math.PI * 2);
  switch (pose) {
    case "hold": return { lean: 0.7, lift: 0.02, turn: 0, l: [0.45, 0.1, 1.5], r: [0.45, 0.1, 1.5], whip: 0.4 };
    case "push": { const a = 0.95 + 0.28 * s * g; return { lean: 1.22 + 0.05 * s * g, lift: 0.05, turn: 0, l: [a, 0.05, 0.25 - 0.2 * s], r: [a, 0.05, 0.25 - 0.2 * s], whip: 0.5 }; }
    case "whip": {
      // the stick comes back onto the quarters about twice a second
      const w = Math.max(0, Math.sin(t * Math.PI * 3.4)), a = 0.95 + 0.2 * s * g;
      return { lean: 1.18, lift: 0.05, turn: 0.15 * w, l: [a, 0.05, 0.3], r: [0.9 - 1.9 * w, 0.35 * w, 0.4 + 0.5 * w], whip: 0.3 + 1.5 * w };
    }
    case "look": return { lean: 0.95, lift: 0.04, turn: 1.25, l: [0.8, 0.05, 0.5], r: [0.6, 0.3, 0.7], whip: 0.4 };
    case "fist": return { lean: 0.45, lift: 0.14, turn: 0, l: [0.75, 0.05, 0.6], r: [2.9 + 0.12 * Math.sin(t * 9), 0.25, 0.5], whip: -0.2 };
    case "whipUp": return { lean: 0.45, lift: 0.14, turn: 0, l: [0.75, 0.05, 0.6], r: [3.0, 0.2, 0.15], whip: -3.0 };
    case "wave": return { lean: 0.4, lift: 0.12, turn: 0.5, l: [0.75, 0.05, 0.6], r: [2.5, 0.7 + 0.45 * Math.sin(t * 7), 0.5], whip: -0.2 };
    case "stand": return { lean: 0.3, lift: 0.2, turn: 0, l: [0.6, 0.05, 0.8], r: [0.6, 0.05, 0.8], whip: 0.3 };
    case "pat": return { lean: 1.0, lift: 0.06, turn: 0, l: [0.75, 0.05, 0.6], r: [1.25 + 0.12 * Math.sin(t * 8), -0.25, 0.2], whip: 0.3 };
    default: return { lean: 1.05, lift: 0.04 + 0.015 * s * g, turn: 0, l: [0.85, 0.05, 0.55], r: [0.85, 0.05, 0.55], whip: 0.5 };
  }
}
const mixN = (a: number, b: number, u: number) => a + (b - a) * u;
const mix3 = (a: [number, number, number], b: [number, number, number], u: number): [number, number, number] => [mixN(a[0], b[0], u), mixN(a[1], b[1], u), mixN(a[2], b[2], u)];

function numberTexture(n: number, trim: string) {
  const c = document.createElement("canvas");
  c.width = 144; c.height = 120;
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff"; x.fillRect(0, 0, 144, 120);
  x.fillStyle = trim; x.fillRect(0, 104, 144, 16);
  x.fillStyle = "#0A056B";
  x.font = '700 92px "IBM Plex Mono", ui-monospace, monospace';
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(String(n), 72, 54);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Leg { hip: THREE.Group; knee: THREE.Group; lower: THREE.Mesh; off: number; front: boolean }
interface Arm { shoulder: THREE.Group; elbow: THREE.Group }

export class HorseRig {
  readonly group = new THREE.Group();
  private body = new THREE.Group();
  private neck = new THREE.Group();
  private headG = new THREE.Group();
  private tail = new THREE.Group();
  private legs: Leg[] = [];
  private rider = new THREE.Group();
  private torso = new THREE.Group();
  private jHead = new THREE.Group();
  private armL!: Arm;
  private armR!: Arm;
  private whip = new THREE.Group();
  private mats: THREE.Material[] = [];
  private textures: THREE.Texture[] = [];
  private phase0: number;

  constructor(look: Look) {
    this.phase0 = (look.number * 0.37) % 1;
    const mat = (color: string, map?: THREE.Texture) => {
      const m = new THREE.MeshLambertMaterial(map ? { map } : { color });
      this.mats.push(m);
      return m;
    };
    const coat = mat(COATS[look.coat].body), points = mat(COATS[look.coat].points), white = mat(WHITE);
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const mesh = new THREE.Mesh(geo, m);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const g = new THREE.Group();
      g.position.set(x, y, z);
      parent.add(g);
      return g;
    };

    // ---- horse
    this.body.position.y = 1.3;
    this.group.add(this.body);
    add(this.body, G.barrel, coat).scale.set(1, 1.08, 0.86);
    add(this.body, G.chest, coat, 0.5, -0.02, 0).scale.set(1, 1.1, 0.86);
    add(this.body, G.rump, coat, -0.5, 0.02, 0).scale.set(1.05, 1.02, 0.9);
    this.neck.position.set(0.62, 0.16, 0);
    this.body.add(this.neck);
    add(this.neck, G.neck, coat);
    add(this.neck, G.mane, points);
    this.headG.position.set(0, 0.78, 0);
    this.headG.rotation.z = 0.5;
    this.neck.add(this.headG);
    add(this.headG, G.head, coat);
    add(this.headG, G.muzzle, look.coat === "Grey" || look.coat === "White" ? mat("#6B6460") : points);
    for (const z of [-0.07, 0.07]) add(this.headG, G.ear, coat, -0.02, 0.14, z);
    if (look.face !== "none") add(this.headG, G[look.face], white, look.face === "star" ? 0.1 : look.face === "stripe" ? 0.27 : 0.3, 0.1, 0);
    this.tail.position.set(-0.84, 0.16, 0);
    this.body.add(this.tail);
    add(this.tail, G.tail, points);
    // fore left, fore right, hind left, hind right (z: left is -z when +x is forward and +y up... the look only needs both sides)
    const spots: [number, number, number, number, boolean][] = [[0.5, -0.2, -0.17, 0.5, true], [0.5, -0.2, 0.17, 0.6, true], [-0.55, -0.12, -0.19, 0, false], [-0.55, -0.12, 0.19, 0.1, false]];
    spots.forEach(([x, y, z, off, front], i) => {
      const hip = group(this.body, x, y, z);
      add(hip, front ? G.upper : G.hindUpper, coat);
      const knee = group(hip, 0, -0.5, 0);
      const lower = add(knee, G.lower, look.socks[i] ? white : points);
      add(knee, G.hoof, mat("#15120F"), 0, -0.48, 0);
      this.legs.push({ hip, knee, lower, off, front });
    });
    // saddle cloth with the number on both sides
    const tex = numberTexture(look.number, look.cap);
    this.textures.push(tex);
    const cloth = mat("#fff"), num = mat("#fff", tex);
    add(this.body, G.cloth, cloth, -0.02, 0.33, 0);
    for (const side of [-1, 1]) {
      const p = add(this.body, G.panel, num, -0.02, 0.19, side * 0.292);
      p.rotation.y = side < 0 ? Math.PI : 0;
      p.rotation.x = side * -0.28;
    }
    add(this.body, G.saddle, mat(LEATHER), -0.02, 0.37, 0);

    // ---- jockey
    this.rider.position.set(-0.04, 0.42, 0);
    this.body.add(this.rider);
    const silk = typeof look.body === "string" ? mat(look.body) : mat("#fff", look.body);
    const sleeveMat = (half: 0 | 1) => {
      if (typeof look.sleeve === "string") return mat(look.sleeve);
      // the sleeve picture runs shoulder to cuff: the upper arm takes the first half, the forearm the second
      const t = look.sleeve.clone();
      t.repeat.set(1, 0.5); t.offset.set(0, half ? 0 : 0.5); t.needsUpdate = true;
      this.textures.push(t);
      return mat("#fff", t);
    };
    this.rider.add(this.torso);
    add(this.torso, G.torso, silk);
    this.jHead.position.set(0.02, 0.6, 0);
    this.torso.add(this.jHead);
    add(this.jHead, G.skull, mat(SKIN));
    add(this.jHead, G.helmet, mat(look.cap), 0, 0.005, 0);
    add(this.jHead, G.peak, mat(look.cap), 0, 0.02, 0);
    add(this.jHead, G.goggles, mat("#20222B"));
    const arm = (z: number): Arm => {
      const shoulder = group(this.torso, 0.02, 0.44, z);
      add(shoulder, G.arm, sleeveMat(0));
      const elbow = group(shoulder, 0, -0.3, 0);
      add(elbow, G.fore, sleeveMat(1));
      add(elbow, G.hand, mat(WHITE), 0, -0.3, 0);
      return { shoulder, elbow };
    };
    this.armL = arm(-0.2);
    this.armR = arm(0.2);
    this.whip.position.set(0, -0.3, 0);
    this.armR.elbow.add(this.whip);
    add(this.whip, G.whip, mat("#111"));
    for (const z of [-0.16, 0.16]) {
      const hip = group(this.rider, 0, 0, z);
      hip.rotation.z = 1.15;
      add(hip, G.thigh, mat(BREECHES));
      const knee = group(hip, 0, -0.4, 0);
      knee.rotation.z = -1.95;
      add(knee, G.shin, mat(BOOT));
      const boot = add(knee, G.boot, mat(BOOT), 0, -0.4, 0);
      boot.rotation.z = 0.8;
    }

    const shadow = add(this.group, G.shadow, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }), 0, 0.03, 0);
    shadow.scale.set(1.45, 1, 0.5);
    this.mats.push(shadow.material as THREE.Material);
    this.update({ d: 0, v: 0, t: 0, pose: "sit", from: "sit", mix: 1 });
  }

  /** Pose the legs for `d` metres run at `v` m/s, and the jockey. */
  update(s: { d: number; v: number; t: number; pose: Pose; from: Pose; mix: number }) {
    const g = Math.min(1, s.v / 13), ph = (s.d / STRIDE + this.phase0) % 1, TAU = Math.PI * 2;
    for (const leg of this.legs) {
      const a = (ph + leg.off) * TAU, sw = Math.sin(a), fwd = Math.max(0, Math.cos(a));
      leg.hip.rotation.z = g * ((leg.front ? 0.78 : 0.72) * sw + (leg.front ? 0.12 : -0.05));
      // the lower leg folds up while the leg comes forward
      leg.knee.rotation.z = -g * (leg.front ? 1.5 : 1.15) * fwd - (leg.front ? 0 : 0.12 * g);
    }
    this.body.position.y = 1.3 + g * 0.07 * Math.sin(ph * TAU * 2 + 0.6);
    this.body.rotation.z = g * 0.045 * Math.sin(ph * TAU + 1.2);
    this.neck.rotation.z = -(0.55 + 0.5 * g) + g * 0.11 * Math.sin(ph * TAU);
    this.tail.rotation.z = 2.6 - 0.75 * g + g * 0.1 * Math.sin(ph * TAU * 2);

    const a = joints(s.from, s.t, ph, g), b = joints(s.pose, s.t, ph, g), u = s.mix * s.mix * (3 - 2 * s.mix);
    const lean = mixN(a.lean, b.lean, u), turn = mixN(a.turn, b.turn, u);
    this.rider.position.y = 0.42 + mixN(a.lift, b.lift, u);
    this.torso.rotation.set(0, -turn * 0.35, -lean);
    this.jHead.rotation.set(0, -turn * 0.65, lean * 0.82);
    const setArm = (arm: Arm, [swing, out, elbow]: [number, number, number], side: number) => {
      // angles are given against the world's vertical, the shoulder hangs off the leaning body
      arm.shoulder.rotation.set(side * out, 0, swing + lean);
      arm.elbow.rotation.z = elbow;
    };
    setArm(this.armL, mix3(a.l, b.l, u), 1);
    setArm(this.armR, mix3(a.r, b.r, u), -1);
    this.whip.rotation.z = mixN(a.whip, b.whip, u);
  }

  dispose() {
    this.mats.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
  }
}
