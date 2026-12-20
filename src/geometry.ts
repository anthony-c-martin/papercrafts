import polygonClipping, { type MultiPolygon, type Pair, type Polygon, type Ring } from 'polygon-clipping';
import { slitsWithinPaper, splitAlongLines } from './line-cut.ts';

export type PointCount = 3 | 4 | 6;
export const POINT_COUNTS: readonly PointCount[] = [3, 4, 6];

/** Cartesian point in the folded wedge: x runs across, y runs outward from the center fold. */
export type Vec = [number, number];

/**
 * Point stored in polar form, with the angle normalised to the wedge half-angle (-1..1 spans the wedge).
 * This lets a drawing survive switching between 3, 4 and 6 points.
 */
export interface Polar {
  r: number;
  a: number;
}

export type Cut =
  | { kind: 'stroke'; pts: Polar[]; w: number }
  | { kind: 'line'; pts: Polar[] }
  | { kind: 'poly'; pts: Polar[] };

export interface Copy {
  /** Rotation in radians, clockwise from "up". */
  rotation: number;
  mirror: boolean;
}

/**
 * Geometry of a square sheet folded into 2n layers. The folded wedge has its point at the origin,
 * its axis along +y and its open (outer) edge trimmed flat at y = 1.
 */
export class Fold {
  readonly points: PointCount;
  readonly half: number;
  readonly tan: number;
  /** Half the side of the printed square, in wedge units. */
  readonly squareHalf: number;

  constructor(points: PointCount) {
    this.points = points;
    this.half = Math.PI / (2 * points);
    this.tan = Math.tan(this.half);
    // The flat-trimmed wedge unfolds into a regular 2n-gon; grow the square until every corner of
    // that polygon fits, so every folded layer reaches the trim line.
    let needed = 1;
    for (let k = 0; k < 2 * points; k++) {
      const angle = this.half + k * 2 * this.half;
      const reach = Math.max(Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))) / Math.cos(this.half);
      needed = Math.max(needed, reach);
    }
    this.squareHalf = needed;
  }

  toXY(p: Polar): Vec {
    const angle = p.a * this.half;
    return [p.r * Math.sin(angle), p.r * Math.cos(angle)];
  }

  fromXY([x, y]: Vec): Polar {
    return { r: Math.hypot(x, y), a: Math.atan2(x, y) / this.half };
  }

  /** Wedge outline (apex, top-left, top-right) in cartesian wedge coordinates. */
  wedge(): Vec[] {
    return [
      [0, 0],
      [-this.tan, 1],
      [this.tan, 1],
    ];
  }

  /** The 2n placements of the folded wedge in the unfolded paper. */
  copies(): Copy[] {
    const step = 2 * this.half;
    return Array.from({ length: 2 * this.points }, (_, k) => ({ rotation: k * step, mirror: k % 2 === 1 }));
  }

  /** Angles (clockwise from up) of every fold line ray on the unfolded square. */
  foldRays(): number[] {
    return Array.from({ length: 2 * this.points }, (_, k) => this.half + k * 2 * this.half);
  }
}

export function circleRing([cx, cy]: Vec, radius: number, segments = 28): Ring {
  const ring: Pair[] = [];
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    ring.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
  }
  ring.push(ring[0]);
  return ring;
}

function capsuleRing(a: Vec, b: Vec, radius: number, segments = 10): Ring {
  const base = Math.atan2(b[1] - a[1], b[0] - a[0]) + Math.PI / 2;
  const ring: Pair[] = [];
  for (let i = 0; i <= segments; i++) {
    const angle = base - (Math.PI * i) / segments;
    ring.push([b[0] + radius * Math.cos(angle), b[1] + radius * Math.sin(angle)]);
  }
  for (let i = 0; i <= segments; i++) {
    const angle = base + Math.PI - (Math.PI * i) / segments;
    ring.push([a[0] + radius * Math.cos(angle), a[1] + radius * Math.sin(angle)]);
  }
  ring.push(ring[0]);
  return ring;
}

/** Ramer–Douglas–Peucker line simplification. */
export function simplify(points: Vec[], tolerance: number): Vec[] {
  if (points.length < 3) return points;
  const [ax, ay] = points[0];
  const [bx, by] = points[points.length - 1];
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  let worst = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i];
    const along = lengthSquared ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared)) : 0;
    const distance = Math.hypot(px - ax - along * dx, py - ay - along * dy);
    if (distance > worst) {
      worst = distance;
      index = i;
    }
  }
  if (worst <= tolerance) return [points[0], points[points.length - 1]];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}

function cutPolygons(cut: Exclude<Cut, { kind: 'line' }>, fold: Fold): Polygon[] {
  const xy = cut.pts.map((p) => fold.toXY(p));
  if (cut.kind === 'poly') {
    if (xy.length < 3) return [];
    return [[[...xy, xy[0]]]];
  }
  const radius = cut.w / 2;
  const line = simplify(xy, 0.002);
  if (line.length === 1 || (line.length === 2 && Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]) < 1e-6)) {
    return [[circleRing(line[0], radius)]];
  }
  const polygons: Polygon[] = [];
  for (let i = 1; i < line.length; i++) {
    if (Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) > 1e-6) {
      polygons.push([capsuleRing(line[i - 1], line[i], radius)]);
    }
  }
  return polygons;
}

function ringArea(ring: Ring): number {
  return Math.abs(ring.slice(1).reduce((sum, [x, y], i) => sum + ring[i][0] * y - ring[i][1] * x, 0)) / 2;
}

function polygonArea([outer, ...holes]: Polygon): number {
  return ringArea(outer) - holes.reduce((sum, hole) => sum + ringArea(hole), 0);
}

/** Apply one cut and discard every detached piece except the largest piece of paper. */
function linePaths(cuts: readonly Cut[], fold: Fold): Vec[][] {
  return cuts.flatMap((cut) => cut.kind === 'line' ? [cut.pts.map((point) => fold.toXY(point))] : []);
}

export function paperSlits(paper: MultiPolygon, cuts: readonly Cut[], fold: Fold): Vec[][] {
  return slitsWithinPaper(paper, linePaths(cuts, fold));
}

export function cutResult(paper: MultiPolygon, cut: Cut, fold: Fold, previous: readonly Cut[] = []): { remaining: MultiPolygon; detached: boolean } {
  if (!paper.length) return { remaining: paper, detached: false };
  let pieces: MultiPolygon;
  if (cut.kind === 'line') {
    pieces = splitAlongLines(paper, linePaths([...previous, cut], fold));
  } else {
    const shapes = cutPolygons(cut, fold);
    if (!shapes.length) return { remaining: paper, detached: false };
    pieces = polygonClipping.difference(paper, ...shapes);
    const slits = linePaths(previous, fold);
    if (slits.length) pieces = pieces.flatMap((piece) => splitAlongLines([piece], slits));
  }
  if (pieces.length <= 1) return { remaining: pieces, detached: pieces.length === 0 };
  let largest = pieces[0];
  let area = polygonArea(largest);
  for (const piece of pieces.slice(1)) {
    const size = polygonArea(piece);
    if (size > area) {
      largest = piece;
      area = size;
    }
  }
  return { remaining: [largest], detached: true };
}

export function applyCut(paper: MultiPolygon, cut: Cut, fold: Fold, previous?: readonly Cut[]): MultiPolygon {
  return cutResult(paper, cut, fold, previous).remaining;
}

/** The paper left in the folded wedge after cutting. */
export function paperArea(cuts: readonly Cut[], fold: Fold): MultiPolygon {
  const corners = fold.wedge();
  const lines: Cut[] = [];
  return cuts.reduce((paper, cut) => {
    const remaining = applyCut(paper, cut, fold, lines);
    if (cut.kind === 'line') lines.push(cut);
    return remaining;
  }, [[[...corners, corners[0]]]]);
}
