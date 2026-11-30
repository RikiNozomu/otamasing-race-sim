/**
 * The player page for OBS (#/player): the active project full screen with its camera track, no controls.
 * ?autoplay=1 starts by itself, ?loop=1 starts again at the end, ?t=12 starts at 12 s. The editor in another tab of
 * the same browser drives it (play, pause, seek). OBS keeps its own storage, so there a project file is loaded here.
 */
import { useEffect, useRef, useState } from "react";
import type { Engine } from "../three/engine";
import { load } from "../lib/importRace";
import { addProject, useProject } from "../lib/store";
import { Stage } from "./Stage";

export const CHANNEL = "otamasing-race-sim";
export type Remote = { type: "play" } | { type: "pause" } | { type: "seek"; t: number };

export function Player() {
  const project = useProject();
  const engine = useRef<Engine | null>(null);
  const [idle, setIdle] = useState(true);
  const [error, setError] = useState("");
  const q = new URLSearchParams(location.hash.split("?")[1] ?? "");
  const loop = q.get("loop") === "1";

  useEffect(() => {
    const ch = new BroadcastChannel(CHANNEL);
    ch.onmessage = (m: MessageEvent<Remote>) => {
      const e = engine.current;
      if (!e) return;
      if (m.data.type === "play") e.play();
      else if (m.data.type === "pause") e.pause();
      else e.seek(m.data.t);
    };
    return () => ch.close();
  }, []);

  const ready = (e: Engine | null) => {
    engine.current = e;
    if (!e) return;
    (window as unknown as { __engine?: Engine }).__engine = e;
    e.on(() => {
      setIdle(!e.playing && e.t === 0);
      if (loop && !e.playing && e.t >= e.duration) { e.seek(0); e.play(); }
    });
    queueMicrotask(() => {
      if (q.get("t")) e.seek(Number(q.get("t")) || 0);
      if (q.get("autoplay") === "1") e.play();
    });
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    try {
      const got = load(await file.text());
      addProject(got.kind === "project" ? got.project : got.races[0].build());
      setError("");
    } catch (err) { setError((err as Error).message); }
  };

  return (
    <div className="fixed inset-0 bg-black" data-testid="player">
      <Stage project={project} onEngine={ready} />
      {idle && (
        <div className="absolute bottom-4 left-4 flex items-center gap-2 text-[13px] opacity-0 transition-opacity hover:opacity-100 focus-within:opacity-100">
          <button type="button" className="btn btn-primary" onClick={() => engine.current?.play()}>เล่น</button>
          <label className="btn">โหลดไฟล์โปรเจกต์<input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} /></label>
          <span className="bg-panel px-2 py-1">{project.name}</span>
          {error && <span className="bg-danger-bg px-2 py-1 text-danger-ink">{error}</span>}
        </div>
      )}
    </div>
  );
}
