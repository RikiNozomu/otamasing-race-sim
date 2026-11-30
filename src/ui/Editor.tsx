/**
 * The editor: top bar, left panel (race / runners / files), the 3D view, the keyframe inspector and the timeline.
 * Below 1280 px (tablets) the two side panels are drawers opened from the top bar, so the view and timeline keep the room.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { addCam, deleteKey, type Sel } from "../lib/edits";
import { CAM_ORDER } from "../lib/model";
import { canRedo, canUndo, edit, redoEdit, saveFailed, undoEdit, useProject, useStore } from "../lib/store";
import { DEFAULT_VIEW, type Engine } from "../three/engine";
import { ExportDialog } from "./ExportDialog";
import { watchInput } from "./input";
import { Inspector } from "./Inspector";
import { FilesPanel, RacePanel, RunnersPanel } from "./panels";
import { CHANNEL, type Remote } from "./Player";
import { Timeline } from "./Timeline";
import { Viewport } from "./Viewport";

const TABS = [["race", "เรส"], ["runners", "ม้า"], ["files", "ไฟล์"]] as const;
type Tab = (typeof TABS)[number][0];
const typing = (e: KeyboardEvent) => e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));

export function Editor() {
  const project = useProject();
  useStore();
  const [engine, setEngine] = useState<Engine | null>(null);
  const [sel, setSel] = useState<Sel | null>(null);
  const [runner, setRunner] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("race");
  const [drawer, setDrawer] = useState<null | "left" | "right">(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => watchInput(), []);
  // another project: its keys and runners are not these
  useEffect(() => { setSel(null); setRunner(null); }, [project.id]);
  useEffect(() => { engine?.select(runner); }, [engine, runner]);
  useEffect(() => { (window as unknown as { __engine?: Engine | null }).__engine = engine; }, [engine]);

  const pickRunner = useCallback((id: string | null) => setRunner(id), []);
  const pickKey = (s: Sel | null) => { setSel(s); if (s && s.kind !== "cam") setRunner(s.runner); };
  const addCamera = useCallback(() => {
    if (!engine) return;
    const spec = engine.cam === "track" ? engine.freeCam() : engine.cam;
    if (!spec) return;
    let made: Sel | null = null;
    edit((p) => { const got = addCam(p, engine.t, spec); made = got.sel; return got.project; });
    setSel(made);
  }, [engine]);

  // the player page in another tab follows play, pause and scrubbing
  useEffect(() => {
    if (!engine) return;
    const ch = new BroadcastChannel(CHANNEL);
    let playing = engine.playing, t = engine.t;
    const off = engine.on(() => {
      const send = (m: Remote) => ch.postMessage(m);
      if (engine.playing !== playing) { playing = engine.playing; if (playing) { send({ type: "seek", t: engine.t }); send({ type: "play" }); } else send({ type: "pause" }); }
      else if (!playing && engine.t !== t) send({ type: "seek", t: engine.t });
      t = engine.t;
    });
    return () => { off(); ch.close(); };
  }, [engine]);

  const state = useRef({ sel, engine, addCamera });
  state.current = { sel, engine, addCamera };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const { sel, engine, addCamera } = state.current, k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && !typing(e) && (k === "z" || k === "y")) { e.preventDefault(); if (k === "y" || e.shiftKey) redoEdit(); else undoEdit(); return; }
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || !engine || document.querySelector("[role=dialog]")) return;
      const preset = CAM_ORDER[Number(k) - 1];
      if (k === " ") { e.preventDefault(); if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur(); engine.toggle(); }
      else if (k === "," || k === ".") { engine.pause(); engine.seek(Math.round(engine.t * 30 + (k === "." ? 1 : -1)) / 30); }
      else if (k === "0") engine.setCam("track");
      else if (preset) engine.setCam({ ...DEFAULT_VIEW, kind: preset, runner: preset === "jockey" || preset === "chase" ? engine.selected : null });
      else if (k === "c") addCamera();
      else if (k === "r") engine.setCam(DEFAULT_VIEW);
      else if (k === "f" && engine.selected) engine.setCam({ ...DEFAULT_VIEW, runner: engine.selected });
      else if ((k === "delete" || k === "backspace") && sel && sel.i > 0) { edit((p) => deleteKey(p, sel)); setSel(null); }
      else if (k === "escape") setDrawer(null);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);

  const side = (which: "left" | "right") =>
    `${drawer === which ? "flex" : "hidden"} absolute inset-y-0 z-30 w-[340px] max-w-[88vw] flex-col overflow-hidden border-line bg-panel shadow-[0_0_40px_rgb(0_0_0/.6)] xl:static xl:flex xl:shadow-none ${which === "left" ? "left-0 border-r xl:w-[320px]" : "right-0 border-l xl:w-[280px]"}`;

  return (
    <div className="flex h-dvh flex-col" data-testid="editor">
      <header className="flex items-center gap-2 border-b border-line bg-panel px-2 py-1.5">
        <button type="button" className={`btn xl:hidden ${drawer === "left" ? "btn-on" : ""}`} data-testid="drawer-left" onClick={() => setDrawer(drawer === "left" ? null : "left")}>ตั้งค่า</button>
        <span className="font-display text-[20px] font-extrabold tracking-[.04em] text-yellow">RACE SIM</span>
        <span className="min-w-0 flex-1 truncate text-[14px]" data-testid="title">{project.name}</span>
        <span className={`text-[12px] ${saveFailed() ? "text-yellow" : "text-ink-muted"}`} data-testid="save-state">{saveFailed() ? "บันทึกลงเบราว์เซอร์ไม่ได้ กรุณาบันทึกไฟล์โปรเจกต์" : "บันทึกอัตโนมัติแล้ว"}</span>
        <button type="button" className="btn" data-testid="undo" disabled={!canUndo()} title="ย้อนกลับ (Ctrl+Z)" onClick={undoEdit}>↶ Undo</button>
        <button type="button" className="btn" data-testid="redo" disabled={!canRedo()} title="ทำซ้ำ (Ctrl+Y)" onClick={redoEdit}>↷ Redo</button>
        <button type="button" className="btn btn-primary max-md:hidden" data-testid="export-top" disabled={!engine} onClick={() => setExporting(true)}>ส่งออก MP4</button>
        <button type="button" className={`btn xl:hidden ${drawer === "right" ? "btn-on" : ""}`} data-testid="drawer-right" onClick={() => setDrawer(drawer === "right" ? null : "right")}>Keyframe</button>
      </header>
      <div className="relative flex min-h-0 flex-1">
        <aside className={side("left")} data-testid="left-panel">
          <div className="flex border-b border-line" role="tablist">
            {TABS.map(([id, th]) => (
              <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`tab-${id}`} onClick={() => setTab(id)}
                className={`flex-1 border-b-2 py-2 font-display text-[16px] font-bold touch:py-3 ${tab === id ? "border-yellow text-yellow" : "border-transparent text-ink-muted"}`}>{th}</button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto">
            {tab === "race" && <RacePanel project={project} />}
            {tab === "runners" && <RunnersPanel project={project} runner={runner} onRunner={pickRunner} />}
            {tab === "files" && <FilesPanel project={project} onExport={() => setExporting(true)} />}
          </div>
        </aside>
        <Viewport project={project} engine={engine} onEngine={setEngine} onSelect={pickRunner} onAddCam={addCamera} />
        <aside className={side("right")} data-testid="right-panel">
          <div className="min-h-0 flex-1 overflow-auto"><Inspector project={project} engine={engine} sel={sel} onSel={pickKey} runner={runner} /></div>
        </aside>
        {drawer && <button type="button" aria-label="ปิดแผง" className="absolute inset-0 z-20 bg-black/40 xl:hidden" onClick={() => setDrawer(null)} />}
      </div>
      <Timeline project={project} engine={engine} sel={sel} onSel={pickKey} runner={runner} onRunner={pickRunner} />
      {exporting && engine && <ExportDialog project={project} engine={engine} onClose={() => setExporting(false)} />}
    </div>
  );
}
