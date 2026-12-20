import { type Cut, type Polar, POINT_COUNTS, type PointCount } from './geometry.ts';
import type { PaperSize } from './template';

export interface SharedDesign {
  points: PointCount;
  /** An unedited preset id, or null when the design is described by its cuts. */
  preset: string | null;
  cuts: Cut[];
  paper: PaperSize;
}

const VERSION = 1;
const KINDS = ['stroke', 'line', 'poly'] as const;
/** Coordinates are stored to 1/4096 of the wedge, well below what can be seen or cut. */
const SCALE = 4096;
const WIDTH_SCALE = 10000;
const MAX_POINTS = 100_000;

function writeVarint(out: number[], value: number): void {
  while (value >= 0x80) {
    out.push((value & 0x7f) | 0x80);
    value = Math.floor(value / 0x80);
  }
  out.push(value);
}

const zigzag = (value: number) => (value < 0 ? -2 * value - 1 : 2 * value);
const unzigzag = (value: number) => (value % 2 ? -(value + 1) / 2 : value / 2);

function toBase64Url(bytes: number[]): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export function encodeCuts(cuts: readonly Cut[]): string {
  const out: number[] = [VERSION];
  writeVarint(out, cuts.length);
  for (const cut of cuts) {
    out.push(KINDS.indexOf(cut.kind));
    if (cut.kind === 'stroke') writeVarint(out, Math.max(0, Math.round(cut.w * WIDTH_SCALE)));
    writeVarint(out, cut.pts.length);
    let r = 0;
    let a = 0;
    for (const point of cut.pts) {
      const nextR = Math.round(point.r * SCALE);
      const nextA = Math.round(point.a * SCALE);
      writeVarint(out, zigzag(nextR - r));
      writeVarint(out, zigzag(nextA - a));
      r = nextR;
      a = nextA;
    }
  }
  return toBase64Url(out);
}

/** Decodes cuts from a share link, throwing on anything malformed. */
export function decodeCuts(text: string): Cut[] {
  const bytes = fromBase64Url(text);
  let index = 0;
  const read = (): number => {
    let value = 0;
    let factor = 1;
    for (;;) {
      if (index >= bytes.length || factor > 2 ** 35) throw new Error('Truncated share data');
      const byte = bytes[index++];
      value += (byte & 0x7f) * factor;
      if (byte < 0x80) return value;
      factor *= 0x80;
    }
  };
  if (read() !== VERSION) throw new Error('Unsupported share data version');
  const cuts: Cut[] = [];
  let total = 0;
  for (let count = read(); count > 0; count--) {
    const kind = KINDS[read()];
    if (!kind) throw new Error('Unknown cut kind');
    const width = kind === 'stroke' ? read() / WIDTH_SCALE : 0;
    const length = read();
    total += length;
    if (total > MAX_POINTS) throw new Error('Too many points');
    const pts: Polar[] = [];
    let r = 0;
    let a = 0;
    for (let i = 0; i < length; i++) {
      r += unzigzag(read());
      a += unzigzag(read());
      pts.push({ r: r / SCALE, a: a / SCALE });
    }
    cuts.push(kind === 'stroke' ? { kind, pts, w: width } : { kind, pts });
  }
  if (index !== bytes.length) throw new Error('Unexpected trailing share data');
  return cuts;
}

export function designToHash(design: SharedDesign): string {
  const params = new URLSearchParams({ points: String(design.points) });
  if (design.preset) params.set('design', design.preset);
  else params.set('cuts', encodeCuts(design.cuts));
  params.set('paper', design.paper);
  return `#${params}`;
}

/** Reads a design from a URL hash, or returns null when the hash doesn't describe one. */
export function hashToDesign(hash: string, presetIds: readonly string[]): SharedDesign | null {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const points = POINT_COUNTS.find((count) => String(count) === params.get('points'));
  if (!points) return null;
  const paper: PaperSize = params.get('paper') === 'a4' ? 'a4' : 'letter';
  const preset = params.get('design');
  if (preset !== null) return presetIds.includes(preset) ? { points, preset, cuts: [], paper } : null;
  const cuts = params.get('cuts');
  if (cuts === null) return null;
  try {
    return { points, preset: null, cuts: decodeCuts(cuts), paper };
  } catch {
    return null;
  }
}
