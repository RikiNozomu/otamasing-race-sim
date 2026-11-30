/**
 * The on-screen graphics, drawn on a 2D canvas over the 3D picture (and into the MP4): race title, clock and
 * distance to go, the running order, and a number tag over each runner. Laid out for 1920x1080 and scaled.
 */
import { formatTime, type Project } from "../lib/model";
import { orderAt, posAt, timeAt } from "../lib/motion";
import { boxColors } from "./view";

const DISPLAY = '"Otamasing Display", "Arial Narrow", sans-serif', MONO = '"IBM Plex Mono", ui-monospace, monospace';
const NAVY = "#0A056B", YELLOW = "#FFED0D";

/** Loads the fonts the canvas draws with (a canvas does not wait for web fonts by itself). */
export const overlayFonts = () => Promise.all(['700 40px "Otamasing Display"', '600 40px "Otamasing Display"', '700 40px "IBM Plex Mono"'].map((f) => document.fonts.load(f, "0ก"))).catch(() => undefined);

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
  if (o.ranking) {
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
      let name = r.name;
      while (x.measureText(name).width > 220 && name.length > 3) name = name.slice(0, -2);
      x.fillText(name === r.name ? name : `${name.trim()}…`, 144, y + 22);
    });
  }
  x.restore();
}
