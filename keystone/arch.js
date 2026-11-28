// Keystone — Masonry arch geometry, exact funicular thrust-line solver, Hooke's hanging chain,
// and 2D convex-polygon rigid-body physics (SAT + warm-started Sequential Impulse).
//
// Plain UMD module: loads in the browser (window.Keystone) and in Node (require('./arch.js')).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Keystone = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var GRAVITY = 9.81;
  var DENSITY = 2.4; // tonnes per m^2 (2D limestone slice of 1 m depth)
  var PIER_HEIGHT = 2.4;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  // =========================================================================
  // 1. ARCH GEOMETRY & VOUSSOIR GENERATION
  // =========================================================================

  // Solve a * (cosh(halfSpan / a) - 1) = rise for the catenary parameter a > 0.
  function solveCatenaryA(halfSpan, rise) {
    if (rise <= 1e-4) return 1e6;
    // Newton-Raphson on u = halfSpan / a: (cosh(u) - 1) / u = rise / halfSpan
    var target = rise / halfSpan;
    var u = Math.max(0.1, Math.min(8, 2 * target));
    for (var it = 0; it < 40; it++) {
      var ch = Math.cosh(u), sh = Math.sinh(u);
      var f = (ch - 1) / u - target;
      var df = (u * sh - (ch - 1)) / (u * u);
      if (Math.abs(df) < 1e-12) break;
      var next = u - f / df;
      if (next <= 1e-5) next = u * 0.5;
      if (Math.abs(next - u) < 1e-12) { u = next; break; }
      u = next;
    }
    return halfSpan / u;
  }

  // Evaluate centerline point (x, y) and outward unit normal (nx, ny) for parameter s in [0, 1]
  // running from left springing (s=0) to right springing (s=1).
  function makeCurve(shape, span, rise, thickness) {
    var half = span * 0.5;

    if (shape === "semicircle") {
      // Circular arc passing through (-half, 0), (0, rise), (+half, 0).
      // Clamp rise <= half so the arch does not turn past vertical (horseshoe).
      var h = clamp(rise, 0.25, half);
      var R = (half * half + h * h) / (2 * h);
      var yc = h - R;
      var alpha = Math.asin(clamp(half / R, 0, 1)); // half central angle in (0, pi/2]
      return {
        radius: R,
        evalAt: function (s) {
          var phi = (1 - 2 * s) * alpha; // +alpha (left) to -alpha (right)
          // Standard angle from +x: pi/2 + phi
          var sinP = Math.sin(phi), cosP = Math.cos(phi);
          return {
            x: -R * sinP,
            y: yc + R * cosP,
            nx: -sinP,
            ny: cosP
          };
        }
      };
    }

    if (shape === "catenary") {
      var hc = Math.max(0.3, rise);
      var a = solveCatenaryA(half, hc);
      // Sample arc-length parameterization so voussoirs have equal arc length.
      var Smax = a * Math.sinh(half / a);
      return {
        radius: half,
        catenaryA: a,
        evalAt: function (s) {
          var arc = (2 * s - 1) * Smax; // -Smax to +Smax
          var x = a * Math.asinh(arc / a);
          var y = hc - a * (Math.cosh(x / a) - 1);
          var dydx = -Math.sinh(x / a);
          var len = Math.hypot(1, dydx);
          // Tangent left->right is (1, dydx)/len; outward normal is (-dydx, 1)/len
          return { x: x, y: y, nx: -dydx / len, ny: 1 / len };
        }
      };
    }

    if (shape === "parabola") {
      var hp = Math.max(0.3, rise);
      // Build small arc-length lookup table for even stone spacing
      var M = 128;
      var xs = new Float64Array(M + 1), arcs = new Float64Array(M + 1);
      for (var i = 0; i <= M; i++) {
        var xi = -half + (span * i) / M;
        xs[i] = xi;
        if (i > 0) {
          var xm = 0.5 * (xs[i - 1] + xi);
          var dydx = (-2 * hp * xm) / (half * half);
          arcs[i] = arcs[i - 1] + (span / M) * Math.hypot(1, dydx);
        }
      }
      var totalArc = arcs[M];
      return {
        radius: half,
        evalAt: function (s) {
          var target = clamp(s, 0, 1) * totalArc;
          var lo = 0, hi = M;
          while (hi - lo > 1) {
            var mid = (lo + hi) >> 1;
            if (arcs[mid] <= target) lo = mid; else hi = mid;
          }
          var f = arcs[hi] > arcs[lo] ? (target - arcs[lo]) / (arcs[hi] - arcs[lo]) : 0;
          var x = xs[lo] + f * (xs[hi] - xs[lo]);
          var u = x / half;
          var y = hp * (1 - u * u);
          var dydx = (-2 * hp * x) / (half * half);
          var len = Math.hypot(1, dydx);
          return { x: x, y: y, nx: -dydx / len, ny: 1 / len };
        }
      };
    }

    if (shape === "pointed") {
      // Gothic two-centered pointed arch: left arc centered at (xc, 0) with xc >= 0,
      // passing through (-half, 0) and (0, h). So R = half + xc and xc^2 + h^2 = R^2.
      // => xc = (h^2 - half^2) / (2 * half) if h > half, else use an equilateral-like offset!
      var hg = Math.max(half * 0.72, rise);
      // Center of left arc on y = yc? Keep springing normal horizontal (center on y = 0) when hg >= half:
      // For any hg > 0, place left arc center at (xc, yc) with xc = 0.45 * half, solving yc so it hits (-half, 0) and (0, hg).
      // Better: true lancet/equilateral Gothic arch with centers on the springing line y = 0 when hg >= half,
      // and slightly below y = 0 when hg < half.
      var xc, yc, Rg;
      if (hg >= half * 0.999) {
        yc = 0;
        xc = (hg * hg - half * half) / (2 * half);
        Rg = half + xc;
      } else {
        // Pick a crisp Gothic point with center x offset = 0.35 * half
        xc = 0.35 * half;
        // Distance from (xc, yc) to (-half, 0) equals distance to (0, hg):
        // (xc + half)^2 + yc^2 = xc^2 + (hg - yc)^2
        yc = (hg * hg + xc * xc - (xc + half) * (xc + half)) / (2 * hg);
        Rg = Math.hypot(xc + half, -yc);
      }
      var thStart = Math.atan2(0 - yc, -half - xc); // near pi
      var thApex = Math.atan2(hg - yc, 0 - xc);     // between pi/2 and pi
      return {
        radius: half,
        evalAt: function (s) {
          if (s <= 0.5) {
            var u = s * 2;
            var th = thStart + (thApex - thStart) * u;
            return {
              x: xc + Rg * Math.cos(th),
              y: yc + Rg * Math.sin(th),
              nx: Math.cos(th),
              ny: Math.sin(th)
            };
          } else {
            var u2 = (1 - s) * 2;
            var th2 = thStart + (thApex - thStart) * u2;
            return {
              x: -(xc + Rg * Math.cos(th2)),
              y: yc + Rg * Math.sin(th2),
              nx: -Math.cos(th2),
              ny: Math.sin(th2)
            };
          }
        }
      };
    }

    // "flat" — Flat Jack Arch (horizontal soffit & extrados, radial joints converging below)
    // `rise` sets the focal depth below the centerline (higher rise = steeper wedge bevel!).
    var focusY = -Math.max(1.2, span * 1.35 - rise * 0.65);
    return {
      radius: half,
      isFlat: true,
      focusY: focusY,
      evalAt: function (s) {
        var x = -half + span * s;
        var y = 0;
        var vx = x, vy = -focusY;
        var len = Math.hypot(vx, vy);
        return { x: x, y: y, nx: vx / len, ny: vy / len };
      },
      // For a flat jack arch, extrados and intrados are flat horizontal lines y = ±thickness/2,
      // and joints are angled rays from (0, focusY)!
      jointAt: function (s) {
        var x = -half + span * s;
        var t2 = thickness * 0.5;
        // Ray from (0, focusY) through (x, 0): x(y) = x * (y - focusY) / (-focusY)
        var xIn = x * (-t2 - focusY) / (-focusY);
        var xEx = x * (t2 - focusY) / (-focusY);
        return {
          inPt: { x: xIn, y: -t2 },
          exPt: { x: xEx, y: t2 }
        };
      }
    };
  }

  // Exact polygon area (signed, positive for CCW), centroid, and moment of inertia about centroid.
  function polyMassProps(verts, density) {
    var n = verts.length;
    var area2 = 0, cx = 0, cy = 0, I0 = 0;
    for (var i = 0; i < n; i++) {
      var a = verts[i], b = verts[(i + 1) % n];
      var cross = a.x * b.y - b.x * a.y;
      area2 += cross;
      cx += (a.x + b.x) * cross;
      cy += (a.y + b.y) * cross;
      I0 += cross * (
        a.x * a.x + a.x * b.x + b.x * b.x +
        a.y * a.y + a.y * b.y + b.y * b.y
      );
    }
    var area = Math.abs(area2) * 0.5;
    if (area < 1e-9) return { area: 0, mass: 0, cx: 0, cy: 0, inertia: 1 };
    cx /= (3 * area2);
    cy /= (3 * area2);
    var Iorigin = Math.abs(I0) / 12;
    var Icm = Math.max(1e-6, Iorigin - area * (cx * cx + cy * cy));
    return {
      area: area,
      mass: area * density,
      cx: cx,
      cy: cy,
      inertia: Icm * density
    };
  }

  // Ensure polygon vertices are strictly counter-clockwise.
  function ensureCCW(verts) {
    var area2 = 0;
    for (var i = 0; i < verts.length; i++) {
      var a = verts[i], b = verts[(i + 1) % verts.length];
      area2 += a.x * b.y - b.x * a.y;
    }
    if (area2 < 0) verts.reverse();
    return verts;
  }

  function normalizeParams(raw) {
    var p = raw || {};
    var shape = p.shape || "semicircle";
    if (["semicircle", "catenary", "pointed", "parabola", "flat"].indexOf(shape) < 0) shape = "semicircle";
    var span = clamp(Number(p.span) || 6.0, 3.2, 9.6);
    var maxRise = shape === "semicircle" ? span * 0.5 : span * 0.85;
    var minRise = shape === "pointed" ? span * 0.38 : 0.6;
    var rise = clamp(Number(p.rise != null ? p.rise : span * 0.5), minRise, maxRise);
    var thickness = clamp(Number(p.thickness) || 0.55, 0.14, 1.5);
    var count = Math.round(clamp(Number(p.count) || 11, 5, 25));
    if (count % 2 === 0) count += 1;
    var friction = clamp(Number(p.friction != null ? p.friction : 0.65), 0.2, 0.95);
    var tilt = clamp(Number(p.tilt) || 0, -22, 22);
    var abutments = p.abutments === "piers" ? "piers" : "fixed";
    var pierWidth = clamp(Number(p.pierWidth != null ? p.pierWidth : 1.0), 0.35, 2.8);
    var loads = Array.isArray(p.loads)
      ? p.loads.slice(0, 4).map(function (ld) {
          return {
            u: clamp(Number(ld.u != null ? ld.u : 0.5), 0.06, 0.94),
            mass: clamp(Number(ld.mass != null ? ld.mass : 2.5), 0.4, 12.0)
          };
        })
      : [];
    return {
      shape: shape,
      span: span,
      rise: rise,
      thickness: thickness,
      count: count,
      friction: friction,
      tilt: tilt,
      abutments: abutments,
      pierWidth: pierWidth,
      loads: loads
    };
  }

  function buildArch(rawParams) {
    var p = normalizeParams(rawParams);
    var curve = makeCurve(p.shape, p.span, p.rise, p.thickness);
    var N = p.count;
    var halfT = p.thickness * 0.5;
    var joints = [];

    for (var j = 0; j <= N; j++) {
      var s = j / N;
      var inPt, exPt, mid;
      if (curve.jointAt) {
        var jp = curve.jointAt(s);
        inPt = jp.inPt;
        exPt = jp.exPt;
        mid = { x: 0.5 * (inPt.x + exPt.x), y: 0.5 * (inPt.y + exPt.y) };
      } else {
        var c = curve.evalAt(s);
        // For pointed arches at the exact crown (not hit because N is odd, joints straddle s=0.5),
        // normal is well-defined on both sides of s=0.5.
        inPt = { x: c.x - halfT * c.nx, y: c.y - halfT * c.ny };
        exPt = { x: c.x + halfT * c.nx, y: c.y + halfT * c.ny };
        mid = { x: c.x, y: c.y };
      }
      var dx = exPt.x - inPt.x, dy = exPt.y - inPt.y;
      var len = Math.hypot(dx, dy);
      // nx, ny: unit vector from intrados to extrados (tangent along joint face)
      // tx, ty: unit normal to joint face pointing from stone j-1 to stone j
      joints.push({
        index: j,
        s: s,
        inPt: inPt,
        exPt: exPt,
        mid: mid,
        length: len,
        nx: dx / len,
        ny: dy / len,
        tx: dy / len,
        ty: -dx / len
      });
    }

    var stones = [];
    var totalStoneMass = 0;
    var totalStoneArea = 0;
    for (var i = 0; i < N; i++) {
      var jL = joints[i], jR = joints[i + 1];
      var verts = ensureCCW([
        { x: jL.inPt.x, y: jL.inPt.y },
        { x: jR.inPt.x, y: jR.inPt.y },
        { x: jR.exPt.x, y: jR.exPt.y },
        { x: jL.exPt.x, y: jL.exPt.y }
      ]);
      var mp = polyMassProps(verts, DENSITY);
      totalStoneMass += mp.mass;
      totalStoneArea += mp.area;
      stones.push({
        index: i,
        isKeystone: i === ((N - 1) >> 1),
        verts: verts,
        cx: mp.cx,
        cy: mp.cy,
        area: mp.area,
        mass: mp.mass,
        inertia: mp.inertia,
        sMid: (i + 0.5) / N
      });
    }

    // Attach point loads to the voussoir spanning parameter u, resting on its extrados
    var attachedLoads = p.loads.map(function (ld, idx) {
      var si = clamp(Math.floor(ld.u * N), 0, N - 1);
      var localU = clamp(ld.u * N - si, 0.05, 0.95);
      var jL = joints[si], jR = joints[si + 1];
      var px = jL.exPt.x + (jR.exPt.x - jL.exPt.x) * localU;
      var py = jL.exPt.y + (jR.exPt.y - jL.exPt.y) * localU;
      var exDx = jR.exPt.x - jL.exPt.x, exDy = jR.exPt.y - jL.exPt.y;
      var exLen = Math.hypot(exDx, exDy) || 1;
      // Outward normal of extrados face
      var outX = -exDy / exLen, outY = exDx / exLen;
      if (outY < -0.5) { outX = -outX; outY = -outY; }
      return {
        index: idx,
        u: ld.u,
        mass: ld.mass,
        stoneIndex: si,
        x: px,
        y: py,
        outX: outX,
        outY: outY
      };
    });

    // Compute abutments or piers geometry.
    var floorY = p.abutments === "piers"
      ? Math.min(joints[0].inPt.y, joints[0].exPt.y) - PIER_HEIGHT
      : Math.min(joints[0].inPt.y, joints[0].exPt.y) - 1.4;

    var leftPier = null, rightPier = null;
    if (p.abutments === "piers") {
      // Strictly convex masonry piers whose top face mates flush with the springing joint.
      // Used identically by both solveThrust() and createWorld().
      function makeConvexPier(jSpring, isLeft) {
        var innerX = jSpring.inPt.x;
        var outerX = isLeft
          ? Math.min(jSpring.exPt.x, innerX - p.pierWidth)
          : Math.max(jSpring.exPt.x, innerX + p.pierWidth);
        var dx = jSpring.exPt.x - jSpring.inPt.x;
        var dy = jSpring.exPt.y - jSpring.inPt.y;
        // Extrapolate springing joint plane outward to outerX (bounded cleanly above floorY)
        var t = Math.abs(dx) > 1e-4 ? (outerX - jSpring.inPt.x) / dx : 0;
        var outerY = clamp(jSpring.inPt.y + t * dy, floorY + 0.45, jSpring.inPt.y + 0.35);
        var verts = isLeft
          ? ensureCCW([
              { x: outerX, y: floorY },
              { x: innerX, y: floorY },
              { x: jSpring.inPt.x, y: jSpring.inPt.y },
              { x: outerX, y: outerY }
            ])
          : ensureCCW([
              { x: innerX, y: floorY },
              { x: outerX, y: floorY },
              { x: outerX, y: outerY },
              { x: jSpring.inPt.x, y: jSpring.inPt.y }
            ]);
        var mp = polyMassProps(verts, DENSITY);
        return {
          side: isLeft ? "left" : "right",
          verts: verts,
          cx: mp.cx,
          cy: mp.cy,
          area: mp.area,
          mass: mp.mass,
          inertia: mp.inertia,
          baseIn: { x: innerX, y: floorY },
          baseEx: { x: outerX, y: floorY }
        };
      }
      leftPier = makeConvexPier(joints[0], true);
      rightPier = makeConvexPier(joints[N], false);
    }

    // Effective mid-radius for dimensionless thickness ratio t/R
    var Rmid = curve.radius || (p.span * 0.5);

    return {
      params: p,
      curve: curve,
      joints: joints,
      stones: stones,
      loads: attachedLoads,
      leftPier: leftPier,
      rightPier: rightPier,
      floorY: floorY,
      totalStoneMass: totalStoneMass,
      totalStoneArea: totalStoneArea,
      totalPierArea: (leftPier ? leftPier.area : 0) + (rightPier ? rightPier.area : 0),
      tOverR: p.thickness / Rmid
    };
  }

  // =========================================================================
  // 2. EXACT 3-VARIABLE LINEAR PROGRAMMING (SIMPLEX) & THRUST-LINE SOLVER
  // =========================================================================

  // Solve: maximize c^T x subject to A x <= b, where x is in R^d (unrestricted in sign!).
  // We convert to standard form with x = u - v (u, v >= 0) or solve the dual,
  // OR even cleaner for small d (d <= 4, m <= 120):
  // Solve max z  s.t.  sum_j A[i][j] * x_j + s_i = b[i]  with Phase-I/Phase-II Simplex
  // using shifted non-negative variables x_j = y_j - SHIFT (works cleanly with huge SHIFT = 1e5,
  // or split x_j = x_j^+ - x_j^- with 2*d columns!). Splitting into x^+ - x^- has ZERO bound bias!
  function solveLP(A, b, c) {
    // A: m x d array, b: length m, c: length d. Maximize c . x subject to A x <= b.
    var m = A.length;
    var d = c.length;
    // Standard form: x_j = u_j - v_j (2d vars), plus m slack vars.
    // To handle b[i] < 0, Phase I introduces one shared auxiliary variable w >= 0:
    // A_i (u - v) + s_i - w = b_i  (for rows with b_i < 0), minimize w (maximize -w).
    var nOrig = 2 * d;
    var nCols = nOrig + m + 1; // [u_0..u_{d-1}, v_0..v_{d-1}, s_0..s_{m-1}, w]
    var wCol = nOrig + m;
    var T = [];
    var basis = new Int32Array(m);

    var minB = 0, minRow = -1;
    for (var i = 0; i < m; i++) {
      var row = new Float64Array(nCols + 1);
      for (var j = 0; j < d; j++) {
        row[j] = A[i][j];
        row[d + j] = -A[i][j];
      }
      row[nOrig + i] = 1;
      row[wCol] = -1;
      row[nCols] = b[i];
      T.push(row);
      basis[i] = nOrig + i;
      if (b[i] < minB) { minB = b[i]; minRow = i; }
    }

    // Objective row (row m): maximize sum_k obj[k] * var[k] -> store -obj[k] in tableau (minimize reduced cost)
    var obj = new Float64Array(nCols + 1);
    T.push(obj);

    function pivot(pRow, pCol) {
      var piv = T[pRow][pCol];
      var inv = 1 / piv;
      var pr = T[pRow];
      for (var col = 0; col <= nCols; col++) pr[col] *= inv;
      for (var r = 0; r <= m; r++) {
        if (r === pRow) continue;
        var rr = T[r];
        var f = rr[pCol];
        if (Math.abs(f) < 1e-15) continue;
        for (var col2 = 0; col2 <= nCols; col2++) rr[col2] -= f * pr[col2];
        rr[pCol] = 0;
      }
      basis[pRow] = pCol;
    }

    function runSimplex(maxCols, maxIter) {
      for (var iter = 0; iter < maxIter; iter++) {
        // Choose entering column: most negative reduced cost (or Bland's rule after 120 iters)
        var enter = -1;
        var best = -1e-10;
        var bland = iter > 120;
        for (var col = 0; col < maxCols; col++) {
          var val = obj[col];
          if (val < best) {
            enter = col;
            best = val;
            if (bland) break;
          }
        }
        if (enter < 0) return "optimal";
        // Minimum ratio test
        var leave = -1;
        var bestRatio = Infinity;
        for (var r = 0; r < m; r++) {
          var a = T[r][enter];
          if (a > 1e-11) {
            var ratio = T[r][nCols] / a;
            if (ratio < -1e-11) ratio = 0;
            if (ratio < bestRatio - 1e-12 || (Math.abs(ratio - bestRatio) <= 1e-12 && leave >= 0 && basis[r] < basis[leave])) {
              bestRatio = ratio;
              leave = r;
            }
          }
        }
        if (leave < 0) return "unbounded";
        pivot(leave, enter);
      }
      return "limit";
    }

    // Phase I: only needed if any b[i] < 0
    if (minRow >= 0) {
      obj[wCol] = 1; // minimize w -> maximize -w -> coeff of w in (-obj) is +1
      pivot(minRow, wCol);
      var st1 = runSimplex(nCols, 500);
      if (st1 !== "optimal" || T[m][nCols] < -1e-7) {
        return { feasible: false };
      }
      // If w is still basic with value ~0, pivot it out
      for (var r = 0; r < m; r++) {
        if (basis[r] === wCol) {
          var swapCol = -1;
          for (var col = 0; col < wCol; col++) {
            if (Math.abs(T[r][col]) > 1e-10) { swapCol = col; break; }
          }
          if (swapCol >= 0) pivot(r, swapCol);
        }
      }
    }

    // Phase II: set real objective c . (u - v)
    obj.fill(0);
    for (var j2 = 0; j2 < d; j2++) {
      obj[j2] = -c[j2];
      obj[d + j2] = c[j2];
    }
    // Eliminate basic variables from objective row
    for (var r2 = 0; r2 < m; r2++) {
      var bCol = basis[r2];
      var f2 = obj[bCol];
      if (Math.abs(f2) > 1e-15) {
        var br = T[r2];
        for (var col3 = 0; col3 <= nCols; col3++) obj[col3] -= f2 * br[col3];
      }
    }
    var st2 = runSimplex(wCol, 500);
    var x = new Float64Array(d);
    for (var r3 = 0; r3 < m; r3++) {
      var bc = basis[r3];
      if (bc < d) x[bc] += T[r3][nCols];
      else if (bc < 2 * d) x[bc - d] -= T[r3][nCols];
    }
    return { feasible: true, status: st2, x: x, value: T[m][nCols] };
  }

  // Build exact linear inequality system for (H, V0, M0) at core fraction `alpha`.
  // Includes arch joints 0..N, optional friction cones, and pier base joints if piers exist.
  function buildThrustSystem(arch, alpha, enforceFriction, includePiers) {
    var p = arch.params;
    var theta = (p.tilt * Math.PI) / 180;
    var gx = GRAVITY * Math.sin(theta);
    var gy = -GRAVITY * Math.cos(theta);
    var N = arch.stones.length;

    // Cumulative weight force (Sx, Sy) and external moment Q across joints 0..N
    var Sx = new Float64Array(N + 1);
    var Sy = new Float64Array(N + 1);
    var Q = new Float64Array(N + 1);

    // Map loads by stone
    var loadByStone = [];
    for (var i = 0; i < N; i++) loadByStone.push([]);
    for (var k = 0; k < arch.loads.length; k++) {
      loadByStone[arch.loads[k].stoneIndex].push(arch.loads[k]);
    }

    var totalWeight = 0;
    for (var i2 = 0; i2 < N; i2++) {
      var st = arch.stones[i2];
      var wx = st.mass * gx, wy = st.mass * gy;
      var qm = st.cx * wy - st.cy * wx;
      totalWeight += st.mass * GRAVITY;
      var lds = loadByStone[i2];
      for (var lk = 0; lk < lds.length; lk++) {
        var ld = lds[lk];
        var lwx = ld.mass * gx, lwy = ld.mass * gy;
        wx += lwx; wy += lwy;
        qm += ld.x * lwy - ld.y * lwx;
        totalWeight += ld.mass * GRAVITY;
      }
      Sx[i2 + 1] = Sx[i2] + wx;
      Sy[i2 + 1] = Sy[i2] + wy;
      Q[i2 + 1] = Q[i2] + qm;
    }

    var A = [], b = [];
    var scaleW = Math.max(1, totalWeight);
    var minComp = 1e-4 * scaleW;
    var mu = p.friction;

    function addJointConstraints(inPt, exPt, sfx, sfy, sqm, useAlpha, useFriction) {
      var dx = exPt.x - inPt.x, dy = exPt.y - inPt.y;
      var L = Math.hypot(dx, dy);
      var nx = dx / L, ny = dy / L;
      var tx = dy / L, ty = -dx / L;
      var cx = 0.5 * (inPt.x + exPt.x), cy = 0.5 * (inPt.y + exPt.y);

      // F = (H + sfx, V0 + sfy), M = M0 + sqm
      // Normal compression: Nj = tx*H + ty*V0 + (tx*sfx + ty*sfy) >= minComp
      // => -tx*H - ty*V0 <= (tx*sfx + ty*sfy) - minComp
      var nConst = tx * sfx + ty * sfy;
      A.push([-tx, -ty, 0]);
      b.push(nConst - minComp);

      // Core bounds: |M - (C x F)| <= (useAlpha/2) * L * Nj
      // C x F - M = cx*(V0 + sfy) - cy*(H + sfx) - (M0 + sqm)
      //           = (-cy)*H + (cx)*V0 + (-1)*M0 + (cx*sfy - cy*sfx - sqm)
      var h2 = 0.5 * useAlpha * L;
      var mConst = cx * sfy - cy * sfx - sqm;

      // (C x F - M) - h2 * Nj <= 0
      A.push([(-cy - h2 * tx), (cx - h2 * ty), -1]);
      b.push(-(mConst - h2 * nConst));

      // -(C x F - M) - h2 * Nj <= 0
      A.push([(cy - h2 * tx), (-cx - h2 * ty), 1]);
      b.push(-(-mConst - h2 * nConst));

      if (useFriction) {
        // |T| <= mu * N where T = nx*H + ny*V0 + (nx*sfx + ny*sfy)
        var tConst = nx * sfx + ny * sfy;
        // T - mu*N <= 0
        A.push([nx - mu * tx, ny - mu * ty, 0]);
        b.push(-(tConst - mu * nConst));
        // -T - mu*N <= 0
        A.push([-nx - mu * tx, -ny - mu * ty, 0]);
        b.push(-(-tConst - mu * nConst));
      }
    }

    for (var j = 0; j <= N; j++) {
      var jt = arch.joints[j];
      addJointConstraints(jt.inPt, jt.exPt, Sx[j], Sy[j], Q[j], alpha, enforceFriction);
    }

    if (includePiers && arch.leftPier && arch.rightPier) {
      var lp = arch.leftPier;
      var lwx = lp.mass * gx, lwy = lp.mass * gy;
      var lqm = lp.cx * lwy - lp.cy * lwx;
      // Ground->LeftPier: F = R0 - w_pierL, M = M0 - m_pierL
      addJointConstraints(lp.baseIn, lp.baseEx, -lwx, -lwy, -lqm, alpha, enforceFriction);

      var rp = arch.rightPier;
      var rwx = rp.mass * gx, rwy = rp.mass * gy;
      var rqm = rp.cx * rwy - rp.cy * rwx;
      // RightPier->Ground: F = F_N + w_pierR, M = M_N + m_pierR
      addJointConstraints(rp.baseIn, rp.baseEx, Sx[N] + rwx, Sy[N] + rwy, Q[N] + rqm, alpha, enforceFriction);
    }

    // Cap H at 6x total weight (realistic masonry thrust envelope; prevents unphysical infinite-H
    // flat-lintel solutions where thrust would crush limestone or blow out abutments).
    A.push([1, 0, 0]);
    b.push(scaleW * 6.0);
    A.push([-1, 0, 0]);
    b.push(scaleW * 6.0);

    return { A: A, b: b, Sx: Sx, Sy: Sy, Q: Q, totalWeight: totalWeight, gx: gx, gy: gy };
  }

  function evaluateThrustSolution(arch, sys, solX) {
    var H = solX[0], V0 = solX[1], M0 = solX[2];
    var N = arch.stones.length;
    var points = [];
    var hinges = [];
    var maxU = 0;
    var maxShearRatio = 0;
    var maxResidualF = 0;
    var maxResidualM = 0;

    function evalJoint(inPt, exPt, sfx, sfy, sqm, label, jointIdx) {
      var dx = exPt.x - inPt.x, dy = exPt.y - inPt.y;
      var L = Math.hypot(dx, dy);
      var nx = dx / L, ny = dy / L;
      var tx = dy / L, ty = -dx / L;
      var Fx = H + sfx, Fy = V0 + sfy;
      var M = M0 + sqm;
      var Nj = Fx * tx + Fy * ty;
      var Tj = Fx * nx + Fy * ny;
      var s = Nj > 1e-12 ? ((inPt.x * Fy - inPt.y * Fx) - M) / (L * Nj) : 0.5;
      var u = 2 * s - 1; // -1 = intrados, +1 = extrados
      var qx = inPt.x + s * dx;
      var qy = inPt.y + s * dy;
      var resM = Math.abs((qx * Fy - qy * Fx) - M);
      if (resM > maxResidualM) maxResidualM = resM;
      var shearRatio = Nj > 1e-12 ? Math.abs(Tj) / Nj : 99;
      if (shearRatio > maxShearRatio) maxShearRatio = shearRatio;
      return {
        jointIndex: jointIdx,
        label: label,
        x: qx,
        y: qy,
        s: s,
        u: u,
        Fx: Fx,
        Fy: Fy,
        N: Nj,
        T: Tj,
        mag: Math.hypot(Fx, Fy),
        shearRatio: shearRatio
      };
    }

    var leftBasePt = null, rightBasePt = null;
    if (arch.leftPier) {
      var lp = arch.leftPier;
      var lwx = lp.mass * sys.gx, lwy = lp.mass * sys.gy;
      var lqm = lp.cx * lwy - lp.cy * lwx;
      leftBasePt = evalJoint(lp.baseIn, lp.baseEx, -lwx, -lwy, -lqm, "left-pier", -1);
    }

    for (var j = 0; j <= N; j++) {
      var jt = arch.joints[j];
      var pt = evalJoint(jt.inPt, jt.exPt, sys.Sx[j], sys.Sy[j], sys.Q[j], "arch", j);
      points.push(pt);
      if (Math.abs(pt.u) > maxU) maxU = Math.abs(pt.u);
    }

    if (arch.rightPier) {
      var rp = arch.rightPier;
      var rwx = rp.mass * sys.gx, rwy = rp.mass * sys.gy;
      var rqm = rp.cx * rwy - rp.cy * rwx;
      rightBasePt = evalJoint(rp.baseIn, rp.baseEx, sys.Sx[N] + rwx, sys.Sy[N] + rwy, sys.Q[N] + rqm, "right-pier", N + 1);
    }

    // Check overall static equilibrium residual on every stone
    for (var i = 0; i < N; i++) {
      var fL = points[i], fR = points[i + 1];
      var dwx = sys.Sx[i + 1] - sys.Sx[i];
      var dwy = sys.Sy[i + 1] - sys.Sy[i];
      var rfx = Math.abs(fL.Fx + dwx - fR.Fx);
      var rfy = Math.abs(fL.Fy + dwy - fR.Fy);
      if (rfx > maxResidualF) maxResidualF = rfx;
      if (rfy > maxResidualF) maxResidualF = rfy;
    }

    var allPts = [];
    if (leftBasePt) allPts.push(leftBasePt);
    for (var k = 0; k < points.length; k++) allPts.push(points[k]);
    if (rightBasePt) allPts.push(rightBasePt);

    var overallMaxU = maxU;
    if (leftBasePt && Math.abs(leftBasePt.u) > overallMaxU) overallMaxU = Math.abs(leftBasePt.u);
    if (rightBasePt && Math.abs(rightBasePt.u) > overallMaxU) overallMaxU = Math.abs(rightBasePt.u);

    for (var h = 0; h < allPts.length; h++) {
      if (Math.abs(allPts[h].u) >= overallMaxU - 0.015) {
        hinges.push({
          x: allPts[h].x,
          y: allPts[h].y,
          side: allPts[h].u > 0 ? "extrados" : "intrados",
          label: allPts[h].label,
          jointIndex: allPts[h].jointIndex
        });
      }
    }

    return {
      H: H,
      V0: V0,
      M0: M0,
      points: points,
      leftBase: leftBasePt,
      rightBase: rightBasePt,
      hinges: hinges,
      maxArchU: maxU,
      maxU: overallMaxU,
      maxShearRatio: maxShearRatio,
      maxResidualF: maxResidualF,
      maxResidualM: maxResidualM
    };
  }

  function solveThrust(arch) {
    var hasPiers = !!(arch.leftPier && arch.rightPier);

    // Binary search for exact minimum core fraction alphaMin (with friction AND piers).
    var lo = 0, hi = 1;
    var bestSol = null;
    var bestSys = null;

    // Expand hi if unsafe (alpha > 1) so we still visualize the closest thrust line!
    var feasibleAtHi = false;
    for (var exp = 0; exp < 8; exp++) {
      var sysT = buildThrustSystem(arch, hi, true, hasPiers);
      var rT = solveLP(sysT.A, sysT.b, [0, 0, 0]);
      if (rT.feasible) {
        feasibleAtHi = true;
        bestSol = rT.x;
        bestSys = sysT;
        break;
      }
      lo = hi;
      hi *= 2;
    }

    // If still infeasible with friction (e.g. pure sliding failure on flat arch with tiny friction),
    // try without friction so we can diagnose sliding vs hinge collapse!
    var slidingBlocked = false;
    if (!feasibleAtHi) {
      slidingBlocked = true;
      lo = 0; hi = 1;
      for (var exp2 = 0; exp2 < 8; exp2++) {
        var sysNF = buildThrustSystem(arch, hi, false, hasPiers);
        var rNF = solveLP(sysNF.A, sysNF.b, [0, 0, 0]);
        if (rNF.feasible) {
          feasibleAtHi = true;
          bestSol = rNF.x;
          bestSys = sysNF;
          break;
        }
        lo = hi;
        hi *= 2;
      }
    }

    if (!feasibleAtHi) {
      return {
        safe: false,
        alphaMin: Infinity,
        safetyFactor: 0,
        failureMode: "sliding",
        H: 0,
        Hmin: 0,
        Hmax: 0,
        points: [],
        hinges: []
      };
    }

    // Refine alphaMin to ~1e-8
    for (var it = 0; it < 30; it++) {
      var mid = 0.5 * (lo + hi);
      var sysM = buildThrustSystem(arch, mid, !slidingBlocked, hasPiers);
      var rM = solveLP(sysM.A, sysM.b, [0, 0, 0]);
      if (rM.feasible) {
        hi = mid;
        bestSol = rM.x;
        bestSys = sysM;
      } else {
        lo = mid;
      }
    }

    var alphaMin = hi;
    var safe = !slidingBlocked && alphaMin <= 1.0 + 1e-6;
    var safetyFactor = slidingBlocked ? 0 : (alphaMin > 1e-6 ? 1 / alphaMin : 999);

    // Also compute Hmin and Hmax at alpha = 1 if safe!
    var Hmin = bestSol[0], Hmax = bestSol[0];
    if (safe) {
      var sys1 = buildThrustSystem(arch, 1.0, true, hasPiers);
      var rMin = solveLP(sys1.A, sys1.b, [-1, 0, 0]);
      var rMax = solveLP(sys1.A, sys1.b, [1, 0, 0]);
      if (rMin.feasible) Hmin = rMin.x[0];
      if (rMax.feasible) Hmax = rMax.x[0];
    }

    var ev = evaluateThrustSolution(arch, bestSys, bestSol);

    // Determine failure diagnosis when unsafe
    var failureMode = "safe";
    if (slidingBlocked) {
      failureMode = "sliding";
    } else if (!safe) {
      var archOnlySafe = false;
      if (hasPiers) {
        var sysNoPier = buildThrustSystem(arch, 1.0, true, false);
        archOnlySafe = solveLP(sysNoPier.A, sysNoPier.b, [0, 0, 0]).feasible;
      }
      if (hasPiers && archOnlySafe) failureMode = "pier";
      else failureMode = "hinge";
    }

    return {
      safe: safe,
      alphaMin: alphaMin,
      safetyFactor: safetyFactor,
      failureMode: failureMode,
      H: ev.H,
      V0: ev.V0,
      M0: ev.M0,
      Hmin: Hmin,
      Hmax: Hmax,
      points: ev.points,
      leftBase: ev.leftBase,
      rightBase: ev.rightBase,
      hinges: ev.hinges,
      maxArchU: ev.maxArchU,
      maxU: ev.maxU,
      maxShearRatio: ev.maxShearRatio,
      maxResidualF: ev.maxResidualF,
      maxResidualM: ev.maxResidualM,
      totalWeight: bestSys.totalWeight
    };
  }

  // =========================================================================
  // 3. HOOKE'S HANGING CHAIN (EXACT INVERTED FUNICULAR POLYGON)
  // =========================================================================

  // Given an arch and its solved thrust line, compute the exact hanging chain:
  // Nodes sit at the stone centers of mass (with links along the exact thrust directions!),
  // inverted across y = 0 so gravity pulls downward on the hanging weights in pure tension.
  // We verify net force at every hanging node is zero to machine precision!
  function computeHangingChain(arch, thrust) {
    if (!thrust || !thrust.points || thrust.points.length < 2) return null;
    var p = arch.params;
    var theta = (p.tilt * Math.PI) / 180;
    var gx = GRAVITY * Math.sin(theta);
    var gy = -GRAVITY * Math.cos(theta);
    var N = arch.stones.length;
    var pts = thrust.points;

    // In the arch, joint j has force F_j and line of action passing through pts[j].
    // The intersection of consecutive thrust rays j and j+1 is the exact funicular vertex
    // lying on the line of action of stone j's total weight!
    // When mirrored (x, y) -> (x, -y) (keeping x left->right, flipping vertical),
    // wait: with nonzero tilt, mirror across the origin / 180-deg rotation: (x, y) -> (-x, -y)
    // preserves gravity direction? Wait:
    // If we rotate the whole world by 180° around (0, yPivot):
    // A stone that pushed UP-RIGHT in compression now hangs DOWN-LEFT in tension under downward gravity
    // ONLY IF gravity is flipped relative to the arch — which IS a 180° rotation of the arch!
    // Let's check:
    // Arch equilibrium: F_j + w_j - F_{j+1} = 0  (where w_j = m_j * (gx, gy)).
    // Rotate coordinates by 180°: r' = -r, AND replace compression force F_j with tension T_j = -F_j:
    // Force on node j from left link (in rotated frame) is (-T_j) = +F_j? Wait:
    // Let's check simple symmetric case (tilt = 0, gy = -g):
    // In arch: F_0 = (H, +V0) (left abutment pushes right & up).
    // At node 0 (weight w_0 = (0, -W0)): F_0 + w_0 - F_1 = 0  =>  F_1 = (H, V0 - W0).
    // Now reflect vertically: y' = -y (x' = x)!
    // Reflected link vector for link j goes along (F_{jx}, -F_{jy})!
    // Check tension force pulling left on node 0 along link 0: T_0^{left} = (-H, +V0) (pulls LEFT & UP to left pin!).
    // Tension force pulling right on node 0 along link 1: T_1^{right} = (+H, -(V0 - W0)) = (+H, -V0 + W0).
    // Sum of forces on hanging node 0:
    // T_0^{left} + T_1^{right} + w_0 = (-H + H, +V0 - V0 + W0) + (0, -W0) = (0, 0)!!
    // And with tilt theta (gx != 0), reflect (x, y) -> (-x, -y) (a pure 180° rotation!):
    // Then link j tension vector from node j toward pin j is (-F_{jx}, -F_{jy})? Wait:
    // If rotated 180°: point p' = (-p_x, -p_y), link vector (p'_R - p'_L) = -(p_R - p_L) is parallel to -F_j!
    // Check force on node j:
    // Left link pulls along -F_j (wait: in arch, F_j points left->right along p_j -> p_{j+1};
    // after 180° rotation, left-of-arch is on the right, so the link from node j to joint j points along +F_j?
    // Let's verify algebraically!):
    // Define node position in arch frame as exact intersection of rays j and j+1:
    // Ray j: q_j + t * F_j. It intersects the line of action of stone j's weight!
    // Even simpler: compute exact funicular vertices directly from pin 0 = pts[0] using
    // link slopes!
    var loadByStone = [];
    for (var i = 0; i < N; i++) loadByStone.push([]);
    for (var k = 0; k < arch.loads.length; k++) loadByStone[arch.loads[k].stoneIndex].push(arch.loads[k]);

    var nodes = [];
    // Pin 0
    nodes.push({ x: pts[0].x, y: pts[0].y, isPin: true, mass: 0 });

    for (var i2 = 0; i2 < N; i2++) {
      var st = arch.stones[i2];
      var mTot = st.mass;
      var wx = st.mass * st.cx, wy = st.mass * st.cy;
      var lds = loadByStone[i2];
      for (var lk = 0; lk < lds.length; lk++) {
        mTot += lds[lk].mass;
        wx += lds[lk].mass * lds[lk].x;
        wy += lds[lk].mass * lds[lk].y;
      }
      var effX = wx / mTot, effY = wy / mTot;
      // Intersection of ray j (pts[i2], F_i2) and line through (effX, effY) along gravity (gx, gy)
      // pts[i2] + t * F = eff + u * g  =>  t * (F x g) = (eff - pts[i2]) x g
      var fL = pts[i2], fR = pts[i2 + 1];
      var denom = fL.Fx * gy - fL.Fy * gx;
      var nx = effX, ny = effY;
      if (Math.abs(denom) > 1e-9) {
        var t = ((effX - fL.x) * gy - (effY - fL.y) * gx) / denom;
        nx = fL.x + t * fL.Fx;
        ny = fL.y + t * fL.Fy;
      }
      nodes.push({
        x: nx,
        y: ny,
        isPin: false,
        stoneIndex: i2,
        mass: mTot,
        loadMass: mTot - st.mass,
        FxLeft: fL.Fx,
        FyLeft: fL.Fy,
        FxRight: fR.Fx,
        FyRight: fR.Fy,
        tensionLeft: fL.mag,
        tensionRight: fR.mag
      });
    }
    // Pin N
    nodes.push({ x: pts[N].x, y: pts[N].y, isPin: true, mass: 0 });

    // Verify hanging-chain force equilibrium at every hanging node (in 180-deg inverted frame!):
    // In inverted (180-deg rotated) coordinates (x', y') = (-x, -y) with downward tilted gravity (-gx, gy)?
    // Wait: if we rotate the canvas 180°, downward on screen corresponds to +y in arch coords (gravity flips to -g!).
    // In that inverted frame, the tension force from left link on node i is -F_left (pulling toward pin 0, wait:
    // pin 0 is at pts[0], node 1 is at pts[0] + t * F_0 with t > 0, so vector from node 1 toward pin 0 is -F_0!).
    // Wait: let's check node i!
    // Vector from node i to node i-1 is along -F_left (length > 0), so tension pulls with -F_left.
    // Vector from node i to node i+1 is along +F_right, so tension pulls with +F_right.
    // Inverted gravity on node i is -w_i = -m_i * (gx, gy).
    // Total force on hanging node i = (-F_left) + (+F_right) + (-w_i) = (F_right - F_left - w_i) = 0!!
    // CHECK THAT! F_right = F_left + w_i => F_right - F_left - w_i === 0 IDENTICALLY!!
    // And every link vector (node[i+1] - node[i]) is strictly parallel to +F_i (pure tension, never compression)!
    var maxEquilErr = 0;
    var maxCollinearErr = 0;
    for (var i3 = 1; i3 <= N; i3++) {
      var nd = nodes[i3];
      var wIx = nd.mass * gx, wIy = nd.mass * gy;
      var ex = (-nd.FxLeft) + nd.FxRight - wIx;
      var ey = (-nd.FyLeft) + nd.FyRight - wIy;
      var err = Math.hypot(ex, ey);
      if (err > maxEquilErr) maxEquilErr = err;
    }
    for (var j2 = 0; j2 <= N; j2++) {
      var a = nodes[j2], b = nodes[j2 + 1];
      var segX = b.x - a.x, segY = b.y - a.y;
      var segL = Math.hypot(segX, segY);
      var F = pts[j2];
      if (segL > 1e-8 && F.mag > 1e-8) {
        var cross = Math.abs((segX * F.Fy - segY * F.Fx) / (segL * F.mag));
        if (cross > maxCollinearErr) maxCollinearErr = cross;
      }
    }

    return {
      nodes: nodes,
      maxEquilErr: maxEquilErr,
      maxCollinearErr: maxCollinearErr
    };
  }

  // =========================================================================
  // 4. 2D CONVEX-POLYGON RIGID-BODY PHYSICS (SAT + WARM-STARTED PGS)
  // =========================================================================

  function createBody(id, kind, worldVerts, mass, inertia, isStatic) {
    // Compute centroid from worldVerts if static, or use provided centroid
    var cx = 0, cy = 0;
    if (isStatic) {
      for (var i = 0; i < worldVerts.length; i++) { cx += worldVerts[i].x; cy += worldVerts[i].y; }
      cx /= worldVerts.length; cy /= worldVerts.length;
    } else {
      var mp = polyMassProps(worldVerts, 1);
      cx = mp.cx; cy = mp.cy;
    }
    var localVerts = worldVerts.map(function (v) { return { x: v.x - cx, y: v.y - cy }; });
    var localNormals = [];
    for (var j = 0; j < localVerts.length; j++) {
      var a = localVerts[j], b = localVerts[(j + 1) % localVerts.length];
      var dx = b.x - a.x, dy = b.y - a.y;
      var len = Math.hypot(dx, dy) || 1;
      // Outward normal for CCW polygon is (dy, -dx) / len
      localNormals.push({ x: dy / len, y: -dx / len });
    }
    var rMax = 0;
    for (var k = 0; k < localVerts.length; k++) {
      var r = Math.hypot(localVerts[k].x, localVerts[k].y);
      if (r > rMax) rMax = r;
    }
    return {
      id: id,
      kind: kind,
      isStatic: !!isStatic,
      x: cx,
      y: cy,
      x0: cx,
      y0: cy,
      angle: 0,
      vx: 0,
      vy: 0,
      omega: 0,
      mass: isStatic ? 0 : mass,
      invMass: isStatic ? 0 : 1 / mass,
      inertia: isStatic ? 0 : inertia,
      invInertia: isStatic ? 0 : 1 / inertia,
      localVerts: localVerts,
      localNormals: localNormals,
      worldVerts: localVerts.map(function (v) { return { x: v.x + cx, y: v.y + cy }; }),
      worldNormals: localNormals.map(function (n) { return { x: n.x, y: n.y }; }),
      radius: rMax,
      minX: 0, maxX: 0, minY: 0, maxY: 0
    };
  }

  function updateBodyTransform(body) {
    var c = Math.cos(body.angle), s = Math.sin(body.angle);
    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    var lv = body.localVerts, wv = body.worldVerts;
    var ln = body.localNormals, wn = body.worldNormals;
    for (var i = 0; i < lv.length; i++) {
      var wx = body.x + lv[i].x * c - lv[i].y * s;
      var wy = body.y + lv[i].x * s + lv[i].y * c;
      wv[i].x = wx; wv[i].y = wy;
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wy < minY) minY = wy;
      if (wy > maxY) maxY = wy;
      wn[i].x = ln[i].x * c - ln[i].y * s;
      wn[i].y = ln[i].x * s + ln[i].y * c;
    }
    body.minX = minX; body.maxX = maxX;
    body.minY = minY; body.maxY = maxY;
  }

  // SAT minimum penetration query for A's faces against B's vertices
  function findAxisLeastPenetration(A, B) {
    var bestDist = -Infinity;
    var bestIdx = -1;
    var aV = A.worldVerts, aN = A.worldNormals, bV = B.worldVerts;
    for (var i = 0; i < aV.length; i++) {
      var n = aN[i];
      var vA = aV[i];
      // Support point of B in direction -n
      var minProj = Infinity;
      for (var j = 0; j < bV.length; j++) {
        var proj = (bV[j].x - vA.x) * n.x + (bV[j].y - vA.y) * n.y;
        if (proj < minProj) minProj = proj;
      }
      if (minProj > bestDist) {
        bestDist = minProj;
        bestIdx = i;
      }
    }
    return { dist: bestDist, idx: bestIdx };
  }

  // Clip segment [v0, v1] against half-plane (n . p <= c)
  function clipSegment(v0, v1, nx, ny, c) {
    var d0 = nx * v0.x + ny * v0.y - c;
    var d1 = nx * v1.x + ny * v1.y - c;
    var out = [];
    if (d0 <= 0) out.push(v0);
    if (d1 <= 0) out.push(v1);
    if (d0 * d1 < 0) {
      var t = d0 / (d0 - d1);
      out.push({
        x: v0.x + t * (v1.x - v0.x),
        y: v0.y + t * (v1.y - v0.y),
        fid: d0 > 0 ? v0.fid : v1.fid
      });
    }
    return out;
  }

  function collidePolygons(A, B) {
    if (A.maxX < B.minX || B.maxX < A.minX || A.maxY < B.minY || B.maxY < A.minY) return null;
    var qA = findAxisLeastPenetration(A, B);
    if (qA.dist > 0) return null;
    var qB = findAxisLeastPenetration(B, A);
    if (qB.dist > 0) return null;

    var refPoly, incPoly, refIdx, flip;
    if (qA.dist >= qB.dist - 1e-4) {
      refPoly = A; incPoly = B; refIdx = qA.idx; flip = false;
    } else {
      refPoly = B; incPoly = A; refIdx = qB.idx; flip = true;
    }

    var refV = refPoly.worldVerts;
    var refN = refPoly.worldNormals[refIdx];
    var v1 = refV[refIdx];
    var v2 = refV[(refIdx + 1) % refV.length];

    // Find incident face on incPoly most anti-parallel to refN
    var incN = incPoly.worldNormals;
    var incIdx = 0, minDot = Infinity;
    for (var i = 0; i < incN.length; i++) {
      var dot = incN[i].x * refN.x + incN[i].y * refN.y;
      if (dot < minDot) { minDot = dot; incIdx = i; }
    }
    var incV = incPoly.worldVerts;
    var i1 = incV[incIdx];
    var i2 = incV[(incIdx + 1) % incV.length];
    var seg = [
      { x: i1.x, y: i1.y, fid: (refIdx << 8) | incIdx },
      { x: i2.x, y: i2.y, fid: (refIdx << 8) | ((incIdx + 1) % incV.length) }
    ];

    // Reference edge tangent
    var sideX = v2.x - v1.x, sideY = v2.y - v1.y;
    var sideLen = Math.hypot(sideX, sideY) || 1;
    sideX /= sideLen; sideY /= sideLen;

    // Clip against side planes of reference edge
    var c1 = -(sideX * v1.x + sideY * v1.y);
    seg = clipSegment(seg[0], seg[1], -sideX, -sideY, c1);
    if (seg.length < 2) return null;

    var c2 = sideX * v2.x + sideY * v2.y;
    seg = clipSegment(seg[0], seg[1], sideX, sideY, c2);
    if (seg.length < 2) return null;

    // Keep points behind the reference face
    var refC = refN.x * v1.x + refN.y * v1.y;
    var contacts = [];
    for (var k = 0; k < seg.length; k++) {
      var sep = refN.x * seg[k].x + refN.y * seg[k].y - refC;
      if (sep <= 1e-4) {
        contacts.push({
          x: seg[k].x,
          y: seg[k].y,
          pen: -sep,
          fid: (flip ? 1 << 16 : 0) | seg[k].fid,
          jn: 0,
          jt: 0
        });
      }
    }
    if (!contacts.length) return null;

    // Normal always points from A to B
    var nx = flip ? -refN.x : refN.x;
    var ny = flip ? -refN.y : refN.y;
    return { A: A, B: B, nx: nx, ny: ny, flip: flip, contacts: contacts };
  }

  function createWorld(arch) {
    var p = arch.params;
    var bodies = [];
    var nextId = 0;

    // Static ground slab
    var floorY = arch.floorY;
    var groundW = Math.max(24, p.span * 3.5);
    var ground = createBody(nextId++, "ground", [
      { x: -groundW, y: floorY - 2.0 },
      { x: groundW, y: floorY - 2.0 },
      { x: groundW, y: floorY },
      { x: -groundW, y: floorY }
    ], 0, 0, true);
    updateBodyTransform(ground);
    bodies.push(ground);

    if (p.abutments === "fixed") {
      // Massive static rock abutments flush with joint 0 and joint N!
      var j0 = arch.joints[0], jN = arch.joints[arch.joints.length - 1];
      // Build convex abutment blocks extending outward and down to floorY
      var lAbutX = Math.min(j0.inPt.x, j0.exPt.x) - 3.0;
      var lVerts = ensureCCW([
        { x: lAbutX, y: floorY },
        { x: j0.inPt.x, y: floorY },
        { x: j0.inPt.x, y: j0.inPt.y },
        { x: j0.exPt.x, y: j0.exPt.y },
        { x: lAbutX, y: Math.max(j0.exPt.y, j0.inPt.y) }
      ]);
      // Make sure fixed abutment is strictly convex (if j0 slopes down-left, build clean quad!)
      // Check if j0.exPt.y > j0.inPt.y (like flat jack arch where j0 tilts inward at bottom!)
      if (j0.exPt.y > j0.inPt.y + 1e-4) {
        // Left springing joint goes from (j0.inPt) up-left to (j0.exPt).
        // A solid quad behind it (to the left of the joint line) is guaranteed convex!
        lVerts = ensureCCW([
          { x: lAbutX, y: floorY },
          { x: j0.inPt.x, y: floorY },
          { x: j0.inPt.x, y: j0.inPt.y },
          { x: j0.exPt.x, y: j0.exPt.y },
          { x: lAbutX, y: j0.exPt.y }
        ]);
      } else {
        // Standard arch where j0.exPt.y <= j0.inPt.y:
        // Build a strict convex polygon bounded on top-right by segment j0.exPt -> j0.inPt!
        // Extend the joint line outward past exPt so there's no concave corner!
        var jdx = j0.exPt.x - j0.inPt.x, jdy = j0.exPt.y - j0.inPt.y;
        var extT = 2.6 / Math.max(0.2, Math.hypot(jdx, jdy));
        var extPt = { x: j0.exPt.x + jdx * extT, y: Math.max(floorY + 0.2, j0.exPt.y + jdy * extT) };
        lVerts = ensureCCW([
          { x: extPt.x, y: floorY },
          { x: j0.inPt.x, y: floorY },
          { x: j0.inPt.x, y: j0.inPt.y },
          extPt
        ]);
      }
      var leftAbut = createBody(nextId++, "abutment", lVerts, 0, 0, true);
      updateBodyTransform(leftAbut);
      bodies.push(leftAbut);

      var rAbutX = Math.max(jN.inPt.x, jN.exPt.x) + 3.0;
      var rVerts;
      if (jN.exPt.y > jN.inPt.y + 1e-4) {
        rVerts = ensureCCW([
          { x: jN.inPt.x, y: floorY },
          { x: rAbutX, y: floorY },
          { x: rAbutX, y: jN.exPt.y },
          { x: jN.exPt.x, y: jN.exPt.y },
          { x: jN.inPt.x, y: jN.inPt.y }
        ]);
      } else {
        var rdx = jN.exPt.x - jN.inPt.x, rdy = jN.exPt.y - jN.inPt.y;
        var rExtT = 2.6 / Math.max(0.2, Math.hypot(rdx, rdy));
        var rExtPt = { x: jN.exPt.x + rdx * rExtT, y: Math.max(floorY + 0.2, jN.exPt.y + rdy * rExtT) };
        rVerts = ensureCCW([
          { x: jN.inPt.x, y: floorY },
          { x: rExtPt.x, y: floorY },
          rExtPt,
          { x: jN.inPt.x, y: jN.inPt.y }
        ]);
      }
      var rightAbut = createBody(nextId++, "abutment", rVerts, 0, 0, true);
      updateBodyTransform(rightAbut);
      bodies.push(rightAbut);
    } else {
      // Dynamic stone piers using the exact same convex geometry and mass analyzed by solveThrust()
      var lp = arch.leftPier, rp = arch.rightPier;
      var lb = createBody(nextId++, "pier", lp.verts, lp.mass, lp.inertia, false);
      lb.side = "left";
      updateBodyTransform(lb);
      bodies.push(lb);
      var rb = createBody(nextId++, "pier", rp.verts, rp.mass, rp.inertia, false);
      rb.side = "right";
      updateBodyTransform(rb);
      bodies.push(rb);
    }

    // Dynamic voussoirs
    var stoneBodies = [];
    for (var i = 0; i < arch.stones.length; i++) {
      var st = arch.stones[i];
      var sb = createBody(nextId++, "stone", st.verts, st.mass, st.inertia, false);
      sb.stoneIndex = i;
      sb.isKeystone = st.isKeystone;
      // Attach any point loads directly onto the voussoir's composite mass & inertia
      // (like an iron bell/saddle bolted to the extrados!) so the load doesn't just slide off
      // sloped stones before testing the arch!
      sb.attachedLoads = [];
      for (var k = 0; k < arch.loads.length; k++) {
        if (arch.loads[k].stoneIndex === i) {
          var ld = arch.loads[k];
          sb.attachedLoads.push({
            index: ld.index,
            mass: ld.mass,
            localX: ld.x - sb.x,
            localY: ld.y - sb.y,
            outX: ld.outX,
            outY: ld.outY
          });
        }
      }
      if (sb.attachedLoads.length > 0) {
        // Recompute composite center of mass & moment of inertia so gravity torque is exact!
        var mSum = sb.mass;
        var mx = sb.mass * sb.x, my = sb.mass * sb.y;
        for (var a = 0; a < sb.attachedLoads.length; a++) {
          var al = sb.attachedLoads[a];
          var wx = sb.x + al.localX, wy = sb.y + al.localY;
          mSum += al.mass;
          mx += al.mass * wx;
          my += al.mass * wy;
        }
        var newCx = mx / mSum, newCy = my / mSum;
        var dStone = Math.hypot(sb.x - newCx, sb.y - newCy);
        var newI = sb.inertia + sb.mass * dStone * dStone;
        for (var a2 = 0; a2 < sb.attachedLoads.length; a2++) {
          var al2 = sb.attachedLoads[a2];
          var wx2 = sb.x + al2.localX, wy2 = sb.y + al2.localY;
          var dL = Math.hypot(wx2 - newCx, wy2 - newCy);
          newI += al2.mass * (dL * dL + 0.08);
          al2.localX = wx2 - newCx;
          al2.localY = wy2 - newCy;
        }
        // Shift localVerts relative to new composite COM
        var shiftX = newCx - sb.x, shiftY = newCy - sb.y;
        for (var vi = 0; vi < sb.localVerts.length; vi++) {
          sb.localVerts[vi].x -= shiftX;
          sb.localVerts[vi].y -= shiftY;
        }
        sb.x = newCx; sb.y = newCy;
        sb.x0 = newCx; sb.y0 = newCy;
        sb.mass = mSum;
        sb.invMass = 1 / mSum;
        sb.inertia = newI;
        sb.invInertia = 1 / newI;
      }
      updateBodyTransform(sb);
      bodies.push(sb);
      stoneBodies.push(sb);
    }

    return {
      arch: arch,
      bodies: bodies,
      stoneBodies: stoneBodies,
      friction: p.friction,
      tilt: p.tilt,
      time: 0,
      cache: Object.create(null), // warm-start impulse cache keyed by pair + fid
      impacts: [],                // emitted impacts for audio/dust
      drag: null,                 // optional pointer spring { body, localX, localY, worldX, worldY }
      maxDisp: 0,
      collapsed: false,
      settledTime: 0,
      status: "settling"
    };
  }

  function stepWorld(world, dt, substeps) {
    var steps = substeps || 4;
    var h = dt / steps;
    var bodies = world.bodies;
    var nB = bodies.length;
    var theta = (world.tilt * Math.PI) / 180;
    var gx = GRAVITY * Math.sin(theta);
    var gy = -GRAVITY * Math.cos(theta);
    var mu = world.friction;
    world.impacts.length = 0;

    for (var sub = 0; sub < steps; sub++) {
      // 1. Apply gravity and optional pointer drag spring
      for (var i = 0; i < nB; i++) {
        var b = bodies[i];
        if (b.isStatic) continue;
        b.vx += gx * h;
        b.vy += gy * h;
        // Very light air damping so collapsed rubble eventually comes to rest
        b.vx *= (1 - 0.04 * h);
        b.vy *= (1 - 0.04 * h);
        b.omega *= (1 - 0.08 * h);
      }

      if (world.drag && world.drag.body && !world.drag.body.isStatic) {
        var db = world.drag.body;
        var c = Math.cos(db.angle), s = Math.sin(db.angle);
        var rx = world.drag.localX * c - world.drag.localY * s;
        var ry = world.drag.localX * s + world.drag.localY * c;
        var px = db.x + rx, py = db.y + ry;
        var kSpring = 45 * db.mass;
        var kDamp = 9 * db.mass;
        var vpx = db.vx - db.omega * ry;
        var vpy = db.vy + db.omega * rx;
        var fx = kSpring * (world.drag.worldX - px) - kDamp * vpx;
        var fy = kSpring * (world.drag.worldY - py) - kDamp * vpy;
        // Cap force so user can't explode solver
        var fMax = 90 * db.mass;
        var fMag = Math.hypot(fx, fy);
        if (fMag > fMax) { fx *= fMax / fMag; fy *= fMax / fMag; }
        db.vx += fx * db.invMass * h;
        db.vy += fy * db.invMass * h;
        db.omega += (rx * fy - ry * fx) * db.invInertia * h;
      }

      // 2. Collision detection (narrow phase)
      var manifolds = [];
      var newCache = Object.create(null);
      for (var a = 0; a < nB; a++) {
        var A = bodies[a];
        for (var bb = a + 1; bb < nB; bb++) {
          var B = bodies[bb];
          if (A.isStatic && B.isStatic) continue;
          var mf = collidePolygons(A, B);
          if (!mf) continue;
          var pairKey = A.id + ":" + B.id + ":";
          for (var ci = 0; ci < mf.contacts.length; ci++) {
            var cp = mf.contacts[ci];
            var cKey = pairKey + cp.fid;
            var prev = world.cache[cKey];
            cp.isNew = !prev;
            cp.jn = 0;
            cp.jt = 0;
            cp.key = cKey;
            cp.rAx = cp.x - A.x; cp.rAy = cp.y - A.y;
            cp.rBx = cp.x - B.x; cp.rBy = cp.y - B.y;
            var rnA = cp.rAx * mf.ny - cp.rAy * mf.nx;
            var rnB = cp.rBx * mf.ny - cp.rBy * mf.nx;
            var kn = A.invMass + B.invMass + rnA * rnA * A.invInertia + rnB * rnB * B.invInertia;
            cp.massN = kn > 1e-12 ? 1 / kn : 0;

            var tx = -mf.ny, ty = mf.nx;
            var rtA = cp.rAx * ty - cp.rAy * tx;
            var rtB = cp.rBx * ty - cp.rBy * tx;
            var kt = A.invMass + B.invMass + rtA * rtA * A.invInertia + rtB * rtB * B.invInertia;
            cp.massT = kt > 1e-12 ? 1 / kt : 0;

            // Relative normal velocity at start for restitution & impact sound (split impulse: zero velocity bias)
            var rvx0 = (B.vx - B.omega * cp.rBy) - (A.vx - A.omega * cp.rAy);
            var rvy0 = (B.vy + B.omega * cp.rBx) - (A.vy + A.omega * cp.rAx);
            var vn0 = rvx0 * mf.nx + rvy0 * mf.ny;
            cp.bias = vn0 < -0.75 ? -0.06 * vn0 : 0;

            if (cp.isNew && vn0 < -0.35 && sub === 0) {
              var effM = 1 / Math.max(0.05, A.invMass + B.invMass);
              world.impacts.push({
                x: cp.x,
                y: cp.y,
                speed: -vn0,
                impulse: -vn0 * effM,
                mass: effM
              });
            }
          }
          manifolds.push(mf);
        }
      }

      // Store local contact anchors for exact NGS position solving (split impulse, zero velocity bounce)
      for (var mi0 = 0; mi0 < manifolds.length; mi0++) {
        var m0 = manifolds[mi0];
        var a0 = m0.A, b0 = m0.B;
        var ca0 = Math.cos(a0.angle), sa0 = Math.sin(a0.angle);
        var cb0 = Math.cos(b0.angle), sb0 = Math.sin(b0.angle);
        for (var ci0 = 0; ci0 < m0.contacts.length; ci0++) {
          var cp0 = m0.contacts[ci0];
          // When flip=false, cp0 is on B (incident), so A's surface is cp0 + n*pen.
          // When flip=true, cp0 is on A (incident), so B's surface is cp0 - n*pen.
          var wAx = m0.flip ? cp0.x : (cp0.x + m0.nx * cp0.pen);
          var wAy = m0.flip ? cp0.y : (cp0.y + m0.ny * cp0.pen);
          var wBx = m0.flip ? (cp0.x - m0.nx * cp0.pen) : cp0.x;
          var wBy = m0.flip ? (cp0.y - m0.ny * cp0.pen) : cp0.y;
          var ax = wAx - a0.x, ay = wAy - a0.y;
          cp0.lAx = ax * ca0 + ay * sa0;
          cp0.lAy = -ax * sa0 + ay * ca0;
          var bx = wBx - b0.x, by = wBy - b0.y;
          cp0.lBx = bx * cb0 + by * sb0;
          cp0.lBy = -bx * sb0 + by * cb0;
        }
      }

      // 3. Symmetric Projected Gauss-Seidel velocity iterations (alternating forward/backward sweeps
      // propagate compressive arch thrust accurately across flat lintels and slender masonry)
      var nMan = manifolds.length;
      for (var iter = 0; iter < 180; iter++) {
        var rev = (iter & 1) === 1;
        for (var idxM = 0; idxM < nMan; idxM++) {
          var mi = rev ? (nMan - 1 - idxM) : idxM;
          var m = manifolds[mi];
          var bA = m.A, bB = m.B;
          var mnx = m.nx, mny = m.ny;
          var mtx = -mny, mty = mnx;
          for (var cj = 0; cj < m.contacts.length; cj++) {
            var c = m.contacts[cj];
            // Friction first
            var rvx = (bB.vx - bB.omega * c.rBy) - (bA.vx - bA.omega * c.rAy);
            var rvy = (bB.vy + bB.omega * c.rBx) - (bA.vy + bA.omega * c.rAx);
            var vt = rvx * mtx + rvy * mty;
            var dJt = -vt * c.massT;
            var maxF = mu * c.jn;
            var oldJt = c.jt;
            c.jt = clamp(oldJt + dJt, -maxF, maxF);
            dJt = c.jt - oldJt;
            var ptX = dJt * mtx, ptY = dJt * mty;
            bA.vx -= ptX * bA.invMass; bA.vy -= ptY * bA.invMass;
            bA.omega -= (c.rAx * ptY - c.rAy * ptX) * bA.invInertia;
            bB.vx += ptX * bB.invMass; bB.vy += ptY * bB.invMass;
            bB.omega += (c.rBx * ptY - c.rBy * ptX) * bB.invInertia;

            // Normal impulse
            rvx = (bB.vx - bB.omega * c.rBy) - (bA.vx - bA.omega * c.rAy);
            rvy = (bB.vy + bB.omega * c.rBx) - (bA.vy + bA.omega * c.rAx);
            var vn = rvx * mnx + rvy * mny;
            var dJn = (-vn + c.bias) * c.massN;
            var oldJn = c.jn;
            c.jn = Math.max(0, oldJn + dJn);
            dJn = c.jn - oldJn;
            var pnX = dJn * mnx, pnY = dJn * mny;
            bA.vx -= pnX * bA.invMass; bA.vy -= pnY * bA.invMass;
            bA.omega -= (c.rAx * pnY - c.rAy * pnX) * bA.invInertia;
            bB.vx += pnX * bB.invMass; bB.vy += pnY * bB.invMass;
            bB.omega += (c.rBx * pnY - c.rBy * pnX) * bB.invInertia;
          }
        }
      }

      // Save warm-start cache
      for (var mi2 = 0; mi2 < manifolds.length; mi2++) {
        var cs = manifolds[mi2].contacts;
        for (var ck = 0; ck < cs.length; ck++) {
          newCache[cs[ck].key] = { jn: cs[ck].jn, jt: cs[ck].jt };
        }
      }
      world.cache = newCache;

      // 4. Integrate positions
      for (var i2 = 0; i2 < nB; i2++) {
        var bd = bodies[i2];
        if (bd.isStatic) continue;
        bd.x += bd.vx * h;
        bd.y += bd.vy * h;
        bd.angle += bd.omega * h;
        updateBodyTransform(bd);
      }

      // 5. Symmetric Non-linear Gauss-Seidel (NGS) positional correction
      for (var pIter = 0; pIter < 12; pIter++) {
        var pRev = (pIter & 1) === 1;
        for (var idxP = 0; idxP < nMan; idxP++) {
          var mi3 = pRev ? (nMan - 1 - idxP) : idxP;
          var pm = manifolds[mi3];
          var pA = pm.A, pB = pm.B;
          if (pA.isStatic && pB.isStatic) continue;
          var pnx = pm.nx, pny = pm.ny;
          for (var pc = 0; pc < pm.contacts.length; pc++) {
            var cpos = pm.contacts[pc];
            var ca = Math.cos(pA.angle), sa = Math.sin(pA.angle);
            var cb = Math.cos(pB.angle), sb = Math.sin(pB.angle);
            var rAx = cpos.lAx * ca - cpos.lAy * sa;
            var rAy = cpos.lAx * sa + cpos.lAy * ca;
            var rBx = cpos.lBx * cb - cpos.lBy * sb;
            var rBy = cpos.lBx * sb + cpos.lBy * cb;
            var sep = ((pB.x + rBx) - (pA.x + rAx)) * pnx + ((pB.y + rBy) - (pA.y + rAy)) * pny;
            var C = clamp(0.45 * (sep + 0.00005), -0.04, 0);
            if (C >= 0) continue;
            var rnA2 = rAx * pny - rAy * pnx;
            var rnB2 = rBx * pny - rBy * pnx;
            var K = pA.invMass + pB.invMass + rnA2 * rnA2 * pA.invInertia + rnB2 * rnB2 * pB.invInertia;
            if (K <= 1e-12) continue;
            var imp = -C / K;
            var px = imp * pnx, py = imp * pny;
            pA.x -= px * pA.invMass; pA.y -= py * pA.invMass;
            pA.angle -= (rAx * py - rAy * px) * pA.invInertia;
            pB.x += px * pB.invMass; pB.y += py * pB.invMass;
            pB.angle += (rBx * py - rBy * px) * pB.invInertia;
          }
        }
      }
      for (var i3 = 0; i3 < nB; i3++) {
        if (!bodies[i3].isStatic) updateBodyTransform(bodies[i3]);
      }

      world.time += h;
    }

    // Track stability metrics
    var maxDisp = 0, maxVel = 0;
    for (var s = 0; s < world.stoneBodies.length; s++) {
      var sb = world.stoneBodies[s];
      var disp = Math.hypot(sb.x - sb.x0, sb.y - sb.y0);
      var vel = Math.hypot(sb.vx, sb.vy) + Math.abs(sb.omega) * sb.radius;
      if (disp > maxDisp) maxDisp = disp;
      if (vel > maxVel) maxVel = vel;
    }
    world.maxDisp = maxDisp;
    var collapseThreshold = Math.max(0.35, world.arch.params.thickness * 0.85);
    if (maxDisp > collapseThreshold) {
      world.collapsed = true;
      world.status = "collapsed";
      world.settledTime = 0;
    } else if (maxVel < 0.08 && world.time > 0.6) {
      world.settledTime += dt;
      world.status = world.settledTime >= 0.8 ? "standing" : "settling";
    } else {
      world.settledTime = 0;
      world.status = "settling";
    }
  }

  // Run a deterministic headless stability simulation (used by Node checks & trial verifier)
  function simulateStability(arch, durationSec) {
    var world = createWorld(arch);
    var dt = 1 / 60;
    var totalFrames = Math.round((durationSec || 3.0) / dt);
    for (var f = 0; f < totalFrames; f++) {
      stepWorld(world, dt, 4);
      if (world.collapsed && world.time > 1.2) break;
    }
    return {
      standing: !world.collapsed && world.maxDisp < Math.max(0.35, arch.params.thickness * 0.85),
      collapsed: world.collapsed,
      maxDisp: world.maxDisp,
      time: world.time,
      status: world.status
    };
  }

  // =========================================================================
  // 5. PRESETS, MASTER MASON TRIALS & SHARE-LINK ENCODING
  // =========================================================================

  var PRESETS = [
    {
      id: "roman",
      name: "Roman Semicircle",
      note: "Classic half-circle. Slide thickness toward t/R = 0.107 to find Heyman’s razor.",
      params: { shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.62, count: 11, friction: 0.65, tilt: 0, abutments: "fixed", pierWidth: 1.0, loads: [] }
    },
    {
      id: "catenary",
      name: "Hooke’s Catenary",
      note: "An inverted hanging chain. Half the thickness of a Roman arch, yet twice as safe — until an off-centre weight arrives.",
      params: { shape: "catenary", span: 6.0, rise: 3.2, thickness: 0.28, count: 13, friction: 0.65, tilt: 0, abutments: "fixed", pierWidth: 1.0, loads: [] }
    },
    {
      id: "gothic",
      name: "Gothic Pointed",
      note: "Two circular arcs meeting at an apex. The steep crown cuts outward horizontal thrust nearly in half.",
      params: { shape: "pointed", span: 5.6, rise: 4.1, thickness: 0.44, count: 13, friction: 0.65, tilt: 0, abutments: "piers", pierWidth: 1.25, loads: [] }
    },
    {
      id: "piers",
      name: "Unbuttressed Piers",
      note: "A Roman arch on slender piers. Drop the centering and watch horizontal thrust topple the walls — then widen the buttresses or point the vault.",
      params: { shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.56, count: 11, friction: 0.65, tilt: 0, abutments: "piers", pierWidth: 0.72, loads: [] }
    },
    {
      id: "jack",
      name: "Flat Jack Arch",
      note: "Nine wedge-cut stones spanning a flat opening with no mortar. Horizontal compression locks them in place.",
      params: { shape: "flat", span: 4.8, rise: 2.2, thickness: 0.72, count: 9, friction: 0.70, tilt: 0, abutments: "fixed", pierWidth: 1.0, loads: [] }
    }
  ];

  var TRIALS = [
    {
      id: "heyman",
      numeral: "I",
      title: "Heyman’s Razor",
      brief: "A 6 m Roman semicircle starts too thin to stand (t/R = 0.08). Thicken it just enough to stand when centering drops, while staying slender: t/R ≤ 0.145.",
      goalText: "Semicircle · span 6.0 m · t/R ≤ 0.145 · stand 2.5 s",
      locks: { shape: true, span: true, rise: true, tilt: true, abutments: true, loads: true },
      initial: { shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.24, count: 15, friction: 0.65, tilt: 0, abutments: "fixed", pierWidth: 1.0, loads: [] },
      solution: { shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.39, count: 15, friction: 0.65, tilt: 0, abutments: "fixed", pierWidth: 1.0, loads: [] },
      checkRule: function (arch, thrust) {
        if (arch.params.shape !== "semicircle") return { ok: false, reason: "Keep the Roman semicircular shape." };
        if (arch.tOverR > 0.145 + 1e-4) return { ok: false, reason: "Too thick (t/R is " + arch.tOverR.toFixed(3) + "; need ≤ 0.145)." };
        if (!thrust.safe) return { ok: false, reason: "Thrust line leaves the stone." };
        return { ok: true, reason: "Slender and in equilibrium!" };
      }
    },
    {
      id: "bell",
      numeral: "II",
      title: "The Off-Centre Bell",
      brief: "A 4.0-tonne bronze bell hangs at one-third span, forcing the thrust line out of the opposite haunch. Keep thickness ≤ 0.44 m and either reshape the arch or add a balancing counterweight so it stands.",
      goalText: "Keep bell · thickness ≤ 0.44 m · stand 2.5 s",
      locks: { span: true, tilt: true, abutments: true, lockFirstLoad: true },
      initial: { shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.38, count: 11, friction: 0.65, tilt: 0, abutments: "fixed", pierWidth: 1.0, loads: [{ u: 0.30, mass: 4.0 }] },
      solution: { shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.42, count: 11, friction: 0.65, tilt: 0, abutments: "fixed", pierWidth: 1.0, loads: [{ u: 0.30, mass: 4.0 }, { u: 0.70, mass: 4.0 }] },
      checkRule: function (arch, thrust) {
        if (arch.params.thickness > 0.44 + 1e-4) return { ok: false, reason: "Keep stone thickness ≤ 0.44 m." };
        if (!arch.params.loads.length || arch.params.loads[0].mass < 3.9) return { ok: false, reason: "Keep the 4.0 t bell in place." };
        if (!thrust.safe) return { ok: false, reason: "Thrust line escapes the haunch." };
        return { ok: true, reason: "Bell balanced in compression!" };
      }
    },
    {
      id: "buttress",
      numeral: "III",
      title: "The Cathedral Pier",
      brief: "These slender 0.68 m piers topple outward under a Roman arch. Keep the piers ≤ 0.72 m wide and stone thickness ≤ 0.50 m — raise and point the arch (or reshape it) so the thrust falls inside the footings.",
      goalText: "Piers ≤ 0.72 m · thickness ≤ 0.50 m · stand 2.5 s",
      locks: { span: true, tilt: true, abutments: true, loads: true },
      initial: { shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.46, count: 13, friction: 0.65, tilt: 0, abutments: "piers", pierWidth: 0.68, loads: [] },
      solution: { shape: "pointed", span: 6.0, rise: 4.6, thickness: 0.46, count: 13, friction: 0.65, tilt: 0, abutments: "piers", pierWidth: 0.68, loads: [] },
      checkRule: function (arch, thrust) {
        if (arch.params.abutments !== "piers") return { ok: false, reason: "Must rest on freestanding piers." };
        if (arch.params.pierWidth > 0.72 + 1e-4) return { ok: false, reason: "Keep pier width ≤ 0.72 m." };
        if (arch.params.thickness > 0.50 + 1e-4) return { ok: false, reason: "Keep thickness ≤ 0.50 m." };
        if (!thrust.safe) return { ok: false, reason: "Horizontal thrust still overturns the piers." };
        return { ok: true, reason: "Thrust gathered inside the piers!" };
      }
    },
    {
      id: "lintel",
      numeral: "IV",
      title: "The Impossible Lintel",
      brief: "A flat marble lintel of 9 wedge stones with low friction (μ = 0.28). Right now the wedges are too shallow and the stone slides straight out. Increase the depth (≤ 0.85 m) and steepen the wedge bevel (Rise slider) so it locks flat.",
      goalText: "Flat jack arch · span 5.2 m · depth ≤ 0.85 m · stand 2.5 s",
      locks: { shape: true, span: true, tilt: true, abutments: true, loads: true, friction: true },
      initial: { shape: "flat", span: 5.2, rise: 0.6, thickness: 0.30, count: 9, friction: 0.28, tilt: 0, abutments: "fixed", pierWidth: 1.0, loads: [] },
      solution: { shape: "flat", span: 5.2, rise: 3.1, thickness: 0.78, count: 9, friction: 0.28, tilt: 0, abutments: "fixed", pierWidth: 1.0, loads: [] },
      checkRule: function (arch, thrust) {
        if (arch.params.shape !== "flat") return { ok: false, reason: "Keep the flat jack arch." };
        if (arch.params.thickness > 0.85 + 1e-4) return { ok: false, reason: "Keep depth ≤ 0.85 m." };
        if (!thrust.safe) return { ok: false, reason: "Stones slide out — deepen or steepen the wedge bevel." };
        return { ok: true, reason: "Flat marble locked in pure compression!" };
      }
    },
    {
      id: "tremor",
      numeral: "V",
      title: "The Tremor",
      brief: "The ground tilts 10° sideways as an earthquake strikes. Keep span 6.0 m and thickness ≤ 0.68 m — sculpt the arch’s profile and rise so it survives the tremor standing.",
      goalText: "Tilt 10° · span 6.0 m · thickness ≤ 0.68 m · stand 2.5 s",
      locks: { span: true, tilt: true, abutments: true, loads: true, friction: true },
      initial: { shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.42, count: 11, friction: 0.65, tilt: 10, abutments: "fixed", pierWidth: 1.0, loads: [] },
      solution: { shape: "catenary", span: 6.0, rise: 2.0, thickness: 0.62, count: 11, friction: 0.65, tilt: 10, abutments: "fixed", pierWidth: 1.0, loads: [] },
      checkRule: function (arch, thrust) {
        if (Math.abs(arch.params.tilt - 10) > 0.1) return { ok: false, reason: "Ground tilt must remain 10°." };
        if (arch.params.thickness > 0.68 + 1e-4) return { ok: false, reason: "Keep thickness ≤ 0.68 m." };
        if (!thrust.safe) return { ok: false, reason: "Lateral acceleration pushes thrust outside the arch." };
        return { ok: true, reason: "Stood firm through the 10° tremor!" };
      }
    }
  ];

  // Compact share-link encoding (#k=...)
  var SHAPE_CODES = { semicircle: "s", catenary: "c", pointed: "g", parabola: "p", flat: "f" };
  var CODE_SHAPES = { s: "semicircle", c: "catenary", g: "pointed", p: "parabola", f: "flat" };

  function encodeParams(raw) {
    var p = normalizeParams(raw);
    var parts = [
      SHAPE_CODES[p.shape] || "s",
      Math.round(p.span * 100),
      Math.round(p.rise * 100),
      Math.round(p.thickness * 1000),
      p.count,
      Math.round(p.friction * 100),
      Math.round(p.tilt * 10),
      p.abutments === "piers" ? "p" : "x",
      Math.round(p.pierWidth * 100)
    ];
    if (p.loads.length) {
      parts.push(p.loads.map(function (ld) {
        return Math.round(ld.u * 1000) + "_" + Math.round(ld.mass * 10);
      }).join("-"));
    }
    return parts.join(".");
  }

  function decodeParams(str) {
    if (!str || typeof str !== "string") return null;
    var parts = str.trim().split(".");
    if (parts.length < 9 || !CODE_SHAPES[parts[0]]) return null;
    var loads = [];
    if (parts[9]) {
      var items = parts[9].split("-");
      for (var i = 0; i < items.length; i++) {
        var pair = items[i].split("_");
        if (pair.length === 2) {
          var u = Number(pair[0]) / 1000;
          var m = Number(pair[1]) / 10;
          if (isFinite(u) && isFinite(m)) loads.push({ u: u, mass: m });
        }
      }
    }
    var nums = parts.slice(1, 7).map(Number);
    var pw = Number(parts[8]);
    if (nums.some(function (n) { return !isFinite(n); }) || !isFinite(pw)) return null;
    return normalizeParams({
      shape: CODE_SHAPES[parts[0]],
      span: nums[0] / 100,
      rise: nums[1] / 100,
      thickness: nums[2] / 1000,
      count: nums[3],
      friction: nums[4] / 100,
      tilt: nums[5] / 10,
      abutments: parts[7] === "p" ? "piers" : "fixed",
      pierWidth: pw / 100,
      loads: loads
    });
  }

  return {
    GRAVITY: GRAVITY,
    DENSITY: DENSITY,
    PIER_HEIGHT: PIER_HEIGHT,
    PRESETS: PRESETS,
    TRIALS: TRIALS,
    normalizeParams: normalizeParams,
    solveCatenaryA: solveCatenaryA,
    buildArch: buildArch,
    solveThrust: solveThrust,
    computeHangingChain: computeHangingChain,
    createWorld: createWorld,
    stepWorld: stepWorld,
    simulateStability: simulateStability,
    encodeParams: encodeParams,
    decodeParams: decodeParams
  };
});
