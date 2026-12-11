/** The project file: one race, its runners with their keyframes, the camera track and the on-screen graphics. */
import { z } from "zod";

export const COATS = {
  Bay: { th: "Bay (鹿毛)", body: "#8A4B22", points: "#1B1412" },
  "Dark Bay": { th: "Dark Bay (黒鹿毛)", body: "#4B2716", points: "#120D0C" },
  Brown: { th: "Brown (青鹿毛)", body: "#2F1E16", points: "#0E0A0A" },
  Black: { th: "Black (青毛)", body: "#16141A", points: "#08070A" },
  Chestnut: { th: "Chestnut (栗毛)", body: "#B65A26", points: "#A04E20" },
  "Dark Chestnut": { th: "Dark Chestnut (栃栗毛)", body: "#7A3518", points: "#6A2C14" },
  Grey: { th: "Grey (芦毛)", body: "#A5A7AA", points: "#5C5F66" },
  White: { th: "White (白毛)", body: "#F2F0EA", points: "#E4E0D6" },
} as const;
export type Coat = keyof typeof COATS;
const COAT_KEYS = Object.keys(COATS) as [Coat, ...Coat[]];

export const FACES = { none: "ไม่มี", star: "ดาว (หน้าผาก)", stripe: "แถบ", blaze: "พาดหน้า" } as const;
export type Face = keyof typeof FACES;

/** Jockey pose presets: riding ones and celebrations past the post. */
export const POSES = {
  sit: { th: "นั่งนิ่งคุมม้า", group: "ride" },
  hold: { th: "ดึงบังเหียน", group: "ride" },
  push: { th: "เร่ง / ไล่มือ", group: "ride" },
  whip: { th: "ฟาดแส้", group: "ride" },
  look: { th: "หันมองหลัง", group: "ride" },
  fist: { th: "ชูกำปั้น", group: "win" },
  whipUp: { th: "ชูแส้", group: "win" },
  wave: { th: "โบกมือ", group: "win" },
  stand: { th: "ยืนบนโกลน", group: "win" },
  pat: { th: "ตบคอม้า", group: "win" },
} as const;
export type Pose = keyof typeof POSES;
const POSE_KEYS = Object.keys(POSES) as [Pose, ...Pose[]];

export const STYLES = { lead: "หนี (逃げ)", front: "ตามหน้า (先行)", mid: "กลางฝูง (差し)", back: "ตามท้าย (追込)" } as const;
export type Style = keyof typeof STYLES;

export const CAM_KINDS = { tv: "ข้างสนาม (ทีวี)", front: "ด้านหน้า", top: "มุมบน", jockey: "มุมจ็อกกี้", chase: "ตามหลังม้า", free: "กำหนดเอง" } as const;
export type CamKind = keyof typeof CAM_KINDS;
export const CAM_ORDER: CamKind[] = ["tv", "front", "top", "jockey", "chase"];

export const MAX_RUNNERS = 18;
const num = z.number().finite();

/** Distance run (m from the start) at a time (s from the gates opening). */
export const PosKey = z.object({ t: num, d: num });
/** Metres out from the inner rail. */
export const LaneKey = z.object({ t: num, v: num });
export const PoseKey = z.object({ t: num, p: z.enum(POSE_KEYS) });
export type PosKey = z.infer<typeof PosKey>;
export type LaneKey = z.infer<typeof LaneKey>;
export type PoseKey = z.infer<typeof PoseKey>;

export const Runner = z.object({
  id: z.string(),
  number: z.number().int().min(1).max(99),
  draw: z.number().int().min(1).max(99),
  name: z.string(),
  jockey: z.string().default(""),
  coat: z.enum(COAT_KEYS).default("Bay"),
  face: z.enum(["none", "star", "stripe", "blaze"]).default("none"),
  /** White socks: fore left, fore right, hind left, hind right. */
  socks: z.tuple([z.boolean(), z.boolean(), z.boolean(), z.boolean()]).default([false, false, false, false]),
  silks: z.string().default(""),
  finish: z.number().int().min(1).nullable().default(null),
  /** Margin to the horse in front as race cards write it ("1½", "hd", "nk"), and the time ("2:22.7"). */
  margin: z.string().default(""),
  time: z.string().default(""),
  style: z.enum(["lead", "front", "mid", "back"]).default("mid"),
  /** Positions at the corners ("3-3-2-1"), optional. */
  corners: z.string().default(""),
  /** Section times in seconds, one per 200 m from the start ("13.3 11.8 ..."), optional: the exact pace of this runner. */
  laps: z.string().default(""),
  pos: z.array(PosKey).default([]),
  lane: z.array(LaneKey).default([]),
  pose: z.array(PoseKey).default([]),
});
export type Runner = z.infer<typeof Runner>;

/**
 * A camera keyframe. Presets follow the field (`runner` null) or one runner; "free" orbits `off` metres from that
 * anchor at yaw/pitch/dist. `blend` seconds of gliding in from the camera before it (0 = cut).
 */
export const CamKey = z.object({
  t: num,
  kind: z.enum(["tv", "front", "top", "jockey", "chase", "free"]),
  runner: z.string().nullable().default(null),
  /** "free" only: the anchor is a fixed point of the course (off = world metres) instead of the field or a runner. */
  fixed: z.boolean().default(false),
  yaw: num.default(0),
  pitch: num.default(0.3),
  dist: num.default(40),
  off: z.tuple([num, num, num]).default([0, 0, 0]),
  blend: num.min(0).default(0),
});
export type CamKey = z.infer<typeof CamKey>;
export type CamSpec = Omit<CamKey, "t" | "blend">;

export const RANKING_STYLES = { list: "รายชื่อด้านซ้าย", tracker: "แถบติดตามตำแหน่ง", cards: "การ์ดเรียงแถว (สปรินต์)" } as const;
export type RankingStyle = keyof typeof RANKING_STYLES;
export const Overlay = z.object({
  title: z.boolean().default(true), clock: z.boolean().default(true), ranking: z.boolean().default(true), tags: z.boolean().default(true),
  /** The leader's speed and the course map, bottom right. */
  speed: z.boolean().default(true), map: z.boolean().default(true),
  rankingStyle: z.enum(["list", "tracker", "cards"]).default("list"),
});
/** The on/off graphics, in the order the editor and the dock list them. */
export const OVERLAY_TOGGLES = [["title", "ชื่อเรส"], ["clock", "เวลา + ระยะที่เหลือ"], ["ranking", "อันดับขณะวิ่ง"], ["speed", "ความเร็วขณะวิ่ง"], ["map", "แผนที่สนาม"], ["tags", "ป้ายเบอร์เหนือม้า"]] as const;
export type Overlay = z.infer<typeof Overlay>;

export const Project = z.object({
  app: z.literal("otamasing-race-sim"), // legacy id in saved projects and .race.json files, kept so they still load after the talkmazing rebrand
  version: z.literal(1),
  id: z.string(),
  name: z.string(),
  race: z.object({
    name: z.string().default(""),
    grade: z.string().default(""),
    date: z.string().default(""),
    venue: z.string(),
    track: z.string(),
    distanceM: z.number().int().min(800).max(4000),
    /** Running order at each corner as the JRA writes it ("2-3(4,15)10,6"), one line per corner; brackets = side by side. */
    cornerOrders: z.array(z.string()).default([]),
  }),
  /** Jockey caps: the JRA bracket colour of the draw, or the main colour of the silks. */
  capMode: z.enum(["jra", "silks"]).default("jra"),
  runners: z.array(Runner).max(MAX_RUNNERS),
  cams: z.array(CamKey).default([]),
  overlay: Overlay.default({}),
  note: z.string().default(""),
});
export type Project = z.infer<typeof Project>;

export const uid = () => Math.random().toString(36).slice(2, 10);

/** Seconds of a race time as written ("2:22.7", "59.8"); null when it is not one. */
export function parseTime(s: string): number | null {
  const m = s.trim().match(/^(?:(\d+):)?(\d{1,2}(?:\.\d+)?)$/);
  return m ? (Number(m[1] ?? 0) * 60 + Number(m[2])) : null;
}
export function formatTime(sec: number, digits = 1): string {
  const s = Math.max(0, sec), m = Math.floor(s / 60), r = s - m * 60;
  return `${m}:${r.toFixed(digits).padStart(digits ? 3 + digits : 2, "0")}`;
}

const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };
const WORDS: Record<string, number> = { nse: 0.05, nose: 0.05, ns: 0.05, shd: 0.1, sh: 0.1, hd: 0.2, head: 0.2, nk: 0.3, neck: 0.3, dh: 0, dist: 30, ds: 30 };
/** A margin in lengths ("1½" 1.5, "hd" 0.2, "3/4" 0.75); null when it is empty or not a margin. */
export function parseMargin(s: string): number | null {
  const x = s.trim().toLowerCase();
  if (!x) return null;
  if (x in WORDS) return WORDS[x];
  const m = x.match(/^(\d+)?\s*(?:([½¼¾])|(\d)\/(\d))?$/);
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  return Number(m[1] ?? 0) + (m[2] ? FRACTIONS[m[2]] : m[3] ? Number(m[3]) / Number(m[4]) : 0);
}

/** The time of the last keyframe of any runner: the length of the scene. */
export const durationOf = (p: Pick<Project, "runners">) => Math.max(10, ...p.runners.map((r) => r.pos.at(-1)?.t ?? 0));
