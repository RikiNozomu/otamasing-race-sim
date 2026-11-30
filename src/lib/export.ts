/** The race as an MP4 file, encoded in the browser (WebCodecs) frame by frame from the project's camera track. */
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { Engine } from "../three/engine";

export const canExport = () => typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined";

export interface ExportOptions { width: number; height: number; fps: number; from: number; to: number; onProgress: (done: number) => void; signal: AbortSignal }

/** H.264 where the browser encodes it (plays everywhere); VP9 inside the MP4 otherwise. */
const CODECS = [["avc1.64002A", "avc"], ["avc1.4D402A", "avc"], ["avc1.42002A", "avc"], ["vp09.00.41.08", "vp9"]] as const;

/** Resolves with the file, or null when cancelled. Throws an Error with a Thai message when the browser cannot encode. */
export async function exportMp4(engine: Engine, o: ExportOptions): Promise<{ blob: Blob; codec: "avc" | "vp9" } | null> {
  if (!canExport()) throw new Error("เบราว์เซอร์นี้ส่งออกวิดีโอไม่ได้ กรุณาใช้ Chrome หรือ Edge รุ่นใหม่บนคอมพิวเตอร์");
  const bitrate = Math.round((o.width >= 1920 ? 12e6 : 6e6) * (o.fps > 30 ? 1.5 : 1));
  let config: VideoEncoderConfig | null = null, kind: "avc" | "vp9" = "avc";
  for (const [codec, k] of CODECS) {
    const c: VideoEncoderConfig = { codec, width: o.width, height: o.height, bitrate, framerate: o.fps, ...(k === "avc" ? { avc: { format: "avc" as const } } : {}) };
    if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; kind = k; break; }
  }
  if (!config) throw new Error("เบราว์เซอร์นี้ไม่มีตัวเข้ารหัสวิดีโอสำหรับ MP4");

  const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: kind, width: o.width, height: o.height, frameRate: o.fps }, fastStart: "in-memory" });
  let failed: Error | null = null;
  const encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failed = e; } });
  encoder.configure(config);
  const wasPlaying = engine.playing;
  engine.pause();
  try {
    await engine.renderFrames({
      width: o.width, height: o.height, fps: o.fps, from: o.from, to: o.to,
      each: async (canvas, i, total) => {
        if (o.signal.aborted || failed) return false;
        const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / o.fps), duration: Math.round(1e6 / o.fps) });
        encoder.encode(frame, { keyFrame: i % (o.fps * 2) === 0 });
        frame.close();
        // let the encoder catch up, and the page draw its progress bar
        while (encoder.encodeQueueSize > 4) await new Promise((r) => setTimeout(r, 4));
        if (i % 10 === 0) { o.onProgress((i + 1) / total); await new Promise((r) => setTimeout(r)); }
        return true;
      },
    });
    if (failed) throw new Error(`เข้ารหัสวิดีโอไม่สำเร็จ: ${(failed as Error).message}`);
    if (o.signal.aborted) return null;
    await encoder.flush();
    muxer.finalize();
    return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), codec: kind };
  } finally {
    if (encoder.state !== "closed") encoder.close();
    if (wasPlaying) engine.play();
  }
}
