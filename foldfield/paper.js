(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Foldfield = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const size = 600;
  const maxFolds = 6;
  const maxPunches = 140;
  const epsilon = 1e-7;
  const sheet = [[0, 0], [size, 0], [size, size], [0, size]];
  const identity = [1, 0, 0, 1, 0, 0];
  const shapes = ["round", "petal", "diamond", "slot"];
  const inks = [
    { name: "Prussian blue", face: "#123b53", light: "#30677f", back: "#487d8d", dark: "#0c293e" },
    { name: "Madder red", face: "#922f41", light: "#c25a5a", back: "#bb6e67", dark: "#68192d" },
    { name: "Pine green", face: "#254d42", light: "#4c7860", back: "#688c72", dark: "#16382f" },
    { name: "Carbon black", face: "#333741", light: "#5a6070", back: "#666a74", dark: "#1d2029" }
  ];

  function map(m, [x, y]) {
    return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  }

  function multiply(a, b) {
    return [
      a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
      a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
      a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]
    ];
  }

  function inverseRigid(m) {
    return [m[0], m[2], m[1], m[3],
      -m[0] * m[4] - m[1] * m[5], -m[2] * m[4] - m[3] * m[5]];
  }

  function axis(ax, ay, bx, by) {
    const length = Math.hypot(bx - ax, by - ay);
    if (length < epsilon) return null;
    const nx = (by - ay) / length;
    const ny = (ax - bx) / length;
    return { nx, ny, offset: nx * ax + ny * ay };
  }

  function crease(op) {
    return axis(op[1], op[2], op[3], op[4]);
  }

  function distance({ nx, ny, offset }, [x, y]) {
    return nx * x + ny * y - offset;
  }

  function bend({ nx, ny, offset }, flatness) {
    const k = 1 - flatness;
    return [1 - k * nx * nx, -k * nx * ny, -k * nx * ny, 1 - k * ny * ny,
      k * offset * nx, k * offset * ny];
  }

  function area(poly) {
    let sum = 0;
    for (let i = 0; i < poly.length; i++) {
      const [x, y] = poly[i];
      const [u, v] = poly[(i + 1) % poly.length];
      sum += x * v - y * u;
    }
    return sum / 2;
  }

  function clip(poly, signedDistance) {
    const result = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const da = signedDistance(a);
      const db = signedDistance(b);
      if (da >= -epsilon) result.push(a);
      if ((da > epsilon && db < -epsilon) || (da < -epsilon && db > epsilon)) {
        const t = da / (da - db);
        result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    return result;
  }

  function intersect(subject, boundary) {
    let result = subject;
    for (let i = 0; i < boundary.length && result.length >= 3; i++) {
      const [ax, ay] = boundary[i];
      const [bx, by] = boundary[(i + 1) % boundary.length];
      result = clip(result, ([x, y]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax));
    }
    return result;
  }

  function punchPath([, x, y, kind, radius, angle]) {
    const points = [];
    const n = kind === 2 ? 4 : 40;
    const rotation = angle * Math.PI / 180;
    const c = Math.cos(rotation);
    const s = Math.sin(rotation);
    for (let i = 0; i < n; i++) {
      const t = i / n * Math.PI * 2;
      let u = Math.cos(t);
      let v = Math.sin(t);
      if (kind === 1) v *= Math.abs(v) * 0.42;
      if (kind === 2) v *= 0.65;
      if (kind === 3) {
        u = u * 0.26 + (u >= 0 ? 0.74 : -0.74);
        v *= 0.26;
      }
      points.push([x + radius * (c * u - s * v), y + radius * (s * u + c * v)]);
    }
    return points;
  }

  function newPaper() {
    return { folds: [], punches: 0, panels: [{ poly: sheet, holes: [], route: [], matrix: identity }] };
  }

  function fold(paper, op) {
    const line = crease(op);
    if (!line || paper.folds.length >= maxFolds) return paper;
    const moving = [];
    const fixed = [];
    const reflection = bend(line, -1);
    for (const panel of paper.panels) {
      const side = (p) => distance(line, map(panel.matrix, p));
      const stay = clip(panel.poly, (p) => -side(p));
      const flap = clip(panel.poly, side);
      if (area(stay) > epsilon) fixed.push({ ...panel, poly: stay, route: [...panel.route, false] });
      if (area(flap) > epsilon) {
        moving.push({ ...panel, poly: flap, route: [...panel.route, true],
          matrix: multiply(reflection, panel.matrix) });
      }
    }
    if (!fixed.length || !moving.length) return paper;
    return { ...paper, folds: [...paper.folds, line], panels: fixed.concat(moving.reverse()) };
  }

  function punch(paper, op) {
    if (paper.punches >= maxPunches) return { paper, hits: 0 };
    const cut = punchPath(op);
    let hits = 0;
    const panels = paper.panels.map((panel) => {
      const localCut = cut.map((p) => map(inverseRigid(panel.matrix), p));
      if (area(intersect(localCut, panel.poly)) * Math.sign(area(localCut)) <= epsilon) return panel;
      hits++;
      return { ...panel, holes: [...panel.holes, { path: localCut, id: paper.punches + 1 }] };
    });
    if (!hits) return { paper, hits };
    return { paper: { ...paper, panels, punches: paper.punches + 1 }, hits };
  }

  function build(ops) {
    let paper = newPaper();
    for (const op of ops) {
      paper = op[0] === "f" ? fold(paper, op) : punch(paper, op).paper;
    }
    return paper;
  }

  function projected(paper, depth) {
    if (depth >= paper.folds.length) return paper.panels;
    const cosines = paper.folds.slice(0, Math.ceil(depth))
      .map((_, i) => Math.cos(Math.min(1, depth - i) * Math.PI));
    const bends = cosines.map((cosine, i) => bend(paper.folds[i], cosine));
    const sorted = [...paper.panels].sort((a, b) => {
      let order = 1;
      for (let i = cosines.length - 1; i >= 0; i--) {
        if (a.route[i] !== b.route[i]) return a.route[i] ? order : -order;
        if (a.route[i] && cosines[i] < 0) order *= -1;
      }
      return 0;
    });
    return sorted.map((panel) => ({ ...panel, matrix: bends.reduce(
      (matrix, bending, i) => panel.route[i] ? multiply(bending, matrix) : matrix, identity) }));
  }

  function clippedHoles(panel, id = null) {
    return panel.holes.filter((hole) => id === null || hole.id === id)
      .map((hole) => intersect(hole.path, panel.poly)).filter((hole) => Math.abs(area(hole)) > epsilon);
  }

  function contains(poly, [x, y]) {
    const sign = Math.sign(area(poly));
    return poly.every(([ax, ay], i) => {
      const [bx, by] = poly[(i + 1) % poly.length];
      return sign * ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) >= -epsilon;
    });
  }

  const vertical = ["f", 300, 0, 300, 600];
  const horizontal = ["f", 600, 300, 0, 300];
  const diagonal = ["f", 0, 0, 600, 600];
  const diagonalBack = ["f", 600, 0, 0, 600];

  function radial(r, theta, type, radius, turn = 0) {
    const a = theta * Math.PI / 180;
    return ["p", tenth(300 - r * Math.cos(a)), tenth(300 - r * Math.sin(a)), type, radius, theta + turn];
  }

  const presets = [
    { name: "Blue aster", ink: 0, ops: [vertical, horizontal, diagonal,
      radial(0, 0, 0, 13), radial(44, 0, 1, 24), radial(60, 45, 2, 17),
      radial(93, 23, 1, 29, 13), radial(133, 0, 1, 42), radial(141, 45, 1, 58),
      radial(164, 20, 0, 10), radial(190, 20, 1, 36, -16),
      radial(213, 8, 1, 25, 25), radial(242, 21, 2, 16), radial(225, 33, 0, 8),
      radial(273, 0, 2, 11), radial(271, 31, 1, 33, 18), radial(252, 40, 0, 7),
      radial(337, 35, 1, 44, -35), radial(401, 45, 2, 20),
      ["p", 0, 131, 0, 16, 0], ["p", 16, 189, 3, 25, -12]] },
    { name: "Luna moth", ink: 1, ops: [vertical,
      ["p", 300, 290, 0, 16, 0], ["p", 300, 382, 3, 62, 90],
      ["p", 230, 250, 1, 55, 28], ["p", 150, 195, 1, 66, 22], ["p", 101, 148, 1, 46, 39],
      ["p", 129, 238, 1, 59, 12], ["p", 125, 288, 3, 48, -6], ["p", 173, 328, 1, 51, -25],
      ["p", 164, 378, 1, 72, -42], ["p", 190, 426, 1, 80, -58], ["p", 218, 444, 1, 77, -72],
      ["p", 241, 495, 0, 10, 0], ["p", 264, 169, 3, 48, 64], ["p", 230, 131, 0, 10, 0],
      ["p", 65, 203, 2, 18, 36], ["p", 87, 342, 0, 11, 0], ["p", 129, 412, 0, 7, 0]] },
    { name: "Tide chart", ink: 2, ops: [vertical, horizontal,
      ...Array.from({ length: 5 }, (_, i) => ["p", 68 + i * 47, 52 + i * 27, 3, 44, -43]),
      ...Array.from({ length: 5 }, (_, i) => ["p", 56 + i * 47, 128 + i * 28, 3, 40, -43]),
      ...Array.from({ length: 5 }, (_, i) => ["p", 43 + i * 46, 206 + i * 24, 3, 38, -43]),
      ["p", 300, 300, 2, 44, 0], ["p", 68, 81, 0, 7, 0], ["p", 10, 10, 0, 16, 0]] }
  ];

  function tenth(value) {
    return Math.round(value * 10) / 10;
  }

  function validate(doc) {
    if (!doc || !Number.isInteger(doc.ink) || !inks[doc.ink] || !Array.isArray(doc.ops)
      || doc.ops.length > maxFolds + maxPunches) return null;
    let paper = newPaper();
    for (const op of doc.ops) {
      if (!Array.isArray(op) || !op.slice(1).every(Number.isFinite)) return null;
      const within = (n, min, max) => n >= min && n <= max;
      let next = paper;
      if (op[0] === "f" && op.length === 5
        && op.slice(1).every((n) => within(n, -8192, 8192))) next = fold(paper, op);
      if (op[0] === "p" && op.length === 6
        && op.slice(1, 3).every((n) => within(n, -8192, 8192))
        && Number.isInteger(op[3]) && shapes[op[3]] && within(op[4], 3, 100)
        && within(op[5], -180, 180)) next = punch(paper, op).paper;
      if (next === paper) return null;
      paper = next;
    }
    const source = Number.isInteger(doc.source) && doc.source >= 0 && doc.source <= presets.length ? doc.source : presets.length;
    return { ink: doc.ink, ops: doc.ops, source };
  }

  return { size, sheet, maxFolds, maxPunches, inks, shapes, presets, vertical, horizontal,
    diagonal, diagonalBack, tenth, axis, crease, distance, bend, map, area, clip, clippedHoles,
    newPaper, fold, punch, projected, punchPath, build, validate, contains };
});
