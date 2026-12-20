import type { MultiPolygon } from 'polygon-clipping';
import type { Fold, Vec } from './geometry';

export const COLORS = {
  table: '#e8f1fb',
  paper: '#ffffff',
  paperEdge: '#9db8d6',
  cut: '#c3daf2',
  cutEdge: '#4d86c4',
  label: '#4b6584',
  sky: '#1e4f8a',
};

function traceRing(path: Path2D, ring: Vec[], scale: number): void {
  ring.forEach(([x, y], i) => (i ? path.lineTo(x * scale, -y * scale) : path.moveTo(x * scale, -y * scale)));
  path.closePath();
}

function paperPath(paper: MultiPolygon, scale: number): Path2D {
  const path = new Path2D();
  for (const polygon of paper) {
    for (const ring of polygon) traceRing(path, ring, scale);
  }
  return path;
}

/** Prepares a canvas for crisp drawing at its CSS size and returns that size. */
export function fitCanvas(canvas: HTMLCanvasElement): { width: number; height: number; ctx: CanvasRenderingContext2D } {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { width, height, ctx };
}

export interface EditorView {
  /** Screen position of the wedge point (the centre of the snowflake). */
  originX: number;
  originY: number;
  scale: number;
}

/** Room around the wedge (in wedge units) for labels and for drawing past the folds. */
const EDITOR_MARGIN = 0.2;

export function editorView(fold: Fold, width: number, height: number): EditorView {
  const scale = Math.min(width / (2 * fold.tan + 2 * EDITOR_MARGIN), height / (1 + 2 * EDITOR_MARGIN));
  return { originX: width / 2, originY: height / 2 + scale / 2, scale };
}

export function drawEditor(
  canvas: HTMLCanvasElement,
  fold: Fold,
  paper: MultiPolygon,
  slits: readonly Vec[][],
  pen: { at: Vec; width: number } | null,
  line: { vertices: readonly Vec[]; next: Vec | null } | null,
): EditorView {
  const { width, height, ctx } = fitCanvas(canvas);
  const view = editorView(fold, width, height);
  if (!width || !height) return view;
  const { scale } = view;
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.translate(view.originX, view.originY);

  const corners = fold.wedge();
  const wedge = new Path2D();
  traceRing(wedge, corners, scale);
  ctx.save();
  ctx.shadowColor = 'rgba(30, 79, 138, 0.18)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = COLORS.cut;
  ctx.fill(wedge);
  ctx.restore();

  ctx.fillStyle = COLORS.paper;
  ctx.fill(paperPath(paper, scale), 'evenodd');

  ctx.strokeStyle = COLORS.cutEdge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const slit of slits) {
    slit.forEach(([x, y], i) => (i ? ctx.lineTo(x * scale, -y * scale) : ctx.moveTo(x * scale, -y * scale)));
  }
  ctx.stroke();

  ctx.lineWidth = 2;
  ctx.strokeStyle = COLORS.paperEdge;
  ctx.setLineDash([]);
  ctx.stroke(wedge);

  // Labels
  ctx.fillStyle = COLORS.label;
  ctx.font = '600 13px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  const [, left, right] = corners;
  ctx.fillText('open edge', 0, -scale - 10);
  ctx.textBaseline = 'top';
  ctx.fillText('centre', 0, 8);
  const sideLabel = (corner: Vec, side: 1 | -1) => {
    ctx.save();
    ctx.translate((corner[0] * scale) / 2 + side * 16, (-corner[1] * scale) / 2);
    ctx.rotate(side * (fold.half - Math.PI / 2));
    ctx.textBaseline = 'middle';
    ctx.fillText('fold', 0, 0);
    ctx.restore();
  };
  sideLabel(left, -1);
  sideLabel(right, 1);

  if (line?.vertices.length) {
    ctx.strokeStyle = ctx.fillStyle = COLORS.cutEdge;
    ctx.lineWidth = 2;
    ctx.beginPath();
    line.vertices.forEach(([x, y], i) => (i ? ctx.lineTo(x * scale, -y * scale) : ctx.moveTo(x * scale, -y * scale)));
    ctx.stroke();
    if (line.next) {
      const [x, y] = line.vertices[line.vertices.length - 1];
      ctx.beginPath();
      ctx.moveTo(x * scale, -y * scale);
      ctx.lineTo(line.next[0] * scale, -line.next[1] * scale);
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const [i, [x, y]] of line.vertices.entries()) {
      ctx.beginPath();
      ctx.arc(x * scale, -y * scale, i === 0 ? 5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (pen) {
    ctx.beginPath();
    ctx.arc(pen.at[0] * scale, -pen.at[1] * scale, (pen.width * scale) / 2, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = COLORS.cutEdge;
    ctx.stroke();
  }
  ctx.restore();
  return view;
}

/** Draws the unfolded snowflake centred on the current origin, radius 1 = `scale` pixels. */
export function paintSnowflake(ctx: CanvasRenderingContext2D, fold: Fold, paper: MultiPolygon, scale: number, color: string): void {
  const wedge = paperPath(paper, scale);
  const unfolded = new Path2D();
  for (const copy of fold.copies()) {
    const transform = new DOMMatrix().rotateSelf(copy.rotation * 180 / Math.PI);
    if (copy.mirror) transform.scaleSelf(-1, 1);
    unfolded.addPath(wedge, transform);
  }
  ctx.fillStyle = color;
  ctx.fill(unfolded, 'evenodd');
}

export function drawPreview(canvas: HTMLCanvasElement, fold: Fold, paper: MultiPolygon): void {
  const { width, height, ctx } = fitCanvas(canvas);
  if (width < 40 || height < 40) return;
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.translate(width / 2, height / 2);
  const reach = 1 / Math.cos(fold.half);
  const scale = (Math.min(width, height) / 2 - 16) / reach;
  ctx.shadowColor = 'rgba(0, 20, 60, 0.35)';
  ctx.shadowBlur = 16;
  paintSnowflake(ctx, fold, paper, scale, COLORS.paper);
  ctx.restore();
}
