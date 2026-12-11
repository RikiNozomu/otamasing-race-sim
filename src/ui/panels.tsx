/** The left panel's three tabs: the race, the runners, and files (projects, import, export, reset). */
import { useState } from "react";
import { SilksPicker } from "@talkmazing/broadcast-shared/components/SilksPicker";
import { saveJson } from "@talkmazing/broadcast-shared/lib/download";
import { patchRunner } from "../lib/edits";
import { generate } from "../lib/generate";
import { load, type Loaded } from "../lib/importRace";
import { COATS, FACES, MAX_RUNNERS, OVERLAY_TOGGLES, Project, RANKING_STYLES, Runner, STYLES, uid, type Coat, type Face, type RankingStyle, type Style } from "../lib/model";
import { japanCup2026 } from "../lib/sample";
import { addProject, edit, removeProject, setActive, useStore } from "../lib/store";
import { VENUES, type Track } from "../lib/venues";
import { Confirm, Dialog } from "./Confirm";
import { Num } from "./Inspector";

export const trackOf = (p: Project): Track | undefined => VENUES.find((v) => v.id === p.race.venue)?.tracks.find((t) => t.id === p.race.track);
/** New keyframes for every runner and the camera from the result (throws away hand edits; undo brings them back). */
export const regenerate = () => edit((p) => { const t = trackOf(p); return t ? generate(p, t) : p; });

function Text({ label, value, onChange, testId, placeholder }: { label: string; value: string; onChange: (v: string) => void; testId?: string; placeholder?: string }) {
  return <label className="flex flex-col gap-0.5"><span className="label">{label}</span><input className="input" value={value} placeholder={placeholder} data-testid={testId} onChange={(e) => onChange(e.target.value)} /></label>;
}
function Pick<T extends string>({ label, value, options, onChange, testId }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void; testId?: string }) {
  return (
    <label className="flex flex-col gap-0.5"><span className="label">{label}</span>
      <select className="input" value={value} data-testid={testId} onChange={(e) => onChange(e.target.value as T)}>{options.map(([k, th]) => <option key={k} value={k}>{th}</option>)}</select>
    </label>
  );
}

function Regenerate() {
  const [ask, setAsk] = useState(false);
  return (
    <>
      <button type="button" className="btn self-start" data-testid="regenerate" onClick={() => setAsk(true)}>สร้าง keyframe ใหม่จากผลการแข่ง</button>
      {ask && <Confirm title="สร้าง keyframe ใหม่?" body="keyframe ตำแหน่ง เลน ท่า และกล้องที่แก้ด้วยมือจะถูกแทนที่ด้วยค่าที่คำนวณจากผลการแข่ง (กด Undo เพื่อย้อนกลับได้)" action="สร้างใหม่" onYes={regenerate} onClose={() => setAsk(false)} />}
    </>
  );
}

export function RacePanel({ project: p }: { project: Project }) {
  const race = (patch: Partial<Project["race"]>, tag: string) => edit((x) => ({ ...x, race: { ...x.race, ...patch } }), tag);
  const venue = VENUES.find((v) => v.id === p.race.venue)!;
  return (
    <div className="flex flex-col gap-2 p-3" data-testid="race-panel">
      <Text label="ชื่อโปรเจกต์" value={p.name} testId="project-name" onChange={(name) => edit((x) => ({ ...x, name }), "name")} />
      <Text label="ชื่อเรส" value={p.race.name} testId="race-name" onChange={(name) => race({ name }, "race-name")} />
      <div className="grid grid-cols-2 gap-2">
        <Text label="เกรด" value={p.race.grade} placeholder="G1" onChange={(grade) => race({ grade }, "grade")} />
        <label className="flex flex-col gap-0.5"><span className="label">วันที่</span><input type="date" className="input" value={p.race.date} onChange={(e) => race({ date: e.target.value }, "date")} /></label>
      </div>
      <Pick label="สนาม" value={p.race.venue} testId="venue" options={VENUES.map((v) => [v.id, v.name.replace(" Racecourse", "")])}
        onChange={(id) => { const v = VENUES.find((x) => x.id === id)!; race({ venue: id, track: (v.tracks.find((t) => t.id === p.race.track) ?? v.tracks[0]).id }, ""); }} />
      <div className="grid grid-cols-2 gap-2">
        <Pick label="ลู่วิ่ง" value={p.race.track} testId="track" options={venue.tracks.map((t) => [t.id, t.label])} onChange={(track) => race({ track }, "")} />
        <Num label="ระยะ (ม.)" value={p.race.distanceM} step={100} digits={0} testId="distance"
          onChange={(d) => { const distanceM = Math.round(d); if (distanceM >= 800 && distanceM <= 4000) edit((x) => { const n = { ...x, race: { ...x.race, distanceM } }, t = trackOf(n); return t ? generate(n, t) : x; }, "distance"); }} />
      </div>
      <p className="text-[12px] text-ink-muted">เปลี่ยนระยะแล้วระบบจะสร้าง keyframe ใหม่ทั้งหมด ส่วนเปลี่ยนสนามหรือลู่ keyframe ยังอยู่เหมือนเดิม</p>
      <label className="flex flex-col gap-0.5"><span className="label">ลำดับผ่านโค้งแบบ JRA (บรรทัดละโค้ง วงเล็บ = วิ่งขนานกัน)</span>
        <textarea className="input min-h-[84px] font-mono text-[12px]" data-testid="corner-orders" value={p.race.cornerOrders.join("\n")} placeholder="2-3(4,15)10,6"
          onChange={(e) => race({ cornerOrders: e.target.value.split("\n") }, "corner-orders")} />
      </label>
      <Pick label="สีหมวกจ็อกกี้" value={p.capMode} options={[["jra", "สีกรอบแบบ JRA"], ["silks", "สีหลักของลายเสื้อ"]]} onChange={(capMode) => edit((x) => ({ ...x, capMode }))} />
      <h3 className="panel-title mt-2">กราฟิกบนจอ</h3>
      {OVERLAY_TOGGLES.map(([k, th]) => (
        <label key={k} className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={p.overlay[k]} data-testid={`overlay-${k}`} onChange={(e) => edit((x) => ({ ...x, overlay: { ...x.overlay, [k]: e.target.checked } }))} />{th}
        </label>
      ))}
      <Pick label="รูปแบบอันดับขณะวิ่ง" value={p.overlay.rankingStyle} testId="ranking-style" options={Object.entries(RANKING_STYLES)} onChange={(rankingStyle) => edit((x) => ({ ...x, overlay: { ...x.overlay, rankingStyle: rankingStyle as RankingStyle } }))} />
      <label className="flex flex-col gap-0.5"><span className="label">บันทึกช่วยจำ</span>
        <textarea className="input min-h-[60px]" value={p.note} onChange={(e) => edit((x) => ({ ...x, note: e.target.value }), "note")} />
      </label>
      <Regenerate />
    </div>
  );
}

const SOCKS = ["หน้าซ้าย", "หน้าขวา", "หลังซ้าย", "หลังขวา"];

export function RunnersPanel({ project: p, runner, onRunner }: { project: Project; runner: string | null; onRunner: (id: string | null) => void }) {
  const r = p.runners.find((x) => x.id === runner);
  const [ask, setAsk] = useState(false);
  const set = (patch: Partial<Runner>, tag: string) => r && edit((x) => patchRunner(x, r.id, patch), `runner-${r.id}-${tag}`);
  const add = () => edit((x) => {
    const t = trackOf(x);
    if (!t || x.runners.length >= MAX_RUNNERS) return x;
    const number = Math.max(0, ...x.runners.map((y) => y.number)) + 1;
    const nr = Runner.parse({ id: uid(), number, draw: number, name: `ม้าเบอร์ ${number}` });
    // only the new runner takes generated keys: the others keep their edits
    const g = generate({ ...x, runners: [...x.runners, nr] }, t);
    queueMicrotask(() => onRunner(nr.id));
    return { ...x, runners: [...x.runners, g.runners.at(-1)!], cams: x.cams.length ? x.cams : g.cams };
  });
  const int = (v: number, lo = 1, hi = 99) => Math.min(hi, Math.max(lo, Math.round(v)));
  return (
    <div className="flex flex-col gap-2 p-3" data-testid="runners-panel">
      <div className="flex items-center gap-2">
        <h3 className="panel-title">ม้า {p.runners.length}/{MAX_RUNNERS}</h3>
        <button type="button" className="btn ml-auto" data-testid="add-runner" disabled={p.runners.length >= MAX_RUNNERS} onClick={add}>+ เพิ่มม้า</button>
      </div>
      <ul className="flex max-h-[210px] flex-col overflow-auto border border-line">
        {[...p.runners].sort((a, b) => a.number - b.number).map((x) => (
          <li key={x.id}>
            <button type="button" data-testid={`runner-${x.number}`} aria-pressed={x.id === runner} onClick={() => onRunner(x.id)}
              className={`flex w-full items-center gap-2 px-2 py-1 text-left text-[13px] touch:py-2.5 ${x.id === runner ? "bg-raised" : "hover:bg-raised/50"}`}>
              <span className="w-6 text-right font-mono">{x.number}</span><span className="min-w-0 flex-1 truncate">{x.name}</span>
              <span className="text-ink-muted">{x.finish ? `อันดับ ${x.finish}` : ""}</span>
            </button>
          </li>
        ))}
      </ul>
      {r && (
        <>
          <Text label="ชื่อม้า" value={r.name} testId="runner-name" onChange={(name) => set({ name }, "name")} />
          <Text label="จ็อกกี้" value={r.jockey} onChange={(jockey) => set({ jockey }, "jockey")} />
          <div className="grid grid-cols-2 gap-2">
            <Num label="เบอร์ม้า" value={r.number} digits={0} onChange={(v) => set({ number: int(v) }, "number")} />
            <Num label="กรอบ (waku)" value={r.draw} digits={0} onChange={(v) => set({ draw: int(v) }, "draw")} />
            <Pick label="สีขน" value={r.coat} testId="coat" options={(Object.keys(COATS) as Coat[]).map((c) => [c, COATS[c].th])} onChange={(coat) => set({ coat }, "")} />
            <Pick label="ลายหน้า" value={r.face} options={Object.entries(FACES) as [Face, string][]} onChange={(face) => set({ face }, "")} />
          </div>
          <fieldset className="flex flex-wrap gap-x-3 gap-y-1"><legend className="label">ถุงเท้าขาว</legend>
            {SOCKS.map((th, i) => (
              <label key={th} className="flex items-center gap-1.5 text-[13px]">
                <input type="checkbox" checked={r.socks[i]} onChange={(e) => set({ socks: r.socks.map((s, j) => (j === i ? e.target.checked : s)) as Runner["socks"] }, "")} />{th}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-col gap-0.5"><span className="label">ลายเสื้อ</span><SilksPicker value={r.silks} onChange={(silks) => set({ silks }, "")} selectClassName="input" /></div>
          <h3 className="panel-title mt-2">ผลการแข่ง</h3>
          <div className="grid grid-cols-3 gap-2">
            <Num label="อันดับ" value={r.finish ?? 0} digits={0} testId="runner-finish" onChange={(v) => set({ finish: v >= 1 ? int(v) : null }, "finish")} />
            <Text label="ระยะห่าง" value={r.margin} placeholder="1½, nk" onChange={(margin) => set({ margin }, "margin")} />
            <Text label="เวลา" value={r.time} placeholder="2:22.7" onChange={(time) => set({ time }, "time")} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Pick label="สไตล์การวิ่ง" value={r.style} options={Object.entries(STYLES) as [Style, string][]} onChange={(style) => set({ style }, "")} />
            <Text label="อันดับผ่านโค้ง" value={r.corners} placeholder="3-3-2-1" onChange={(corners) => set({ corners }, "corners")} />
          </div>
          <Text label="เวลาทุก 200 ม. (ถ้ามี จะใช้เป็น pace จริง)" value={r.laps} placeholder="13.3 11.8 12.0 ..." onChange={(laps) => set({ laps }, "laps")} />
          <p className="text-[12px] text-ink-muted">แก้ผลแล้วกดปุ่มด้านล่างเพื่อให้การวิ่งเปลี่ยนตาม</p>
          <Regenerate />
          <button type="button" className="btn self-start" data-testid="delete-runner" onClick={() => setAsk(true)}>ลบม้าตัวนี้</button>
          {ask && <Confirm title={`ลบ ${r.name}?`} body="ม้าและ keyframe ของม้าตัวนี้จะหายไป (กด Undo เพื่อย้อนกลับได้)" action="ลบ" onClose={() => setAsk(false)}
            onYes={() => { edit((x) => ({ ...x, runners: x.runners.filter((y) => y.id !== r.id), cams: x.cams.map((c) => (c.runner === r.id ? { ...c, runner: null } : c)) })); onRunner(null); }} />}
        </>
      )}
    </div>
  );
}

const fileName = (p: Project) => `${p.name.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "race"}.race.json`;

export function FilesPanel({ project: p, onExport }: { project: Project; onExport: () => void }) {
  const { projects } = useStore();
  const [msg, setMsg] = useState("");
  const [races, setRaces] = useState<Extract<Loaded, { kind: "races" }>["races"] | null>(null);
  const [ask, setAsk] = useState<null | "delete" | "sample">(null);
  const open = (build: () => Project) => { try { addProject(build()); setMsg("เปิดไฟล์แล้ว"); } catch (e) { setMsg((e as Error).message); } };
  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const got = load(await file.text());
      if (got.kind === "project") open(() => got.project);
      else if (got.races.length === 1) open(got.races[0].build);
      else setRaces(got.races);
    } catch (e) { setMsg((e as Error).message); }
  };
  const save = async () => {
    const res = await saveJson(fileName(p), JSON.stringify(p, null, 1));
    setMsg(res === "failed" ? "บันทึกไฟล์ไม่สำเร็จ" : res === "cancelled" ? "" : "บันทึกไฟล์โปรเจกต์แล้ว");
  };
  const blank = () => addProject(Project.parse({ app: "otamasing-race-sim", version: 1, id: uid(), name: "เรสใหม่", race: { venue: "tokyo", track: "turf", distanceM: 2000 }, runners: [] }));
  return (
    <div className="flex flex-col gap-2 p-3" data-testid="files-panel">
      <h3 className="panel-title">โปรเจกต์ในเบราว์เซอร์นี้</h3>
      <ul className="flex max-h-[180px] flex-col overflow-auto border border-line">
        {projects.map((x) => (
          <li key={x.id}>
            <button type="button" aria-pressed={x.id === p.id} onClick={() => setActive(x.id)} data-testid="project-item"
              className={`w-full truncate px-2 py-1 text-left text-[13px] touch:py-2.5 ${x.id === p.id ? "bg-raised" : "hover:bg-raised/50"}`}>{x.name || "(ไม่มีชื่อ)"}</button>
          </li>
        ))}
      </ul>
      <p className="text-[12px] text-ink-muted">ทุกการแก้ไขบันทึกลงเบราว์เซอร์นี้อัตโนมัติ ใช้ไฟล์โปรเจกต์เพื่อสำรองหรือย้ายเครื่อง</p>
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className="btn" data-testid="new-project" onClick={blank}>+ เรสใหม่</button>
        <button type="button" className="btn" data-testid="load-sample" onClick={() => (projects.some((x) => x.id === "japan-cup-2026") ? setAsk("sample") : addProject(japanCup2026()))}>โหลดตัวอย่าง Japan Cup 2026</button>
        <button type="button" className="btn" data-testid="delete-project" onClick={() => setAsk("delete")}>ลบโปรเจกต์นี้</button>
      </div>
      <h3 className="panel-title mt-2">ไฟล์</h3>
      <div className="flex flex-wrap gap-1.5">
        <label className="btn">โหลดไฟล์ (โปรเจกต์ / compact / intro JSON)
          <input type="file" accept=".json,application/json" className="sr-only" data-testid="import-file" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <button type="button" className="btn" data-testid="save-file" onClick={() => void save()}>บันทึกไฟล์โปรเจกต์</button>
        <button type="button" className="btn btn-primary" data-testid="export-open" onClick={onExport}>ส่งออกวิดีโอ MP4</button>
      </div>
      {msg && <p className="text-[13px] text-yellow" role="status" data-testid="files-msg">{msg}</p>}
      <h3 className="panel-title mt-2">รีเซ็ต</h3>
      <Regenerate />
      <h3 className="panel-title mt-2">หน้าเล่นสำหรับ OBS</h3>
      <p className="text-[12px] text-ink-muted">บันทึกไฟล์โปรเจกต์จากที่นี่ แล้วโหลดใน <a href="#/dock" target="_blank" rel="noreferrer">หน้า Dock</a> (ใส่เป็น Custom Browser Dock ใน OBS) ซึ่งใช้ควบคุม <a href="#/player" target="_blank" rel="noreferrer">หน้า player</a> (Browser source): เล่น/หยุด มุมกล้อง กราฟิก และไฮไลท์ม้า</p>
      {races && (
        <Dialog title="เลือกเรสจากไฟล์" onClose={() => setRaces(null)} testId="race-chooser">
          <ul className="flex max-h-[50vh] flex-col overflow-auto border border-line">
            {races.map((x, i) => <li key={i}><button type="button" className="w-full px-2 py-1.5 text-left text-[13px] hover:bg-raised touch:py-3" onClick={() => { open(x.build); setRaces(null); }}>{x.label}</button></li>)}
          </ul>
        </Dialog>
      )}
      {ask === "delete" && <Confirm title={`ลบ "${p.name}"?`} body="โปรเจกต์นี้จะถูกลบออกจากเบราว์เซอร์และย้อนกลับไม่ได้ ถ้ายังต้องใช้ให้บันทึกไฟล์โปรเจกต์ไว้ก่อน" action="ลบ" onYes={() => removeProject(p.id)} onClose={() => setAsk(null)} />}
      {ask === "sample" && <Confirm title="โหลดตัวอย่างทับ?" body="Japan Cup 2026 ที่มีอยู่จะถูกแทนที่ด้วยตัวอย่างต้นฉบับ การแก้ไขในโปรเจกต์นั้นจะหายไป" action="โหลดทับ" onYes={() => addProject(japanCup2026())} onClose={() => setAsk(null)} />}
    </div>
  );
}
