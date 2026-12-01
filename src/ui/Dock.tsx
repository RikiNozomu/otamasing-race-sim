/**
 * The OBS dock (#/dock): the remote control of the player page. It only loads a replay made in the editor, plays it,
 * picks the camera and what it follows, switches the graphics, and highlights runners. Nothing here edits the replay.
 */
import { useEffect, useRef, useState } from "react";
import { load } from "../lib/importRace";
import { send, setLive, useLive, useStatus } from "../lib/live";
import { CAM_KINDS, CAM_ORDER, formatTime, OVERLAY_TOGGLES, RANKING_STYLES, type CamKind, type CamSpec, type RankingStyle } from "../lib/model";
import { addProject, setActive, useProject, useStore } from "../lib/store";
import { DEFAULT_VIEW } from "../three/engine";
import { boxColors } from "../three/view";
import { isPalm, watchInput } from "./input";

const RATES = [0.25, 0.5, 1, 2];
/** The camera the trackpad starts from: beside the runner, a little above. */
const FREE: CamSpec = { kind: "free", runner: null, fixed: false, yaw: Math.PI / 2, pitch: 0.25, dist: 30, off: [0, 1.2, 0] };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function Box({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="flex flex-col gap-2 border border-line bg-panel p-2.5"><h2 className="panel-title">{title}</h2>{children}</section>;
}

/**
 * A pad that works the camera like dragging on the picture: drag = turn, middle button / Shift / right drag or two
 * fingers = move, wheel or pinch = zoom, double click = back to the starting view.
 */
function Trackpad({ cam, turn, onCam }: { cam: CamSpec; turn: number; onCam: (c: CamSpec) => void }) {
  const state = useRef({ cam, turn, onCam });
  state.current = { cam, turn, onCam };
  const el = useRef<HTMLDivElement>(null);
  const pts = useRef(new Map<number, { x: number; y: number; pan: boolean }>());

  const orbit = (dx: number, dy: number) => { const c = state.current.cam; state.current.onCam({ ...c, yaw: c.yaw + dx * 0.008, pitch: clamp(c.pitch + dy * 0.006, -0.05, 1.5) }); };
  const pan = (dx: number, dy: number) => {
    // across and into the picture, along the ground
    const { cam: c, turn } = state.current, y = c.yaw + (c.fixed ? 0 : turn), k = Math.max(4, c.dist) * 0.003;
    const rx = Math.sin(y), rz = -Math.cos(y), fx = -Math.cos(y), fz = -Math.sin(y);
    state.current.onCam({ ...c, off: [c.off[0] - rx * dx * k + fx * dy * k, c.off[1], c.off[2] - rz * dx * k + fz * dy * k] });
  };
  const zoom = (f: number) => { const c = state.current.cam; state.current.onCam({ ...c, dist: clamp(c.dist * f, 3, 400) }); };

  useEffect(() => {
    const pad = el.current!;
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0015)); };
    pad.addEventListener("wheel", wheel, { passive: false });
    return () => pad.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const move = (e: React.PointerEvent) => {
    const p = pts.current.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (pts.current.size === 2) {
      const other = [...pts.current.entries()].find(([id]) => id !== e.pointerId)![1];
      const before = Math.hypot(p.x - other.x, p.y - other.y), after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (before > 10 && after > 10) zoom(before / after);
      pan(dx / 2, dy / 2);
    } else if (p.pan) pan(dx, dy);
    else orbit(dx, dy);
    p.x = e.clientX; p.y = e.clientY;
  };
  const up = (e: React.PointerEvent) => pts.current.delete(e.pointerId);

  return (
    <div ref={el} data-testid="trackpad" aria-label="แผ่นควบคุมกล้อง" className="relative h-40 touch-none border border-line bg-studio select-none"
      style={{ backgroundImage: "radial-gradient(var(--color-line) 1px, transparent 1px)", backgroundSize: "16px 16px" }}
      onPointerDown={(e) => { if (isPalm(e)) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: e.button === 1 || e.button === 2 || e.shiftKey }); }}
      onPointerMove={move} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()}
      onDoubleClick={() => state.current.onCam({ ...FREE, runner: state.current.cam.runner })}>
      <span className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-[11px] text-ink-muted">ลาก = หมุน · Shift / ปุ่มกลาง / ขวา + ลาก = เลื่อน · ล้อ = ซูม · ดับเบิลคลิก = รีเซ็ต</span>
    </div>
  );
}

export function Dock() {
  const project = useProject(), { projects } = useStore(), live = useLive(), status = useStatus();
  const [msg, setMsg] = useState("");
  const [paste, setPaste] = useState<string | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  useEffect(() => watchInput(), []);

  const open = (text: string) => {
    try {
      const got = load(text);
      if (got.kind !== "project") throw new Error("ไฟล์นี้ไม่ใช่ไฟล์รีเพลย์จาก editor (ใช้ปุ่ม “บันทึกไฟล์โปรเจกต์” ใน editor)");
      addProject(got.project);
      setLive({ highlight: [], overlay: null });
      send({ type: "seek", t: 0 });
      setMsg(`โหลด "${got.project.name}" แล้ว`);
      setPaste(null);
    } catch (e) { setMsg((e as Error).message); }
  };

  const cam = live.cam, kind = cam === "track" ? "track" : cam.kind, focus = cam === "track" ? null : cam.runner;
  const runners = [...project.runners].sort((a, b) => a.number - b.number);
  const preset = (k: CamKind) => setLive({ cam: k === "free" ? { ...FREE, runner: focus } : { ...DEFAULT_VIEW, kind: k, runner: focus } });
  const setFocus = (id: string | null) => setLive({ cam: cam === "track" ? { ...DEFAULT_VIEW, runner: id } : { ...cam, runner: id, fixed: false, off: cam.kind === "free" ? FREE.off : cam.off } });
  const overlay = live.overlay ?? project.overlay;
  const lit = live.highlight.filter((id) => project.runners.some((r) => r.id === id));
  const duration = status.duration || 1, t = drag ?? status.t;

  return (
    <div className="flex h-dvh flex-col gap-2 overflow-auto p-2" data-testid="dock">
      <Box title="รีเพลย์">
        <select className="input" aria-label="รีเพลย์ที่แสดง" data-testid="dock-project" value={project.id} onChange={(e) => { setActive(e.target.value); setLive({ highlight: [], overlay: null }); send({ type: "seek", t: 0 }); }}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name || "(ไม่มีชื่อ)"}</option>)}
        </select>
        <div className="flex flex-wrap gap-1.5">
          <label className="btn">โหลดไฟล์รีเพลย์
            <input type="file" accept=".json,application/json" className="sr-only" data-testid="dock-file" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.text().then(open); }} />
          </label>
          <button type="button" className={`btn ${paste != null ? "btn-on" : ""}`} data-testid="dock-paste" onClick={() => setPaste(paste == null ? "" : null)}>วาง JSON</button>
        </div>
        {paste != null && (
          <>
            <textarea className="input min-h-[70px] font-mono text-[11px]" placeholder="วางเนื้อหาไฟล์ .race.json ที่นี่" value={paste} data-testid="dock-paste-text" onChange={(e) => setPaste(e.target.value)} />
            <button type="button" className="btn btn-primary self-start" disabled={!paste.trim()} data-testid="dock-paste-load" onClick={() => open(paste)}>โหลด</button>
          </>
        )}
        {msg && <p className="text-[12px] text-yellow" role="status" data-testid="dock-msg">{msg}</p>}
      </Box>

      <Box title="เล่น">
        <div className="flex items-center gap-1.5">
          <button type="button" className="btn btn-primary w-16" data-testid="dock-play" onClick={() => send({ type: status.playing ? "pause" : "play" })}>{status.playing ? "หยุด" : "เล่น"}</button>
          <button type="button" className="btn" aria-label="กลับไปเริ่มต้น" data-testid="dock-restart" onClick={() => send({ type: "seek", t: 0 })}>⏮</button>
          <span className="flex-1 text-center font-mono text-[14px]" data-testid="dock-time">{formatTime(t)} / {formatTime(duration)}</span>
          <select className="input w-auto" aria-label="ความเร็วเล่น" data-testid="dock-rate" value={live.rate} onChange={(e) => setLive({ rate: Number(e.target.value) })}>
            {RATES.map((r) => <option key={r} value={r}>{r}x</option>)}
          </select>
        </div>
        <input type="range" className="w-full accent-yellow touch:h-9" aria-label="ตำแหน่งเวลา" data-testid="dock-seek" min={0} max={duration} step={0.1} value={Math.min(t, duration)}
          onChange={(e) => { const v = Number(e.target.value); setDrag(v); send({ type: "seek", t: v }); }} onPointerUp={() => setDrag(null)} onKeyUp={() => setDrag(null)} onBlur={() => setDrag(null)} />
        {!status.duration && <p className="text-[12px] text-ink-muted">ยังไม่พบหน้า player เปิด <code>#/player</code> เป็น Browser source ใน OBS (หรือแท็บใหม่ของเบราว์เซอร์เดียวกัน)</p>}
      </Box>

      <Box title="กล้อง">
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={`btn ${kind === "track" ? "btn-on" : ""}`} data-testid="dock-cam-track" onClick={() => setLive({ cam: "track" })}>ตาม timeline</button>
          {CAM_ORDER.map((k) => <button key={k} type="button" className={`btn ${kind === k ? "btn-on" : ""}`} data-testid={`dock-cam-${k}`} onClick={() => preset(k)}>{CAM_KINDS[k]}</button>)}
          <button type="button" className={`btn ${kind === "free" ? "btn-on" : ""}`} data-testid="dock-cam-free" onClick={() => preset("free")}>ปรับเอง</button>
        </div>
        <label className="flex flex-col gap-0.5"><span className="label">จุดที่กล้องโฟกัส</span>
          <select className="input" data-testid="dock-focus" value={focus ?? ""} onChange={(e) => setFocus(e.target.value || null)}>
            <option value="">หัวฝูง</option>
            {runners.map((r) => <option key={r.id} value={r.id}>{r.number} {r.name}</option>)}
          </select>
        </label>
        <Trackpad cam={cam !== "track" && cam.kind === "free" ? cam : { ...FREE, runner: focus }} turn={status.turn} onCam={(c) => setLive({ cam: c })} />
        {kind === "track" && <p className="text-[12px] text-ink-muted">กำลังใช้กล้องตาม timeline ของรีเพลย์ ลากบนแผ่นด้านบนหรือเลือกจุดโฟกัสเพื่อคุมกล้องเอง</p>}
      </Box>

      <Box title="กราฟิกบนจอ">
        {OVERLAY_TOGGLES.map(([k, th]) => (
          <label key={k} className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={overlay[k]} data-testid={`dock-overlay-${k}`} onChange={(e) => setLive({ overlay: { ...overlay, [k]: e.target.checked } })} />{th}
          </label>
        ))}
        <label className="flex flex-col gap-0.5"><span className="label">รูปแบบอันดับขณะวิ่ง</span>
          <select className="input" data-testid="dock-ranking-style" value={overlay.rankingStyle} onChange={(e) => setLive({ overlay: { ...overlay, rankingStyle: e.target.value as RankingStyle } })}>
            {Object.entries(RANKING_STYLES).map(([k, th]) => <option key={k} value={k}>{th}</option>)}
          </select>
        </label>
      </Box>

      <Box title="ไฮไลท์ม้า">
        <div className="grid grid-cols-6 gap-1">
          {runners.map((r) => {
            const on = lit.includes(r.id), c = boxColors(r, runners.length);
            return (
              <button key={r.id} type="button" title={r.name} aria-pressed={on} data-testid={`dock-light-${r.number}`}
                onClick={() => setLive({ highlight: on ? lit.filter((id) => id !== r.id) : [...lit, r.id] })}
                className={`flex h-9 items-center justify-center border-2 font-mono text-[14px] font-bold touch:h-11 ${on ? "border-yellow" : "border-transparent opacity-70"}`} style={{ background: c[0], color: c[1] }}>{r.number}</button>
            );
          })}
        </div>
        <p className="min-h-[18px] text-[12px] text-ink-muted">{lit.length ? runners.filter((r) => lit.includes(r.id)).map((r) => `${r.number} ${r.name}`).join(", ") : "แตะเบอร์เพื่อส่องลำแสงลงที่ม้าตัวนั้น เลือกได้หลายตัว"}</p>
        <label className="flex items-center gap-2 text-[13px]">ความกว้างของวงแสง
          <input type="range" className="flex-1 accent-yellow" min={1} max={6} step={0.25} value={live.beam} data-testid="dock-beam" aria-label="ความกว้างของวงแสง" onChange={(e) => setLive({ beam: Number(e.target.value) })} />
          <span className="w-9 text-right font-mono text-[12px]">{live.beam.toFixed(1)} ม.</span>
        </label>
        <label className="flex items-center gap-2 text-[13px]">ทำส่วนอื่นมืดลง
          <input type="range" className="flex-1 accent-yellow" min={0} max={1} step={0.05} value={live.dim} data-testid="dock-dim" aria-label="ทำส่วนอื่นมืดลง" onChange={(e) => setLive({ dim: Number(e.target.value) })} />
          <span className="w-9 text-right font-mono text-[12px]">{Math.round(live.dim * 100)}%</span>
        </label>
        <button type="button" className="btn self-start" disabled={!lit.length} data-testid="dock-light-clear" onClick={() => setLive({ highlight: [] })}>ปิดไฮไลท์ทั้งหมด</button>
      </Box>
    </div>
  );
}
