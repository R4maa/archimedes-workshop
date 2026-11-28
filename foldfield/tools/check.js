"use strict";

const assert = require("node:assert/strict");
const P = require("../paper");
const near = (a, b, epsilon = 1e-6) => assert.ok(Math.abs(a - b) <= epsilon, `${a} ≠ ${b}`);
const base = P.newPaper();
let count = 0;

function check(name, run) {
  run();
  console.log(`PASS ${name}`);
  count++;
}

check("A bisecting fold stacks both halves and preserves sheet area", () => {
  const folded = P.fold(base, P.vertical);
  assert.equal(folded.panels.length, 2);
  near(folded.panels.reduce((sum, p) => sum + P.area(p.poly), 0), P.size ** 2);
  for (const panel of folded.panels) {
    const xs = panel.poly.map((point) => P.map(panel.matrix, point)[0]);
    near(Math.min(...xs), 0);
    near(Math.max(...xs), 300);
  }
  assert.equal(folded.panels.at(-1).route[0], true);
});

check("A punch maps to mirrored original positions instead of cloning globally", () => {
  const folded = P.fold(base, P.vertical);
  const { paper, hits } = P.punch(folded, ["p", 100, 195, 2, 13, 18]);
  assert.equal(hits, 2);
  const fixed = P.clippedHoles(paper.panels[0], 1)[0];
  const moved = P.clippedHoles(paper.panels[1], 1)[0];
  fixed.forEach((p, i) => {
    near(p[0] + moved[i][0], 600);
    near(p[1], moved[i][1]);
  });
  assert.equal(P.punch(folded, ["p", 350, 195, 0, 13, 0]).paper, folded);
});

check("A punch across a crease removes one whole stamp, not two", () => {
  const op = ["p", 300, 145, 0, 26, 0];
  const { paper, hits } = P.punch(P.fold(base, P.vertical), op);
  assert.equal(hits, 2);
  const area = paper.panels.reduce((sum, p) => sum + Math.abs(P.area(P.clippedHoles(p)[0])), 0);
  near(area, P.area(P.punchPath(op)));
});

check("An uneven fold punches only the material under the tool", () => {
  const folded = P.fold(base, ["f", 450, 0, 450, 600]);
  const { paper } = P.punch(folded, ["p", 150, 145, 3, 26, 0]);
  assert.equal(P.clippedHoles(paper.panels[0], 1).length, 1);
  assert.equal(P.clippedHoles(paper.panels[1], 1).length, 0);
});

check("A cut made before folding keeps its identity and original area", () => {
  const op = ["p", 300, 300, 1, 65, 53];
  const paper = P.build([op, P.vertical, P.horizontal, P.diagonal]);
  assert.equal(paper.punches, 1);
  const area = paper.panels.flatMap((panel) => P.clippedHoles(panel, 1))
    .reduce((sum, hole) => sum + Math.abs(P.area(hole)), 0);
  near(area, P.area(P.punchPath(op)));
});

check("The reveal hits the physical endpoint and turns layer order over", () => {
  const paper = P.build([P.vertical, P.horizontal, P.diagonal]);
  assert.deepEqual(P.projected(paper, 3), paper.panels);
  for (const panel of P.projected(paper, 0)) assert.deepEqual(panel.matrix, [1, 0, 0, 1, 0, 0]);
  const order = (d) => P.projected(paper, d).map((p) => p.route.join());
  assert.deepEqual(order(2.9999), order(3));
  for (const panel of P.projected(paper, 2.5).filter((p) => p.route[2])) {
    const [a, b, c, d] = panel.matrix;
    near(a * d - b * c, 0);
  }
});

check("All three starting sheets replay exactly through share serialization", () => {
  for (const [source, preset] of P.presets.entries()) {
    const doc = { source, ink: preset.ink, ops: preset.ops };
    const link = Buffer.from(JSON.stringify(doc)).toString("base64url");
    const restored = P.validate(JSON.parse(Buffer.from(link, "base64url")));
    assert.deepEqual(restored, doc);
    assert.deepEqual(P.build(restored.ops), P.build(doc.ops));
  }
  for (const ops of [[["f", 1, 1, 1, 1]], [["p", 40, 40, 6, 20, 0]], [["p", 900, 900, 0, 20, 0]]]) {
    assert.equal(P.validate({ ink: 0, ops }), null);
  }
});

check("100 seeded sequences of oblique folds conserve paper and retain finite cuts", () => {
  let seed = 134923;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  }
  for (let trial = 0; trial < 100; trial++) {
    let paper = P.newPaper();
    for (let i = 0; i < P.maxFolds; i++) {
      const p = paper.panels.at(-1);
      const anchor = P.map(p.matrix, p.poly.reduce(([x, y], [u, v]) => [x + u / p.poly.length, y + v / p.poly.length], [0, 0]));
      const theta = random() * Math.PI * 2;
      const op = ["f", ...anchor, anchor[0] + Math.cos(theta) * 300, anchor[1] + Math.sin(theta) * 300];
      paper = P.fold(paper, op);
      paper = P.punch(paper, ["p", ...anchor, i % 4, 3 + 40 * random(), 360 * random() - 180]).paper;
    }
    assert.equal(paper.folds.length, P.maxFolds);
    assert.ok(paper.panels.length <= 2 ** P.maxFolds);
    near(paper.panels.reduce((total, panel) => total + P.area(panel.poly), 0), P.size ** 2);
    for (const p of P.projected(paper, 5.47)) {
      assert.ok(p.matrix.every(Number.isFinite));
      for (const hole of P.clippedHoles(p)) assert.ok(hole.every((xy) => xy.every(Number.isFinite)));
    }
  }
});

console.log(`${count} Foldfield checks passed`);
