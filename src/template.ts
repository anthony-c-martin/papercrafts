import type { MultiPolygon } from 'polygon-clipping';
import type { Fold, Vec } from './geometry';

export type PaperSize = 'letter' | 'a4';

/** Page sizes in hundredths of an inch. */
export const PAGE: Record<PaperSize, { width: number; height: number; label: string }> = {
  letter: { width: 850, height: 1100, label: 'Letter' },
  a4: { width: 827, height: 1169, label: 'A4' },
};

const INK = '#1f2a37';
const SOFT = '#8a96a3';
const TINT = '#dbe8f5';
const WEDGE = '#f4f8fc';
const SNOW = '#a9c7e8';
const FONT = "Helvetica, Arial, sans-serif";

const n = (value: number) => (Math.round(value * 100) / 100).toString();

type Mapper = (p: Vec) => Vec;

function pathOf(points: Vec[], map: Mapper, close = true): string {
  return points.map((p, i) => `${i ? 'L' : 'M'}${map(p).map(n).join(' ')}`).join('') + (close ? 'Z' : '');
}

function multiPath(area: MultiPolygon, map: Mapper): string {
  return area.flatMap((polygon) => polygon.map((ring) => pathOf(ring.slice(0, -1), map))).join('');
}

function text(x: number, y: number, content: string, size: number, extra = ''): string {
  return `<text x="${n(x)}" y="${n(y)}" font-family="${FONT}" font-size="${size}" fill="${INK}" text-anchor="middle" ${extra}>${content}</text>`;
}

function rayEnd(fold: Fold, angle: number): Vec {
  const dir: Vec = [Math.sin(angle), Math.cos(angle)];
  const reach = fold.squareHalf / Math.max(Math.abs(dir[0]), Math.abs(dir[1]));
  return [dir[0] * reach, dir[1] * reach];
}

function squareCorners(fold: Fold): Vec[] {
  const s = fold.squareHalf;
  return [
    [-s, s],
    [s, s],
    [s, -s],
    [-s, -s],
  ];
}

/** The half of the square that stays in front after the first fold (it holds the cutting wedge). */
function frontHalf(fold: Fold): Vec[] {
  const d: Vec = [Math.sin(fold.half), Math.cos(fold.half)];
  const side = ([x, y]: Vec) => d[0] * y - d[1] * x;
  const square = squareCorners(fold);
  const out: Vec[] = [];
  square.forEach((a, i) => {
    const b = square[(i + 1) % square.length];
    const sa = side(a);
    const sb = side(b);
    if (sa >= 0) out.push(a);
    if (sa * sb < 0) {
      const t = sa / (sa - sb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  });
  return out;
}

/** Trace the new cut edges, without turning the original folds or open edge into cut lines. */
function cutOutline(paper: MultiPolygon, fold: Fold, map: Mapper): string {
  const onSameEdge = ([ax, ay]: Vec, [bx, by]: Vec) => [
    [ay - 1, by - 1],
    [ax - ay * fold.tan, bx - by * fold.tan],
    [ax + ay * fold.tan, bx + by * fold.tan],
  ].some(([a, b]) => Math.abs(a) < 1e-8 && Math.abs(b) < 1e-8);

  let path = '';
  for (const polygon of paper) {
    for (const ring of polygon) {
      let tracing = false;
      for (let i = 1; i < ring.length; i++) {
        const [a, b] = [ring[i - 1], ring[i]];
        if (onSameEdge(a, b)) {
          tracing = false;
        } else {
          if (!tracing) path += `M${map(a).map(n).join(' ')}`;
          path += `L${map(b).map(n).join(' ')}`;
          tracing = true;
        }
      }
    }
  }
  return path;
}

function snowflakeSvg(fold: Fold, paper: MultiPolygon, cx: number, cy: number, radius: number): string {
  const scale = radius * Math.cos(fold.half);
  const map: Mapper = ([x, y]) => [x * scale, -y * scale];
  const d = multiPath(paper, map);
  const copies = fold
    .copies()
    .map(
      (copy) =>
        `<path transform="rotate(${n((copy.rotation * 180) / Math.PI)})${copy.mirror ? ' scale(-1 1)' : ''}" d="${d}"/>`,
    )
    .join('');
  return `<g transform="translate(${n(cx)} ${n(cy)})" fill="${SNOW}" stroke="${SNOW}" stroke-width="0.8" fill-rule="evenodd">${copies}</g>`;
}

function arrow(x1: number, y1: number, x2: number, y2: number, bend: number): string {
  const mx = (x1 + x2) / 2 - (y2 - y1) * bend;
  const my = (y1 + y2) / 2 + (x2 - x1) * bend;
  const angle = Math.atan2(y2 - my, x2 - mx);
  const head = (offset: number): string => `${n(x2 - 7 * Math.cos(angle + offset))} ${n(y2 - 7 * Math.sin(angle + offset))}`;
  return (
    `<path d="M${n(x1)} ${n(y1)}Q${n(mx)} ${n(my)} ${n(x2)} ${n(y2)}" fill="none" stroke="${INK}" stroke-width="1.6"/>` +
    `<path d="M${head(0.45)}L${n(x2)} ${n(y2)}L${head(-0.45)}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`
  );
}

function stepDiagrams(fold: Fold, paper: MultiPolygon, slits: readonly Vec[][], left: number, top: number, width: number, size: number): string {
  const s = fold.squareHalf;
  const box = width / 4;
  const parts: string[] = [];
  const captions = [
    ['Cut out the', 'big square'],
    ['Fold in half on', 'the thick line'],
    ['Fan-fold back and', 'forth on the lines'],
    ['Cut the dashed', 'shapes, then unfold!'],
  ];
  const at = (i: number) => left + box * i + box / 2;
  const cy = top + size / 2;
  const k = (size * 0.42) / s;
  const mapper =
    (cx: number, y0: number, scale: number): Mapper =>
    ([x, y]) => [cx + x * scale, y0 - y * scale];

  // 1. The square with its fold lines.
  {
    const map = mapper(at(0), cy, k);
    const lines = fold.foldRays().map((ray) => pathOf([[0, 0], rayEnd(fold, ray)], map, false)).join('');
    parts.push(`<path d="${lines}" stroke="${SOFT}" stroke-width="0.6" fill="none"/>`);
    parts.push(`<path d="${pathOf(squareCorners(fold), map)}" fill="none" stroke="${INK}" stroke-width="1.5"/>`);
  }
  // 2. First fold: the back half folds behind.
  {
    const map = mapper(at(1), cy, k);
    const half = frontHalf(fold);
    parts.push(`<path d="${pathOf(squareCorners(fold), map)}" fill="${TINT}" stroke="${INK}" stroke-width="1.5"/>`);
    parts.push(`<path d="${pathOf(half, map)}" fill="#fff" stroke="${INK}" stroke-width="1.5"/>`);
    const [a, b] = [rayEnd(fold, fold.half), rayEnd(fold, fold.half + Math.PI)].map(map);
    parts.push(`<path d="M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}" stroke="${INK}" stroke-width="3"/>`);
    const back = map([Math.sin(fold.half + Math.PI / 2) * s * 0.75, Math.cos(fold.half + Math.PI / 2) * s * 0.75]);
    const front = map([Math.sin(fold.half - Math.PI / 2) * s * 0.55, Math.cos(fold.half - Math.PI / 2) * s * 0.55]);
    parts.push(arrow(back[0], back[1], front[0], front[1], 0.35));
  }
  // 3. Fan-fold the half into a wedge.
  {
    const half = frontHalf(fold);
    const map = mapper(at(2), cy, k * 0.95);
    parts.push(`<path d="${pathOf(half, map)}" fill="#fff" stroke="${INK}" stroke-width="1.5"/>`);
    const inner = fold
      .foldRays()
      .map((ray) => ray - 2 * Math.PI)
      .concat(fold.foldRays())
      .filter((ray) => ray < fold.half - 1e-6 && ray > fold.half - Math.PI + 1e-6);
    inner.forEach((ray, i) => {
      parts.push(
        `<path d="${pathOf([[0, 0], rayEnd(fold, ray)], map, false)}" stroke="${INK}" stroke-width="1" ${i % 2 ? '' : 'stroke-dasharray="4 3"'} fill="none"/>`,
      );
    });
    const zig = Array.from({ length: 7 }, (_, i): Vec => [at(2) - 24 + i * 8, cy + size / 2 - 4 + (i % 2 ? -7 : 0)]);
    parts.push(`<path d="${pathOf(zig, (p) => p, false)}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`);
  }
  // 4. The folded wedge with its cut lines.
  {
    const map = mapper(at(3), cy + size * 0.44, size * 0.88);
    const wedge = pathOf(fold.wedge(), map);
    parts.push(`<path d="${wedge}${multiPath(paper, map)}" fill="${TINT}" fill-rule="evenodd"/>`);
    parts.push(`<path d="${wedge}" fill="none" stroke="${INK}" stroke-width="1.5"/>`);
    const outline = cutOutline(paper, fold, map) + slits.map((slit) => pathOf(slit, map, false)).join('');
    if (outline) {
      parts.push(
        `<path d="${outline}" fill="none" stroke="${INK}" stroke-width="1" stroke-dasharray="3 2"/>`,
      );
    }
  }
  captions.forEach(([a, b], i) => {
    const x = at(i);
    parts.push(text(x - box / 2 + 12, top - 2, String(i + 1), 18, 'font-weight="bold"'));
    parts.push(text(x, top + size + 18, a, 12.5));
    parts.push(text(x, top + size + 33, b, 12.5));
  });
  return parts.join('');
}

export function templateSvg(fold: Fold, remaining: MultiPolygon, paper: PaperSize, slits: readonly Vec[][] = []): string {
  const { width: W, height: H } = PAGE[paper];
  const margin = 40;
  const parts: string[] = [];

  parts.push(text(W / 2, margin + 34, 'Paper Snowflake Template', 38, 'font-weight="bold"'));
  parts.push(text(W / 2, margin + 60, `${fold.points}-point snowflake`, 16, `fill="${SOFT}"`));

  // Header row: finished snowflake + folding steps.
  const rowTop = margin + 88;
  const thumb = 120;
  parts.push(snowflakeSvg(fold, remaining, margin + thumb / 2, rowTop + thumb / 2, thumb / 2));
  parts.push(text(margin + thumb / 2, rowTop + thumb + 24, 'Your snowflake', 12.5, 'font-weight="bold"'));
  parts.push(stepDiagrams(fold, remaining, slits, margin + thumb + 20, rowTop + 6, W - 2 * margin - thumb - 20, 96));

  // The big folding square.
  const squareTop = rowTop + 165;
  const side = Math.min(W - 2 * margin, H - squareTop - margin - 28);
  const cx = W / 2;
  const cy = squareTop + side / 2;
  const k = side / 2 / fold.squareHalf;
  const map: Mapper = ([x, y]) => [cx + x * k, cy - y * k];
  const wedge = fold.wedge();

  const wedgePath = pathOf(wedge, map);
  parts.push(`<path d="${wedgePath}" fill="${WEDGE}"/>`);
  parts.push(`<path d="${wedgePath}${multiPath(remaining, map)}" fill="${TINT}" fill-rule="evenodd"/>`);
  const outline = cutOutline(remaining, fold, map) + slits.map((slit) => pathOf(slit, map, false)).join('');

  const rays = fold.foldRays();
  const thin = rays
    .filter((_, i) => i !== 0 && i !== fold.points)
    .map((ray) => pathOf([[0, 0], rayEnd(fold, ray)], map, false))
    .join('');
  parts.push(`<path d="${thin}" stroke="${SOFT}" stroke-width="1" fill="none"/>`);
  const first = pathOf([rayEnd(fold, rays[0]), rayEnd(fold, rays[fold.points])], map, false);
  parts.push(`<path d="${first}" stroke="${INK}" stroke-width="3" fill="none"/>`);
  // Label the first fold along its line, just beside it.
  const end = rayEnd(fold, rays[fold.points]);
  const reach = Math.hypot(end[0], end[1]);
  const labelAt = map([(end[0] * (reach - 0.32)) / reach, (end[1] * (reach - 0.32)) / reach]);
  let angle = ((rays[fold.points] * 180) / Math.PI + 90) % 180;
  if (angle > 90) angle -= 180;
  parts.push(
    `<g transform="translate(${n(labelAt[0])} ${n(labelAt[1])}) rotate(${n(angle)})">${text(0, -8, 'fold here first', 13, 'font-weight="bold"')}</g>`,
  );

  if (outline) {
    parts.push(
      `<path d="${outline}" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="7 5"/>`,
    );
  }
  if (fold.squareHalf > 1.0001) {
    // The square reaches past the trim line, so the folded stack needs one straight cut across the top.
    parts.push(
      `<path d="${pathOf([wedge[1], wedge[2]], map, false)}" stroke="${INK}" stroke-width="2" stroke-dasharray="7 5" fill="none"/>`,
    );
  }
  parts.push(`<path d="${pathOf(squareCorners(fold), map)}" fill="none" stroke="${INK}" stroke-width="2"/>`);
  parts.push(`<circle cx="${n(cx)}" cy="${n(cy)}" r="3" fill="${INK}"/>`);

  parts.push(
    text(
      W / 2,
      H - margin + 4,
      'Fold so the triangle with the dashed lines ends up on top. Ask a grown-up to help with tricky cuts!',
      12.5,
      `fill="${SOFT}"`,
    ),
  );

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${parts.join('')}</svg>`;
}
