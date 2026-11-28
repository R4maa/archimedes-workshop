// Keystone verification suite — Run: node keystone/tools/check.js
"use strict";

const K = require("../arch.js");

let passed = 0;
let failed = 0;

function check(name, cond, detail) {
  if (cond) {
    passed++;
    console.log("  ok  " + name + (detail ? "  [" + detail + "]" : ""));
  } else {
    failed++;
    console.log("FAIL  " + name + (detail ? "  [" + detail + "]" : ""));
  }
}

console.log("Keystone model & physics checks\n");

// 1. Catenary curve exactness
{
  const span = 6.0, rise = 3.2, half = span / 2;
  const a = K.solveCatenaryA(half, rise);
  const ySpring = rise - a * (Math.cosh(half / a) - 1);
  const arch = K.buildArch({ shape: "catenary", span, rise, thickness: 0.3, count: 15 });
  const j0 = arch.joints[0].mid, jN = arch.joints[arch.joints.length - 1].mid;
  const crown = arch.curve.evalAt(0.5);
  check(
    "Catenary hits exact springings and crown",
    Math.abs(ySpring) < 1e-10 && Math.abs(j0.x + half) < 1e-9 && Math.abs(j0.y) < 1e-9 &&
    Math.abs(jN.x - half) < 1e-9 && Math.abs(crown.y - rise) < 1e-9,
    "a=" + a.toFixed(4) + ", ySpring=" + ySpring.toExponential(1)
  );
}

// 2. Couplet–Heyman minimum thickness of a semicircular arch (classical value t/R = 0.10747...)
{
  // Binary search minimum thickness for N=51 semicircular arch (R=3.0 m, high friction so pure hinge limit)
  const R = 3.0;
  let lo = 0.05 * R, hi = 0.25 * R;
  for (let i = 0; i < 24; i++) {
    const mid = 0.5 * (lo + hi);
    const arch = K.buildArch({ shape: "semicircle", span: 2 * R, rise: R, thickness: mid, count: 51, friction: 0.95 });
    const th = K.solveThrust(arch);
    if (th.safe) hi = mid; else lo = mid;
  }
  const tOverR = hi / R;
  const heyman = 0.10747;
  const relErr = Math.abs(tOverR - heyman) / heyman;
  check(
    "Couplet–Heyman minimum semicircular thickness (t/R ≈ 0.1075)",
    relErr < 0.015,
    "measured=" + tOverR.toFixed(5) + " vs theory=" + heyman + " (err=" + (relErr * 100).toFixed(2) + "%)"
  );
}

// 3. Thrust-line static equilibrium & Hooke's hanging chain equilibrium
{
  let maxForceRes = 0, maxMomRes = 0, maxChainEq = 0, maxChainCol = 0;
  const cases = [
    K.PRESETS[0].params,
    K.PRESETS[1].params,
    K.PRESETS[2].params,
    K.PRESETS[4].params,
    { shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.7, count: 11, friction: 0.7, tilt: 7, loads: [{ u: 0.3, mass: 3.0 }] }
  ];
  for (const params of cases) {
    const arch = K.buildArch(params);
    const th = K.solveThrust(arch);
    if (th.maxResidualF > maxForceRes) maxForceRes = th.maxResidualF;
    if (th.maxResidualM > maxMomRes) maxMomRes = th.maxResidualM;
    const chain = K.computeHangingChain(arch, th);
    if (chain.maxEquilErr > maxChainEq) maxChainEq = chain.maxEquilErr;
    if (chain.maxCollinearErr > maxChainCol) maxChainCol = chain.maxCollinearErr;
  }
  check(
    "Thrust-line force & moment equilibrium across every stone",
    maxForceRes < 1e-10 && maxMomRes < 1e-9,
    "maxF=" + maxForceRes.toExponential(1) + ", maxM=" + maxMomRes.toExponential(1)
  );
  check(
    "Hooke's inverted hanging chain satisfies exact nodal tension equilibrium",
    maxChainEq < 1e-10 && maxChainCol < 1e-9,
    "maxEq=" + maxChainEq.toExponential(1) + ", maxCollinear=" + maxChainCol.toExponential(1)
  );
}

// 4. 2D Rigid-Body Physics vs Heyman's Safe Theorem
{
  // Safe Roman semicircle stands
  const safeRoman = K.buildArch(K.PRESETS[0].params);
  const rSafe = K.simulateStability(safeRoman, 3.0);
  check(
    "Rigid-body: Roman Semicircle stands for 3 s",
    rSafe.standing,
    "maxDisp=" + rSafe.maxDisp.toFixed(4) + " m, status=" + rSafe.status
  );

  // Thin Roman semicircle (t/R = 0.08 < 0.1075) collapses cleanly
  const thinRoman = K.buildArch({ shape: "semicircle", span: 6.0, rise: 3.0, thickness: 0.24, count: 13, friction: 0.7 });
  const thThin = K.solveThrust(thinRoman);
  const rThin = K.simulateStability(thinRoman, 3.0);
  check(
    "Rigid-body: Thin semicircle (t/R=0.08) collapses via 4-hinge mechanism",
    !thThin.safe && rThin.collapsed,
    "S=" + thThin.safetyFactor.toFixed(2) + ", maxDisp=" + rThin.maxDisp.toFixed(2) + " m"
  );

  // Thin Hooke's Catenary (t/R = 0.093 < Heyman semicircle limit!) STILL stands!
  const cat = K.buildArch(K.PRESETS[1].params);
  const thCat = K.solveThrust(cat);
  const rCat = K.simulateStability(cat, 3.0);
  check(
    "Rigid-body: Slender Hooke's Catenary (t/R=" + cat.tOverR.toFixed(3) + ") stands",
    thCat.safe && rCat.standing,
    "S=" + thCat.safetyFactor.toFixed(2) + ", maxDisp=" + rCat.maxDisp.toFixed(4) + " m"
  );

  // Gothic pointed arch on piers stands
  const gothic = K.buildArch(K.PRESETS[2].params);
  const thGothic = K.solveThrust(gothic);
  const rGothic = K.simulateStability(gothic, 3.0);
  check(
    "Rigid-body: Gothic Pointed arch on piers stands",
    thGothic.safe && rGothic.standing,
    "S=" + thGothic.safetyFactor.toFixed(2) + ", H=" + thGothic.H.toFixed(1) + " kN, maxDisp=" + rGothic.maxDisp.toFixed(4) + " m"
  );

  // Unbuttressed piers preset topples outward, and widening piers saves it
  const weakPiers = K.buildArch(K.PRESETS[3].params);
  const thWeak = K.solveThrust(weakPiers);
  const rWeak = K.simulateStability(weakPiers, 3.0);
  const strongPiers = K.buildArch(Object.assign({}, K.PRESETS[3].params, { pierWidth: 1.55 }));
  const thStrong = K.solveThrust(strongPiers);
  const rStrong = K.simulateStability(strongPiers, 3.0);
  check(
    "Rigid-body: Unbuttressed piers topple; widened piers stand",
    !thWeak.safe && rWeak.collapsed && thStrong.safe && rStrong.standing,
    "weak=" + thWeak.failureMode + " (" + rWeak.status + "), strong S=" + thStrong.safetyFactor.toFixed(2) + " (" + rStrong.status + ")"
  );

  // Flat Jack Arch stands without mortar
  const jack = K.buildArch(K.PRESETS[4].params);
  const thJack = K.solveThrust(jack);
  const rJack = K.simulateStability(jack, 3.0);
  check(
    "Rigid-body: Flat Jack Arch locks in compression and stands",
    thJack.safe && rJack.standing,
    "S=" + thJack.safetyFactor.toFixed(2) + ", maxDisp=" + rJack.maxDisp.toFixed(4) + " m"
  );
}

// 5. All 5 Master Mason Trials: initial fails, authored solution passes BOTH thrust & rigid-body
for (const tr of K.TRIALS) {
  const initArch = K.buildArch(tr.initial);
  const initTh = K.solveThrust(initArch);
  const initSim = K.simulateStability(initArch, 2.8);
  const initRule = tr.checkRule(initArch, initTh);

  const solArch = K.buildArch(tr.solution);
  const solTh = K.solveThrust(solArch);
  const solSim = K.simulateStability(solArch, 2.8);
  const solRule = tr.checkRule(solArch, solTh);

  check(
    "Trial " + tr.numeral + " (" + tr.title + "): starts failing, solution stands",
    (!initRule.ok || initSim.collapsed) && solRule.ok && solSim.standing,
    "init=" + initSim.status + " (S=" + initTh.safetyFactor.toFixed(2) + "), sol=" + solSim.status +
    " (S=" + solTh.safetyFactor.toFixed(2) + ", disp=" + solSim.maxDisp.toFixed(4) + "m)"
  );
}

// 6. Share-link round trip
{
  const orig = {
    shape: "pointed", span: 6.4, rise: 4.15, thickness: 0.475, count: 13,
    friction: 0.72, tilt: -6.5, abutments: "piers", pierWidth: 1.35,
    loads: [{ u: 0.333, mass: 4.5 }, { u: 0.71, mass: 2.2 }]
  };
  const code = K.encodeParams(orig);
  const dec = K.decodeParams(code);
  const same = dec &&
    dec.shape === orig.shape &&
    Math.abs(dec.span - orig.span) < 0.01 &&
    Math.abs(dec.rise - orig.rise) < 0.01 &&
    Math.abs(dec.thickness - orig.thickness) < 0.002 &&
    dec.count === orig.count &&
    Math.abs(dec.friction - orig.friction) < 0.01 &&
    Math.abs(dec.tilt - orig.tilt) < 0.1 &&
    dec.abutments === orig.abutments &&
    Math.abs(dec.pierWidth - orig.pierWidth) < 0.01 &&
    dec.loads.length === 2 &&
    Math.abs(dec.loads[0].u - orig.loads[0].u) < 0.002 &&
    Math.abs(dec.loads[0].mass - orig.loads[0].mass) < 0.1;
  check("Share-link encode/decode round trip", same, "code=" + code);
}

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
