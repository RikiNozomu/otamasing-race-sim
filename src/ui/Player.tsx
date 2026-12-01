/**
 * The player page for OBS (#/player): the active project full screen, no controls. The dock page (#/dock) in the same
 * browser drives it: which replay, play / pause / seek, speed, camera, graphics and highlighted runners.
 * ?autoplay=1 starts by itself, ?loop=1 starts again at the end, ?t=12 starts at 12 s.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { onCommand, setStatus, useLive } from "../lib/live";
import { useProject } from "../lib/store";
import { anchorOf } from "../three/camera";
import type { Engine } from "../three/engine";
import { Stage } from "./Stage";

export function Player() {
  const stored = useProject(), live = useLive();
  // the dock's switches win over the project's own graphics settings
  const project = useMemo(() => (live.overlay ? { ...stored, overlay: live.overlay } : stored), [stored, live.overlay]);
  const [engine, setEngine] = useState<Engine | null>(null);
  const q = useRef(new URLSearchParams(location.hash.split("?")[1] ?? "")).current;

  useEffect(() => {
    if (!engine) return;
    (window as unknown as { __engine?: Engine }).__engine = engine;
    const loop = q.get("loop") === "1";
    const offLoop = engine.on(() => { if (loop && !engine.playing && engine.t >= engine.duration) { engine.seek(0); engine.play(); } });
    const offCmd = onCommand((c) => { if (c.type === "play") engine.play(); else if (c.type === "pause") engine.pause(); else engine.seek(c.t); });
    // where the player is, for the dock's seek bar: a few times a second, only when something changed
    let last = "";
    const tell = setInterval(() => {
      const f = engine.field, a = f && engine.cam !== "track" ? anchorOf(engine.cam, f) : null;
      const s = { t: Math.round(engine.t * 10) / 10, playing: engine.playing, duration: engine.duration, turn: a ? Math.round(Math.atan2(a.hz, a.hx) * 100) / 100 : 0 };
      const key = JSON.stringify(s);
      if (key !== last) { last = key; setStatus(s); }
    }, 200);
    queueMicrotask(() => {
      if (q.get("t")) engine.seek(Number(q.get("t")) || 0);
      if (q.get("autoplay") === "1") engine.play();
    });
    return () => { offLoop(); offCmd(); clearInterval(tell); };
  }, [engine, q]);

  useEffect(() => { engine?.setCam(live.cam); }, [engine, live.cam]);
  useEffect(() => { engine?.setRate(live.rate); }, [engine, live.rate]);
  useEffect(() => { engine?.setHighlight(live.highlight.filter((id) => stored.runners.some((r) => r.id === id)), live.dim, live.beam); }, [engine, live.highlight, live.dim, live.beam, stored.runners]);

  return (
    <div className="fixed inset-0 bg-black" data-testid="player">
      <Stage project={project} onEngine={setEngine} />
    </div>
  );
}
