/**
 * Jacket textures from an owner's silks picture (396x336: the body in the middle, a sleeve each side).
 * The body becomes the torso's picture; the sleeve is read along its middle from shoulder to cuff.
 */
import * as THREE from "three";
import { silksUrlAsync } from "@talkmazing/broadcast-shared/lib/silks";

export interface SilksLook { body: THREE.Texture; sleeve: THREE.Texture; main: string }
const cache = new Map<string, Promise<SilksLook | null>>();

const BODY = { x: 118, y: 62, w: 160, h: 218 };
/** The right sleeve's middle line in the picture: shoulder, cuff. */
const SLEEVE: [[number, number], [number, number]] = [[300, 112], [368, 262]];

async function build(url: string): Promise<SilksLook | null> {
  const img = new Image();
  img.crossOrigin = "anonymous"; // read back from a canvas: the shared site must not taint it
  img.src = url;
  try { await img.decode(); } catch { return null; }
  const c = document.createElement("canvas");
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0);
  const px = (u: number, v: number) => x.getImageData(Math.round(u), Math.round(v), 1, 1).data;
  const hex = (d: Uint8ClampedArray) => `#${[d[0], d[1], d[2]].map((n) => n.toString(16).padStart(2, "0")).join("")}`;

  const body = document.createElement("canvas");
  body.width = 64; body.height = 96;
  const bx = body.getContext("2d")!;
  bx.drawImage(c, BODY.x, BODY.y, BODY.w, BODY.h, 0, 0, 64, 96);

  const sleeve = document.createElement("canvas");
  sleeve.width = 4; sleeve.height = 48;
  const sx = sleeve.getContext("2d")!;
  for (let i = 0; i < 48; i++) {
    const u = i / 47, d = px(SLEEVE[0][0] + (SLEEVE[1][0] - SLEEVE[0][0]) * u, SLEEVE[0][1] + (SLEEVE[1][1] - SLEEVE[0][1]) * u);
    sx.fillStyle = hex(d);
    sx.fillRect(0, i, 4, 1);
  }
  const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; };
  return { body: tex(body), sleeve: tex(sleeve), main: hex(px(BODY.x + BODY.w / 2, BODY.y + 30)) };
}

/** The jacket of a silks name, or null when there is no such picture. Textures are shared and never disposed. */
export function silksLook(name: string): Promise<SilksLook | null> {
  if (!name) return Promise.resolve(null);
  let p = cache.get(name);
  if (!p) cache.set(name, (p = silksUrlAsync(name).then((url) => (url ? build(url) : null))));
  return p;
}
