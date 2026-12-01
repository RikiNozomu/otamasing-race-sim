/** Playback of a project in a canvas: the clock, the camera in use, drawing each frame (3D + graphics). */
import type { CamSpec, Project } from "../lib/model";
import { durationOf } from "../lib/model";
import { freeFrom, shotOf, trackShot, type Field, type Shot } from "./camera";
import { drawOverlay, overlayAssets, overlayFonts } from "./overlay";
import { RaceView } from "./view";

export const DEFAULT_VIEW: CamSpec = { kind: "tv", runner: null, fixed: false, yaw: 0, pitch: 0.3, dist: 40, off: [0, 0, 0] };

export class Engine {
  readonly view: RaceView;
  private gfx: CanvasRenderingContext2D;
  private project: Project | null = null;
  private listeners = new Set<() => void>();
  private raf = 0;
  private last = 0;
  private dirty = true;
  private w = 0;
  private h = 0;
  /** While exporting, the frame loop leaves the canvas alone. */
  private busy = false;

  t = 0;
  playing = false;
  rate = 1;
  duration = 10;
  /** "track": the project's camera keys; otherwise the editor's own camera. */
  cam: "track" | CamSpec = "track";
  selected: string | null = null;
  field: Field | null = null;
  shot: Shot | null = null;
  /** Frames drawn in the last second (for the editor's readout). */
  fps = 0;
  private frames = 0;
  private fpsAt = 0;

  constructor(private canvas: HTMLCanvasElement, private overlay: HTMLCanvasElement) {
    this.view = new RaceView(canvas);
    this.view.onRigs = () => this.touch();
    this.gfx = overlay.getContext("2d")!;
    void overlayFonts().then(() => this.touch());
    overlayAssets.onLoad = () => this.touch();
    this.raf = requestAnimationFrame(this.loop);
  }

  on(l: () => void) { this.listeners.add(l); return () => { this.listeners.delete(l); }; }
  private emit() { this.listeners.forEach((l) => l()); }
  /** Draw again on the next frame (something that shows has changed). */
  touch() { this.dirty = true; }

  setProject(p: Project) {
    this.project = p;
    this.duration = durationOf(p);
    this.view.setProject(p);
    if (this.t > this.duration) this.t = this.duration;
    if (this.selected && !p.runners.some((r) => r.id === this.selected)) this.selected = null;
    this.touch();
    this.emit();
  }
  seek(t: number) { this.t = Math.min(this.duration, Math.max(0, t)); this.touch(); this.emit(); }
  play() { if (this.t >= this.duration - 0.01) this.t = 0; this.playing = true; this.emit(); }
  pause() { this.playing = false; this.emit(); }
  toggle() { if (this.playing) this.pause(); else this.play(); }
  setRate(r: number) { this.rate = r; this.emit(); }
  setCam(c: "track" | CamSpec) { this.cam = c; this.touch(); this.emit(); }
  /** Runners under a beam of light, and how dark the rest of the picture gets (the player page, from the dock). */
  setHighlight(ids: string[], dim: number, radius?: number) { this.view.setHighlight(ids, dim, radius); this.touch(); }
  select(id: string | null) { this.selected = id; this.touch(); this.emit(); }

  /** The editor's camera as a free camera showing what is on screen now (to start orbiting from a preset). */
  freeCam(): CamSpec | null {
    if (!this.shot || !this.field) return null;
    if (this.cam !== "track" && this.cam.kind === "free") return this.cam;
    const like = this.cam === "track" ? { runner: null, fixed: false } : { runner: this.cam.kind === "tv" || this.cam.kind === "front" || this.cam.kind === "top" ? this.cam.runner : this.cam.runner ?? this.selected, fixed: false };
    return freeFrom(this.shot, like, this.field);
  }

  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.view.resize(w, h, ratio);
    this.overlay.width = Math.round(w * ratio);
    this.overlay.height = Math.round(h * ratio);
    this.touch();
  }

  private draw(t: number, cam: "track" | CamSpec, gfx: CanvasRenderingContext2D, gw: number, gh: number) {
    const p = this.project;
    if (!p) return;
    const field = this.view.place(p, t);
    if (!field) return;
    const spec = cam !== "track" && (cam.kind === "jockey" || cam.kind === "chase") && !cam.runner ? { ...cam, runner: this.selected ?? p.runners[0]?.id ?? null } : cam;
    const shot = spec === "track" ? trackShot(p.cams, t, field) : shotOf(spec, field);
    this.field = field; this.shot = shot;
    this.view.render(shot);
    const tags = p.overlay.tags ? p.runners.map((r) => { const a = field.places.get(r.id)!; return { id: r.id, at: this.view.toScreen(a.x, a.y + 3.1, a.z) }; }) : [];
    drawOverlay(gfx, gw, gh, p, t, tags, cam === "track" ? null : this.selected);
  }

  private loop = (now: number) => {
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.busy) return;
    if (this.playing) {
      this.t += dt * this.rate;
      if (this.t >= this.duration) { this.t = this.duration; this.playing = false; }
      this.dirty = true;
      this.emit();
    }
    if (now - this.fpsAt >= 1000) { this.fps = this.frames; this.frames = 0; this.fpsAt = now; }
    if (!this.dirty || !this.w) return;
    this.dirty = false;
    this.frames++;
    this.draw(this.t, this.cam, this.gfx, this.overlay.width, this.overlay.height);
  };

  /**
   * Draws frames at a fixed size for the video export: `each` gets a canvas holding the picture with the graphics
   * for every frame from `from` to `to`. The camera is always the project's camera track.
   */
  async renderFrames(o: { width: number; height: number; fps: number; from: number; to: number; each: (frame: HTMLCanvasElement, index: number, total: number) => Promise<boolean> }) {
    const out = document.createElement("canvas"), gfxC = document.createElement("canvas");
    out.width = gfxC.width = o.width; out.height = gfxC.height = o.height;
    const ox = out.getContext("2d")!, gx = gfxC.getContext("2d")!;
    const total = Math.max(1, Math.round((o.to - o.from) * o.fps));
    const w = this.w, h = this.h;
    this.busy = true;
    try {
      this.view.resize(o.width, o.height, 1);
      for (let i = 0; i < total; i++) {
        this.draw(o.from + i / o.fps, "track", gx, o.width, o.height);
        ox.drawImage(this.canvas, 0, 0, o.width, o.height);
        ox.drawImage(gfxC, 0, 0);
        if (!(await o.each(out, i, total))) break;
      }
    } finally {
      this.w = this.h = 0;
      this.busy = false;
      this.resize(w, h);
    }
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.view.dispose();
    this.listeners.clear();
  }
}
