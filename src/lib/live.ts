/**
 * What the OBS dock (#/dock) tells the player page (#/player): the camera, the graphics, the highlighted runners and
 * the playback speed, plus play / pause / seek commands; the player answers with where it is. Everything goes through
 * localStorage, whose `storage` event reaches the other page of the same browser (a dock and a browser source of OBS
 * share it), and keeps the settings when OBS restarts.
 */
import { useSyncExternalStore } from "react";
import { z } from "zod";
import { CamKey, Overlay } from "./model";

const KEY = "otamasing-race-sim:live", CMD = "otamasing-race-sim:cmd", STATUS = "otamasing-race-sim:status";  // legacy key, kept so saved data survives the talkmazing rebrand

export const Live = z.object({
  /** "track": the project's camera keys. */
  cam: z.union([z.literal("track"), CamKey.omit({ t: true, blend: true })]).default("track"),
  /** null: as the project has them. */
  overlay: Overlay.nullable().default(null),
  /** Runner ids under a beam of light, and how dark the rest gets while there are any (0 = not at all). */
  highlight: z.array(z.string()).default([]),
  dim: z.number().min(0).max(1).default(0.5),
  /** Radius of the beam at the ground, metres. */
  beam: z.number().min(1).max(6).default(2),
  rate: z.number().min(0.1).max(4).default(1),
});
export type Live = z.infer<typeof Live>;
export type Command = { type: "play" } | { type: "pause" } | { type: "seek"; t: number };
/** `turn`: the heading (radians) of what the camera follows, so the dock's trackpad can pan across the picture. */
export interface Status { t: number; playing: boolean; duration: number; turn: number }

const parse = <T>(key: string, read: (raw: unknown) => T): T => {
  try { return read(JSON.parse(localStorage.getItem(key) ?? "null")); } catch { return read(null); }
};
const readLive = () => parse(KEY, (raw) => { const r = Live.safeParse(raw ?? {}); return r.success ? r.data : Live.parse({}); });
const readStatus = () => parse<Status>(STATUS, (raw) => (raw as Status | null) ?? { t: 0, playing: false, duration: 0, turn: 0 });

let live = typeof localStorage === "undefined" ? Live.parse({}) : readLive();
let status: Status = typeof localStorage === "undefined" ? { t: 0, playing: false, duration: 0, turn: 0 } : readStatus();
const listeners = new Set<() => void>(), commands = new Set<(c: Command) => void>();
const emit = () => listeners.forEach((l) => l());

if (typeof window !== "undefined") {
  addEventListener("storage", (e) => {
    if (e.key === KEY) { live = readLive(); emit(); }
    else if (e.key === STATUS) { status = readStatus(); emit(); }
    else if (e.key === CMD && e.newValue) { try { const c = JSON.parse(e.newValue) as Command; commands.forEach((f) => f(c)); } catch { /* not a command */ } }
  });
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const useLive = () => useSyncExternalStore(subscribe, () => live);
export const useStatus = () => useSyncExternalStore(subscribe, () => status);
export function setLive(patch: Partial<Live>) {
  live = { ...live, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(live)); } catch { /* the player keeps its last settings */ }
  emit();
}
/** `n` makes every command a new value, so the same one twice in a row still fires the storage event. */
export const send = (c: Command) => { try { localStorage.setItem(CMD, JSON.stringify({ ...c, n: `${Date.now()}-${Math.random()}` })); } catch { /* nothing to do */ } };
export const onCommand = (f: (c: Command) => void) => { commands.add(f); return () => { commands.delete(f); }; };
export function setStatus(s: Status) {
  status = s;
  try { localStorage.setItem(STATUS, JSON.stringify(s)); } catch { /* the dock's seek bar stops following */ }
}
