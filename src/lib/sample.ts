/**
 * The sample project: Japan Cup 2026 (Tokyo 2400 m turf, 29 Nov 2026). Result, margins, corner orders and the
 * per-horse 200 m section times are the JRA's (result page and its lap-time sheet). Lanes from 16 s to 132 s are read by
 * eye off the position tracker in the JRA's race video (youtu.be/4rN15H8vj4Y), so they are close, not exact.
 */
import { generate } from "./generate";
import { durationOf, Project, type LaneKey, type Runner } from "./model";
import { laneAt, posAt } from "./motion";
import { VENUES } from "./venues";

/** number, draw, name, jockey, coat, silks, finish, margin, time, style, corners, 200 m section times */
const ROWS = [
  [1, 1, "Redentor", "Tom Marquand", "Dark Bay", "Carrot", 8, "hd", "2:23.5", "mid", "13-12-11-11", "13.5 12.0 12.0 11.9 12.0 12.0 12.1 11.9 11.5 11.2 11.5 11.9"],
  [2, 1, "Cosmo Kuranda", "Yuji Tannai", "Dark Bay", "Big Red", 15, "½", "2:24.9", "lead", "1-1-1-1", "12.5 11.1 11.6 11.8 11.9 12.1 12.1 12.0 11.7 12.0 12.7 13.4"],
  [3, 2, "Meisho Tabaru", "Yutaka Take", "Bay", "Meisho", 11, "nse", "2:24.1", "front", "2-2-2-2", "12.8 11.4 11.8 12.0 11.9 12.1 12.1 12.0 11.6 11.6 12.1 12.7"],
  [4, 2, "Croix du Nord", "Cristian Demuro", "Dark Bay", "Sunday", 5, "½", "2:23.2", "front", "3-3-3-3", "13.0 11.5 11.8 12.0 11.9 12.0 12.2 11.9 11.5 11.5 11.7 12.2"],
  [5, 3, "Shake Your Heart", "Yoshihiro Furukawa", "Chestnut", "Yoshida Chizu", 16, "1½", "2:25.1", "mid", "9-10-9-9", "13.3 12.0 11.9 11.9 12.0 12.0 12.0 12.1 11.4 11.5 12.1 12.9"],
  [6, 3, "Masquerade Ball", "Christophe Lemaire", "Dark Bay", "Shadai", 4, "½", "2:23.2", "front", "6-6-6-5", "13.1 11.7 11.8 12.0 11.9 12.0 12.1 12.0 11.5 11.4 11.6 12.1"],
  [7, 4, "Feiern Kranz", "Joao Moreira", "Bay", "Sunday", 12, "nk", "2:24.2", "back", "15-14-13-13", "13.6 12.2 12.1 11.9 12.0 12.0 12.0 11.8 11.5 11.2 11.7 12.2"],
  [8, 4, "Ombudsman", "William Buick", "Bay", "Godolphin", 1, "", "2:22.7", "mid", "7-7-7-7", "13.3 11.8 11.8 12.0 11.9 11.9 12.2 12.0 11.4 11.4 11.2 11.8"],
  [9, 5, "Calandagan", "Mickael Barzalona", "Bay", "Aga Khan", 2, "1½", "2:23.0", "mid", "11-11-11-11", "13.5 11.9 12.0 11.9 12.0 12.0 12.1 12.0 11.4 11.2 11.1 11.9"],
  [10, 5, "Minnie Hauk", "Ryan Moore", "Bay", "Coolmore 1", 9, "1¼", "2:23.7", "front", "5-5-5-5", "13.0 11.7 11.8 12.0 11.9 12.0 12.1 12.0 11.6 11.5 11.7 12.4"],
  [11, 6, "Wurttemberg", "Norihiro Yokoyama", "Bay", "Yoshida Teruya", 14, "2", "2:24.8", "back", "18-18-17-15", "14.1 12.4 12.4 12.2 11.8 12.1 11.5 11.3 11.6 11.5 11.7 12.2"],
  [12, 6, "Teao", "Luis Torres", "Grey", "Teao 2", 10, "2½", "2:24.1", "back", "14-14-15-15", "13.5 12.2 12.1 12.1 12.0 12.2 11.9 11.8 11.6 11.3 11.6 11.8"],
  [13, 7, "Urban Chic", "Alexis Pouchin", "Chestnut", "Silk", 18, "dist", "2:28.7", "back", "15-16-16-15", "13.8 12.2 12.1 12.0 12.0 12.2 11.8 11.8 11.5 11.6 12.5 15.2"],
  [14, 7, "Tagano Dude", "Mirco Demuro", "Bay", "Tagano", 7, "¾", "2:23.5", "mid", "7-7-7-7", "13.1 12.0 11.7 12.0 11.9 12.0 12.1 12.1 11.4 11.4 11.7 12.1"],
  [15, 7, "Excite Bio", "Kiwamu Ogino", "Bay", "Takeda Toshihisa", 17, "8", "2:26.4", "front", "3-3-3-3", "12.9 11.5 11.8 12.0 11.9 12.0 12.2 12.0 11.6 12.0 12.7 13.8"],
  [16, 8, "Danon Decile", "Keita Tosaki", "Chestnut", "Danox", 3, "½", "2:23.1", "back", "11-13-13-13", "13.3 12.0 12.2 12.0 12.0 12.1 12.1 11.8 11.6 11.0 11.2 11.8"],
  [17, 8, "Goliath", "Christophe Soumillon", "Bay", "Resolute Racing & Baron Philip von Ullmann", 6, "½", "2:23.3", "mid", "9-9-9-9", "13.4 11.9 11.8 11.9 11.9 12.1 12.1 12.0 11.4 11.2 11.4 12.2"],
  [18, 8, "Ethical Diamond", "Ryusei Sakai", "Bay", "H.O.S. Syndicate", 13, "1½", "2:24.5", "back", "17-17-17-18", "13.7 12.3 12.3 12.2 12.0 12.2 11.7 11.6 11.6 11.3 11.4 12.2"],
] as const;

/**
 * Horses out from the rail (0 = on it), horse number 1 to 18, at each race time: read off the tracker graphic of the
 * JRA video. The tracker is not shown after 132 s, so the lanes hold from there to the line.
 */
const LANES: [number, number[]][] = [
  [16, [0.7, 0.5, 1, 1.7, 0, 2.2, 1.3, 2.2, 2.2, 2.7, 3, 3, 3, 3.3, 3.5, 5, 3.1, 4]],
  [30, [0.2, 1.5, 0, 1.8, 0.8, 1, 0.8, 1.5, 1.8, 2.3, 1.3, 2.1, 3.5, 2.8, 3.1, 4.4, 3.6, 4.6]],
  [45, [0.3, 0.8, 0.7, 0.8, 0.3, 0.3, 0.5, 1.7, 2.1, 1.7, 0.8, 2.1, 2.1, 2.1, 2.5, 2.8, 2.3, 1.8]],
  [62, [1.3, 0.2, 1.5, 1.5, 1.3, 1.3, 1.3, 1.3, 3.5, 2.9, 2.2, 3.2, 3.5, 2.5, 2.9, 3.5, 3.2, 2.9]],
  [80, [0.4, 0, 1.3, 1.7, 0.4, 0.5, 0.7, 1.5, 1.8, 2.5, 4, 1.8, 0.4, 2.3, 3.1, 2.3, 2.5, 1.8]],
  [97, [0.2, 0.8, 1.1, 1.2, 0, 0.2, 1.5, 0.3, 1.8, 2.3, 4.2, 3.1, 0.8, 2.1, 2.6, 3.1, 1.8, 2.1]],
  [112, [1.3, 0.3, 0.5, 2.2, 0.2, 0.9, 1.5, 2.3, 3.5, 5.3, 4, 2.3, 0.8, 5.5, 3.2, 3.8, 1.8, 2.8]],
  [123, [5.7, 2.3, 1.7, 3.8, 0.8, 3.1, 0, 2.8, 6.1, 4.6, 5.4, 2.6, 0.5, 5.8, 2.1, 7.5, 1.2, 2.1]],
  [132, [3.8, 1.8, 0.7, 2.3, 1.1, 2.8, 0, 3.8, 5.5, 5, 4.4, 2.1, 0, 6.1, 1.5, 7.3, 0.2, 2.1]],
];
/** Metres from the rail of a horse on it, and metres per horse out. */
const RAIL = 0.8, ABREAST = 1.3;

export function japanCup2026(): Project {
  const runners = ROWS.map(([number, draw, name, jockey, coat, silks, finish, margin, time, style, corners, laps]) =>
    ({ id: `jc26-${number}`, number, draw, name, jockey, coat, silks, finish, margin, time, style, corners, laps }));
  const p = Project.parse({
    app: "otamasing-race-sim", version: 1, id: "japan-cup-2026", name: "Japan Cup 2026",
    race: {
      name: "Japan Cup", grade: "G1", date: "2026-11-29", venue: "tokyo", track: "turf", distanceM: 2400,
      cornerOrders: ["2-3(4,15)10,6(8,14)(5,17)(9,16)1,12(7,13)18-11", "2=3(4,15)10,6(8,14)17,5,9,1,16(7,12)13-18-11", "2=3(4,15)10,6(8,14)(5,17)(1,9)(7,16)-12,13(18,11)", "2=3(4,15)(6,10)(8,14)(5,17)(1,9)(7,16)(13,12,11)18"],
    },
    runners: runners as unknown as Runner[],
    note: "ผล ระยะห่าง ลำดับผ่านโค้ง และเวลาทุก 200 ม. ของม้าแต่ละตัวมาจาก JRA ส่วนเลนอ่านด้วยตาจากกราฟิกตำแหน่งในวิดีโอของ JRA (16–132 วินาที) จึงใกล้เคียงแต่ไม่เป๊ะ",
  });
  const venue = VENUES.find((v) => v.id === "tokyo")!;
  const made = generate(p, venue.tracks.find((t) => t.id === "turf")!);
  // the generated lanes cover the break from the stalls; the video's take over from the first reading
  const read = new Map(made.runners.map((r) => [r.id, [...r.lane.filter((k) => k.t < 6), ...LANES.map(([t, out]) => ({ t, v: RAIL + out[r.number - 1] * ABREAST }))]]));
  // readings by eye put some runners on top of each other: every half second, from the front back, one that would
  // touch a runner already placed moves out until it is clear
  const lanes = new Map<string, LaneKey[]>(made.runners.map((r) => [r.id, read.get(r.id)!.filter((k) => k.t < 6)]));
  for (let t = 6; t <= durationOf(made); t += 0.5) {
    const placed: { d: number; v: number }[] = [];
    for (const r of [...made.runners].sort((a, b) => posAt(b.pos, t).d - posAt(a.pos, t).d)) {
      const d = posAt(r.pos, t).d;
      let v = laneAt(read.get(r.id)!, t);
      while (placed.some((p) => Math.abs(p.d - d) < 3 && Math.abs(p.v - v) < 1.1)) v += 0.2;
      placed.push({ d, v });
      lanes.get(r.id)!.push({ t, v: Math.round(v * 10) / 10 });
    }
  }
  // keep only the keys needed to follow those lanes within 10 cm, so the timeline stays readable
  const thin = (keys: LaneKey[]) => {
    const out = [keys[0]];
    for (let a = 0; a < keys.length - 1;) {
      let b = a + 1;
      while (b + 1 < keys.length && keys.slice(a + 1, b + 1).every((k) => Math.abs(laneAt([keys[a], keys[b + 1]], k.t) - k.v) < 0.1)) b++;
      out.push(keys[b]);
      a = b;
    }
    return out;
  };
  return { ...made, runners: made.runners.map((r) => ({ ...r, lane: thin(lanes.get(r.id)!) })) };
}
