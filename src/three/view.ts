/** The 3D scene of a project: course, runners and one camera, drawn into a canvas. */
import * as THREE from "three";
import { bracket, JRA } from "@talkmazing/broadcast-shared/lib/colors";
import type { Project, Runner } from "../lib/model";
import { laneAt, poseAt, posAt } from "../lib/motion";
import { VENUES } from "../lib/venues";
import type { Field, Shot } from "./camera";
import { Course } from "./course";
import { HorseRig, type Look } from "./horse";
import { silksLook } from "./silksTex";

/** The colour pair of a runner's number box: the JRA bracket of its draw (1–8), or of its number in the field. */
export const boxColors = (r: Pick<Runner, "draw" | "number">, n: number) => JRA[r.draw <= 8 ? r.draw : bracket(r.number, n)] ?? JRA[1];

const lookKey = (p: Project) => JSON.stringify([p.capMode, p.runners.map((r) => [r.id, r.number, r.draw, r.coat, r.face, r.socks, r.silks])]);

const SKY = "#9CCBF2", FOG = "#B9DAF5", HEMI = 1.9, SUN = 1.6;
/** The highlight beam: a slightly flared cylinder of faint light, this tall, drawn 1 m in radius and scaled to the radius asked for. */
const BEAM_H = 34, BEAM_R = 1;
const BEAM_GEO = new THREE.CylinderGeometry(BEAM_R * 0.8, BEAM_R, BEAM_H, 40, 1, true).translate(0, BEAM_H / 2, 0);
// the light fades out toward the top (added light: black adds nothing)
BEAM_GEO.setAttribute("color", new THREE.Float32BufferAttribute(Array.from(BEAM_GEO.attributes.position.array as Float32Array).flatMap((v, i) => (i % 3 === 1 ? (v > 1 ? [0, 0, 0] : [1, 1, 1]) : [])), 3));
const BEAM_MAT = new THREE.MeshBasicMaterial({ color: "#FFF3C4", vertexColors: true, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });

export class RaceView {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 16 / 9, 0.3, 4000);
  course: Course | null = null;
  private rigs = new Map<string, HorseRig>();
  private courseKey = "";
  private looks = "";
  private token = 0;
  private ray = new THREE.Raycaster();
  private hemi = new THREE.HemisphereLight("#FFFFFF", "#5E7A55", HEMI);
  private sun = new THREE.DirectionalLight("#FFF4DC", SUN);
  /** Highlighted runners: a light from above with a faint beam showing it. */
  private spots = new Map<string, { light: THREE.SpotLight; beam: THREE.Mesh }>();
  private dim = 0;
  /** Colours of the unlit materials (rails, signs) before dimming. */
  private unlit = new WeakMap<THREE.Material, THREE.Color>();

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(FOG, 500, 2600);
    this.sun.position.set(-300, 500, 200);
    this.scene.add(this.hemi, this.sun);
  }

  /**
   * Runners to pick out with a beam of light from above, and how much darker (0 to 1) everything else gets while
   * there are any. `radius`: metres of the pool of light on the ground.
   */
  setHighlight(ids: string[], dim: number, radius = 2) {
    for (const [id, s] of this.spots) if (!ids.includes(id)) { this.scene.remove(s.light, s.light.target, s.beam); s.light.dispose(); this.spots.delete(id); }
    for (const id of ids) {
      if (this.spots.has(id)) continue;
      // decay 0: the same light at the ground whatever the height of the lamp
      const light = new THREE.SpotLight("#FFF6DD", 1.7, 0, Math.atan2(BEAM_R * 1.25, BEAM_H), 0.55, 0);
      const beam = new THREE.Mesh(BEAM_GEO, BEAM_MAT);
      beam.renderOrder = 5;
      this.scene.add(light, light.target, beam);
      this.spots.set(id, { light, beam });
    }
    for (const s of this.spots.values()) {
      s.beam.scale.set(radius, 1, radius);
      s.light.angle = Math.atan2(radius * 1.25, BEAM_H);
    }
    this.dim = ids.length ? dim : 0;
    this.applyDim();
  }
  private applyDim() {
    const k = 1 - this.dim * 0.8;
    this.hemi.intensity = HEMI * k;
    this.sun.intensity = SUN * k;
    (this.scene.background as THREE.Color).set(SKY).multiplyScalar(k);
    this.scene.fog!.color.set(FOG).multiplyScalar(k);
    // rails, posts and signs take no light: their colours are turned down with it
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (!m || m === BEAM_MAT || !(m instanceof THREE.MeshBasicMaterial || m instanceof THREE.SpriteMaterial)) return;
      if (!this.unlit.has(m)) this.unlit.set(m, m.color.clone());
      m.color.copy(this.unlit.get(m)!).multiplyScalar(k);
    });
  }

  /** Rebuilds what changed: the course (venue, track, distance, field size) and the runners' looks. */
  setProject(p: Project) {
    const venue = VENUES.find((v) => v.id === p.race.venue), track = venue?.tracks.find((t) => t.id === p.race.track);
    if (!venue || !track) return;
    const key = [venue.id, track.id, p.race.distanceM, p.runners.length].join("|");
    if (key !== this.courseKey) {
      this.courseKey = key;
      if (this.course) { this.scene.remove(this.course.group); this.course.dispose(); }
      this.course = new Course(venue, track, p.race.distanceM, Math.max(1, p.runners.length));
      this.scene.add(this.course.group);
      if (this.dim) this.applyDim();
    }
    const looks = lookKey(p);
    if (looks !== this.looks) {
      this.looks = looks;
      void this.buildRigs(p, ++this.token);
    }
  }

  private async buildRigs(p: Project, token: number) {
    const n = p.runners.length;
    const made = await Promise.all(p.runners.map(async (r) => {
      const silks = await silksLook(r.silks), box = boxColors(r, n)[0];
      const look: Look = {
        coat: r.coat, face: r.face, socks: r.socks, number: r.number,
        cap: p.capMode === "jra" || !silks ? box : silks.main,
        body: silks?.body ?? box, sleeve: silks?.sleeve ?? box,
      };
      return [r.id, look] as const;
    }));
    if (token !== this.token) return;
    for (const rig of this.rigs.values()) { this.scene.remove(rig.group); rig.dispose(); }
    this.rigs.clear();
    for (const [id, look] of made) {
      const rig = new HorseRig(look);
      rig.group.userData.runner = id;
      this.rigs.set(id, rig);
      this.scene.add(rig.group);
    }
    if (this.dim) this.applyDim();
    this.onRigs?.();
  }
  /** Called when the runners' models are (re)built, so a paused scene draws again. */
  onRigs?: () => void;

  /** Moves every runner to where it is at `t` and returns the field for the cameras. */
  place(p: Project, t: number): Field | null {
    const course = this.course;
    if (!course) return null;
    const places: Field["places"] = new Map(), ds: number[] = [];
    for (const r of p.runners) {
      const { d, v } = posAt(r.pos, t), lane = laneAt(r.lane, t), at = course.path.at(d, lane);
      places.set(r.id, { ...at, d, lane });
      ds.push(d);
      const rig = this.rigs.get(r.id);
      if (!rig) continue;
      rig.group.position.set(at.x, at.y, at.z);
      rig.group.rotation.y = Math.atan2(-at.hz, at.hx);
      rig.update({ d, v, t, ...poseAt(r.pose, t) });
    }
    for (const [id, s] of this.spots) {
      const a = places.get(id);
      s.light.visible = s.beam.visible = !!a;
      if (!a) continue;
      s.light.position.set(a.x, a.y + BEAM_H, a.z);
      s.light.target.position.set(a.x, a.y, a.z);
      s.light.target.updateMatrixWorld();
      s.beam.position.set(a.x, a.y, a.z);
    }
    ds.sort((a, b) => b - a);
    const front = ds.slice(0, Math.min(5, ds.length));
    course.setGate(ds.length ? ds[ds.length - 1] < 60 : true);
    return { path: course.path, places, leadD: ds[0] ?? 0, packD: front.length ? front.reduce((a, b) => a + b, 0) / front.length : 0 };
  }

  render(shot: Shot) {
    const c = this.camera;
    c.position.copy(shot.pos);
    c.up.copy(shot.up);
    c.lookAt(shot.look);
    if (c.fov !== shot.fov) { c.fov = shot.fov; c.updateProjectionMatrix(); }
    this.renderer.render(this.scene, c);
  }

  resize(w: number, h: number, ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** What is under a point of the picture (x, y from -1 to 1): a runner, else the ground. */
  pick(x: number, y: number): { runner?: string; point?: THREE.Vector3 } {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const hit = this.ray.intersectObjects([...this.rigs.values()].map((r) => r.group), true)[0];
    if (hit) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.runner) o = o.parent;
      if (o) return { runner: o.userData.runner as string };
    }
    const ground = this.course ? this.ray.intersectObject(this.course.group, true)[0] : undefined;
    return ground ? { point: ground.point } : {};
  }

  /** A world point in picture coordinates (0..1 from the top left), or null when it is behind the camera. */
  toScreen(x: number, y: number, z: number): [number, number] | null {
    const v = new THREE.Vector3(x, y, z).project(this.camera);
    return v.z > 1 || v.z < -1 ? null : [(v.x + 1) / 2, (1 - v.y) / 2];
  }

  dispose() {
    this.token++;
    for (const rig of this.rigs.values()) rig.dispose();
    this.course?.dispose();
    this.renderer.dispose();
  }
}
