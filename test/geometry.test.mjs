import assert from 'node:assert/strict';
import test from 'node:test';
import polygonClipping from 'polygon-clipping';
import { Fold, paperArea, POINT_COUNTS } from '../src/geometry.ts';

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
