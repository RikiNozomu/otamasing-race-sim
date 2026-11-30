/** The right panel: the selected keyframe's values, and buttons that add keys for the selected runner at the playhead. */
import { addKey, deleteKey, keyAt, moveKey, patchKey, setSpeedInto, speedInto, type Sel } from "../lib/edits";
import { CAM_KINDS, POSES, type CamKey, type CamKind, type LaneKey, type Pose, type PosKey, type PoseKey, type Project } from "../lib/model";
import { orderAt, posAt } from "../lib/motion";
import { edit } from "../lib/store";
import type { Engine } from "../three/engine";
import { useState } from "react";
import { useEngine } from "./useEngine";

export function Num({ label, value, onChange, step = 1, digits = 2, testId, disabled }: { label: string; value: number; onChange: (v: number) => void; step?: number; digits?: number; testId?: string; disabled?: boolean }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="label">{label}</span>
      <input type="number" className="input" step={step} disabled={disabled} data-testid={testId} value={Number(value.toFixed(digits))}
        onChange={(e) => { const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange(v); }} />
    </label>
  );
}

const tagOf = (s: Sel) => `key-${s.kind}-${s.kind === "cam" ? "" : s.runner}-${s.i}`;

export function Inspector({ project, engine, sel, onSel, runner }: { project: Project; engine: Engine | null; sel: Sel | null; onSel: (s: Sel | null) => void; runner: string | null }) {
  const t = useEngine(engine, (e) => Math.round(e.t * 10) / 10, 0);
  const [shift, setShift] = useState(true);
  const r = project.runners.find((x) => x.id === runner);
  const key = sel ? keyAt(project, sel) : undefined;
  const patch = (p: Partial<PosKey & LaneKey & PoseKey & CamKey>) => sel && edit((x) => patchKey(x, sel, p), tagOf(sel));
  const time = (v: number) => sel && edit((x) => moveKey(x, sel, v), tagOf(sel));

  /** A pose button: changes the selected pose key, or adds a pose key at the playhead. */
  const pose = (p: Pose) => {
    if (sel?.kind === "pose" && key) return patch({ p });
    if (!r || !engine) return;
    const got = addKey(project, "pose", r.id, engine.t, p);
    if (got) { edit(() => got.project); onSel(got.sel); }
  };
  const add = (kind: "pos" | "lane") => {
    if (!r || !engine) return;
    const got = addKey(project, kind, r.id, engine.t);
    if (got) { edit(() => got.project); onSel(got.sel); }
  };
  const live = r ? posAt(r.pos, t) : null;
  const rank = r ? orderAt(project.runners, t, project.race.distanceM).indexOf(r) + 1 : 0;
  const kmh = sel?.kind === "pos" && r ? speedInto(r.pos, sel.i) : null;

  return (
    <div className="flex flex-col gap-3 p-3" data-testid="inspector">
      <section className="flex flex-col gap-2">
        <h3 className="panel-title">Keyframe</h3>
        {!sel || !key ? <p className="text-[13px] text-ink-muted">คลิก keyframe บน timeline เพื่อแก้ค่า หรือดับเบิลคลิกบนแถบเพื่อเพิ่ม</p> : (
          <>
            <Num label="เวลา (วินาที)" value={key.t} step={0.1} onChange={time} testId="key-time" disabled={sel.i === 0} />
            {sel.kind === "pos" && (
              <>
                <Num label="ระยะจากจุดออกตัว (ม.)" value={(key as PosKey).d} step={1} digits={1} onChange={(d) => patch({ d })} testId="key-d" />
                {kmh != null && (
                  <>
                    <Num label="ความเร็วเฉลี่ยเข้าสู่ key นี้ (กม./ชม.)" value={kmh} step={0.5} digits={1} testId="key-speed"
                      onChange={(v) => edit((x) => setSpeedInto(x, sel.runner, sel.i, v, shift), tagOf(sel))} />
                    <label className="flex items-center gap-2 text-[12px]"><input type="checkbox" checked={shift} onChange={(e) => setShift(e.target.checked)} />เลื่อน key ที่อยู่ถัดไปตามด้วย</label>
                  </>
                )}
              </>
            )}
            {sel.kind === "lane" && <Num label="ห่างจากราวใน (ม.)" value={(key as LaneKey).v} step={0.5} digits={1} onChange={(v) => patch({ v })} testId="key-lane" />}
            {sel.kind === "pose" && <p className="text-[13px]">ท่า: <b>{POSES[(key as PoseKey).p].th}</b> (เลือกท่าใหม่ด้านล่าง)</p>}
            {sel.kind === "cam" && (() => {
              const c = key as CamKey;
              return (
                <>
                  <label className="flex flex-col gap-0.5"><span className="label">มุมกล้อง</span>
                    <select className="input" value={c.kind} data-testid="key-cam-kind" onChange={(e) => patch({ kind: e.target.value as CamKind })}>
                      {Object.entries(CAM_KINDS).map(([k, th]) => <option key={k} value={k}>{th}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5"><span className="label">ตาม</span>
                    <select className="input" value={c.runner ?? ""} onChange={(e) => patch({ runner: e.target.value || null })}>
                      <option value="">ทั้งฝูง</option>
                      {project.runners.map((x) => <option key={x.id} value={x.id}>{x.number} {x.name}</option>)}
                    </select>
                  </label>
                  <Num label="เวลาเคลื่อนเข้ามุมนี้ (วินาที, 0 = ตัดภาพ)" value={c.blend} step={0.5} digits={1} onChange={(blend) => patch({ blend: Math.max(0, blend) })} />
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" className="btn" onClick={() => { engine?.seek(c.t); engine?.setCam({ kind: c.kind, runner: c.runner, fixed: c.fixed, yaw: c.yaw, pitch: c.pitch, dist: c.dist, off: c.off }); }}>ดูมุมนี้</button>
                    <button type="button" className="btn" title="แทนที่ด้วยมุมที่เห็นในจอตอนนี้" onClick={() => { const s = engine && (engine.cam === "track" ? null : engine.cam); if (s) patch(s); }}>ใช้มุมในจอ</button>
                  </div>
                </>
              );
            })()}
            <button type="button" className="btn self-start" data-testid="key-delete" disabled={sel.i === 0} onClick={() => { edit((x) => deleteKey(x, sel)); onSel(null); }}>ลบ keyframe (Delete)</button>
          </>
        )}
      </section>

      <section className="flex flex-col gap-2 border-t border-line pt-3">
        <h3 className="panel-title">{r ? `${r.number} ${r.name}` : "ม้า"}</h3>
        {!r || !live ? <p className="text-[13px] text-ink-muted">เลือกม้าจาก timeline หรือคลิกที่ม้าในจอ</p> : (
          <>
            <p className="text-[13px] text-ink-muted" data-testid="runner-live">ที่ {t.toFixed(1)} วิ: อันดับ {rank} · {Math.round(live.d)} ม. · {(live.v * 3.6).toFixed(1)} กม./ชม.</p>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" className="btn" data-testid="add-pos" onClick={() => add("pos")}>+ ตำแหน่ง</button>
              <button type="button" className="btn" data-testid="add-lane" onClick={() => add("lane")}>+ เลน</button>
            </div>
            {(["ride", "win"] as const).map((g) => (
              <div key={g} className="flex flex-col gap-1">
                <span className="label">{g === "ride" ? "ท่าบังคับม้า" : "ท่าดีใจ"}</span>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(POSES) as Pose[]).filter((p) => POSES[p].group === g).map((p) => (
                    <button key={p} type="button" data-testid={`pose-${p}`} className={`btn ${sel?.kind === "pose" && (key as PoseKey | undefined)?.p === p ? "btn-on" : ""}`} onClick={() => pose(p)}>{POSES[p].th}</button>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </section>
    </div>
  );
}
