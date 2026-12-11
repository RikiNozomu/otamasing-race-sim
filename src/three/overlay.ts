/**
 * The on-screen graphics, drawn on a 2D canvas over the 3D picture (and into the MP4): race title, clock and
 * distance to go, the running order, and a number tag over each runner. Laid out for 1920x1080 and scaled.
 */
import { silksUrl } from "@talkmazing/broadcast-shared/lib/silks";
import { loadManifest } from "@talkmazing/broadcast-shared/lib/manifest";
import { formatTime, type Project, type Runner } from "../lib/model";
import { laneAt, orderAt, posAt, timeAt } from "../lib/motion";
import { CoursePath } from "../lib/path";
import { VENUES } from "../lib/venues";
import { boxColors } from "./view";

const DISPLAY = '"Talkmazing Display", "Arial Narrow", sans-serif', MONO = '"IBM Plex Mono", ui-monospace, monospace';
const NAVY = "#0A056B", YELLOW = "#FFED0D";

/** Loads the fonts the canvas draws with (a canvas does not wait for web fonts by itself). */
export const overlayFonts = () => Promise.all(['700 40px "Talkmazing Display"', '600 40px "Talkmazing Display"', '700 40px "IBM Plex Mono"'].map((f) => document.fonts.load(f, "0ก"))).catch(() => undefined);

/** Set by the engine: called when a picture the graphics draw has finished loading, to draw again. */
export const overlayAssets = { onLoad: () => {} };
// the silks list comes from the shared site: draw again once it is here
if (typeof window !== "undefined") void loadManifest().then(() => overlayAssets.onLoad());
const pictures = new Map<string, HTMLImageElement>();
/** The silks picture of a runner once it has loaded; null before that or when there is none. */
function silksOf(r: Runner): HTMLImageElement | null {
  const url = r.silks && silksUrl(r.silks);
  if (!url) return null;
  let img = pictures.get(url);
  if (!img) {
    img = new Image();
    img.crossOrigin = "anonymous"; // drawn into the MP4 canvas: the shared site must not taint it
    img.onload = () => overlayAssets.onLoad();
    img.src = url;
    pictures.set(url, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

let mapKey = "", mapOf: { path: CoursePath; lap: [number, number][]; run: [number, number][]; box: [number, number, number, number] } | null = null;
/** The course seen from above (x east, y south): the whole lap, the part this race runs, and their bounds. */
function courseMap(p: Project) {
  const key = `${p.race.venue}/${p.race.track}/${p.race.distanceM}`;
  if (key === mapKey) return mapOf;
  mapKey = key; mapOf = null;
  const venue = VENUES.find((v) => v.id === p.race.venue), track = venue?.tracks.find((t) => t.id === p.race.track);
  if (!venue || !track) return null;
  const D = p.race.distanceM, path = new CoursePath(venue, track, D), mid = path.width / 2;
  const pts = (from: number, to: number) => { const out: [number, number][] = []; for (let d = from; d < to; d += 10) { const a = path.at(d, mid); out.push([a.x, a.z]); } const a = path.at(to, mid); out.push([a.x, a.z]); return out; };
  const lap = pts(D, D + track.length), run = pts(0, D), all = [...lap, ...run];
  const xs = all.map((a) => a[0]), ys = all.map((a) => a[1]);
  return (mapOf = { path, lap, run, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
}

function round(x: CanvasRenderingContext2D, l: number, t: number, w: number, h: number, r: number) { x.beginPath(); x.roundRect(l, t, w, h, r); }
function fit(x: CanvasRenderingContext2D, text: string, max: number) {
  let s = text;
  while (x.measureText(s).width > max && s.length > 3) s = s.slice(0, -2);
  return s === text ? s : `${s.trim()}…`;
}

function chip(x: CanvasRenderingContext2D, n: number, colors: readonly [string, string], cx: number, cy: number, size: number) {
  x.fillStyle = colors[0];
  x.fillRect(cx - size / 2, cy - size / 2, size, size);
  x.strokeStyle = "rgb(0 0 0 / .55)"; x.lineWidth = Math.max(1, size / 18);
  x.strokeRect(cx - size / 2, cy - size / 2, size, size);
  x.fillStyle = colors[1];
  x.font = `700 ${size * 0.68}px ${MONO}`;
  x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(String(n), cx, cy + size * 0.04);
}

export function drawOverlay(
  x: CanvasRenderingContext2D, w: number, h: number, p: Project, t: number,
  tags: { id: string; at: [number, number] | null }[], selected: string | null,
) {
  x.clearRect(0, 0, w, h);
  const k = w / 1920, D = p.race.distanceM, n = p.runners.length, o = p.overlay;
  if (o.tags) {
    for (const tag of tags) {
      const r = p.runners.find((q) => q.id === tag.id);
      if (!r || !tag.at) continue;
      const big = r.id === selected, size = (big ? 34 : 26) * k;
      chip(x, r.number, boxColors(r, n), tag.at[0] * w, tag.at[1] * h - size * 0.5, size);
      if (big) {
        x.font = `700 ${22 * k}px ${DISPLAY}`;
        x.textAlign = "center"; x.textBaseline = "bottom";
        x.lineWidth = 5 * k; x.strokeStyle = NAVY; x.lineJoin = "round";
        x.strokeText(r.name, tag.at[0] * w, tag.at[1] * h - size * 1.15);
        x.fillStyle = "#fff";
        x.fillText(r.name, tag.at[0] * w, tag.at[1] * h - size * 1.15);
      }
    }
  }
  x.save();
  x.scale(k, k);
  const order = orderAt(p.runners, t, D);
  const lead = order[0] ? posAt(order[0].pos, t).d : 0;
  const winAt = order[0] ? timeAt(order[0].pos, D) : null, done = winAt != null && t >= winAt;
  if (o.title) {
    const title = [p.race.name || p.name, p.race.grade].filter(Boolean).join("  ");
    x.font = `700 44px ${DISPLAY}`;
    const tw = x.measureText(title).width;
    x.fillStyle = NAVY; x.fillRect(48, 40, tw + 56, 68);
    x.fillStyle = YELLOW; x.fillRect(48, 40, 10, 68);
    x.fillStyle = "#fff"; x.textAlign = "left"; x.textBaseline = "middle";
    x.fillText(title, 78, 76);
    x.font = `600 28px ${DISPLAY}`;
    const sub = `${D.toLocaleString("en")} M`;
    x.fillStyle = "rgb(10 5 107 / .85)"; x.fillRect(48, 108, x.measureText(sub).width + 56, 42);
    x.fillStyle = "#fff"; x.fillText(sub, 78, 130);
  }
  if (o.clock) {
    x.fillStyle = NAVY; x.fillRect(1920 - 48 - 300, 40, 300, 68);
    x.fillStyle = "#fff"; x.font = `700 46px ${MONO}`; x.textAlign = "right"; x.textBaseline = "middle";
    x.fillText(formatTime(done ? winAt! : t), 1920 - 72, 76);
    const left = Math.max(0, D - lead);
    x.fillStyle = YELLOW; x.fillRect(1920 - 48 - 300, 108, 300, 42);
    x.fillStyle = NAVY; x.font = `700 28px ${DISPLAY}`;
    x.fillText(done ? "FINISH" : `${(Math.ceil(left / 10) * 10).toLocaleString("en")} M TO GO`, 1920 - 72, 130);
  }
  // bottom right: the course map and the leader's speed; the bottom strip of a ranking style stops left of it
  const PW = 330, px = 1920 - 48 - PW, bottom = 1040;
  let stripRight = 1920 - 48;
  if (o.speed || o.map) {
    stripRight = px - 12;
    let y = bottom;
    if (o.speed) {
      y -= 56;
      x.fillStyle = YELLOW; x.fillRect(px, y, PW, 56);
      x.fillStyle = NAVY; x.textBaseline = "middle";
      x.font = `600 22px ${DISPLAY}`; x.textAlign = "left"; x.fillText("SPEED", px + 18, y + 30);
      x.textAlign = "right"; x.fillText("KM/H", px + PW - 18, y + 30);
      x.font = `700 40px ${MONO}`;
      x.fillText((order[0] ? posAt(order[0].pos, t).v * 3.6 : 0).toFixed(1), px + PW - 78, y + 30);
    }
    const m = o.map ? courseMap(p) : null;
    if (m) {
      const H = 170; y -= H;
      x.fillStyle = "rgb(10 5 107 / .92)"; x.fillRect(px, y, PW, H);
      const [x0, y0, x1, y1] = m.box, sc = Math.min((PW - 36) / (x1 - x0), (H - 52) / (y1 - y0));
      const ox = px + PW / 2 - ((x0 + x1) / 2) * sc, oy = y + 14 + (H - 52) / 2 - ((y0 + y1) / 2) * sc;
      const line = (pts: [number, number][]) => { x.beginPath(); pts.forEach((a, i) => (i ? x.lineTo(ox + a[0] * sc, oy + a[1] * sc) : x.moveTo(ox + a[0] * sc, oy + a[1] * sc))); x.stroke(); };
      x.lineJoin = "round"; x.lineCap = "round";
      x.strokeStyle = "rgb(255 255 255 / .28)"; x.lineWidth = 5; line(m.lap);
      x.strokeStyle = "#fff"; x.lineWidth = 5; line(m.run);
      const post = m.run.at(-1)!;
      x.fillStyle = "#fff"; x.fillRect(ox + post[0] * sc - 2, oy + post[1] * sc - 11, 4, 22);
      const at = m.path.at(Math.min(lead, D), m.path.width / 2);
      x.fillStyle = YELLOW; x.strokeStyle = NAVY; x.lineWidth = 3;
      x.beginPath(); x.arc(ox + at.x * sc, oy + at.z * sc, 9, 0, Math.PI * 2); x.fill(); x.stroke();
      x.fillStyle = "#fff"; x.font = `600 22px ${DISPLAY}`; x.textAlign = "left"; x.textBaseline = "middle";
      x.fillText(`${m.path.track.surface.toUpperCase()} ${D.toLocaleString("en")} M`, px + 18, y + H - 20);
    }
  }
  if (o.ranking && o.rankingStyle === "tracker") {
    // a bar along the bottom: the first three, then every runner from above, placed by metres behind the leader and lane
    const H = 150, y = bottom - H, L = 48, NW = 300;
    x.fillStyle = "rgb(10 5 107 / .95)"; x.fillRect(L, y, NW, H);
    order.slice(0, 3).forEach((r, i) => {
      const cy = y + 33 + i * 42;
      x.fillStyle = i === 0 ? YELLOW : "#fff"; x.font = `700 26px ${MONO}`; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(String(i + 1), L + 24, cy + 1);
      chip(x, r.number, boxColors(r, n), L + 66, cy, 32);
      x.fillStyle = "#fff"; x.font = `600 26px ${DISPLAY}`; x.textAlign = "left";
      x.fillText(fit(x, r.name, NW - 104), L + 94, cy + 1);
    });
    const sl = L + NW, sw = stripRight - sl, R = 17;
    x.fillStyle = "rgb(16 19 43 / .82)"; x.fillRect(sl, y, sw, H);
    const st = order.map((r) => ({ r, d: Math.min(posAt(r.pos, t).d, D), v: laneAt(r.lane, t) }));
    const spread = Math.max(1, lead - Math.min(...st.map((a) => a.d)));
    const head = sl + sw - 70, sc = Math.max(6, Math.min(13, (head - sl - 30) / spread)); // a runner tailed off further than the bar is long leaves it
    // seen from above running to the right: the rail is on the left hand of a left-handed course
    const left = VENUES.find((v) => v.id === p.race.venue)?.direction !== "right";
    const rail = left ? y + 7 : y + H - 7;
    x.strokeStyle = "rgb(255 255 255 / .7)"; x.lineWidth = 3;
    x.beginPath(); x.moveTo(sl + 12, rail); x.lineTo(sl + sw - 12, rail); x.stroke();
    x.fillStyle = YELLOW;
    x.beginPath(); x.moveTo(sl + sw - 16, y + H / 2); x.lineTo(sl + sw - 40, y + H / 2 - 16); x.lineTo(sl + sw - 40, y + H / 2 + 16); x.fill();
    x.save(); x.beginPath(); x.rect(sl, y, sw, H); x.clip();
    for (const a of [...st].reverse()) {
      const off = 12 + R + Math.min(H - 20 - 2 * R, a.v * 11), cx = head - (Math.min(lead, D) - a.d) * sc, cy = left ? y + off : y + H - off;
      const c = boxColors(a.r, n);
      x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2);
      x.fillStyle = c[0]; x.fill();
      x.strokeStyle = "rgb(0 0 0 / .6)"; x.lineWidth = 1.5; x.stroke();
      x.fillStyle = c[1]; x.font = `700 21px ${MONO}`; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(String(a.r.number), cx, cy + 1);
    }
    x.restore();
  } else if (o.ranking && o.rankingStyle === "cards" && n) {
    // one card per runner along the bottom, the leader at the right; the first three larger
    const L = 48, gap = 6, BIG = 1.4, big = Math.min(3, n);
    const s = Math.min(96, (stripRight - L - gap * (n - 1)) / (n - big + big * BIG));
    let right = stripRight;
    order.forEach((r, i) => {
      const cw = s * (i < 3 ? BIG : 1), ch = cw * 1.12, cl = right - cw, ct = bottom - ch, c = boxColors(r, n), tri = cw * 0.44;
      right = cl - gap;
      x.save();
      round(x, cl, ct, cw, ch, cw * 0.12); x.clip();
      x.fillStyle = i < 3 ? "rgb(10 5 107 / .95)" : "rgb(16 19 43 / .88)"; x.fillRect(cl, ct, cw, ch);
      const img = silksOf(r);
      if (img) { const iw = cw * 0.86, ih = iw * (img.naturalHeight / img.naturalWidth); x.drawImage(img, cl + cw * 0.12, ct + ch - ih - cw * 0.06, iw, ih); }
      x.fillStyle = c[0]; x.beginPath(); x.moveTo(cl, ct); x.lineTo(cl + tri * 1.25, ct); x.lineTo(cl, ct + tri * 1.25); x.fill();
      x.fillStyle = c[1]; x.font = `700 ${tri * 0.62}px ${MONO}`; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(String(r.number), cl + tri * 0.4, ct + tri * 0.42);
      if (!img) { x.fillStyle = "#fff"; x.font = `700 ${cw * 0.42}px ${MONO}`; x.fillText(String(r.number), cl + cw * 0.56, ct + ch * 0.6); }
      x.restore();
      if (i < 3) {
        x.font = `600 19px ${DISPLAY}`; x.textAlign = "center"; x.textBaseline = "bottom";
        x.lineWidth = 5; x.strokeStyle = NAVY; x.lineJoin = "round";
        const name = fit(x, r.name, cw + 2);
        x.strokeText(name, cl + cw / 2, ct - 6); x.fillStyle = "#fff"; x.fillText(name, cl + cw / 2, ct - 6);
      }
      if (i === 0) {
        x.fillStyle = YELLOW; x.fillRect(cl, ct - 66, cw, 28);
        x.fillStyle = NAVY; x.font = `700 20px ${DISPLAY}`; x.textBaseline = "middle"; x.fillText("LEADER", cl + cw / 2, ct - 51);
      }
    });
  } else if (o.ranking) {
    const rows = order.slice(0, Math.min(8, n)), top = 190, rh = 46;
    rows.forEach((r, i) => {
      const y = top + i * rh;
      x.fillStyle = i === 0 ? "rgb(10 5 107 / .95)" : "rgb(16 19 43 / .82)";
      x.fillRect(48, y, 330, rh - 4);
      x.fillStyle = i === 0 ? YELLOW : "#fff";
      x.font = `700 26px ${MONO}`; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(String(i + 1), 72, y + 22);
      chip(x, r.number, boxColors(r, n), 116, y + 21, 32);
      x.fillStyle = "#fff"; x.font = `600 26px ${DISPLAY}`; x.textAlign = "left";
      x.fillText(fit(x, r.name, 220), 144, y + 22);
    });
  }
  x.restore();
}
