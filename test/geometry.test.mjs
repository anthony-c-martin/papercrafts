import assert from 'node:assert/strict';
import test from 'node:test';
import polygonClipping from 'polygon-clipping';
import { cutResult, Fold, paperArea, POINT_COUNTS } from '../src/geometry.ts';
import { PRESETS, presetCuts } from '../src/presets.ts';

function stroke(fold, points, width = 0.02) {
  return { kind: 'stroke', pts: points.map((point) => fold.fromXY(point)), w: width };
}

function hasPaper(paper, x, y) {
  const d = 0.001;
  const probe = [[[x - d, y - d], [x + d, y - d], [x + d, y + d], [x - d, y + d], [x - d, y - d]]];
  return polygonClipping.intersection(paper, probe).length > 0;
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

test('Lines leaves flat ends and sharp corners while Freehand stays rounded', () => {
  const fold = new Fold(6);
  const freehand = stroke(fold, [[-0.1, 0.65], [0, 0.65], [0, 0.8]], 0.06);
  const linePaper = paperArea([{ ...freehand, kind: 'line' }], fold);
  const freehandPaper = paperArea([freehand], fold);
  assert.equal(hasPaper(linePaper, -0.115, 0.65), true);
  assert.equal(hasPaper(freehandPaper, -0.115, 0.65), false);
  assert.equal(hasPaper(linePaper, 0.026, 0.624), false);
  assert.equal(hasPaper(freehandPaper, 0.026, 0.624), true);
});

test('a closed line cut joins sharply at its starting point too', () => {
  const fold = new Fold(6);
  const square = { ...stroke(fold, [[0.08, 0.8], [-0.08, 0.8], [-0.08, 0.6], [0.08, 0.6], [0.08, 0.8]], 0.06), kind: 'line' };
  const { remaining, detached } = cutResult(paperArea([], fold), square, fold);
  assert.equal(detached, true);
  assert.equal(hasPaper(remaining, 0.102, 0.822), false);
  assert.equal(hasPaper(remaining, 0.116, 0.822), true);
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
      const [edge] = paper[0];
      for (const side of [-1, 1]) {
        const onFold = ([x, y]) => Math.abs(x - side * y * fold.tan) < 1e-8;
        assert.ok(edge.some((point, i) => i > 0 && onFold(point) && onFold(edge[i - 1])
          && Math.abs(point[1] - edge[i - 1][1]) >= 0.08), `${label} should leave a bridge along each fold`);
      }
    }
  }
});
