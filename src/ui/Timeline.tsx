/**
 * The timeline: a camera row and one row per runner. The selected runner's row opens into three tracks
 * (position, lane, pose) whose keys can be dragged, added and deleted.
 *
 * mouse: drag on the ruler or an empty row = scrub, drag a key = move it, double click a track = add a key,
 *        middle drag = scroll, middle click on a key = delete it, Ctrl + wheel = zoom the time scale, right click a key = menu
 * touch: drag = scroll, pinch = zoom, drag on the ruler = scrub, long press a key = menu
 * pen:   as the mouse; the side button is the middle button; hovering a key shows its value
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { addKey, deleteKey, keyAt, moveKey, type Sel } from "../lib/edits";
import { CAM_KINDS, formatTime, POSES, type CamKey, type LaneKey, type PosKey, type PoseKey, type Project, type Runner } from "../lib/model";
import { clashes } from "../lib/motion";
import { edit } from "../lib/store";
import type { Engine } from "../three/engine";
import { boxColors } from "../three/view";
import { isBarrel, isPalm, isTouchInput } from "./input";

const LABEL_W = 150;
const TRACKS = [["pos", "ตำแหน่ง"], ["lane", "เลน"], ["pose", "ท่า"]] as const;
const KEY_CLASS: Record<Sel["kind"], string> = {
  pos: "rotate-45 bg-key-pos", lane: "rounded-full bg-key-lane", pose: "bg-key-pose", cam: "bg-key-cam",
};
const sameSel = (a: Sel | null, b: Sel) => !!a && a.kind === b.kind && a.i === b.i && (a.kind === "cam" || (b.kind !== "cam" && a.runner === b.runner));

function describe(p: Project, s: Sel): string {
  const k = keyAt(p, s);
  if (!k) return "";
  const at = `${k.t.toFixed(2)} วิ`;
  if (s.kind === "pos") return `ตำแหน่ง ${at}: ${Math.round((k as PosKey).d)} ม.`;
  if (s.kind === "lane") return `เลน ${at}: ${(k as LaneKey).v.toFixed(1)} ม. จากราวใน`;
  if (s.kind === "pose") return `ท่า ${at}: ${POSES[(k as PoseKey).p].th}`;
  return `กล้อง ${at}: ${CAM_KINDS[(k as CamKey).kind]}`;
}

export function Timeline({ project, engine, sel, onSel, runner, onRunner }: {
  project: Project; engine: Engine | null; sel: Sel | null; onSel: (s: Sel | null) => void; runner: string | null; onRunner: (id: string | null) => void;
}) {
  const duration = useMemo(() => Math.max(10, ...project.runners.map((r) => r.pos.at(-1)?.t ?? 0)), [project.runners]);
  const scroller = useRef<HTMLDivElement>(null), origin = useRef<HTMLDivElement>(null), head = useRef<HTMLDivElement>(null);
  const [pps, setPps] = useState(6);
  const ppsRef = useRef(pps);
  ppsRef.current = pps;
  const [tall, setTall] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; sel: Sel } | null>(null);
  const runners = useMemo(() => [...project.runners].sort((a, b) => a.number - b.number), [project.runners]);
  const bad = useMemo(() => clashes(project.runners, duration), [project.runners, duration]);
  const badTimes = useMemo(() => [...new Set(bad.map((c) => c.t))], [bad]);

  // fit the whole race in view the first time
  useEffect(() => {
    const w = scroller.current?.clientWidth ?? 0;
    if (w > LABEL_W + 100) setPps(Math.max(2, (w - LABEL_W - 24) / duration));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  // the playhead follows the engine without drawing the whole timeline again
  useEffect(() => {
    if (!engine) return;
    const place = () => {
      const el = head.current, sc = scroller.current;
      if (!el || !sc) return;
      const x = LABEL_W + engine.t * ppsRef.current;
      el.style.transform = `translateX(${x}px)`;
      if (engine.playing && (x > sc.scrollLeft + sc.clientWidth - 40 || x < sc.scrollLeft + LABEL_W)) sc.scrollLeft = x - LABEL_W - 40;
    };
    place();
    return engine.on(place);
  }, [engine, pps]);

  const timeOf = (clientX: number) => (clientX - origin.current!.getBoundingClientRect().left) / ppsRef.current;
  const zoom = (factor: number, clientX?: number) => {
    const sc = scroller.current!, r = sc.getBoundingClientRect(), x = clientX ?? r.left + LABEL_W + (r.width - LABEL_W) / 2;
    const t = timeOf(x), next = Math.min(240, Math.max(1.5, ppsRef.current * factor));
    ppsRef.current = next;
    setPps(next);
    // keep the time under the pointer where it is
    requestAnimationFrame(() => { sc.scrollLeft = LABEL_W + t * next - (x - r.left); });
  };
  const fit = () => { const w = scroller.current!.clientWidth; setPps(Math.max(1.5, (w - LABEL_W - 24) / duration)); scroller.current!.scrollLeft = 0; };

  useEffect(() => {
    const sc = scroller.current!;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom(Math.exp(-e.deltaY * 0.01), e.clientX);
    };
    sc.addEventListener("wheel", wheel, { passive: false });
    return () => sc.removeEventListener("wheel", wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- pointers: one gesture at a time
  const g = useRef<{ kind: "scrub" | "pan" | "key" | "pinch" | "none"; sel?: Sel; x: number; y: number; moved: boolean; long?: number; pinch?: number }>({ kind: "none", x: 0, y: 0, moved: false });
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const selOfEl = (el: HTMLElement | null): Sel | null => {
    const k = el?.closest<HTMLElement>("[data-key]");
    if (!k) return null;
    const kind = k.dataset.key as Sel["kind"], i = Number(k.dataset.i);
    return kind === "cam" ? { kind, i } : { kind, runner: k.dataset.runner!, i };
  };
  const remove = (s: Sel) => { edit((p) => deleteKey(p, s)); onSel(null); };

  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPalm(e)) return;
    const target = e.target as HTMLElement, key = selOfEl(target), middle = e.button === 1 || isBarrel(e.nativeEvent);
    setMenu(null);
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2) {
        const [a, b] = [...touches.current.values()];
        clearTimeout(g.current.long);
        g.current = { kind: "pinch", x: 0, y: 0, moved: true, pinch: Math.abs(a.x - b.x) };
        return;
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const base = { x: e.clientX, y: e.clientY, moved: false };
    if (key && middle) { e.preventDefault(); remove(key); return; }
    if (middle) { e.preventDefault(); g.current = { ...base, kind: "pan" }; return; }
    if (e.button === 2) return;
    if (key) {
      onSel(key);
      if (key.kind !== "cam") onRunner(key.runner);
      const long = e.pointerType === "touch" ? window.setTimeout(() => { if (!g.current.moved) { setMenu({ x: e.clientX, y: e.clientY, sel: key }); g.current.kind = "none"; } }, 550) : undefined;
      g.current = { ...base, kind: "key", sel: key, long };
      return;
    }
    const ruler = !!target.closest("[data-ruler]"), row = target.closest<HTMLElement>("[data-row]");
    if (row?.dataset.row && row.dataset.row !== "cam") onRunner(row.dataset.row);
    if (target.closest("[data-label]")) return;
    // a finger on the rows scrolls; the ruler (and the mouse or pen anywhere) scrubs
    g.current = { ...base, kind: e.pointerType === "touch" && !ruler ? "pan" : "scrub" };
    if (g.current.kind === "scrub") engine?.seek(timeOf(e.clientX));
  };
  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = g.current, sc = scroller.current!;
    if (e.pointerType === "touch" && touches.current.has(e.pointerId)) {
      const before = touches.current.get(e.pointerId)!;
      if (s.kind === "pinch" && touches.current.size === 2) {
        const mid0 = [...touches.current.values()].reduce((a, p) => a + p.x / 2, 0);
        before.x = e.clientX; before.y = e.clientY;
        const [a, b] = [...touches.current.values()], d = Math.abs(a.x - b.x), mid = (a.x + b.x) / 2;
        sc.scrollLeft -= mid - mid0;
        if (s.pinch && d > 20) zoom(d / s.pinch, mid);
        s.pinch = d;
        return;
      }
      before.x = e.clientX; before.y = e.clientY;
    }
    if (s.kind === "none" || s.kind === "pinch") return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.moved && Math.hypot(dx, dy) < 4) return;
    s.moved = true;
    clearTimeout(s.long);
    if (s.kind === "pan") { sc.scrollLeft -= dx; sc.scrollTop -= dy; s.x = e.clientX; s.y = e.clientY; }
    else if (s.kind === "scrub") engine?.seek(timeOf(e.clientX));
    else if (s.kind === "key" && s.sel) { const k = s.sel; edit((p) => moveKey(p, k, timeOf(e.clientX)), `drag-${k.kind}-${k.i}`); }
  };
  const up = (e: React.PointerEvent<HTMLDivElement>) => {
    touches.current.delete(e.pointerId);
    clearTimeout(g.current.long);
    if (g.current.kind === "pinch" && touches.current.size > 0) return;
    g.current = { kind: "none", x: 0, y: 0, moved: false };
  };
  const dbl = (e: React.MouseEvent<HTMLDivElement>) => {
    const track = (e.target as HTMLElement).closest<HTMLElement>("[data-track]");
    if (!track || selOfEl(e.target as HTMLElement)) return;
    const kind = track.dataset.track as "pos" | "lane" | "pose", id = track.dataset.runner!, t = timeOf(e.clientX);
    edit((p) => { const r = addKey(p, kind, id, t); if (r) queueMicrotask(() => onSel(r.sel)); return r?.project ?? p; });
  };
  const context = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const key = selOfEl(e.target as HTMLElement);
    if (key) { onSel(key); setMenu({ x: e.clientX, y: e.clientY, sel: key }); }
  };

  const step = [1, 2, 5, 10, 20, 30, 60].find((s) => s * pps >= 64) ?? 60;
  const ticks = Array.from({ length: Math.floor(duration / step) + 1 }, (_, i) => i * step);
  const width = duration * pps + 24;
  const n = project.runners.length;

  const keyButton = (s: Sel, t: number, extra = "") => (
    <button key={`${s.kind}-${s.i}`} type="button" data-key={s.kind} data-i={s.i} data-runner={s.kind === "cam" ? undefined : s.runner} data-testid={`key-${s.kind}`}
      title={describe(project, s)} aria-label={describe(project, s)} aria-pressed={sameSel(sel, s)}
      className={`absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 touch-none border border-navy touch:size-6 ${KEY_CLASS[s.kind]} ${sameSel(sel, s) ? "outline-2 outline-offset-2 outline-white" : ""} ${extra}`}
      style={{ left: t * pps }} />
  );
  const marks = (r: Runner) => (
    <>
      {r.pos.map((k, i) => <i key={`p${i}`} className="absolute top-[22%] size-1.5 -translate-x-1/2 rotate-45 bg-key-pos" style={{ left: k.t * pps }} />)}
      {r.lane.map((k, i) => <i key={`l${i}`} className="absolute top-[48%] size-1 -translate-x-1/2 rounded-full bg-key-lane/80" style={{ left: k.t * pps }} />)}
      {r.pose.map((k, i) => <i key={`s${i}`} className="absolute top-[70%] size-1.5 -translate-x-1/2 bg-key-pose" style={{ left: k.t * pps }} />)}
    </>
  );
  // every label cell is LABEL_W wide: the ruler, the keys and the playhead share one time origin
  const label = "sticky left-0 z-10 flex w-[150px] shrink-0 items-center gap-1.5 border-r border-line bg-panel px-2 text-[12px] touch:text-[14px]";
  const rowH = "h-7 touch:h-11";

  return (
    <section className={`flex shrink-0 flex-col border-t border-line bg-studio ${tall ? "h-[52vh]" : "h-[250px] touch:h-[300px]"}`} data-testid="timeline" aria-label="Timeline">
      <div className="flex items-center gap-1.5 border-b border-line bg-panel px-2 py-1">
        <span className="panel-title">Timeline</span>
        <span className="flex items-center gap-2 text-[11px] text-ink-muted">
          <span><i className="mr-1 inline-block size-2 rotate-45 bg-key-pos" />ตำแหน่ง</span>
          <span><i className="mr-1 inline-block size-2 rounded-full bg-key-lane" />เลน</span>
          <span><i className="mr-1 inline-block size-2 bg-key-pose" />ท่า</span>
        </span>
        {badTimes.length > 0 && <span className="text-[12px] text-yellow" data-testid="clash-count" title="ช่วงเวลาที่ม้าสองตัวอยู่ซ้อนกัน (ขีดเหลืองบนไม้บรรทัด) ปรับ keyframe เลนเพื่อแก้">ม้าซ้อนกัน {badTimes.length} จุด</span>}
        <span className="ml-auto flex items-center gap-1">
          <button type="button" className="btn" aria-label="ซูมออก" onClick={() => zoom(1 / 1.5)}>−</button>
          <button type="button" className="btn" data-testid="tl-fit" onClick={fit}>พอดีจอ</button>
          <button type="button" className="btn" aria-label="ซูมเข้า" data-testid="tl-zoom-in" onClick={() => zoom(1.5)}>+</button>
          <button type="button" className="btn" onClick={() => setTall((t) => !t)}>{tall ? "ย่อ" : "ขยาย"}</button>
        </span>
      </div>
      <div ref={scroller} className="relative min-h-0 flex-1 touch-none overflow-auto select-none" data-testid="tl-scroller"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onDoubleClick={dbl} onContextMenu={context}
        onMouseDown={(e) => { if (e.button === 1) e.preventDefault(); }}>
        <div className="relative" style={{ width: LABEL_W + width }}>
          <div className="sticky top-0 z-20 flex h-6 border-b border-line bg-panel touch:h-9" data-ruler>
            <div className={`${label} z-30`} data-label>เวลา</div>
            <div ref={origin} className="relative flex-1 cursor-col-resize" data-testid="tl-ruler">
              {ticks.map((t) => <span key={t} className="absolute top-0 h-full border-l border-line pl-1 font-mono text-[10px] text-ink-muted touch:text-[12px]" style={{ left: t * pps }}>{formatTime(t, 0)}</span>)}
              {badTimes.map((t) => <i key={t} className="absolute bottom-0 h-1.5 w-0.5 bg-yellow" style={{ left: t * pps }} />)}
            </div>
          </div>
          <div className={`flex ${rowH} border-b border-line`} data-row="cam">
            <div className={label} data-label><span className="font-semibold">กล้อง</span></div>
            <div className="relative flex-1 bg-panel/40" data-testid="row-cam">
              {project.cams.map((k, i) => (
                <span key={i}>
                  <span className="pointer-events-none absolute top-0 h-full border-l border-key-cam/50 pl-2.5 text-[10px] leading-7 whitespace-nowrap text-key-cam touch:leading-[44px]" style={{ left: k.t * pps }}>{CAM_KINDS[k.kind]}</span>
                  {keyButton({ kind: "cam", i }, k.t)}
                </span>
              ))}
            </div>
          </div>
          {runners.map((r) => {
            const open = r.id === runner, c = boxColors(r, n);
            return (
              <div key={r.id} data-row={r.id} data-testid={`row-${r.number}`} className={`border-b border-line ${open ? "bg-raised/40" : ""}`}>
                <div className={`flex ${rowH}`}>
                  <button type="button" data-label className={`${label} text-left ${open ? "bg-raised" : ""}`} onClick={() => onRunner(open ? null : r.id)} aria-expanded={open} data-testid={`row-label-${r.number}`}>
                    <span className="flex size-5 shrink-0 items-center justify-center border border-black/40 font-mono text-[11px] font-bold" style={{ background: c[0], color: c[1] }}>{r.number}</span>
                    <span className="truncate">{r.name}</span>
                  </button>
                  <div className="relative flex-1">{!open && marks(r)}</div>
                </div>
                {open && TRACKS.map(([kind, th]) => (
                  <div key={kind} className={`flex ${rowH}`}>
                    <div className={`${label} justify-end text-ink-muted`} data-label>{th}</div>
                    <div className="relative flex-1 border-t border-line/60" data-track={kind} data-runner={r.id} data-testid={`track-${kind}`}>
                      {(r[kind] as { t: number }[]).map((k, i) => keyButton({ kind, runner: r.id, i }, k.t))}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
          <div ref={head} className="pointer-events-none absolute top-0 left-0 z-20 h-full w-px bg-yellow" data-testid="playhead">
            <i className="absolute -top-0 -left-[5px] block size-[11px] rotate-45 bg-yellow" />
          </div>
        </div>
      </div>
      {menu && (
        <div className="fixed z-40 flex min-w-[170px] flex-col border border-line bg-panel py-1 text-[13px] shadow-[0_8px_24px_rgb(0_0_0/.5)]" style={{ left: Math.min(menu.x, innerWidth - 190), top: Math.min(menu.y, innerHeight - 220) }} data-testid="key-menu">
          <span className="px-3 py-1 text-[11px] text-ink-muted">{describe(project, menu.sel)}</span>
          {menu.sel.kind === "pose" && Object.entries(POSES).map(([p, v]) => (
            <button key={p} type="button" className="px-3 py-1 text-left hover:bg-raised touch:py-2.5" onClick={() => { const s = menu.sel; edit((pr) => (s.kind === "pose" ? { ...pr, runners: pr.runners.map((r) => (r.id === s.runner ? { ...r, pose: r.pose.map((k, i) => (i === s.i ? { ...k, p: p as PoseKey["p"] } : k)) } : r)) } : pr)); setMenu(null); }}>{v.th}</button>
          ))}
          <button type="button" className="px-3 py-1 text-left hover:bg-raised touch:py-2.5" data-testid="menu-go" onClick={() => { const k = keyAt(project, menu.sel); if (k) engine?.seek(k.t); setMenu(null); }}>ไปที่เวลานี้</button>
          <button type="button" className="px-3 py-1 text-left text-danger-ink hover:bg-raised touch:py-2.5" data-testid="menu-delete" disabled={menu.sel.i === 0} onClick={() => { remove(menu.sel); setMenu(null); }}>ลบ keyframe</button>
          {isTouchInput() && <button type="button" className="px-3 py-1 text-left hover:bg-raised touch:py-2.5" onClick={() => setMenu(null)}>ปิด</button>}
        </div>
      )}
    </section>
  );
}
