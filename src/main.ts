import './style.css';
import type { MultiPolygon } from 'polygon-clipping';
import { applyCut, type Cut, cutResult, Fold, paperArea, POINT_COUNTS, type PointCount, type Vec } from './geometry';
import { downloadPdf, printTemplate } from './output';
import { PRESETS, presetCuts, randomCuts } from './presets';
import { drawEditor, drawPreview, editorView, paintSnowflake } from './render';
import { designToHash, hashToDesign, type SharedDesign } from './share';
import { PAGE, type PaperSize, templateSvg } from './template';

const PENS = [
  { label: 'Small', width: 0.035 },
  { label: 'Medium', width: 0.065 },
  { label: 'Big', width: 0.11 },
] as const;

interface State {
  points: PointCount;
  /** The preset currently shown unchanged, or null once the design has been edited. */
  preset: string | null;
  cuts: Cut[];
  pen: number;
  paper: PaperSize;
}

const STORAGE_KEY = 'snowflakes:v1';

function loadState(): State {
  const fallback: State = { points: 6, preset: 'star', cuts: [], pen: 1, paper: 'letter' };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<State> | null;
    if (!saved) return { ...fallback, cuts: presetCuts(PRESETS[1], new Fold(6)) };
    const points = POINT_COUNTS.find((count) => count === saved.points) ?? fallback.points;
    const preset = PRESETS.find(({ id }) => id === saved.preset);
    return {
      points,
      preset: preset?.id ?? null,
      cuts: preset ? presetCuts(preset, new Fold(points)) : Array.isArray(saved.cuts) ? saved.cuts : [],
      pen: typeof saved.pen === 'number' && saved.pen in PENS ? saved.pen : 1,
      paper: saved.paper === 'a4' ? 'a4' : 'letter',
    };
  } catch {
    return { ...fallback, cuts: presetCuts(PRESETS[1], new Fold(6)) };
  }
}

const sharedDesign = (): SharedDesign | null => hashToDesign(location.hash, PRESETS.map(({ id }) => id));

function clearHash(): void {
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
}

function applyShared(target: State, design: SharedDesign): void {
  const preset = PRESETS.find(({ id }) => id === design.preset);
  target.points = design.points;
  target.preset = preset?.id ?? null;
  target.cuts = preset ? presetCuts(preset, new Fold(design.points)) : design.cuts;
  target.paper = design.paper;
}

const state = loadState();
const initialShare = sharedDesign();
if (initialShare) {
  applyShared(state, initialShare);
  save();
}
clearHash();
let fold = new Fold(state.points);
const undoStack: Cut[][] = [];

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const editor = $<HTMLCanvasElement>('editor');
const preview = $<HTMLCanvasElement>('preview');
const status = $<HTMLParagraphElement>('status');

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be unavailable (private browsing); the app still works without it.
  }
}

let hover: Vec | null = null;
let frame = 0;
let paper: MultiPolygon | null = null;
let drawing: { id: number; cut: Extract<Cut, { kind: 'stroke' }>; last: Vec; paper: MultiPolygon | null } | null = null;
let tool: 'freehand' | 'lines' = 'lines';
let vertices: Vec[] = [];

function snapToStart(at: Vec): Vec {
  const scale = editorView(fold, editor.clientWidth, editor.clientHeight).scale;
  const first = vertices[0];
  return vertices.length >= 3 && Math.hypot(at[0] - first[0], at[1] - first[1]) * scale <= 12 ? first : at;
}

function currentPaper(): MultiPolygon {
  paper ??= paperArea(state.cuts, fold);
  if (!drawing) return paper;
  return drawing.paper ??= applyCut(paper, drawing.cut, fold, state.cuts);
}

function reportCutError(error: unknown): void {
  console.error('Could not calculate the cut shape', error);
  status.textContent = 'Could not calculate this cut shape. Try undoing the last cut or drawing a simpler one.';
}

function render(): void {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    try {
      const remaining = currentPaper();
      drawEditor(
        editor, fold, remaining,
        tool === 'freehand' && hover ? { at: hover, width: PENS[state.pen].width } : null,
        tool === 'lines' ? { vertices, next: hover && snapToStart(hover) } : null,
      );
      drawPreview(preview, fold, remaining);
    } catch (error) {
      reportCutError(error);
    }
  });
}

function changed(): void {
  vertices = [];
  paper = null;
  status.textContent = '';
  updateButtons();
  render();
  save();
}

function remember(): void {
  undoStack.push(state.cuts.map((cut) => ({ ...cut, pts: [...cut.pts] })));
  if (undoStack.length > 100) undoStack.shift();
}

function commitCut(cut: Cut, remaining: MultiPolygon): void {
  remember();
  state.cuts.push(cut);
  state.preset = null;
  paper = remaining;
  vertices = [];
  status.textContent = '';
  updateButtons();
  save();
}

function segmented<T>(
  host: HTMLElement,
  options: readonly { value: T; label: string }[],
  isActive: (value: T) => boolean,
  choose: (value: T) => void,
): () => void {
  const buttons = options.map(({ value, label }) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      if (drawing) return;
      choose(value);
      sync();
    });
    host.append(button);
    return { button, value };
  });
  const sync = () => buttons.forEach(({ button, value }) => button.setAttribute('aria-pressed', String(isActive(value))));
  sync();
  return sync;
}

const presetButtons = PRESETS.map((preset) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'preset';
  const thumb = document.createElement('canvas');
  thumb.width = thumb.height = 112;
  const label = document.createElement('span');
  label.textContent = preset.name;
  button.append(thumb, label);
  button.addEventListener('click', () => {
    if (drawing) return;
    remember();
    state.preset = preset.id;
    state.cuts = presetCuts(preset, fold);
    changed();
  });
  $('random-design').before(button);
  return { preset, button, thumb };
});

$('random-design').addEventListener('click', () => {
  if (drawing) return;
  const cuts = randomCuts(fold);
  remember();
  state.preset = null;
  state.cuts = cuts;
  changed();
});

function drawThumbnails(): void {
  for (const { preset, thumb } of presetButtons) {
    const ctx = thumb.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, thumb.width, thumb.height);
    ctx.translate(thumb.width / 2, thumb.height / 2);
    paintSnowflake(ctx, fold, paperArea(presetCuts(preset, fold), fold), (thumb.width / 2 - 4) * Math.cos(fold.half), '#ffffff');
  }
}

const syncPoints = segmented(
  $('points'),
  POINT_COUNTS.map((value) => ({ value, label: String(value) })),
  (value) => value === state.points,
  (value) => {
    state.points = value;
    fold = new Fold(value);
    const preset = PRESETS.find((p) => p.id === state.preset);
    // Unedited presets are redrawn for the new fold; custom drawings stretch to fit.
    if (preset) state.cuts = presetCuts(preset, fold);
    drawThumbnails();
    changed();
  },
);
segmented(
  $('drawing-tools'),
  [{ value: 'lines', label: 'Lines' }, { value: 'freehand', label: 'Freehand' }] as const,
  (value) => value === tool,
  (value) => {
    if (value === tool) return;
    tool = value;
    vertices = [];
    hover = null;
    updateButtons();
    render();
  },
);
segmented(
  $('pens'),
  PENS.map(({ label }, value) => ({ value, label })),
  (value) => value === state.pen,
  (value) => {
    state.pen = value;
    save();
  },
);
const syncPapers = segmented(
  $('papers'),
  (Object.keys(PAGE) as PaperSize[]).map((value) => ({ value, label: PAGE[value].label })),
  (value) => value === state.paper,
  (value) => {
    state.paper = value;
    save();
  },
);

function updateButtons(): void {
  syncPoints();
  syncPapers();
  for (const { preset, button } of presetButtons) button.setAttribute('aria-pressed', String(preset.id === state.preset));
  $<HTMLButtonElement>('undo').disabled = undoStack.length === 0 && !vertices.length;
  $<HTMLButtonElement>('clear').disabled = state.cuts.length === 0 && !vertices.length;
  const cancelLine = $<HTMLButtonElement>('cancel-line');
  cancelLine.hidden = tool !== 'lines';
  cancelLine.disabled = !vertices.length;
  $<HTMLFieldSetElement>('scissors-size').disabled = tool === 'lines';
  $('draw-hint').textContent = tool === 'lines'
    ? 'Tap to place corners. Cut to an edge or tap the first point to close a loop.'
    : 'Draw your cuts. When a piece comes loose, it falls away.';
  $('preview-caption').textContent = `A ${state.points}-point snowflake, unfolded.`;
}

$('undo').addEventListener('click', () => {
  if (drawing) return;
  if (vertices.length) {
    vertices.pop();
    updateButtons();
    render();
    return;
  }
  const previous = undoStack.pop();
  if (!previous) return;
  state.cuts = previous;
  state.preset = null;
  changed();
});
$('clear').addEventListener('click', () => {
  if (drawing) return;
  if (state.cuts.length) remember();
  state.cuts = [];
  state.preset = 'blank';
  changed();
});

function checkLine(closed: boolean): void {
  if (vertices.length >= 2) {
    try {
      const cut: Cut = { kind: 'line', pts: vertices.map((point) => fold.fromXY(point)) };
      const { detached, remaining } = cutResult(currentPaper(), cut, fold, state.cuts);
      if (detached) commitCut(cut, remaining);
      else if (closed) {
        vertices = [];
        status.textContent = 'That loop didn’t remove any paper.';
      }
    } catch (error) {
      reportCutError(error);
    }
  }
  updateButtons();
  render();
}

function cancelLine(): void {
  vertices = [];
  status.textContent = '';
  updateButtons();
  render();
}

$('cancel-line').addEventListener('click', cancelLine);
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && vertices.length) cancelLine();
});

function toWedge(event: PointerEvent): Vec {
  const rect = editor.getBoundingClientRect();
  const view = editorView(fold, rect.width, rect.height);
  return [(event.clientX - rect.left - view.originX) / view.scale, (view.originY - (event.clientY - rect.top)) / view.scale];
}

editor.addEventListener('pointerdown', (event) => {
  if (drawing || (event.pointerType === 'mouse' && event.button !== 0)) return;
  event.preventDefault();
  const at = toWedge(event);
  if (tool === 'lines') {
    const point = snapToStart(at);
    const closesLoop = point === vertices[0];
    vertices.push(point);
    hover = event.pointerType === 'touch' ? null : point;
    status.textContent = '';
    checkLine(closesLoop);
    return;
  }
  editor.setPointerCapture(event.pointerId);
  drawing = { id: event.pointerId, cut: { kind: 'stroke', pts: [fold.fromXY(at)], w: PENS[state.pen].width }, last: at, paper: null };
  status.textContent = '';
  hover = at;
  render();
});

editor.addEventListener('pointermove', (event) => {
  const at = toWedge(event);
  hover = event.pointerType === 'touch' ? null : at;
  if (drawing?.id === event.pointerId) {
    const scale = editorView(fold, editor.clientWidth, editor.clientHeight).scale;
    if (Math.hypot(at[0] - drawing.last[0], at[1] - drawing.last[1]) * scale >= 2) {
      drawing.cut.pts.push(fold.fromXY(at));
      drawing.last = at;
      drawing.paper = null;
    }
  }
  render();
});

const finish = (event: PointerEvent) => {
  if (drawing?.id !== event.pointerId) return;
  if (event.type === 'pointerup') {
    const at = toWedge(event);
    if (Math.hypot(at[0] - drawing.last[0], at[1] - drawing.last[1]) > 1e-6) {
      drawing.cut.pts.push(fold.fromXY(at));
      drawing.paper = null;
    }
  }
  try {
    commitCut(drawing.cut, currentPaper());
  } catch (error) {
    reportCutError(error);
  } finally {
    drawing = null;
    if (event.pointerType === 'touch') hover = null;
    render();
  }
};
editor.addEventListener('pointerup', finish);
editor.addEventListener('pointercancel', finish);
editor.addEventListener('pointerleave', () => {
  if (!drawing) {
    hover = null;
    render();
  }
});

// Output.
const fileName = () => `snowflake-${state.points}-points.pdf`;
$('print').addEventListener('click', () => {
  try {
    const remaining = currentPaper();
    printTemplate(templateSvg(fold, remaining, state.paper), state.paper);
  } catch (error) {
    reportCutError(error);
  }
});
$('pdf').addEventListener('click', async () => {
  const button = $<HTMLButtonElement>('pdf');
  button.disabled = true;
  status.textContent = 'Making your PDF…';
  try {
    const remaining = currentPaper();
    await downloadPdf(templateSvg(fold, remaining, state.paper), state.paper, fileName());
    status.textContent = 'PDF saved! Check your downloads.';
  } catch (error) {
    console.error(error);
    status.textContent = 'Sorry, the PDF could not be made. Try “Print template” and choose “Save as PDF”.';
  } finally {
    button.disabled = false;
  }
});

// Share.
window.addEventListener('hashchange', () => {
  const design = sharedDesign();
  clearHash();
  if (!design || drawing) return;
  remember();
  applyShared(state, design);
  fold = new Fold(state.points);
  drawThumbnails();
  changed();
});
$('share').addEventListener('click', async () => {
  const url = new URL(location.href);
  url.hash = designToHash(state);
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      await navigator.share({ title: 'My snowflake', url: url.href });
      return;
    }
    await navigator.clipboard.writeText(url.href);
    status.textContent = 'Link copied! Share it to show your snowflake.';
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    console.error(error);
    window.prompt('Copy this link to share your snowflake:', url.href);
  }
});

// Install as an app.
let installPrompt: (Event & { prompt(): Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event as typeof installPrompt;
  $('install').hidden = false;
});
$('install').addEventListener('click', async () => {
  await installPrompt?.prompt();
  installPrompt = null;
  $('install').hidden = true;
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('Offline support unavailable', error));
  });
}

new ResizeObserver(render).observe(editor);
new ResizeObserver(render).observe(preview);
drawThumbnails();
updateButtons();
render();
