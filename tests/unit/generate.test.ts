import { describe, expect, it } from "vitest";
import { cornerPoints, finishTimes, generate, parseCornerOrder } from "../../src/lib/generate";
import { load } from "../../src/lib/importRace";
import { durationOf, parseMargin, parseTime, Project } from "../../src/lib/model";
import { clashes, orderAt, posAt, timeAt } from "../../src/lib/motion";
import { CoursePath } from "../../src/lib/path";
import { japanCup2026 } from "../../src/lib/sample";
import { VENUES } from "../../src/lib/venues";

const tokyo = VENUES.find((v) => v.id === "tokyo")!, turf = tokyo.tracks.find((t) => t.id === "turf")!;

describe("reading a result", () => {
  it("parses times and margins", () => {
    expect(parseTime("2:22.7")).toBeCloseTo(142.7);
    expect(parseTime("59.8")).toBeCloseTo(59.8);
    expect(parseTime("abc")).toBeNull();
    expect(parseMargin("1½")).toBe(1.5);
    expect(parseMargin("3/4")).toBe(0.75);
    expect(parseMargin("hd")).toBe(0.2);
    expect(parseMargin("")).toBeNull();
  });
  it("reads a JRA corner line", () => {
    const m = parseCornerOrder("2-3(4,15)10");
    expect(m.get(2)).toEqual({ rank: 1, across: 0 });
    expect(m.get(15)).toEqual({ rank: 3, across: 1 });
    expect(m.get(10)).toEqual({ rank: 5, across: 0 });
  });
  it("finds the four corners of the Japan Cup", () => {
    expect(cornerPoints(turf, 2400).map(Math.round)).toEqual([451, 723, 1483, 1758]);
  });
});

describe("Japan Cup 2026 sample", () => {
  const p = japanCup2026();
  it("finishes in the official order with the official times", () => {
    const order = orderAt(p.runners, durationOf(p), 2400).map((r) => r.number);
    expect(order).toEqual([8, 9, 16, 6, 4, 17, 14, 1, 10, 12, 3, 7, 18, 11, 2, 5, 15, 13]);
    const fin = finishTimes(p.runners, 0);
    for (const r of p.runners) {
      const t = timeAt(r.pos, 2400)!;
      expect(t).toBeCloseTo(fin.get(r.id)!, 2);
      expect(Math.floor(t * 10 + 1e-6) / 10).toBeCloseTo(parseTime(r.time)!, 5);
    }
  });
  it("follows the section times: #2 leads at 1000 m in 58.9", () => {
    expect(orderAt(p.runners, 58.9, 2400)[0].number).toBe(2);
    expect(timeAt(p.runners.find((r) => r.number === 2)!.pos, 1000)).toBeCloseTo(58.9, 0);
  });
  it("never runs backwards", () => {
    for (const r of p.runners) for (let t = 0, last = -1; t < durationOf(p); t += 0.25) {
      const d = posAt(r.pos, t).d;
      expect(d).toBeGreaterThanOrEqual(last - 1e-6);
      last = d;
    }
  });
  it("keeps side-by-side runners in different lanes at the lane keys", () => {
    for (const r of p.runners) expect(r.lane.length).toBeGreaterThan(4);
    expect(clashes(p.runners, durationOf(p)).filter((c) => c.t > 20).length).toBeLessThan(5);
    // lanes read off the video stay in the real spread of the field until the line (pulling up after it, they fan out)
    expect(Math.max(...p.runners.flatMap((r) => r.lane.filter((k) => k.t > 20 && k.t < 142).map((k) => k.v)))).toBeLessThan(14);
  });
  it("round-trips through the project file", () => {
    const again = load(JSON.stringify(p));
    expect(again.kind === "project" && again.project).toEqual(p);
  });
});

describe("a result without section times", () => {
  it("ends on the finishing order and margins", () => {
    const p = Project.parse({
      app: "otamasing-race-sim", version: 1, id: "x", name: "x", race: { venue: "tokyo", track: "turf", distanceM: 1600 },
      runners: [
        { id: "a", number: 1, draw: 1, name: "A", finish: 2, margin: "1½", style: "lead" },
        { id: "b", number: 2, draw: 2, name: "B", finish: 1, time: "1:33.0", style: "back" },
        { id: "c", number: 3, draw: 3, name: "C", finish: 3, margin: "nk", corners: "2-2" },
      ],
    });
    const g = generate(p, turf);
    expect(orderAt(g.runners, durationOf(g), 1600).map((r) => r.id)).toEqual(["b", "a", "c"]);
    expect(timeAt(g.runners[1].pos, 1600)).toBeCloseTo(93, 2);
    expect(timeAt(g.runners[0].pos, 1600)! - 93).toBeCloseTo(0.24, 2);
    // the leader leads early, the closer is last
    expect(orderAt(g.runners, 40, 1600).map((r) => r.id)).toEqual(["a", "c", "b"]);
    expect(g.cams.length).toBeGreaterThan(2);
  });
});

describe("course path", () => {
  it("puts the finish at the post and runs the official lap", () => {
    const path = new CoursePath(tokyo, turf, 2400);
    const a = path.at(2400, 13), b = path.at(2400 + turf.length, 13);
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(0.5);
    // 100 m along the track is about 100 m in the world
    const c = path.at(2300, 13);
    expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeGreaterThan(95);
    expect(Math.hypot(a.x - c.x, a.z - c.z)).toBeLessThan(105);
    // the rail side is inside the loop: nearer the middle of the course
    const rail = path.at(1200, 0), out = path.at(1200, 20);
    expect(Math.hypot(rail.x - 60, rail.z)).toBeLessThan(Math.hypot(out.x - 60, out.z));
  });
});
