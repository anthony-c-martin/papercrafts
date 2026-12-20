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
  return shapesToCuts(preset.shapes, fold);
}

export function randomCuts(fold: Fold, random = Math.random): Cut[] {
  const between = (min: number, max: number) => min + (max - min) * random();
  const tipHeight = between(0.09, 0.11);
  const shapes: Shape[] = [tip(tipHeight)];

  // Notches into the folds, stacked from the centre outwards with independent lengths and gaps.
  const side: 1 | -1 = random() < 0.5 ? -1 : 1;
  const edges: (1 | -1)[] = random() < 0.35 ? [side, 1] : [side, -side as 1 | -1, 1];
  const notches = edges.map((edge, i) => ({
    edge,
    min: i === 0 ? 0.1 : 0.065,
    size: 0,
    depth: between(i === 0 ? 1.15 : 1.05, 1.4),
    center: 0,
  }));
  const top = 0.74;
  let cursor = tipHeight + 0.08;
  // Notches on the same fold need a real bridge between them; opposite folds only need to not overlap.
  const minGaps = notches.map((n, i): number => (i > 0 && n.edge === notches[i - 1].edge ? 0.04 : i > 0 ? 0.005 : 0));
  const gapTotal = minGaps.reduce((a, b) => a + b, 0);
  // Share the available fold length out in a random order so any notch can be the long one.
  let budget = (top - cursor - gapTotal) / 2 - notches.reduce((sum, n) => sum + n.min, 0);
  for (const i of notches.map((_, i) => i).sort(() => random() - 0.5)) {
    const extra = between(0, Math.min(budget, 0.13)) * (0.4 + 0.6 * random());
    notches[i].size = notches[i].min + extra;
    budget -= extra;
  }
  const slack = 2 * budget;
  const weights = notches.map(() => random() + 0.15);
  const total = weights.reduce((a, b) => a + b, 0) + 0.3;
  notches.forEach((n, i) => {
    cursor += minGaps[i] + (slack * weights[i]) / total;
    n.center = cursor + n.size;
    cursor += 2 * n.size;
  });

  for (const { edge, size, depth, center: v } of notches) {
    const inner = (1 - depth) * edge;
    const lean = between(-0.6, 0.6) * size;
    const corners: Vec[] = random() < 0.5
      ? [[inner, v + lean]]
      : [[inner, v - size * 0.45 + lean * 0.5], [inner, v + size * 0.45 + lean * 0.5]];
    shapes.push({ poly: [[1.5 * edge, v - size], ...corners, [1.5 * edge, v + size]] });
  }

  // The open-edge trim may only dip as low as the notches beneath it allow.
  const floor = (u: number) => notches.reduce((low, { edge, depth, size, center }) => {
    // Stay clear above the notch, easing down beyond its tip so steep trim edges can't pinch it off.
    const outside = Math.max(0, ((1 - depth) * edge - u) * edge);
    return Math.max(low, center + size + 0.07 - 0.35 * outside);
  }, 0.42);
  const outer: Vec[] = [[-1.6, Math.min(0.8, floor(-1) + between(0, 0.04))]];
  const valleys = 2 + Math.floor(random() * 2);
  const span = 1.6 / valleys;
  for (let i = 0; i < valleys; i++) {
    const peakU = -1.1 + span * (i + between(0.15, 0.35));
    // Try a few spots and dip where the notches below leave the most room.
    const valleyU = [0, 1, 2]
      .map(() => -1.1 + span * (i + between(0.6, 0.8)))
      .reduce((best, u) => (floor(u) < floor(best) ? u : best));
    outer.push([peakU, between(0.74, 0.92)]);
    outer.push([valleyU, Math.min(0.86, floor(valleyU) + between(0, 0.06))]);
  }
  outer.push([1, 1]);
  shapes.unshift(trim(...outer));
  return shapesToCuts(shapes, fold);
}

function shapesToCuts(shapes: readonly Shape[], fold: Fold): Cut[] {
  const toXY = ([u, v]: [number, number]): Vec => [u * v * fold.tan, v];
  return shapes.map(({ poly }) => ({
    kind: 'poly',
    pts: densify(poly.map(toXY)).map((p) => fold.fromXY(p)),
  }));
}
