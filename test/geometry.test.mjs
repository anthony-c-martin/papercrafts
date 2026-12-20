import assert from 'node:assert/strict';
import test from 'node:test';
import polygonClipping from 'polygon-clipping';
import { cutResult, Fold, paperArea, paperSlits, POINT_COUNTS } from '../src/geometry.ts';
import { PRESETS, presetCuts, randomCuts } from '../src/presets.ts';

function stroke(fold, points, width = 0.02) {
  return { kind: 'stroke', pts: points.map((point) => fold.fromXY(point)), w: width };
}

function hasPaper(paper, x, y) {
  const d = 0.001;
  const probe = [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]];
  return polygonClipping.intersection(paper, probe).length > 0;
}

function checkFoldBridges(edge, fold, label) {
  for (const side of [-1, 1]) {
    const onFold = ([x, y]) => Math.abs(x - side * y * fold.tan) < 1e-8;
    assert.ok(edge.some((point, i) => i > 0 && onFold(point) && onFold(edge[i - 1])
      && Math.abs(point[1] - edge[i - 1][1]) >= 0.08), `${label} should leave a bridge along each fold`);
  }
}

test('a cut that starts and ends past the same fold removes the whole offcut', () => {
  for (const points of POINT_COUNTS) {
    const fold = new Fold(points);
    const x = fold.tan;
    const cut = stroke(fold, [[-x, 0.8], [-0.35 * x, 0.8], [-0.35 * x, 0.65], [-x, 0.55]]);
    const paper = paperArea([cut], fold);
    assert.equal(hasPaper(paper, -0.55 * x, 0.7), false);
    assert.equal(hasPaper(paper, 0, 0.7), true);
    assert.equal(hasPaper(paperArea([], fold), -0.55 * x, 0.7), true);
  }
});

test('an unfinished cut leaves attached paper, but a closed loop removes its centre', () => {
  const fold = new Fold(6);
  const loop = [[-0.09, 0.55], [0.09, 0.55], [0.09, 0.75], [-0.09, 0.75]];
  assert.equal(hasPaper(paperArea([stroke(fold, loop)], fold), 0, 0.65), true);
  assert.equal(hasPaper(paperArea([stroke(fold, [...loop, loop[0]])], fold), 0, 0.65), false);
});

test('a later cut cannot bring back paper that was already detached', () => {
  const fold = new Fold(6);
  const across = (y) => stroke(fold, [[-0.4, y], [0.4, y]], 0.012);
  const paper = paperArea([across(0.7), across(0.85)], fold);
  assert.equal(hasPaper(paper, 0, 0.3), false);
  assert.equal(hasPaper(paper, 0, 0.93), true);
});

test('a corner-by-corner cut only frees a section when it reaches the fold again', () => {
  const fold = new Fold(6);
  const blank = paperArea([], fold);
  const draft = { ...stroke(fold, [[-0.24, 0.8], [-0.08, 0.8], [-0.08, 0.62]]), kind: 'line' };
  assert.equal(cutResult(blank, draft, fold).detached, false);
  draft.pts.push(fold.fromXY([-0.24, 0.55]));
  const result = cutResult(blank, draft, fold);
  assert.equal(result.detached, true);
  assert.equal(hasPaper(result.remaining, -0.14, 0.7), false);
  assert.equal(hasPaper(result.remaining, 0, 0.7), true);
});

test('an open Lines cut keeps a slit without taking away paper on either side', () => {
  const fold = new Fold(6);
  const freehand = stroke(fold, [[-0.1, 0.65], [0, 0.65], [0, 0.8]], 0.06);
  const cut = { kind: 'line', pts: freehand.pts };
  const linePaper = paperArea([cut], fold);
  const freehandPaper = paperArea([freehand], fold);
  assert.deepEqual(linePaper, paperArea([], fold));
  assert.equal(paperSlits(linePaper, [cut], fold).flat().length, 3);
  assert.equal(hasPaper(freehandPaper, -0.115, 0.65), false);
});

test('a closed line cut follows the drawn rectangle without enlarging it', () => {
  const fold = new Fold(6);
  const square = { ...stroke(fold, [[0.08, 0.8], [-0.08, 0.8], [-0.08, 0.6], [0.08, 0.6], [0.08, 0.8]], 0.06), kind: 'line' };
  const { remaining, detached } = cutResult(paperArea([], fold), square, fold);
  assert.equal(detached, true);
  assert.equal(hasPaper(remaining, 0.077, 0.797), false);
  assert.equal(hasPaper(remaining, 0.083, 0.797), true);
  assert.equal(hasPaper(remaining, 0.077, 0.803), true);
});

test('a later cut can meet an earlier slit without widening that slit', () => {
  const fold = new Fold(6);
  const line = (points) => ({ kind: 'line', pts: points.map((point) => fold.fromXY(point)) });
  const first = line([[-0.3, 0.8], [-0.08, 0.8], [-0.08, 0.63]]);
  const second = [[-0.08, 0.66], [-0.3, 0.66]];
  for (const cut of [line(second), stroke(fold, second)]) {
    const paper = paperArea([first, cut], fold);
    assert.equal(hasPaper(paper, -0.083, 0.72), false);
    assert.equal(hasPaper(paper, -0.077, 0.72), true);
  }
});

test('starter designs use edge cuts and keep the snowflake connected at both folds', () => {
  for (const points of POINT_COUNTS) {
    const fold = new Fold(points);
    for (const preset of PRESETS.filter(({ shapes }) => shapes.length)) {
      const label = `${points}-point ${preset.name}`;
      let paper = paperArea([], fold);
      for (const cut of presetCuts(preset, fold)) {
        const { remaining, detached } = cutResult(paper, cut, fold);
        assert.equal(detached, false, `${label} should not discard a disconnected piece`);
        assert.equal(remaining[0]?.length, 1, `${label} should not require piercing the folded paper`);
        paper = remaining;
      }
      checkFoldBridges(paper[0][0], fold, label);
    }
  }
});

test('random designs vary while keeping sizable edge cuts and connected paper', () => {
  let seed = 42;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  for (const points of POINT_COUNTS) {
    const fold = new Fold(points);
    const outlines = new Set();
    for (let i = 0; i < 32; i++) {
      let paper = paperArea([], fold);
      let fraction = 1;
      const label = `${points}-point random design ${i + 1}`;
      for (const cut of randomCuts(fold, random)) {
        const { remaining, detached } = cutResult(paper, cut, fold);
        assert.equal(detached, false, label);
        assert.equal(remaining[0]?.length, 1, `${label} must not require piercing the folded paper`);
        const [ring] = remaining[0];
        const area = Math.abs(ring.slice(1).reduce((sum, [x, y], j) => sum + ring[j][0] * y - ring[j][1] * x, 0)) / 2;
        const nextFraction = area / fold.tan;
        assert.ok(fraction - nextFraction >= 0.012, `${label} should not have tiny cuts`);
        fraction = nextFraction;
        paper = remaining;
      }
      assert.ok(fraction >= 0.35 && fraction <= 0.69, `${label} should remove enough paper without being flimsy`);
      checkFoldBridges(paper[0][0], fold, label);
      outlines.add(JSON.stringify(paper));
    }
    assert.equal(outlines.size, 32);
  }
});
