/* Shuttle's yarn microscope. A small procedural yarn atlas is sampled along each
   individual end and pick. The draft sets their order at every crossing. */
(function (root) {
  "use strict";
  const TAU = Math.PI * 2;
  const SIZE = 128;
  const LENGTH = 512;
  const cache = new WeakMap();
  let yarns;

  function hash(n) {
    n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
    n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }

  function atlas(lightAngle) {
    const light = new Float32Array(SIZE * LENGTH);
    const cover = new Float32Array(light.length);
    for (let s = 0; s < LENGTH; s++) {
      const along = s / LENGTH;
      const turn = TAU * along * 5;
      const wander = 0.018 * Math.sin(TAU * along * 3) + 0.011 * Math.sin(TAU * along * 8);
      for (let t = 0; t < SIZE; t++) {
        const side = (2 * (t + 0.5) / SIZE - 1) + wander;
        // A two-ply silhouette scallops slightly as the strands twist.
        const radius = 0.96 + 0.025 * Math.sin(turn * 2) + 0.007 * Math.sin(turn * 6);
        const across = Math.min(1, Math.max(-1, side / radius));
        const angle = Math.asin(across);
        const helix = turn + angle;
        const groove = (1 + Math.cos(2 * helix)) / 2;
        const filament = Math.sin(helix * 17 + 0.85 * Math.sin(turn + 2 * angle));
        const grain = hash(s * SIZE + t);
        const i = s * SIZE + t;
        cover[i] = Math.max(0, Math.min(1, (radius - Math.abs(side)) * 40 + 0.5));
        light[i] = 0.43 + 0.65 * Math.max(0, Math.cos(angle + lightAngle))
          - 0.145 * groove ** 5 + 0.038 * filament + 0.07 * (grain - 0.5);
      }
    }
    return {light, cover};
  }

  function rgb(color) {
    let hex = String(color).replace(/^#/, "");
    if (hex.length === 3) hex = hex.replace(/./g, c => c + c);
    const n = parseInt(hex, 16);
    return [n >>> 16 & 255, n >>> 8 & 255, n & 255];
  }

  function period(a, b) {
    let n = a, m = b;
    while (m) [n, m] = [m, n % m];
    return a / n * b;
  }

  function surface(canvas, w, h) {
    let result;
    if (canvas.ownerDocument) result = canvas.ownerDocument.createElement("canvas");
    else if (typeof OffscreenCanvas !== "undefined") result = new OffscreenCanvas(w, h);
    else result = new canvas.constructor(w, h);
    result.width = w;
    result.height = h;
    return result;
  }

  // Store the yarn's cross-section, lengthwise texture coordinate and distance
  // to the nearest crossing once per scan line/column.
  function axis(pixels, pitch, threads, colors, seed, mirror) {
    const items = [];
    for (let i = 0; i < pixels; i++) {
      const pos = mirror ? (pixels - i - 0.5) / pitch : (i + 0.5) / pitch;
      const thread = Math.min(threads - 1, Math.floor(pos));
      const frac = pos - thread;
      const fuzz = hash(seed + thread);
      items.push({
        thread,
        color: colors[thread % colors.length],
        tint: 0.945 + 0.10 * fuzz,
        cross: Math.max(0, Math.min(127, Math.floor(frac * SIZE))),
        along: Math.floor(pos * SIZE),
        twist: Math.floor(hash(thread + seed + 13) * LENGTH),
        neighbor: frac < 0.5 ? -1 : 1,
        bend: (2 * Math.abs(frac - 0.5)) ** 2.4
      });
    }
    return items;
  }

  function makeTile(canvas, rows, warp, weft, back, pitch) {
    if (!yarns) yarns = [atlas(0.47), atlas(0.62)];
    // Several repeats prevent identical yarns in adjacent copies of the draft.
    const nx = period(16, warp.length);
    const ny = period(period(8, rows.length), weft.length);
    const w = Math.max(nx, Math.round(nx * pitch));
    const h = Math.max(ny, Math.round(ny * pitch));
    const tile = surface(canvas, w, h);
    const ctx = tile.getContext("2d");
    const image = ctx.createImageData(w, h);
    const data = image.data;
    const xs = axis(w, w / nx, nx, warp.map(rgb), 127, back);
    const ys = axis(h, h / ny, ny, weft.map(rgb), 503, false);
    const [vertical, horizontal] = yarns;
    const lift = (x, y) => Boolean(rows[(y + rows.length) % rows.length] & (1 << (x & 7))) !== back;
    for (let y = 0, i = 0; y < h; y++) {
      const pick = ys[y];
      for (let x = 0; x < w; x++, i += 4) {
        const end = xs[x];
        const top = lift(end.thread, pick.thread);
        const vi = ((pick.along + end.twist) & 511) * SIZE + (back ? 127 - end.cross : end.cross);
        const hi = ((end.along + pick.twist) & 511) * SIZE + pick.cross;
        const v = vertical.cover[vi];
        const u = horizontal.cover[hi];
        // A float stays raised across successive picks. Shade the bend only
        // where a thread actually dives underneath its neighbour.
        const vbend = top && !lift(end.thread, pick.thread + pick.neighbor) ? pick.bend : 0;
        const hbend = !top && lift(end.thread + end.neighbor, pick.thread) ? end.bend : 0;
        const vw = top ? v : v * (1 - u);
        const hw = top ? u * (1 - v) : u;
        const vl = vw * end.tint * vertical.light[vi] * (top ? 1 - 0.33 * vbend : 0.71);
        const hl = hw * pick.tint * horizontal.light[hi] * (top ? 0.71 : 1 - 0.33 * hbend);
        const gap = 1 - vw - hw;
        const lint = 5 * (vl * vl + hl * hl);
        data[i] = 27 * gap + end.color[0] * vl + pick.color[0] * hl + lint;
        data[i + 1] = 23 * gap + end.color[1] * vl + pick.color[1] * hl + lint;
        data[i + 2] = 19 * gap + end.color[2] * vl + pick.color[2] * hl + lint;
        data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return {tile, nx, ny};
  }

  function draw(canvas, {rows, warp, weft, face = "front", zoom = 8, offset = 0}) {
    if (!rows.length || !warp.length || !weft.length) return;
    const rect = canvas.getBoundingClientRect?.();
    const width = rect?.width || canvas.width;
    const height = rect?.height || canvas.height;
    if (!(width > 0 && height > 0)) return;
    const dpr = Math.min(3, root.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(width * dpr));
    const h = Math.max(1, Math.round(height * dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const pitch = Math.max(1, Number(zoom) || 8) * dpr;
    // At fine scales render supersampled material, then let the canvas filter
    // its fibres when reducing the tile to screen size.
    const samplePitch = Math.min(42, Math.max(14, Math.ceil(pitch)));
    const key = JSON.stringify([rows, warp, weft, face, samplePitch]);
    let state = cache.get(canvas);
    if (state?.key !== key) {
      state = {...makeTile(canvas, rows, warp, weft, face === "back", samplePitch), key};
      cache.set(canvas, state);
    }
    const ctx = canvas.getContext("2d");
    const pattern = ctx.createPattern(state.tile, "repeat");
    const sx = state.nx * pitch / state.tile.width;
    const sy = state.ny * pitch / state.tile.height;
    const shift = (((Number(offset) || 0) % state.ny) + state.ny) % state.ny * pitch;
    ctx.save();
    ctx.setTransform(sx, 0, 0, sy, 0, -shift);
    ctx.imageSmoothingEnabled = true;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, shift / sy, w / sx, h / sy);
    ctx.restore();
  }

  root.Cloth = {draw};
  if (typeof module === "object" && module.exports) module.exports = root.Cloth;
})(typeof window !== "undefined" ? window : globalThis);
