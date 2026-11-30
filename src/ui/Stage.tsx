/** The 16:9 picture: the 3D canvas with the graphics canvas over it, fitted inside its parent, driven by an Engine. */
import { useEffect, useRef, type ReactNode } from "react";
import { Engine } from "../three/engine";
import type { Project } from "../lib/model";

export function Stage({ project, onEngine, children }: { project: Project; onEngine?: (e: Engine | null) => void; children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null);
  const gl = useRef<HTMLCanvasElement>(null), gfx = useRef<HTMLCanvasElement>(null);
  const engine = useRef<Engine | null>(null);

  useEffect(() => {
    const e = (engine.current = new Engine(gl.current!, gfx.current!));
    onEngine?.(e);
    const fit = () => {
      const r = host.current!.getBoundingClientRect();
      const w = Math.max(160, Math.floor(Math.min(r.width, (r.height * 16) / 9))), h = Math.floor((w * 9) / 16);
      frame.current!.style.width = `${w}px`;
      frame.current!.style.height = `${h}px`;
      e.resize(w, h);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(host.current!);
    fit();
    return () => { ro.disconnect(); onEngine?.(null); e.dispose(); engine.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { engine.current?.setProject(project); }, [project]);

  return (
    <div ref={host} className="flex size-full items-center justify-center overflow-hidden bg-black">
      <div ref={frame} className="relative" data-testid="stage">
        <canvas ref={gl} className="absolute inset-0 size-full" data-testid="stage-3d" />
        <canvas ref={gfx} className="pointer-events-none absolute inset-0 size-full" data-testid="stage-gfx" />
        {children}
      </div>
    </div>
  );
}
