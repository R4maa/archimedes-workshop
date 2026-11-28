"use strict";

const fs = require("node:fs");
const path = require("node:path");
const P = require("../paper");
const paper = P.build(P.presets[0].ops);
const ink = P.inks[0];
const pathData = (poly) => poly.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("") + "Z";
const cutPaths = (holes) => holes.map((hole) => `<path d="${pathData(hole)}"/>`).join("");
const cuts = cutPaths(paper.panels.flatMap((panel) => P.clippedHoles(panel)));
const packet = paper.panels.at(-1);
const topOutline = pathData(packet.poly.map((p) => P.map(packet.matrix, p)));
const topCuts = cutPaths(P.clippedHoles(packet).map((poly) => poly.map((p) => P.map(packet.matrix, p))));
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">
<defs>
  <linearGradient id="blue" x1="0" y1="0" x2="1" y2="1" gradientTransform="rotate(25)"><stop stop-color="${ink.light}"/><stop offset="1" stop-color="${ink.dark}"/></linearGradient>
  <pattern id="grid" width="12" height="12" patternUnits="userSpaceOnUse"><path d="M12 0H0v12" fill="none" stroke="#a99a81" stroke-opacity=".25" stroke-width=".55"/></pattern>
  <mask id="full"><rect width="600" height="600" fill="white"/><g fill="black" stroke="black" stroke-width="2">${cuts}</g></mask>
  <mask id="small"><path d="${topOutline}" fill="white"/><g fill="black" stroke="black" stroke-width="2">${topCuts}</g></mask>
</defs>
<rect width="320" height="180" fill="#e9e0d0"/>
<rect width="320" height="180" fill="url(#grid)"/>
<path d="M17 24v-8h8m270 0h8v8m0 132v8h-8m-270 0h-8v-8" stroke="#86735c" stroke-width=".7" fill="none"/>
<g transform="translate(117 90) rotate(-8) scale(.226) translate(-300 -300)">
  <rect x="8" y="14" width="600" height="600" rx="3" fill="#5b4a38" opacity=".17"/>
  <rect width="600" height="600" fill="url(#blue)" mask="url(#full)"/>
</g>
<path d="M193 114c9 12 22 12 37 5m-6-2 7 2-5 5" stroke="#96502e" stroke-width=".8" fill="none"/>
<g transform="translate(227 50) scale(.211)">
  <path d="${topOutline}" transform="translate(5 10)" fill="#77684e" opacity=".24"/>
  <path d="${topOutline}" fill="${ink.back}" mask="url(#small)"/>
</g>
</svg>
`;
fs.writeFileSync(path.join(__dirname, "../../art/foldfield.svg"), svg);
