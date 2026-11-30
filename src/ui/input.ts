/**
 * Which kind of input was used last (mouse, finger or pen): <html data-input="..."> switches the roomier tablet
 * layout on, and a resting palm is ignored while a pen is in use.
 */
let penAt = 0;

export function watchInput() {
  const set = (e: PointerEvent) => {
    if (e.pointerType === "pen") penAt = performance.now();
    document.documentElement.dataset.input = e.pointerType || "mouse";
  };
  addEventListener("pointerdown", set, true);
  addEventListener("pointermove", (e) => { if (e.pointerType === "pen") penAt = performance.now(); }, true);
  if (matchMedia("(pointer: coarse)").matches) document.documentElement.dataset.input = "touch";
}

/** A finger touching while a pen is on (or just left) the screen is the palm of the hand holding it. */
export const isPalm = (e: { pointerType: string }) => e.pointerType === "touch" && performance.now() - penAt < 700;
/** The pen's side button (barrel), which works like the middle mouse button here. */
export const isBarrel = (e: PointerEvent) => e.pointerType === "pen" && (e.button === 2 || e.button === 5 || (e.buttons & 2) !== 0 || (e.buttons & 32) !== 0);
export const isTouchInput = () => { const k = document.documentElement.dataset.input; return k === "touch" || k === "pen"; };
