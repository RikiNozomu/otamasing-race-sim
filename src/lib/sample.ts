/**
 * The sample project: Japan Cup 2026 (Tokyo 2400 m turf, 29 Nov 2026). Result, margins, corner orders and the
 * per-horse 200 m section times are the JRA's (result page and its lap-time sheet); lanes are estimated.
 */
import { generate } from "./generate";
import { Project, type Runner } from "./model";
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
  [17, 8, "Goliath", "Christophe Soumillon", "Bay", "Goliath 2", 6, "½", "2:23.3", "mid", "9-9-9-9", "13.4 11.9 11.8 11.9 11.9 12.1 12.1 12.0 11.4 11.2 11.4 12.2"],
  [18, 8, "Ethical Diamond", "Ryusei Sakai", "Bay", "Ethical Diamond", 13, "1½", "2:24.5", "back", "17-17-17-18", "13.7 12.3 12.3 12.2 12.0 12.2 11.7 11.6 11.6 11.3 11.4 12.2"],
] as const;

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
    note: "ผล ระยะห่าง ลำดับผ่านโค้ง และเวลาทุก 200 ม. ของม้าแต่ละตัวมาจาก JRA ส่วนเลนเป็นค่าประมาณ",
  });
  const venue = VENUES.find((v) => v.id === "tokyo")!;
  return generate(p, venue.tracks.find((t) => t.id === "turf")!);
}
