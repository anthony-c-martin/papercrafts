import assert from 'node:assert/strict';
import test from 'node:test';
import { Fold, paperArea } from '../src/geometry.ts';
import { PRESETS, randomCuts } from '../src/presets.ts';
import { decodeCuts, designToHash, encodeCuts, hashToDesign } from '../src/share.ts';

const ids = PRESETS.map(({ id }) => id);

test('custom designs survive a share link round trip', () => {
  const fold = new Fold(4);
  const cuts = [
    ...randomCuts(fold, () => 0.37),
    { kind: 'stroke', pts: [{ r: 0.5, a: -0.25 }, { r: 0.52, a: 0.1 }], w: 0.065 },
  ];
  const design = hashToDesign(designToHash({ points: 4, preset: null, cuts, paper: 'a4' }), ids);
  assert.equal(design.points, 4);
  assert.equal(design.paper, 'a4');
  assert.equal(design.cuts.length, cuts.length);
  design.cuts.forEach((cut, i) => {
    assert.equal(cut.kind, cuts[i].kind);
    assert.equal(cut.w, cuts[i].w);
    cut.pts.forEach((point, j) => {
      assert.ok(Math.abs(point.r - cuts[i].pts[j].r) < 1e-3);
      assert.ok(Math.abs(point.a - cuts[i].pts[j].a) < 1e-3);
    });
  });
  assert.equal(paperArea(design.cuts, fold).length, paperArea(cuts, fold).length);
});

test('unedited presets are shared by name', () => {
  const hash = designToHash({ points: 6, preset: 'star', cuts: [], paper: 'letter' });
  assert.ok(!hash.includes('cuts='));
  assert.deepEqual(hashToDesign(hash, ids), { points: 6, preset: 'star', cuts: [], paper: 'letter' });
});

test('malformed share links are ignored', () => {
  const good = encodeCuts([{ kind: 'line', pts: [{ r: 0.2, a: 0.3 }, { r: 0.9, a: -1 }] }]);
  for (const hash of ['', '#points=5&design=star', '#points=6&design=nope', '#points=6&cuts=!!', `#points=6&cuts=${good}AA`, `#points=6&cuts=${good.slice(0, -2)}`]) {
    assert.equal(hashToDesign(hash, ids), null, hash);
  }
  assert.throws(() => decodeCuts('AgA'));
});
