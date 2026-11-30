import { useSyncExternalStore } from "react";
import type { Engine } from "../three/engine";

/** A value read from the engine; the component draws again only when that value changes. */
export function useEngine<T>(engine: Engine | null, read: (e: Engine) => T, idle: T): T {
  return useSyncExternalStore((l) => engine?.on(l) ?? (() => undefined), () => (engine ? read(engine) : idle));
}
