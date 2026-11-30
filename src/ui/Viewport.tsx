/** The 3D picture with its camera controls and the transport (play, time, speed). */
import { useEffect, useRef, useState } from "react";
import { CAM_KINDS, CAM_ORDER, formatTime, type CamKind, type Project } from "../lib/model";
import { DEFAULT_VIEW, type Engine } from "../three/engine";
import { attachControls } from "./controls";
import { isPalm } from "./input";
import { Stage } from "./Stage";
import { useEngine } from "./useEngine";

const RATES = [0.25, 0.5, 1, 2];

/** A thumb stick for touch and pen: moves the camera like W A S D. */
function Stick({ engine }: { engine: Engine }) {
  const knob = useRef<HTMLDivElement>(null);
  const v = useRef({ x: 0, y: 0 });
  useEffect(() => {
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const { x, y } = v.current, c = engine.freeCam();
      if ((!x && !y) || !c) return;
      const m = engine.view.camera.matrixWorld.elements, k = Math.max(6, c.dist * 0.7) * dt;
      // camera right (column 0) and forward (minus column 2), flattened onto the ground
      const rl = Math.hypot(m[0], m[2]) || 1, fl = Math.hypot(m[8], m[10]) || 1;
      const dx = (m[0] / rl) * x * k + (-m[8] / fl) * -y * k, dz = (m[2] / rl) * x * k + (-m[10] / fl) * -y * k;
      engine.setCam({ ...c, off: [c.off[0] + dx, c.off[1], c.off[2] + dz] });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [engine]);
  const set = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    v.current = { x, y };
    if (knob.current) knob.current.style.transform = `translate(${x * 26}px, ${y * 26}px)`;
  };
  const end = () => { v.current = { x: 0, y: 0 }; if (knob.current) knob.current.style.transform = ""; };
  return (
    <div data-testid="stick" aria-label="เลื่อนกล้อง" className="absolute bottom-3 left-3 hidden size-24 touch-none items-center justify-center rounded-full border border-white/40 bg-black/35 touch:flex"
      onPointerDown={(e) => { if (isPalm(e)) return; e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); set(e); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) set(e); }} onPointerUp={end} onPointerCancel={end}>
      <div ref={knob} className="size-10 rounded-full bg-white/80" />
    </div>
  );
}

export function Viewport({ project, engine, onEngine, onSelect, onAddCam }: {
  project: Project; engine: Engine | null; onEngine: (e: Engine | null) => void; onSelect: (id: string | null) => void; onAddCam: () => void;
}) {
  const playing = useEngine(engine, (e) => e.playing, false);
  const rate = useEngine(engine, (e) => e.rate, 1);
  const time = useEngine(engine, (e) => Math.floor(e.t * 10) / 10, 0);
  const camKind = useEngine(engine, (e) => (e.cam === "track" ? "track" : e.cam.kind), "track");
  const dist = useEngine(engine, (e) => (e.cam !== "track" && e.cam.kind === "free" ? Math.round(e.cam.dist) : 0), 0);
  const fps = useEngine(engine, (e) => e.fps, 0);
  const pad = useRef<HTMLDivElement>(null);
  const [help, setHelp] = useState(false);

  useEffect(() => (engine && pad.current ? attachControls(pad.current, engine, onSelect) : undefined), [engine, onSelect]);

  const preset = (kind: CamKind) => engine?.setCam({ ...DEFAULT_VIEW, kind, runner: kind === "jockey" || kind === "chase" ? engine.selected : null });
  const zoomTo = (d: number) => { const c = engine?.freeCam(); if (c) engine!.setCam({ ...c, dist: d }); };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <Stage project={project} onEngine={onEngine}>
          <div ref={pad} data-testid="camera-pad" className="absolute inset-0 touch-none" />
          {engine && <Stick engine={engine} />}
          {camKind !== "track" && (
            <label className="absolute top-1/2 right-2 hidden -translate-y-1/2 flex-col items-center gap-1 bg-black/35 px-1 py-2 text-[11px] touch:flex">
              ซูม
              <input type="range" min={3} max={400} value={Math.min(400, dist || 40)} onChange={(e) => zoomTo(Number(e.target.value))} aria-label="ซูม" data-testid="zoom"
                className="h-40 w-8 [direction:rtl] [writing-mode:vertical-lr]" />
            </label>
          )}
        </Stage>
        {help && (
          <div className="absolute top-2 right-2 z-10 max-w-[340px] border border-line bg-panel/95 p-3 text-[12px] leading-relaxed" data-testid="camera-help">
            <p className="panel-title mb-1">การควบคุมกล้อง</p>
            <p><b>เมาส์</b> ลากซ้าย = หมุน · ลากปุ่มกลาง / Shift+ลาก = เลื่อน · คลิกปุ่มกลาง = ตั้งจุดหมุน · ลากขวา = มองรอบตัว · ล้อ = ซูม · ดับเบิลคลิกม้า = ตามม้า</p>
            <p><b>คีย์บอร์ด</b> W A S D / ลูกศร = เดินกล้อง · Q E = ลง/ขึ้น · Shift = เร็ว · 1–5 = กล้อง preset · 0 = กล้อง timeline · C = บันทึกมุม · R = รีเซ็ต · Space = เล่น/หยุด · , . = ทีละเฟรม</p>
            <p><b>สัมผัส</b> 1 นิ้ว = หมุน · 2 นิ้ว = เลื่อน/ซูม · แตะค้าง = ตั้งจุดหมุน · แตะสองครั้งที่ม้า = ตามม้า</p>
            <p><b>ปากกา</b> ลาก = หมุน · ปุ่มข้าง+ลาก = เลื่อน · ปุ่มข้าง+แตะ = ตั้งจุดหมุน</p>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-line bg-panel px-2 py-1.5" data-testid="transport">
        <button type="button" className="btn btn-primary w-16" data-testid="play" onClick={() => engine?.toggle()}>{playing ? "หยุด" : "เล่น"}</button>
        <button type="button" className="btn" aria-label="กลับไปเริ่มต้น" onClick={() => engine?.seek(0)}>⏮</button>
        <span className="min-w-[92px] text-center font-mono text-[15px]" data-testid="time">{formatTime(time)}</span>
        <select className="input w-auto" aria-label="ความเร็วเล่น" value={rate} onChange={(e) => engine?.setRate(Number(e.target.value))}>
          {RATES.map((r) => <option key={r} value={r}>{r}x</option>)}
        </select>
        <span className="mx-1 h-6 w-px bg-line" />
        <button type="button" className={`btn ${camKind === "track" ? "btn-on" : ""}`} data-testid="cam-track" title="กล้องตาม timeline (0)" onClick={() => engine?.setCam("track")}>กล้อง timeline</button>
        {CAM_ORDER.map((k, i) => (
          <button key={k} type="button" className={`btn ${camKind === k ? "btn-on" : ""}`} data-testid={`cam-${k}`} title={`${CAM_KINDS[k]} (${i + 1})`} onClick={() => preset(k)}>{CAM_KINDS[k]}</button>
        ))}
        {camKind === "free" && <span className="btn btn-on pointer-events-none">กำหนดเอง</span>}
        <span className="mx-1 h-6 w-px bg-line" />
        <button type="button" className="btn" data-testid="add-cam" title="บันทึกมุมปัจจุบันเป็น keyframe กล้อง (C)" onClick={onAddCam}>+ กล้อง</button>
        <button type="button" className="btn" title="รีเซ็ตมุมกล้อง (R)" onClick={() => preset("tv")}>รีเซ็ตมุม</button>
        <button type="button" className={`btn ${help ? "btn-on" : ""}`} data-testid="help" onClick={() => setHelp((h) => !h)}>?</button>
        <span className="ml-auto text-[11px] text-ink-muted" title="เฟรมที่วาดต่อวินาที">{playing ? `${fps} fps` : ""}</span>
      </div>
    </div>
  );
}
