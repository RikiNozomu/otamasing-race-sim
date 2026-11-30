/** The course as meshes: ground, every track of the venue, rails, distance posts, winning post, starting gate, stands, trees. */
import * as THREE from "three";
import { CoursePath, HILL, trackWidth } from "../lib/path";
import { heightAt, type Track, type Venue } from "../lib/venues";

const TURF = ["#3F8F45", "#47994C"], DIRT = ["#A98258", "#B08A60"], GROUND = "#2E6B3A", RAIL = "#F4F4F0";

function bands([a, b]: string[]) {
  const c = document.createElement("canvas");
  c.width = 8; c.height = 64;
  const x = c.getContext("2d")!;
  x.fillStyle = a; x.fillRect(0, 0, 8, 32);
  x.fillStyle = b; x.fillRect(0, 32, 8, 32);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function sign(text: string, bg = "#FFFFFF", fg = "#0A056B") {
  const c = document.createElement("canvas");
  c.width = 128; c.height = 128;
  const x = c.getContext("2d")!;
  x.fillStyle = bg; x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.fill();
  x.fillStyle = fg;
  x.font = '700 72px "IBM Plex Mono", ui-monospace, monospace';
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A strip between two lanes over [d0, d1] of the path (metres run), `lift` above the ground. */
function strip(path: CoursePath, d0: number, d1: number, laneA: number, laneB: number, lift: number, yB = lift) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], n = Math.max(1, Math.ceil((d1 - d0) / 4));
  for (let i = 0; i <= n; i++) {
    const d = d0 + ((d1 - d0) * i) / n, a = path.at(d, laneA), b = path.at(d, laneB);
    pos.push(a.x, a.y + lift, a.z, b.x, b.y + yB, b.z);
    uv.push(0, d / 40, 1, d / 40);
    if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Deterministic 0..1 noise, so the trees stand in the same places every time. */
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class Course {
  readonly group = new THREE.Group();
  readonly path: CoursePath;
  /** The ground the pointer can hit (track and surroundings). */
  readonly ground: THREE.Mesh;
  private gate = new THREE.Group();
  private disposables: { dispose: () => void }[] = [];

  constructor(venue: Venue, track: Track, distance: number, stalls: number) {
    const path = (this.path = new CoursePath(venue, track, distance));
    const keep = <T extends { dispose: () => void }>(x: T) => { this.disposables.push(x); return x; };
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => {
      const o = new THREE.Mesh(keep(g), keep(m));
      o.renderOrder = order;
      this.group.add(o);
      return o;
    };
    const L = track.length, W = path.width, both = { side: THREE.DoubleSide };

    const xs = track.line.map((p) => p[0]), zs = track.line.map((p) => -p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    this.ground = mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: GROUND }));
    this.ground.position.set(cx, -0.25, cz);

    // the venue's other tracks, flat and a touch lower
    for (const t of venue.tracks) {
      if (t.id === track.id) continue;
      const p = new CoursePath(venue, t, t.length), w = trackWidth(t);
      const tex = keep(bands(t.surface === "Turf" ? TURF : DIRT));
      const o = mesh(strip(p, 0, t.length, 0, w, 0), new THREE.MeshLambertMaterial({ map: tex, ...both }));
      o.position.y = -heightAt(t, 0) * HILL - 0.12;
      o.scale.y = 0.02;
    }
    const tex = keep(bands(track.surface === "Turf" ? TURF : DIRT));
    const surface = new THREE.MeshLambertMaterial({ map: tex, ...both });
    mesh(strip(path, distance - L, distance, 0, W, 0), surface, 1);
    if (path.chute > 0) mesh(strip(path, -30, path.chute, 0, W, 0.01), surface, 1);
    // a skirt down to the ground, so a hill does not float
    const skirt = new THREE.MeshLambertMaterial({ color: "#2B5F33", ...both });
    for (const lane of [0, W]) mesh(strip(path, distance - L, distance, lane, lane, 0, -8), skirt);

    // rails: a white band on posts, inside and outside
    const railMat = new THREE.MeshBasicMaterial({ color: RAIL, ...both });
    const from = path.chute > 0 ? -30 : distance - L;
    for (const lane of [-0.5, W + 0.5]) {
      mesh(strip(path, distance - L, distance, lane, lane, 1.12, 0.94), railMat);
      if (path.chute > 0) mesh(strip(path, -30, path.chute, lane, lane, 1.12, 0.94), railMat);
    }
    const postGeo = keep(new THREE.CylinderGeometry(0.04, 0.04, 1, 5).translate(0, 0.5, 0));
    const count = Math.ceil((distance - from) / 3) * 2;
    const posts = new THREE.InstancedMesh(postGeo, keep(new THREE.MeshBasicMaterial({ color: RAIL })), count);
    const m4 = new THREE.Matrix4();
    let k = 0;
    for (let d = from; d < distance && k < count; d += 3) for (const lane of [-0.5, W + 0.5]) {
      if (d < distance - L && !(path.chute > 0 && d < path.chute)) continue;
      const p = path.at(d, lane);
      posts.setMatrixAt(k++, m4.makeTranslation(p.x, p.y, p.z));
    }
    posts.count = k;
    this.group.add(posts);

    // distance posts every 200 m to the finish, with the hundreds on a disc
    const poleGeo = keep(new THREE.CylinderGeometry(0.07, 0.07, 3.2, 6).translate(0, 1.6, 0));
    const poleMat = keep(new THREE.MeshLambertMaterial({ color: "#FFFFFF" }));
    for (let left = 200; left < Math.min(distance, L); left += 200) {
      const p = path.at(distance - left, -1.6);
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(p.x, p.y, p.z);
      const s = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(sign(String(left / 100))) })));
      s.position.set(p.x, p.y + 3.7, p.z);
      s.scale.set(1.5, 1.5, 1);
      this.group.add(pole, s);
    }

    // winning post and line
    const post = path.at(distance, -2), line = new THREE.MeshBasicMaterial({ color: "#FFFFFF", ...both });
    mesh(strip(path, distance - 0.25, distance + 0.25, 0, W, 0.03), line, 2);
    const wp = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.12, 0.12, 6, 8).translate(0, 3, 0)), keep(new THREE.MeshLambertMaterial({ color: "#FFFFFF" })));
    wp.position.set(post.x, post.y, post.z);
    const disc = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(sign("G", "#FFED0D")) })));
    disc.position.set(post.x, post.y + 6.8, post.z);
    disc.scale.set(2.4, 2.4, 1);
    this.group.add(wp, disc);

    // starting gate: a frame over the stalls, open at the front
    const gateMat = keep(new THREE.MeshLambertMaterial({ color: "#1F4E37" })), barMat = keep(new THREE.MeshLambertMaterial({ color: "#E9E9E4" }));
    const g0 = path.at(0, 0);
    const width = (stalls + 1) * 1.3 + 0.6;
    const box = (w: number, h: number, dpt: number, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, dpt)), m);
      o.position.set(x, y, z);
      this.gate.add(o);
    };
    // gate-local: +x along the running direction, +z out from the rail
    box(3.4, 0.5, width, gateMat, -0.5, 3.0, width / 2 + 0.3);
    for (let i = 0; i <= stalls; i++) box(3.2, 2.7, 0.08, barMat, -0.5, 1.4, 1 + 1.3 * (i + 0.5));
    this.gate.position.set(g0.x, g0.y, g0.z);
    // local +x -> heading, local +z -> away from the rail
    this.gate.matrixAutoUpdate = false;
    this.gate.matrix.makeBasis(new THREE.Vector3(g0.hx, 0, g0.hz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-g0.ix, 0, -g0.iz)).setPosition(g0.x, g0.y, g0.z);
    this.group.add(this.gate);

    // grandstand along the outside of the home straight
    const standMat = keep(new THREE.MeshLambertMaterial({ color: "#C9CCD6" })), glass = keep(new THREE.MeshLambertMaterial({ color: "#5B6B8C" })), roof = keep(new THREE.MeshLambertMaterial({ color: "#EDEEF2" }));
    const home = Math.min(track.homestretch, 420), mid = path.at(distance - home * 0.45, W + 34);
    const stand = new THREE.Group();
    const sb = (w: number, h: number, dpt: number, m: THREE.Material, y: number, z: number) => {
      const o = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, dpt)), m);
      o.position.set(0, y, z);
      stand.add(o);
    };
    const len = home * 0.8;
    sb(len, 8, 26, standMat, 4, -4);
    sb(len, 9, 18, glass, 12.5, 2);
    sb(len, 8, 14, standMat, 21, 5);
    sb(len + 6, 1.2, 34, roof, 26, -2);
    stand.matrixAutoUpdate = false;
    stand.matrix.makeBasis(new THREE.Vector3(mid.hx, 0, mid.hz), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-mid.ix, 0, -mid.iz)).setPosition(mid.x, 0, mid.z);
    this.group.add(stand);

    // trees outside the track, away from the stand
    const trunk = keep(new THREE.ConeGeometry(4.5, 13, 6).translate(0, 8, 0));
    const trees = new THREE.InstancedMesh(trunk, keep(new THREE.MeshLambertMaterial({ color: "#1F5A30" })), 220);
    let n = 0;
    for (let i = 0; i < 400 && n < 220; i++) {
      const d = distance - rnd(i) * L, p = path.at(d, W + 55 + rnd(i + 500) * 110);
      if (Math.hypot(p.x - mid.x, p.z - mid.z) < len * 0.75) continue;
      const s = 0.7 + rnd(i + 900) * 0.8;
      trees.setMatrixAt(n++, m4.makeScale(s, s, s).setPosition(p.x, 0, p.z));
    }
    trees.count = n;
    this.group.add(trees);
  }

  /** The gate stands until the field has left it. */
  setGate(visible: boolean) { this.gate.visible = visible; }

  dispose() { this.disposables.forEach((d) => d.dispose()); }
}
