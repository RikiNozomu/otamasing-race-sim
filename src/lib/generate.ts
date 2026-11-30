/**
 * Keyframes from a result: every runner gets position, lane and pose keys, the scene gets a camera track.
 * With section times (`laps`) the positions are exact; otherwise they come from the positions at the corners
 * (or the running style) on an even pace, and always end on the finishing order and margins.
 */
import { parseMargin, parseTime, type CamKey, type LaneKey, type PosKey, type PoseKey, type Project, type Runner } from "./model";
import { posAt, timeAt } from "./motion";
import { wrap, type Track } from "./venues";

/** One length in metres and in seconds at racing speed. */
const LENGTH_M = 2.4, LENGTH_S = 0.16;
const LANE0 = 1, LANE_STEP = 1.3;
const tier = (n: number) => Math.round((LANE0 + LANE_STEP * n) * 10) / 10;
/** Seconds and metres of pulling up after the post. */
const RUN_OUT: [number, number][] = [[4, 54], [10, 108]];

/** Finish times (s) by runner id: from the margins, kept inside the rounding of the written times. */
export function finishTimes(runners: Runner[], fallbackWin: number): Map<string, number> {
  const order = [...runners].sort((a, b) => (a.finish ?? 99) - (b.finish ?? 99) || a.number - b.number);
  const out = new Map<string, number>();
  let prev = 0;
  order.forEach((r, i) => {
    const written = parseTime(r.time), m = parseMargin(r.margin);
    let t = i === 0 ? (written ?? fallbackWin) : prev + (m ?? 1) * LENGTH_S;
    // a written time is rounded down to 0.1 s: stay inside it, and never ahead of the horse in front
    if (written != null && i > 0) t = Math.min(Math.max(t, written), written + 0.09);
    t = Math.max(t, prev + (i ? 0.01 : 0));
    out.set(r.id, t);
    prev = t;
  });
  return out;
}

/** Distances (m from the start) at the middle of each corner the race runs, in running order. */
export function cornerPoints(track: Track, distance: number): number[] {
  const out: number[] = [];
  for (const sec of track.sections) {
    if (sec.kind !== "corner") continue;
    const mid = wrap((sec.from + sec.to) / 2, track.length);
    for (let d = distance - (track.length - mid); d > 60; d -= track.length) out.push(d);
  }
  return out.sort((a, b) => a - b);
}

/** A JRA corner line "2-3(4,15)10" -> for each number its rank (1 = first) and place across a group (0 = inside). */
export function parseCornerOrder(line: string): Map<number, { rank: number; across: number }> {
  const out = new Map<number, { rank: number; across: number }>();
  let rank = 0;
  for (const m of line.matchAll(/\(([^)]*)\)|(\d+)/g)) {
    const group = (m[1] ?? m[2]).match(/\d+/g) ?? [];
    group.forEach((n, i) => out.set(Number(n), { rank: rank + 1, across: i }));
    rank += group.length;
  }
  return out;
}

const STYLE_RANK = { lead: 0, front: 1, mid: 2, back: 3 } as const;
const lapsOf = (r: Runner) => r.laps.trim().split(/[\s,-]+/).map(Number).filter((x) => Number.isFinite(x) && x > 0);

function positions(r: Runner, ctx: { distance: number; fin: number; win: number; corners: number[]; orders: Map<number, { rank: number; across: number }>[]; styleRank: number }): PosKey[] {
  const { distance: D, fin } = ctx;
  const keys: PosKey[] = [{ t: 0, d: 0 }];
  const laps = lapsOf(r), first = D % 200 || 200;
  if (laps.length === Math.ceil(D / 200)) {
    // exact: 200 m sections counted back from the post (an odd first section), scaled onto the finish time
    const sum = laps.reduce((a, b) => a + b, 0);
    let t = 0;
    laps.forEach((lap, k) => { t += lap; keys.push({ t: (t * fin) / sum, d: Math.min(D, first + 200 * k) }); });
  } else {
    // an even pace that brings the winner home on time; each runner sits its gap behind that pace at the corners
    const tau = 1.2, v = D / (ctx.win - tau);
    keys.push({ t: 2.2, d: 18 });
    const own = r.corners.match(/\d+/g)?.map(Number) ?? [];
    ctx.corners.forEach((d, k) => {
      const fromEnd = ctx.corners.length - 1 - k;
      const rank = ctx.orders[ctx.orders.length - 1 - fromEnd]?.get(r.number)?.rank ?? own[own.length - 1 - fromEnd] ?? ctx.styleRank + 1;
      // the field sorts itself out over the first 400 m
      const settle = Math.min(1, d / 400), gap = (rank - 1) * LENGTH_M * settle;
      const t = tau + (d + gap) / v;
      if (t > keys.at(-1)!.t + 1 && t < fin - 1) keys.push({ t, d });
    });
    keys.push({ t: fin, d: D });
  }
  for (const [dt, dd] of RUN_OUT) keys.push({ t: fin + dt, d: D + dd });
  return keys;
}

/** Seconds between the moments the lanes are worked out at, and metres along the track two runners need apart to share a lane. */
const LANE_DT = 1, CLEAR = 3.6;

/**
 * Lanes through the race. Every second, from the front of the field back: a runner keeps its lane, drifts one lane
 * toward where it wants to be (the rail; wider up the straight for the ones coming from behind) when there is room,
 * and moves out when it would run into one already placed. Keys are kept only around the changes.
 */
function laneKeys(runners: Runner[], pos: Map<string, PosKey[]>, end: number, straight: number, hints: { d: number; order: Map<number, { rank: number; across: number }> }[]): Map<string, LaneKey[]> {
  // stalls by horse number, 1 on the rail
  const stall = new Map([...runners].sort((a, b) => a.number - b.number).map((r, i) => [r.id, i + 1]));
  const gate = (r: Runner) => tier(stall.get(r.id)!);
  const cur = new Map(runners.map((r) => [r.id, stall.get(r.id)!]));
  const wide = new Map<string, number>();
  const keys = new Map<string, LaneKey[]>(runners.map((r) => [r.id, [{ t: 0, v: gate(r) }, { t: 2.5, v: gate(r) }]]));
  const last = new Map(runners.map((r) => [r.id, { t: 2.5, v: gate(r) }]));
  for (let t = 2.5 + LANE_DT; t <= end; t += LANE_DT) {
    const at = runners.map((r) => ({ r, d: posAt(pos.get(r.id)!, t).d }));
    const front = Math.max(...at.map((x) => x.d));
    const hint = hints.find((h) => Math.abs(h.d - front) < 60)?.order;
    // side by side at a corner: the one written first is the one inside
    at.sort((a, b) => (b.d - (hint?.get(b.r.number)?.across ?? 0) * 2) - (a.d - (hint?.get(a.r.number)?.across ?? 0) * 2));
    const placed: { d: number; n: number }[] = [];
    at.forEach((x, rank) => {
      if (x.d > straight && !wide.has(x.r.id)) wide.set(x.r.id, Math.min(9, Math.round(rank / 2.2)));
      const was = cur.get(x.r.id)!, want = wide.get(x.r.id) ?? 0;
      const free = (n: number, room: number) => !placed.some((p) => p.n === n && Math.abs(p.d - x.d) < room);
      let n = was;
      // one lane toward the wanted one, only into a clear gap
      const taken = (n: number) => at.some((o) => o !== x && cur.get(o.r.id) === n && Math.abs(o.d - x.d) < CLEAR + 2);
      if (want < was && free(was - 1, CLEAR + 2) && !taken(was - 1)) n = was - 1;
      else if (want > was) n = was + 1;
      while (!free(n, CLEAR)) n++;
      placed.push({ d: x.d, n });
      cur.set(x.r.id, n);
      const v = tier(n), l = last.get(x.r.id)!;
      if (v !== l.v) {
        const k = keys.get(x.r.id)!;
        if (k.at(-1)!.t < t - LANE_DT - 1e-6) k.push({ t: t - LANE_DT, v: l.v });
        k.push({ t, v });
      }
      last.set(x.r.id, { t, v });
    });
  }
  return keys;
}

export function generate(p: Project, track: Track): Project {
  const D = p.race.distanceM, runners = p.runners;
  if (!runners.length) return { ...p, cams: [] };
  const fin = finishTimes(runners, D / 16.6 + 1.2);
  const win = Math.min(...fin.values());
  const corners = cornerPoints(track, D).slice(-4);
  const orders = p.race.cornerOrders.map(parseCornerOrder).filter((m) => m.size);
  const byStyle = [...runners].sort((a, b) => STYLE_RANK[a.style] - STYLE_RANK[b.style] || (a.finish ?? 99) - (b.finish ?? 99) || a.number - b.number);
  const pos = new Map(runners.map((r) => [r.id, positions(r, { distance: D, fin: fin.get(r.id)!, win, corners, orders, styleRank: byStyle.indexOf(r) })]));

  const straight = D - Math.min(track.homestretch, D * 0.4);
  const end = Math.max(...fin.values()) + RUN_OUT.at(-1)![0];
  const lanes = laneKeys(runners, pos, end, straight, corners.map((d, k) => ({ d, order: orders[orders.length - corners.length + k] })).filter((h) => h.order));

  const half = Math.ceil(runners.length / 2);
  const out = runners.map((r): Runner => {
    const keys = pos.get(r.id)!, f = fin.get(r.id)!;
    const pose: PoseKey[] = [{ t: 0, p: "sit" }];
    const push = timeAt(keys, straight), whip = timeAt(keys, D - 300);
    if (push != null) pose.push({ t: push, p: "push" });
    if (whip != null && (r.finish ?? 99) <= half) pose.push({ t: whip, p: "whip" });
    if (f === win) pose.push({ t: f + 0.5, p: "fist" }, { t: f + 5.5, p: "pat" });
    else pose.push({ t: f + 1.2, p: "stand" });
    return { ...r, pos: keys, lane: lanes.get(r.id)!, pose: pose.sort((a, b) => a.t - b.t) };
  });

  const winner = runners.find((r) => fin.get(r.id) === win)!;
  const backStraight = corners.length >= 3 ? (corners.at(-3)! + corners.at(-2)!) / 2 : D / 2;
  const leadAt = (d: number) => Math.min(...out.map((r) => timeAt(r.pos, d) ?? Infinity));
  const base = { runner: null, fixed: false, yaw: 0, pitch: 0.3, dist: 40, off: [0, 0, 0] as [number, number, number] };
  const cams = ([
    { ...base, t: 0, kind: "front", blend: 0 },
    { ...base, t: 7, kind: "tv", blend: 2.5 },
    { ...base, t: leadAt(backStraight), kind: "top", blend: 3 },
    { ...base, t: leadAt(straight) - 4, kind: "tv", blend: 3 },
    { ...base, t: win + 1.5, kind: "chase", runner: winner.id, blend: 2 },
  ] satisfies CamKey[]).filter((c, i, a) => i === 0 || (Number.isFinite(c.t) && c.t > a[i - 1].t));
  return { ...p, runners: out, cams };
}
