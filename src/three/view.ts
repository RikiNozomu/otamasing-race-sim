/** The 3D scene of a project: course, runners and one camera, drawn into a canvas. */
import * as THREE from "three";
import { bracket, JRA } from "@otamasing/broadcast-shared/lib/colors";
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

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.scene.background = new THREE.Color("#9CCBF2");
    this.scene.fog = new THREE.Fog("#B9DAF5", 500, 2600);
    this.scene.add(new THREE.HemisphereLight("#FFFFFF", "#5E7A55", 1.9));
    const sun = new THREE.DirectionalLight("#FFF4DC", 1.6);
    sun.position.set(-300, 500, 200);
    this.scene.add(sun);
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
