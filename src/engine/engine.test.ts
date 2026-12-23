import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEngine, type Engine } from './engine';

vi.mock('roughjs', () => ({ default: { generator: () => ({}), canvas: () => ({}) } }));

let engine: Engine | undefined;
afterEach(() => {
  engine?.destroy();
  engine = undefined;
  vi.unstubAllGlobals();
});

function mount() {
  let modal = false;
  const doc = Object.assign(new EventTarget(), { querySelector: () => modal ? {} : null });
  const win = Object.assign(new EventTarget(), { setTimeout: () => 1 });
  class Field extends EventTarget {
    matches() { return true; }
  }
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  vi.stubGlobal('Element', Field);
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });

  const ctx = { setTransform() {}, fillRect() {} };
  const canvas = Object.assign(new EventTarget(), {
    clientWidth: 400, clientHeight: 300, style: {}, getContext: () => ctx,
  }) as unknown as HTMLCanvasElement;
  const editor = Object.assign(new EventTarget(), { style: {} }) as unknown as HTMLTextAreaElement;
  const onCommit = vi.fn();
  const board = createEngine({ canvas, editor, onCommit });
  engine = board;
  board.load({ elements: [{ id: 'r1', type: 'rectangle', x: 1, y: 2, w: 30, h: 40 }], view: { sx: 0, sy: 0, zoom: 1 } });
  board.selectAll();

  function clipboard(type: string, field = false) {
    const getData = vi.fn(() => 'pasted text');
    const setData = vi.fn();
    const event = Object.assign(new Event(type, { cancelable: true }), { clipboardData: { files: [], getData, setData } });
    if (field) Object.defineProperty(event, 'target', { value: new Field() });
    doc.dispatchEvent(event);
    return { event, getData, setData };
  }
  return { board, onCommit, clipboard, setModal: (on: boolean) => { modal = on; } };
}

describe('board clipboard ownership', () => {
  for (const type of ['copy', 'cut', 'paste']) {
    it(`leaves ${type} to an open modal`, () => {
      const { board, clipboard, onCommit, setModal } = mount();
      const before = structuredClone(board.getElements());
      setModal(true);
      const { event, getData, setData } = clipboard(type);
      expect(event.defaultPrevented).toBe(false);
      expect(getData).not.toHaveBeenCalled();
      expect(setData).not.toHaveBeenCalled();
      expect(board.getElements()).toEqual(before);
      expect(onCommit).not.toHaveBeenCalled();
    });

    it(`resumes board ${type} after the modal closes`, () => {
      const { board, clipboard, onCommit, setModal } = mount();
      setModal(true);
      setModal(false);
      const { event, getData, setData } = clipboard(type);
      expect(event.defaultPrevented).toBe(true);
      expect(board.getElements()).toHaveLength(type === 'cut' ? 0 : type === 'paste' ? 2 : 1);
      expect(onCommit).toHaveBeenCalledTimes(type === 'copy' ? 0 : 1);
      if (type === 'paste') {
        expect(getData).toHaveBeenCalledWith('text/plain');
        expect(board.getElements().at(-1)?.text).toBe('pasted text');
      } else {
        expect(setData).toHaveBeenCalledWith('text/plain', expect.stringContaining('"id":"r1"'));
      }
    });

    it(`leaves field ${type} alone`, () => {
      const { board, clipboard, onCommit } = mount();
      const before = structuredClone(board.getElements());
      const { event, getData, setData } = clipboard(type, true);
      expect(event.defaultPrevented).toBe(false);
      expect(getData).not.toHaveBeenCalled();
      expect(setData).not.toHaveBeenCalled();
      expect(board.getElements()).toEqual(before);
      expect(onCommit).not.toHaveBeenCalled();
    });
  }
});
