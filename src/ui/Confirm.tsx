/** A small in-page dialog (browser confirm boxes do not show inside OBS docks). */
import type { ReactNode } from "react";

export function Dialog({ title, children, onClose, testId }: { title: string; children: ReactNode; onClose: () => void; testId?: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} data-testid={testId} className="flex max-h-full w-full max-w-[460px] flex-col gap-3 overflow-auto border border-line bg-panel p-4">
        <h2 className="font-display text-[20px] font-bold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ title, body, action, onYes, onClose }: { title: string; body: string; action: string; onYes: () => void; onClose: () => void }) {
  return (
    <Dialog title={title} onClose={onClose} testId="confirm">
      <p className="text-[14px] text-ink-muted">{body}</p>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn" onClick={onClose}>ยกเลิก</button>
        <button type="button" className="btn btn-primary" data-testid="confirm-yes" onClick={() => { onYes(); onClose(); }}>{action}</button>
      </div>
    </Dialog>
  );
}
