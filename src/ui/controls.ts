/**
 * Moving the editor's camera with mouse + keyboard, touch or pen.
 *
 * mouse: left drag = orbit, middle drag (or Shift + left) = pan, middle click = new pivot, right drag = look around,
 *        wheel = zoom, click = select, double click = follow that runner
 * keys:  W A S D / arrows = move, Q E = down / up, Shift = faster (also while the right button is held)
 * touch: one finger = orbit, two fingers = pan + pinch zoom, tap = select, double tap = follow, long press = new pivot
 * pen:   drag = orbit, side button + drag = pan, side button + tap = new pivot, tap / double tap as touch
 */
import * as THREE from "three";
import type { Engine } from "../three/engine";
import { anchorOf } from "../three/camera";
import type { CamSpec } from "../lib/model";
import { isBarrel, isPalm } from "./input";

const TAP_PX = 6, DOUBLE_MS = 350, LONG_MS = 550;

export function attachControls(el: HTMLElement, engine: Engine, onSelect: (runner: string | null) => void): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  let mode: "orbit" | "pan" | "look" | "none" = "none";
  let start = { x: 0, y: 0, moved: false, button: 0, type: "mouse", barrel: false };
  let pinch = 0, lastTap = { t: 0, x: 0, y: 0 }, long = 0;
  const keys = new Set<string>();
  let raf = 0, lastFrame = 0;

  /** The free camera to change: made from what is on screen when a preset or the camera track was showing. */
  const free = (): CamSpec | null => {
    const c = engine.freeCam();
    return c ? { ...c, off: [...c.off] as [number, number, number] } : null;
  };
  const apply = (c: CamSpec) => engine.setCam({ ...c, pitch: THREE.MathUtils.clamp(c.pitch, -0.05, 1.5), dist: THREE.MathUtils.clamp(c.dist, 1.5, 1500) });
  const ndc = (x: number, y: number): [number, number] => {
    const r = el.getBoundingClientRect();
    return [((x - r.left) / r.width) * 2 - 1, -(((y - r.top) / r.height) * 2 - 1)];
  };
  /** The camera's right and up directions on screen, in the world. */
  const axes = () => {
    const cam = engine.view.camera, right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
    return { right, up, fwd: new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 2).negate() };
  };
  /** Moves the pivot by a world vector (the camera comes along). */
  const shift = (c: CamSpec, v: THREE.Vector3) => { c.off = [c.off[0] + v.x, c.off[1] + v.y, c.off[2] + v.z]; };

  const orbit = (dx: number, dy: number) => { const c = free(); if (!c) return; c.yaw += dx * 0.006; c.pitch += dy * 0.005; apply(c); };
  const pan = (dx: number, dy: number) => {
    const c = free(); if (!c) return;
    const { right, up } = axes(), k = c.dist * 0.0016;
    shift(c, right.multiplyScalar(-dx * k).add(up.multiplyScalar(dy * k)));
    apply(c);
  };
  /** Turns the camera on the spot: the pivot swings round the camera instead of the camera round the pivot. */
  const look = (dx: number, dy: number) => {
    const c = free(), shot = engine.shot;
    if (!c || !shot) return;
    const before = shot.pos.clone();
    c.yaw += dx * 0.004; c.pitch += dy * 0.004;
    c.pitch = THREE.MathUtils.clamp(c.pitch, -0.05, 1.5);
    // where the camera would now stand; move the pivot so it stays where it was
    const f = engine.field!, a = anchorOf(c, f), turn = c.fixed ? 0 : Math.atan2(a.hz, a.hx), yaw = c.yaw + turn, cp = Math.cos(c.pitch);
    const base = c.fixed ? new THREE.Vector3() : new THREE.Vector3(a.x, a.y, a.z);
    const arm = new THREE.Vector3(Math.cos(yaw) * cp, Math.sin(c.pitch), Math.sin(yaw) * cp).multiplyScalar(c.dist);
    const off = before.sub(arm).sub(base);
    c.off = [off.x, off.y, off.z];
    apply(c);
  };
  const zoom = (factor: number) => { const c = free(); if (!c) return; c.dist *= factor; apply(c); };
  /** The pivot jumps to the point of the course under the pointer. */
  const pivot = (x: number, y: number) => {
    const hit = engine.view.pick(...ndc(x, y)), c = free(), f = engine.field;
    if (!hit.point || !c || !f) return;
    const a = anchorOf(c, f), base = c.fixed ? new THREE.Vector3() : new THREE.Vector3(a.x, a.y, a.z);
    const off = hit.point.clone().sub(base);
    c.off = [off.x, off.y + 1, off.z];
    apply(c);
  };
  const tap = (x: number, y: number) => {
    const hit = engine.view.pick(...ndc(x, y)), now = performance.now();
    const double = now - lastTap.t < DOUBLE_MS && Math.hypot(x - lastTap.x, y - lastTap.y) < 30;
    lastTap = { t: double ? 0 : now, x, y };
    if (hit.runner) {
      onSelect(hit.runner);
      // double: orbit that runner from where the camera is now
      if (double) { const c = free(); if (c) apply({ ...c, runner: hit.runner, fixed: false, off: [0, 1.2, 0], dist: Math.min(c.dist, 18) }); }
    } else if (!double) onSelect(null);
  };

  const down = (e: PointerEvent) => {
    if (isPalm(e)) return;
    el.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const barrel = isBarrel(e);
    start = { x: e.clientX, y: e.clientY, moved: false, button: e.button, type: e.pointerType, barrel };
    clearTimeout(long);
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); mode = "pan"; return; }
    if (e.pointerType === "mouse") mode = e.button === 1 || (e.button === 0 && e.shiftKey) ? "pan" : e.button === 2 ? "look" : "orbit";
    else mode = barrel ? "pan" : "orbit";
    if (e.pointerType === "touch") long = window.setTimeout(() => { if (!start.moved && pointers.size === 1) { pivot(start.x, start.y); start.moved = true; } }, LONG_MS);
    if (e.button === 1) e.preventDefault();
  };
  const move = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (pointers.size === 2) {
      // two fingers: the middle moves = pan, the distance changes = zoom
      const before = [...pointers.values()], mid0 = { x: (before[0].x + before[1].x) / 2, y: (before[0].y + before[1].y) / 2 };
      p.x = e.clientX; p.y = e.clientY;
      const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      pan((a.x + b.x) / 2 - mid0.x, (a.y + b.y) / 2 - mid0.y);
      if (pinch > 0 && d > 0) zoom(pinch / d);
      pinch = d;
      start.moved = true;
      return;
    }
    p.x = e.clientX; p.y = e.clientY;
    if (!start.moved && Math.hypot(e.clientX - start.x, e.clientY - start.y) < TAP_PX) return;
    start.moved = true;
    if (mode === "orbit") orbit(dx, dy); else if (mode === "pan") pan(dx, dy); else if (mode === "look") look(dx, dy);
  };
  const up = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    clearTimeout(long);
    if (pointers.size === 0) {
      if (!start.moved && e.type === "pointerup") {
        if (start.button === 1 || start.barrel) pivot(e.clientX, e.clientY);
        else if (start.button === 0) tap(e.clientX, e.clientY);
      }
      mode = "none";
    }
    pinch = 0;
  };
  const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp((e.ctrlKey ? e.deltaY * 4 : e.deltaY) * 0.0012)); };
  const menu = (e: Event) => e.preventDefault();
  // middle button: no autoscroll cursor
  const aux = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };

  const MOVE = ["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright"];
  const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement | null; return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable); };
  const fly = (now: number) => {
    raf = requestAnimationFrame(fly);
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (!keys.size) return;
    const c = free(); if (!c) return;
    const { right, fwd } = axes(), flat = fwd.setY(0).normalize(), has = (...k: string[]) => k.some((x) => keys.has(x));
    const v = new THREE.Vector3()
      .addScaledVector(flat, (has("w", "arrowup") ? 1 : 0) - (has("s", "arrowdown") ? 1 : 0))
      .addScaledVector(right.setY(0).normalize(), (has("d", "arrowright") ? 1 : 0) - (has("a", "arrowleft") ? 1 : 0))
      .add(new THREE.Vector3(0, (has("e") ? 1 : 0) - (has("q") ? 1 : 0), 0));
    if (!v.lengthSq()) return;
    shift(c, v.multiplyScalar(Math.max(6, c.dist * 0.7) * (keys.has("shift") ? 3 : 1) * dt));
    apply(c);
  };
  const keydown = (e: KeyboardEvent) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k === "shift") keys.add(k);
    else if (MOVE.includes(k)) { keys.add(k); e.preventDefault(); }
  };
  const keyup = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());
  const blur = () => keys.clear();

  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("wheel", wheel, { passive: false });
  el.addEventListener("contextmenu", menu);
  el.addEventListener("auxclick", aux);
  el.addEventListener("mousedown", aux);
  addEventListener("keydown", keydown);
  addEventListener("keyup", keyup);
  addEventListener("blur", blur);
  raf = requestAnimationFrame(fly);
  return () => {
    cancelAnimationFrame(raf);
    clearTimeout(long);
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    el.removeEventListener("wheel", wheel);
    el.removeEventListener("contextmenu", menu);
    el.removeEventListener("auxclick", aux);
    el.removeEventListener("mousedown", aux);
    removeEventListener("keydown", keydown);
    removeEventListener("keyup", keyup);
    removeEventListener("blur", blur);
  };
}
