/** The MP4 export: size, frame rate and range, then a progress bar while the frames are encoded. */
import { useRef, useState } from "react";
import { saveFile } from "@talkmazing/broadcast-shared/lib/download";
import { canExport, exportMp4 } from "../lib/export";
import type { Project } from "../lib/model";
import type { Engine } from "../three/engine";
import { Dialog } from "./Confirm";
import { Num } from "./Inspector";

const SIZES = { "1080": [1920, 1080], "720": [1280, 720] } as const;

export function ExportDialog({ project, engine, onClose }: { project: Project; engine: Engine; onClose: () => void }) {
  const [size, setSize] = useState<keyof typeof SIZES>("1080");
  const [fps, setFps] = useState(30);
  const [from, setFrom] = useState(0);
  const [to, setTo] = useState(Math.ceil(engine.duration));
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState("");
  const abort = useRef<AbortController | null>(null);
  const busy = progress != null;

  const run = async () => {
    const [width, height] = SIZES[size];
    abort.current = new AbortController();
    setProgress(0); setMsg("");
    try {
      const got = await exportMp4(engine, { width, height, fps, from, to: Math.min(to, engine.duration), onProgress: setProgress, signal: abort.current.signal });
      if (!got) { setMsg("ยกเลิกแล้ว"); return; }
      const name = `${project.name.trim().replace(/[^\p{L}\p{N}]+/gu, "-") || "race"}-${height}p${fps}.mp4`;
      const res = await saveFile(name, got.blob, { description: "MP4 video", mime: "video/mp4", ext: ".mp4" });
      setMsg(res === "failed" ? "บันทึกไฟล์ไม่สำเร็จ" : res === "cancelled" ? "ยกเลิกการบันทึก" : `บันทึก ${name} แล้ว (${(got.blob.size / 1e6).toFixed(1)} MB${got.codec === "vp9" ? ", เข้ารหัสแบบ VP9 เพราะเบราว์เซอร์นี้ไม่มี H.264" : ""})`);
    } catch (e) { setMsg((e as Error).message); } finally { setProgress(null); }
  };

  return (
    <Dialog title="ส่งออกวิดีโอ MP4" onClose={() => { if (!busy) onClose(); }} testId="export-dialog">
      {!canExport() && <p className="text-[13px] text-yellow">เบราว์เซอร์นี้ส่งออกวิดีโอไม่ได้ กรุณาใช้ Chrome หรือ Edge รุ่นใหม่บนคอมพิวเตอร์</p>}
      <p className="text-[13px] text-ink-muted">วิดีโอใช้กล้องตาม timeline พร้อมกราฟิกที่เปิดอยู่ ไม่มีเสียง ระหว่างส่งออกกรุณาเปิดแท็บนี้ค้างไว้</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-0.5"><span className="label">ขนาด</span>
          <select className="input" value={size} disabled={busy} data-testid="export-size" onChange={(e) => setSize(e.target.value as keyof typeof SIZES)}><option value="1080">1920 × 1080</option><option value="720">1280 × 720</option></select>
        </label>
        <label className="flex flex-col gap-0.5"><span className="label">เฟรมต่อวินาที</span>
          <select className="input" value={fps} disabled={busy} data-testid="export-fps" onChange={(e) => setFps(Number(e.target.value))}><option value={30}>30</option><option value={60}>60</option></select>
        </label>
        <Num label="เริ่มที่ (วินาที)" value={from} step={1} digits={1} disabled={busy} testId="export-from" onChange={(v) => setFrom(Math.max(0, Math.min(v, to - 1)))} />
        <Num label="จบที่ (วินาที)" value={to} step={1} digits={1} disabled={busy} testId="export-to" onChange={(v) => setTo(Math.max(from + 1, Math.min(v, Math.ceil(engine.duration))))} />
      </div>
      {busy && (
        <div className="flex items-center gap-2" data-testid="export-progress">
          <progress className="h-3 flex-1 accent-yellow" value={progress} max={1} /><span className="w-12 text-right font-mono text-[13px]">{Math.round(progress * 100)}%</span>
        </div>
      )}
      {msg && <p className="text-[13px] text-yellow" role="status" data-testid="export-msg">{msg}</p>}
      <div className="flex justify-end gap-2">
        {busy ? <button type="button" className="btn" data-testid="export-cancel" onClick={() => abort.current?.abort()}>ยกเลิก</button> : <button type="button" className="btn" onClick={onClose}>ปิด</button>}
        <button type="button" className="btn btn-primary" data-testid="export-start" disabled={busy || !canExport()} onClick={() => void run()}>เริ่มส่งออก</button>
      </div>
    </Dialog>
  );
}
