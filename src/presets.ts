import type { Cut, Fold, Vec } from './geometry';

/**
 * Presets are drawn in "fold space": u runs across the folded wedge (-1 = left fold, +1 = right fold)
 * and v runs from the centre point (0) to the open edge (1). The snowflake's arms grow along the
 * right fold (u = +1), so a design looks right for any number of points.
 */
type Shape = { poly: Vec[] };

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

const trim = (...edge: Vec[]): Shape => ({ poly: [...edge, [1.6, 1.4], [-1.6, 1.4]] });

const tip = (height: number): Shape => ({
  poly: [[0, 0], [1.6, height], [0, height * 1.45], [-1.6, height]],
});

export const PRESETS: readonly Preset[] = [
  { id: 'blank', name: 'Blank', shapes: [] },
  {
    id: 'star',
    name: 'Star',
    shapes: [
      trim([-1.6, 0.56], [-0.26, 0.68], [1, 1]),
      tip(0.12),
      notch(0.37, 0.64, 0.105),
      notch(0.68, 0.44, 0.085),
      notch(0.45, 0.5, 0.075, -1),
    ],
  },
  {
    id: 'fern',
    name: 'Fern',
    shapes: [
      trim([-1.6, 0.39], [0.4, 0.54], [-0.76, 0.64], [0.58, 0.74], [-0.28, 0.83], [1, 1]),
      tip(0.09),
      notch(0.32, 0.48, 0.09),
    ],
  },
  {
    id: 'lace',
    name: 'Lace',
    shapes: [
      trim([-1.6, 0.69], [-0.4, 0.76], [0.35, 0.97], [0.8, 1], [1, 1]),
      tip(0.14),
      { poly: [[1.5, 0.34], [0.32, 0.41], [0.32, 0.52], [1.5, 0.6]] },
      { poly: [[-1.5, 0.46], [-0.38, 0.53], [-0.38, 0.61], [-1.5, 0.7]] },
      notch(0.78, 0.64, 0.1),
    ],
  },
  {
    id: 'spiky',
    name: 'Spiky',
    shapes: [
      trim([-1.6, 0.79], [-1, 0.86], [-0.3, 0.64], [0.22, 0.85], [0.47, 0.76], [1, 1]),
      tip(0.18),
      notch(0.54, 0.62, 0.12),
      notch(0.39, 0.53, 0.105, -1),
    ],
  },
];

function densify(points: Vec[], step = 0.02): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i];
    const [bx, by] = points[(i + 1) % points.length];
    const pieces = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let j = 0; j < pieces; j++) out.push([ax + ((bx - ax) * j) / pieces, ay + ((by - ay) * j) / pieces]);
  }
  return out;
}

export function presetCuts(preset: Preset, fold: Fold): Cut[] {
  const toXY = ([u, v]: [number, number]): Vec => [u * v * fold.tan, v];
  return preset.shapes.map(({ poly }) => ({
    kind: 'poly',
    pts: densify(poly.map(toXY)).map((p) => fold.fromXY(p)),
  }));
}
