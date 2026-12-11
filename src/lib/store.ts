/** Projects in the browser's storage, the active one, and undo / redo of its edits. */
import { useSyncExternalStore } from "react";
import { Project } from "./model";
import { japanCup2026 } from "./sample";

export const STORAGE_KEY = "otamasing-race-sim:v1"; // legacy key, kept so saved data survives the talkmazing rebrand
export interface State { projects: Project[]; activeId: string }

function read(): State {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as { projects?: unknown[]; activeId?: string } | null;
    const projects = (raw?.projects ?? []).flatMap((p) => { const r = Project.safeParse(p); return r.success ? [r.data] : []; });
    if (projects.length) return { projects, activeId: projects.some((p) => p.id === raw?.activeId) ? raw!.activeId! : projects[0].id };
  } catch { /* unreadable storage: start from the sample */ }
  const sample = japanCup2026();
  const seeded = { projects: [sample], activeId: sample.id };
  // saved at once, so the player page in another tab has it too
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded)); } catch { /* shown on the first edit */ }
  return seeded;
}

let state: State = typeof localStorage === "undefined" ? { projects: [], activeId: "" } : read();
let saveError = false;
const listeners = new Set<() => void>();
const undo: Project[] = [], redo: Project[] = [];
/** Edits within this many ms of the last one with the same tag fold into one undo step (a drag, typing). */
const FOLD_MS = 800;
let lastTag = "", lastAt = 0;

function commit(next: State) {
  state = next;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); saveError = false; } catch { saveError = true; }
  listeners.forEach((l) => l());
}

export const getState = () => state;
export const active = (s = state) => s.projects.find((p) => p.id === s.activeId) ?? s.projects[0];
export const saveFailed = () => saveError;

/** Change the active project. `tag` groups quick successive edits of one thing into a single undo step. */
export function edit(fn: (p: Project) => Project, tag = "") {
  const cur = active(), next = fn(cur);
  if (next === cur) return;
  const now = Date.now();
  if (!(tag && tag === lastTag && now - lastAt < FOLD_MS)) { undo.push(cur); if (undo.length > 100) undo.shift(); }
  lastTag = tag; lastAt = now;
  redo.length = 0;
  commit({ ...state, projects: state.projects.map((p) => (p.id === cur.id ? next : p)) });
}
const swap = (from: Project[], to: Project[]) => {
  const p = from.pop();
  if (!p) return;
  to.push(active());
  lastTag = "";
  commit({ ...state, projects: state.projects.map((x) => (x.id === p.id ? p : x)) });
};
export const undoEdit = () => swap(undo, redo);
export const redoEdit = () => swap(redo, undo);
export const canUndo = () => undo.length > 0;
export const canRedo = () => redo.length > 0;

const clearHistory = () => { undo.length = 0; redo.length = 0; lastTag = ""; };
export function setActive(id: string) { clearHistory(); commit({ ...state, activeId: id }); }
/** Adds a project (replacing one with the same id) and opens it. */
export function addProject(p: Project) {
  clearHistory();
  commit({ projects: [...state.projects.filter((x) => x.id !== p.id), p], activeId: p.id });
}
export function removeProject(id: string) {
  clearHistory();
  const projects = state.projects.filter((p) => p.id !== id);
  if (!projects.length) projects.push(japanCup2026());
  commit({ projects, activeId: projects.some((p) => p.id === state.activeId) ? state.activeId : projects[0].id });
}

// another tab (the editor) saved: the player page follows
if (typeof window !== "undefined") {
  addEventListener("storage", (e) => {
    if (e.key !== STORAGE_KEY) return;
    state = read();
    listeners.forEach((l) => l());
  });
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useStore = () => useSyncExternalStore(subscribe, getState);
export const useProject = () => active(useStore());
