import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { UiIcons } from './icons';
import { HELP } from './config';
import type { Engine } from '../engine/engine';

type FocusFallback = RefObject<HTMLElement | null>;
interface ModalProps { title: string; onClose: () => void; width?: number; children: ReactNode; focusFallback?: FocusFallback }

const focusable = 'a[href], button, input, select, textarea, [tabindex]';

function restoreModalFocus(previous: HTMLElement | null, focusFallback?: FocusFallback): void {
  if (previous?.isConnected) {
    previous.focus({ preventScroll: true });
    if (document.activeElement === previous) return;
  }
  // The launcher can disappear or be replaced while the dialog is open.
  const fallback = focusFallback?.current;
  if (fallback?.isConnected && fallback !== previous) fallback.focus({ preventScroll: true });
}

/** A modal that keeps keyboard focus inside and restores it on dismissal. */
export function Modal({ title, onClose, width, children, focusFallback }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const active = document.activeElement;
    const previous = active instanceof HTMLElement && active !== document.body ? active : null;
    dialog.showModal();
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      restoreModalFocus(previous, focusFallback);
    };
  }, [focusFallback]);
  return (
    <dialog ref={dialogRef} className="modal" aria-label={title} aria-modal="true" data-modal-open="true"
      onCancel={e => { e.preventDefault(); onClose(); }}
      onPointerDown={e => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
      onKeyDown={e => {
        // Keep Escape out of board shortcuts while letting the native dialog cancel.
        if (e.key === 'Escape') {
          e.stopPropagation();
          return;
        }
        if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
        const stops = [...e.currentTarget.querySelectorAll<HTMLElement>(focusable)].filter(el =>
          el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') &&
          el.getClientRects().length > 0 && getComputedStyle(el).visibility === 'visible');
        const first = stops[0], last = stops.at(-1);
        // Native modality inerts the board; wrapping here also skips the browser chrome.
        const next = e.shiftKey && document.activeElement === first ? last
          : !e.shiftKey && document.activeElement === last ? first : null;
        if (next) { e.preventDefault(); next.focus(); }
      }}>
      <div className="island dialog" style={width ? { width: `min(${width}px, 100%)` } : undefined}>
        <header><h2>{title}</h2><button ref={closeRef} className="icon-btn" aria-label="Close" onClick={onClose}>{UiIcons.close}</button></header>
        {children}
      </div>
    </dialog>
  );
}

export function HelpDialog({ onClose, focusFallback }: { onClose: () => void; focusFallback?: FocusFallback }) {
  return (
    <Modal title="Keyboard shortcuts" width={680} onClose={onClose} focusFallback={focusFallback}>
      <div className="help">
        {HELP.map(([a, k]) => (k ? <div key={a}><span>{a}</span><kbd>{k}</kbd></div> : <h4 key={a}>{a}</h4>))}
      </div>
      <p className="hint-text">
        Scrawl v{__APP_VERSION__} · <a href="https://github.com/RedSnoww12/scrawl/releases" target="_blank" rel="noopener noreferrer">What's new</a>
      </p>
    </Modal>
  );
}

export function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

interface ExportProps { engine: Engine; hasSelection: boolean; fileName: string; onClose: () => void; toast: (msg: string) => void; focusFallback?: FocusFallback }

export function ExportDialog({ engine, hasSelection, fileName, onClose, toast, focusFallback }: ExportProps) {
  const [bg, setBg] = useState(true);
  const [onlySel, setOnlySel] = useState(hasSelection);
  const [scale, setScale] = useState(2);
  const [preview, setPreview] = useState('');
  const opts = { background: bg, onlySelected: onlySel, scale };
  useEffect(() => {
    const c = engine.exportCanvas({ background: bg, onlySelected: onlySel, scale });
    setPreview(c ? c.toDataURL('image/png') : '');
  }, [engine, bg, onlySel, scale]);
  const png = () => engine.exportCanvas(opts)?.toBlob(b => { if (b) { download(b, fileName + '.png'); toast(`Exported ${fileName}.png`); } });
  const svg = () => { const s = engine.exportSvg(opts); if (s) { download(new Blob([s], { type: 'image/svg+xml' }), fileName + '.svg'); toast(`Exported ${fileName}.svg`); } };
  const copy = () => {
    const c = engine.exportCanvas(opts); if (!c) return;
    const blocked = () => toast('This browser blocked image copying. Use Download PNG instead.');
    try {
      const blob = new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('empty')))));
      navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => toast('Copied the image'), blocked);
    } catch { blocked(); }
  };
  return (
    <Modal title="Export image" onClose={onClose} focusFallback={focusFallback}>
      <div className="preview">{preview ? <img src={preview} alt="Preview of the exported drawing" /> : <span>Nothing to export yet</span>}</div>
      <div className="opts">
        <label><input type="checkbox" id="expBg" checked={bg} onChange={e => setBg(e.target.checked)} /> Paper background</label>
        <label><input type="checkbox" id="expSel" checked={onlySel} disabled={!hasSelection} onChange={e => setOnlySel(e.target.checked)} /> Only selected</label>
        <label>Scale <select id="expScale" value={scale} onChange={e => setScale(+e.target.value)}><option value="1">1×</option><option value="2">2×</option><option value="3">3×</option></select></label>
      </div>
      <div className="actions">
        <button className="btn primary" onClick={png}>Download PNG</button>
        <button className="btn" onClick={svg}>Download SVG</button>
        <button className="btn" onClick={copy}>Copy PNG</button>
      </div>
    </Modal>
  );
}

export function Toast({ message }: { message: string }) {
  if (!message) return null;
  return <div id="toast" role="status">{message}</div>;
}
