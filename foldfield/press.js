(function (root) {
  "use strict";
  const P = root.Foldfield;

  function path(ctx, points) {
    if (!points.length) return;
    ctx.moveTo(...points[0]);
    for (const p of points.slice(1)) ctx.lineTo(...p);
    ctx.closePath();
  }

  function outline(ctx, points) {
    ctx.beginPath();
    path(ctx, points);
  }

  function bounds(points) {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  }

  function fit(points, width, height, margin, depth) {
    const [left, top, right, bottom] = bounds(points);
    const minimum = Math.max(355, P.size / (1 + 0.2 * depth));
    const scale = Math.max(0.01, Math.min((width - 2 * margin) / Math.max(minimum, right - left),
      (height - 2 * margin) / Math.max(minimum, bottom - top)));
    return { scale, x: (width - scale * (left + right)) / 2, y: (height - scale * (top + bottom)) / 2 };
  }

  function makeGrain() {
    const tile = document.createElement("canvas");
    tile.width = tile.height = 160;
    const ctx = tile.getContext("2d");
    const image = ctx.createImageData(160, 160);
    let seed = 9157;
    for (let i = 0; i < image.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = seed & 256 ? 255 : 0;
      image.data[i + 3] = (seed >>> 24) % 32;
    }
    ctx.putImageData(image, 0, 0);
    return tile;
  }

  const grain = makeGrain();
  const buffer = document.createElement("canvas");
  const layer = buffer.getContext("2d");
  const texture = layer.createPattern(grain, "repeat");

  function prepared(paper) {
    return paper.panels.flatMap((panel) => P.clippedHoles(panel));
  }

  function face(ctx, ink, poly, back, textureOpacity) {
    outline(ctx, poly);
    ctx.fillStyle = back ? ink.back : ink.face;
    ctx.fill();
    ctx.save();
    ctx.clip();
    const wash = ctx.createLinearGradient(70, 0, 530, 570);
    wash.addColorStop(0, ink.light);
    wash.addColorStop(0.47, back ? ink.back : ink.face);
    wash.addColorStop(1, back ? ink.face : ink.dark);
    ctx.globalAlpha = back ? 0.48 : 0.76;
    ctx.fillStyle = wash;
    ctx.fillRect(-2, -2, P.size + 4, P.size + 4);
    if (textureOpacity) {
      ctx.globalAlpha = textureOpacity;
      ctx.fillStyle = texture;
      ctx.fillRect(-2, -2, P.size + 4, P.size + 4);
    }
    ctx.restore();
  }

  function print(canvas, paper, ink, options) {
    const { depth = 0, holes, margin = 24, resolution = 1, background = null,
      shadow = true, guide, brush, trace, cursor = null } = options;
    const { width, height } = canvas;
    if (width < 2 || height < 2) return { x: 0, y: 0, scale: 1 };
    if (buffer.width !== width || buffer.height !== height) {
      buffer.width = width;
      buffer.height = height;
    }
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);
    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
    }
    const panels = P.projected(paper, depth);
    const points = panels.flatMap((panel) => panel.poly.map((p) => P.map(panel.matrix, p)));
    const frame = fit(points, width, height, margin * resolution, depth);
    const { x, y, scale } = frame;
    const textureOpacity = scale > 0.22 ? 0.42 : 0;

    function resetLayer(rect = [0, 0, width, height]) {
      layer.setTransform(1, 0, 0, 1, 0, 0);
      layer.clearRect(...rect);
      layer.setTransform(scale, 0, 0, scale, x, y);
    }

    function remove(paths, seam) {
      layer.globalCompositeOperation = "destination-out";
      layer.lineWidth = seam;
      layer.lineJoin = "round";
      for (const hole of paths) {
        outline(layer, hole);
        layer.fill();
        if (seam) layer.stroke();
      }
      layer.globalCompositeOperation = "source-over";
    }

    if (depth === 0) {
      resetLayer();
      face(layer, ink, P.sheet, false, textureOpacity);
      // A subpixel overlap keeps independently clipped holes from leaving an
      // antialiased hairline where they meet across a crease.
      remove(holes || prepared(paper), 0.95 / scale);
      if (shadow) {
        ctx.shadowColor = "#30211448";
        ctx.shadowBlur = 10 * resolution;
        ctx.shadowOffsetY = 4 * resolution;
      }
      ctx.drawImage(buffer, 0, 0);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = ctx.shadowOffsetY = 0;
    } else {
      for (const panel of panels) {
        const m = panel.matrix;
        const determinant = m[0] * m[3] - m[1] * m[2];
        if (Math.abs(determinant) < 0.003) continue;
        const [left, top, right, bottom] = bounds(panel.poly.map((p) => P.map(m, p)));
        const leftPixel = Math.max(0, Math.floor(x + left * scale) - 1);
        const topPixel = Math.max(0, Math.floor(y + top * scale) - 1);
        const rect = [leftPixel, topPixel, Math.min(width, Math.ceil(x + right * scale) + 1) - leftPixel,
          Math.min(height, Math.ceil(y + bottom * scale) + 1) - topPixel];
        if (rect[2] < 1 || rect[3] < 1) continue;
        resetLayer(rect);
        layer.transform(...m);
        face(layer, ink, panel.poly, determinant < 0, textureOpacity);
        layer.save();
        outline(layer, panel.poly);
        layer.clip();
        remove(panel.holes.map((hole) => hole.path), 0);
        layer.restore();
        ctx.drawImage(buffer, ...rect, ...rect);
      }
    }

    ctx.setTransform(scale, 0, 0, scale, x, y);
    const unit = resolution / scale;
    if (trace) {
      ctx.strokeStyle = "#ffbf75";
      ctx.lineWidth = 2 * unit;
      for (const panel of panels) {
        for (const hole of P.clippedHoles(panel, trace)) {
          outline(ctx, hole.map((p) => P.map(panel.matrix, p)));
          ctx.stroke();
        }
      }
    }
    if (guide) {
      const extent = Math.hypot(width, height) / scale * 2;
      const { nx, ny, offset } = guide;
      const a = [offset * nx - extent * ny, offset * ny + extent * nx];
      const b = [offset * nx + extent * ny, offset * ny - extent * nx];
      ctx.fillStyle = "#ffd19252";
      ctx.beginPath();
      for (const panel of panels) {
        const moving = P.clip(panel.poly.map((p) => P.map(panel.matrix, p)), (p) => P.distance(guide, p));
        // A single fill below tints the geometric union, independent of how
        // many layers share the same outline (reflections reverse winding).
        if (P.area(moving) < 0) moving.reverse();
        path(ctx, moving);
      }
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.setLineDash([6 * unit, 4 * unit]);
      ctx.lineWidth = 3 * unit;
      ctx.strokeStyle = "#fff0d2";
      ctx.stroke();
      ctx.lineWidth = 1.5 * unit;
      ctx.strokeStyle = "#9b4b26";
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (brush && cursor) {
      outline(ctx, brush);
      ctx.fillStyle = "#ffc38a44";
      ctx.fill();
      ctx.strokeStyle = "#fff0d2";
      ctx.lineWidth = 3 * unit;
      ctx.stroke();
      ctx.strokeStyle = "#934821";
      ctx.lineWidth = 1.25 * unit;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(...cursor, 1.5 * unit, 0, Math.PI * 2);
      ctx.fillStyle = "#934821";
      ctx.fill();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return frame;
  }

  root.PaperPress = { prepared, print };
})(window);
