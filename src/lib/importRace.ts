/** Reading a file: this app's project file, or a race from the compact / intro broadcast JSON. */
import { generate } from "./generate";
import { COATS, MAX_RUNNERS, Project, uid, type Coat } from "./model";
import { findCourse, VENUES } from "./venues";

interface BroadcastRunner { number?: number; draw?: number; name?: string; jockey?: string; finish?: number | null; margin?: string; time?: string; scratched?: boolean }
interface BroadcastRace { name?: string; grade?: string; date?: string; round?: string; course?: string; surface?: string; distanceM?: number; runners?: BroadcastRunner[] }
interface BroadcastHorse { name?: string; coat?: string; silks?: string }

export type Loaded =
  | { kind: "project"; project: Project }
  | { kind: "races"; races: { label: string; build: () => Project }[] };

const trackOf = (p: Project) => VENUES.find((v) => v.id === p.race.venue)?.tracks.find((t) => t.id === p.race.track);

function fromRace(race: BroadcastRace, horses: BroadcastHorse[]): Project {
  const found = findCourse(race.course ?? "", race.surface ?? "Turf", race.distanceM ?? null);
  if (!found) throw new Error(`ยังไม่มีสนาม "${race.course ?? ""}" ในระบบ (มี: ${VENUES.map((v) => v.name.replace(" Racecourse", "")).join(", ")})`);
  const byName = new Map(horses.map((h) => [h.name, h]));
  const runners = (race.runners ?? []).filter((r) => !r.scratched && r.name).slice(0, MAX_RUNNERS).map((r, i) => {
    const h = byName.get(r.name);
    return {
      id: uid(), number: r.number ?? i + 1, draw: r.draw ?? r.number ?? i + 1, name: r.name!, jockey: r.jockey ?? "",
      coat: (h?.coat && h.coat in COATS ? h.coat : "Bay") as Coat, silks: h?.silks ?? "",
      finish: r.finish ?? null, margin: r.margin ?? "", time: r.time ?? "",
    };
  });
  const p = Project.parse({
    app: "otamasing-race-sim", version: 1, id: uid(), name: [race.name, race.date].filter(Boolean).join(" ") || "เรสใหม่",
    race: { name: race.name ?? "", grade: race.grade ?? "", date: race.date ?? "", venue: found.venue.id, track: found.track.id, distanceM: race.distanceM ?? 2000 },
    runners,
  });
  return generate(p, found.track);
}

/** What a JSON text holds. Throws an Error with a Thai message when it is neither kind of file. */
export function load(text: string): Loaded {
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error("ไฟล์นี้ไม่ใช่ JSON"); }
  const o = data as { app?: string; races?: BroadcastRace[]; horses?: BroadcastHorse[]; runners?: unknown };
  if (o?.app === "otamasing-race-sim") {
    const r = Project.safeParse(data);
    if (!r.success) throw new Error(`ไฟล์โปรเจกต์ไม่ถูกต้อง: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}`);
    if (!trackOf(r.data)) throw new Error("ไฟล์โปรเจกต์อ้างถึงสนามที่ไม่มีในระบบ");
    return { kind: "project", project: r.data };
  }
  const races = Array.isArray(o?.races) ? o.races : Array.isArray(o?.runners) ? [o as BroadcastRace] : [];
  const usable = races.filter((r) => Array.isArray(r.runners) && r.runners.length);
  if (!usable.length) throw new Error("ไม่พบเรสที่มีรายชื่อม้าในไฟล์นี้");
  return { kind: "races", races: usable.map((r) => ({ label: [r.course, r.round, r.name].filter(Boolean).join(" · "), build: () => fromRace(r, o.horses ?? []) })) };
}
