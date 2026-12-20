import type { Cut, Fold, Vec } from './geometry';

/**
 * Presets are drawn in "fold space": u runs across the folded wedge (-1 = left fold, +1 = right fold)
 * and v runs from the centre point (0) to the open edge (1). The snowflake's arms grow along the
 * right fold (u = +1), so a design looks right for any number of points.
 */
type Shape = { poly: [number, number][] } | { dot: [number, number]; r: number } | { line: [number, number][]; w: number };

export interface Preset {
  id: string;
  name: string;
  shapes: Shape[];
}

const notch = (v: number, depth: number, size: number, side: 1 | -1 = 1): Shape => ({
  poly: [
    [1.5 * side, v - size],
    [(1 - depth) * side, v],
    [1.5 * side, v + size],
  ],
});

export const PRESETS: readonly Preset[] = [
  { id: 'blank', name: 'Blank', shapes: [] },
  {
    id: 'star',
    name: 'Star',
    shapes: [
      { poly: [[-1.6, 0.5], [1, 1], [1.6, 1.4], [-1.6, 1.4]] },
      { dot: [0, 0], r: 0.12 },
      notch(0.4, 0.55, 0.06),
      notch(0.65, 0.4, 0.05),
      notch(0.25, 0.7, 0.05, -1),
    ],
  },
  {
    id: 'fern',
    name: 'Fern',
    shapes: [
      {
        poly: [
          [-1.6, 0.3],
          [0.3, 0.47],
          [-0.75, 0.55],
          [0.45, 0.66],
          [-0.15, 0.73],
          [0.62, 0.83],
          [0.3, 0.89],
          [1, 1],
          [1.6, 1.4],
          [-1.6, 1.4],
        ],
      },
      { dot: [0, 0], r: 0.08 },
      notch(0.2, 0.5, 0.04),
      { line: [[1.1, 0.33], [0.7, 0.37]], w: 0.025 },
    ],
  },
  {
    id: 'lace',
    name: 'Lace',
    shapes: [
      { poly: [[-1.6, 0.72], [-0.2, 0.84], [1, 1], [1.6, 1.4], [-1.6, 1.4]] },
      { dot: [0, 0], r: 0.1 },
      { dot: [1, 0.3], r: 0.045 },
      { dot: [1, 0.5], r: 0.055 },
      { dot: [1, 0.7], r: 0.045 },
      { dot: [-1, 0.42], r: 0.07 },
      { dot: [0.05, 0.36], r: 0.04 },
      { dot: [-0.1, 0.6], r: 0.05 },
      { dot: [0.45, 0.8], r: 0.035 },
    ],
  },
  {
    id: 'spiky',
    name: 'Spiky',
    shapes: [
      {
        poly: [
          [-1.6, 0.62],
          [-0.55, 0.78],
          [-0.2, 0.68],
          [0.25, 0.88],
          [0.5, 0.8],
          [1, 1],
          [1.6, 1.4],
          [-1.6, 1.4],
        ],
      },
      { poly: [[-1.5, -0.05], [1.5, -0.05], [1.5, 0.12], [0, 0.22], [-1.5, 0.12]] },
      notch(0.45, 0.45, 0.07),
      notch(0.42, 0.5, 0.07, -1),
      { line: [[0.25, 0.48], [0.45, 0.62]], w: 0.035 },
    ],
  },
];

function densify(points: Vec[], closed: boolean, step = 0.02): Vec[] {
  const out: Vec[] = [];
  const count = closed ? points.length : points.length - 1;
  for (let i = 0; i < count; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % points.length];
    const pieces = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let j = 0; j < pieces; j++) out.push([ax + ((bx - ax) * j) / pieces, ay + ((by - ay) * j) / pieces]);
  }
  if (!closed) out.push(points[points.length - 1]);
  return out;
}

export function presetCuts(preset: Preset, fold: Fold): Cut[] {
  const toXY = ([u, v]: [number, number]): Vec => [u * v * fold.tan, v];
  return preset.shapes.map((shape): Cut => {
    if ('poly' in shape) {
      return { kind: 'poly', pts: densify(shape.poly.map(toXY), true).map((p) => fold.fromXY(p)) };
    }
    if ('dot' in shape) return { kind: 'stroke', pts: [fold.fromXY(toXY(shape.dot))], w: shape.r * 2 };
    return { kind: 'stroke', pts: densify(shape.line.map(toXY), false).map((p) => fold.fromXY(p)), w: shape.w };
  });
}
