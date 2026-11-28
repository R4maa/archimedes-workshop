(function () {
  "use strict";
  const P = window.Foldfield;
  const Press = window.PaperPress;
  const $ = (id) => document.getElementById(id);
  const canvas = $("paper");
  const reveal = $("reveal");
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const storage = "foldfield.v1";
  const names = [...P.presets.map((p) => p.name), "Blank"];
  const axes = [P.vertical, P.horizontal, P.diagonal, P.diagonalBack];
  const presetDoc = (source) => ({ source, ink: P.presets[source]?.ink ?? 0, ops: P.presets[source]?.ops ?? [] });
  const initial = initialDocument();
  let doc = initial.doc;
  let paper = P.build(doc.ops);
  let holes = Press.prepared(paper);
  let opened = paper.folds.length;
  let tool = "punch";
  let shape = 0;
  let angle = 0;
  let radius = 22;
  let axisIndex = 0;
  let flipped = false;
  let custom = null;
  let drag = null;
  let cursor = null;
  let trace = null;
  let frame = { x: 0, y: 0, scale: 1 };
  let animation = 0;
  let drawRequest = 0;
  let noticeTimer = 0;
  const undo = [];
  const redo = [];

  function initialDocument() {
    let invalidLink = false;
    if (location.hash.startsWith("#paper=")) {
      try {
        const encoded = location.hash.slice(7);
        if (encoded.length > 12000 || !/^[\w-]+$/.test(encoded)) throw new Error("Invalid paper link");
        const link = P.validate(JSON.parse(atob(encoded.replace(/-/g, "+").replace(/_/g, "/"))));
        if (link) return { doc: link, invalidLink };
      } catch (_) { /* Try the saved sheet below. */ }
      invalidLink = true;
    }
    try {
      const saved = P.validate(JSON.parse(localStorage.getItem(storage)));
      if (saved) return { doc: saved, invalidLink };
    } catch (_) { /* Storage is optional. */ }
    return { doc: presetDoc(0), invalidLink };
  }

  function notify(message) {
    $("notice").textContent = message;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { $("notice").textContent = ""; }, 3400);
  }

  function save() {
    try { localStorage.setItem(storage, JSON.stringify(doc)); } catch (_) { /* Storage is optional. */ }
    if (location.hash.startsWith("#paper=")) history.replaceState(null, "", location.pathname + location.search);
  }

  function render() {
    if (drawRequest) return;
    drawRequest = requestAnimationFrame(() => {
      drawRequest = 0;
      const { width, height } = canvas.getBoundingClientRect();
      const resolution = Math.min(devicePixelRatio || 1, 2);
      const w = Math.round(width * resolution);
      const h = Math.round(height * resolution);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const editing = opened === 0 && !animation;
      frame = Press.print(canvas, paper, P.inks[doc.ink], {
        depth: paper.folds.length - opened,
        holes,
        margin: width < 500 ? 24 : 34,
        resolution,
        guide: editing && tool === "fold" && paper.folds.length < P.maxFolds ? P.crease(activeCrease()) : null,
        trace,
        cursor,
        brush: editing && tool === "punch" && cursor ? P.punchPath(punchOp(cursor)) : null
      });
    });
  }

  function emphasize(selector, index, key) {
    document.querySelectorAll(selector).forEach((button) => {
      button.setAttribute("aria-pressed", Number(button.dataset[key]) === index);
    });
  }

  function updateView() {
    const folds = paper.folds.length;
    const fullyOpen = opened === folds;
    const editing = opened === 0 && !animation;
    reveal.max = folds || 1;
    reveal.value = opened;
    reveal.disabled = !folds;
    reveal.setAttribute("aria-valuetext", !folds ? "No folds" :
      opened === 0 ? "Folded stack" : fullyOpen ? "Fully open" : `${opened.toFixed(1)} of ${folds} creases open`);
    $("play").disabled = !folds;
    const label = animation ? "Pause" : opened === 0 ? "Unfold" : fullyOpen ? "Fold back" : "Keep opening";
    if ($("play").dataset.label !== label) {
      const arrow = animation ? "Ⅱ" : fullyOpen ? "↙" : "↗";
      $("play").innerHTML = `<span aria-hidden="true">${arrow}</span> ${label}`;
      $("play").dataset.label = label;
    }
    $("view-status").textContent = !folds ? "Flat sheet" : fullyOpen ? "Fully open" :
      opened === 0 ? `Folded · ${paper.panels.length} panels` : `Opening crease ${folds - Math.floor(opened)}`;
    $("layer-note").textContent = `${folds} crease${folds === 1 ? "" : "s"} · ${paper.punches} punch${paper.punches === 1 ? "" : "es"}`;
    $("crease").disabled = !editing || folds >= P.maxFolds;
    $("paper-help").textContent = !editing
      ? (fullyOpen ? "Tap a hole to trace the other cuts made by that punch. Fold back to edit." : "Scrub to open one crease at a time. Return to the stack to edit.")
      : tool === "punch" ? "Tap the paper to punch through every layer it touches."
        : folds >= P.maxFolds ? "Six creases fill the stack. Undo a fold to make another."
          : "The shaded side folds over. Choose a crease or drag a line on the sheet.";
    canvas.dataset.mode = editing ? tool : "view";
    render();
  }

  function updateTools() {
    $("sheet-name").textContent = names[doc.source];
    $("ink-name").textContent = P.inks[doc.ink].name;
    $("punch-mode").setAttribute("aria-pressed", tool === "punch");
    $("fold-mode").setAttribute("aria-pressed", tool === "fold");
    $("punch-tools").hidden = tool !== "punch";
    $("fold-tools").hidden = tool !== "fold";
    $("undo").disabled = !undo.length;
    $("redo").disabled = !redo.length;
    $("radius-value").value = radius;
    $("angle-value").value = `${angle}°`;
    emphasize("[data-source]", doc.source, "source");
    emphasize("[data-ink]", doc.ink, "ink");
    emphasize("[data-shape]", shape, "shape");
    emphasize("[data-axis]", custom ? -1 : axisIndex, "axis");
    updateView();
  }

  function stop() {
    if (animation) cancelAnimationFrame(animation);
    animation = 0;
  }

  function moveTo(target) {
    stop();
    const from = opened;
    if (reducedMotion.matches || Math.abs(target - from) < 0.001) {
      opened = target;
      updateView();
      return;
    }
    const started = performance.now();
    const duration = 380 * Math.abs(target - from) + 110;
    const step = (now) => {
      const progress = Math.min(1, (now - started) / duration);
      const ease = progress * progress * (3 - 2 * progress);
      opened = progress === 1 ? target : from + (target - from) * ease;
      animation = progress === 1 ? 0 : requestAnimationFrame(step);
      updateView();
    };
    animation = requestAnimationFrame(step);
    updateView();
  }

  function change(next, model = null, view = "keep") {
    const wasEditing = opened === 0;
    stop();
    doc = next;
    paper = model || P.build(doc.ops);
    holes = Press.prepared(paper);
    trace = null;
    cursor = null;
    drag = null;
    if (view !== "keep") custom = null;
    opened = view === "open" || (view === "keep" && !wasEditing) ? paper.folds.length : 0;
    save();
    updateTools();
  }

  function commit(next, model, view) {
    undo.push(doc);
    if (undo.length > 180) undo.shift();
    redo.length = 0;
    change(next, model, view);
  }

  function travel(from, to) {
    if (!from.length) return;
    to.push(doc);
    change(from.pop());
  }

  function setTool(value) {
    tool = value;
    cursor = null;
    trace = null;
    if (opened !== 0 || animation) moveTo(0);
    updateTools();
  }

  function activeCrease() {
    if (custom) return flipped ? reverse(custom) : custom;
    const points = paper.panels.flatMap((p) => p.poly.map((point) => P.map(p.matrix, point)));
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const midX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const [, ax, ay, bx, by] = axes[axisIndex];
    const coords = [ax - 300 + midX, ay - 300 + midY, bx - 300 + midX, by - 300 + midY].map(P.tenth);
    const op = ["f", ...coords];
    return flipped ? reverse(op) : op;
  }

  function reverse([, ax, ay, bx, by]) {
    return ["f", bx, by, ax, ay];
  }

  function makeFold() {
    if (opened !== 0 || animation) return;
    const op = activeCrease();
    const next = P.fold(paper, op);
    if (next === paper) {
      notify(paper.folds.length >= P.maxFolds ? "The sheet already has six creases." : "The crease has to cross the paper.");
      return;
    }
    commit({ ...doc, ops: [...doc.ops, op] }, next, "fold");
    opened = 1;
    moveTo(0);
  }

  function punchOp([x, y]) {
    return ["p", P.tenth(x), P.tenth(y), shape, radius, angle];
  }

  function cut(point) {
    const op = punchOp(point);
    const next = P.punch(paper, op);
    if (!next.hits) {
      notify(paper.punches >= P.maxPunches ? "This sheet has reached 140 punches." : "The punch missed the paper.");
      return;
    }
    commit({ ...doc, ops: [...doc.ops, op] }, next.paper, "fold");
    cursor = point;
    notify(`Punch ${next.paper.punches} reached ${next.hits} ${next.hits === 1 ? "panel" : "panels"}.`);
  }

  function traceAt(point) {
    let id = 0;
    for (const panel of paper.panels) {
      if (!P.contains(panel.poly, point)) continue;
      for (const hole of panel.holes) {
        if (hole.id > id && P.contains(hole.path, point)) id = hole.id;
      }
    }
    trace = trace === id ? null : id;
    if (trace) {
      const count = paper.panels.reduce((n, panel) => n + P.clippedHoles(panel, id).length, 0);
      notify(`Tracing punch ${id} across ${count} ${count === 1 ? "panel" : "panels"}.`);
    }
    render();
  }

  function pointAt(event) {
    const box = canvas.getBoundingClientRect();
    return [((event.clientX - box.left) * canvas.width / box.width - frame.x) / frame.scale,
      ((event.clientY - box.top) * canvas.height / box.height - frame.y) / frame.scale];
  }

  canvas.addEventListener("pointerdown", (event) => {
    if (!event.isPrimary || event.button !== 0 || tool !== "fold" || animation || opened !== 0) return;
    drag = { id: event.pointerId, start: pointAt(event), prior: custom, moved: false };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener("pointermove", (event) => {
    if (animation || opened !== 0) return;
    const point = pointAt(event);
    if (drag?.id === event.pointerId && tool === "fold") {
      if (Math.hypot(point[0] - drag.start[0], point[1] - drag.start[1]) < 7) return;
      drag.moved = true;
      custom = ["f", ...[...drag.start, ...point].map((n) => P.tenth(Math.max(-8192, Math.min(8192, n))))];
      updateTools();
    } else if (tool === "punch" && event.pointerType !== "touch") {
      cursor = point;
      render();
    }
  });
  canvas.addEventListener("pointerup", (event) => {
    if (!event.isPrimary || event.button !== 0 || animation) return;
    const point = pointAt(event);
    if (opened > 0) {
      if (opened === paper.folds.length) traceAt(point);
      return;
    }
    if (tool === "punch") {
      cut(point);
      if (event.pointerType === "touch") cursor = null;
    }
    if (drag?.id === event.pointerId) {
      if (drag.moved) notify("Crease marked. Choose Make fold to apply it.");
      drag = null;
    }
  });
  canvas.addEventListener("pointercancel", (event) => {
    if (drag?.id !== event.pointerId) return;
    custom = drag.prior;
    drag = null;
    updateTools();
  });
  canvas.addEventListener("pointerleave", () => { cursor = null; render(); });
  canvas.addEventListener("blur", () => { cursor = null; render(); });
  canvas.addEventListener("keydown", (event) => {
    if (animation) return;
    if (opened && opened === paper.folds.length && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      if (!paper.punches) return;
      const offset = event.key === "ArrowRight" ? 1 : -1;
      trace = ((trace ?? (offset < 0 ? 1 : 0)) + offset - 1 + paper.punches) % paper.punches + 1;
      notify(`Tracing punch ${trace} of ${paper.punches}.`);
      render();
      return;
    }
    if (opened !== 0) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (tool === "fold") makeFold();
      else cut(cursor || keyboardOrigin());
    }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = arrows[event.key];
    if (!direction || tool !== "punch") return;
    event.preventDefault();
    const step = event.shiftKey ? 3 : 12;
    cursor = (cursor || keyboardOrigin()).map((n, i) => Math.max(-8192, Math.min(8192, n + step * direction[i])));
    render();
  });

  function keyboardOrigin() {
    const top = paper.panels[paper.panels.length - 1];
    const center = top.poly.reduce(([x, y], [u, v]) => [x + u / top.poly.length, y + v / top.poly.length], [0, 0]);
    return P.map(top.matrix, center);
  }

  $("play").addEventListener("click", () => {
    if (animation) {
      stop();
      updateView();
    } else {
      moveTo(opened === paper.folds.length ? 0 : paper.folds.length);
    }
  });
  reveal.addEventListener("input", () => {
    stop();
    opened = Number(reveal.value);
    if (paper.folds.length - opened < 0.005) opened = paper.folds.length;
    cursor = null;
    updateView();
  });
  $("punch-mode").addEventListener("click", () => setTool("punch"));
  $("fold-mode").addEventListener("click", () => setTool("fold"));
  $("flip").addEventListener("click", () => { flipped = !flipped; render(); });
  $("crease").addEventListener("click", makeFold);
  $("radius").addEventListener("input", (event) => { radius = Number(event.target.value); updateTools(); });
  $("angle").addEventListener("input", (event) => { angle = Number(event.target.value); updateTools(); });
  document.querySelectorAll("[data-shape]").forEach((button) => button.addEventListener("click", () => {
    shape = Number(button.dataset.shape);
    setTool("punch");
  }));
  document.querySelectorAll("[data-axis]").forEach((button) => button.addEventListener("click", () => {
    axisIndex = Number(button.dataset.axis);
    custom = null;
    flipped = false;
    setTool("fold");
  }));
  $("undo").addEventListener("click", () => travel(undo, redo));
  $("redo").addEventListener("click", () => travel(redo, undo));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && trace) {
      trace = null;
      render();
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "z" || key === "y") {
      event.preventDefault();
      if (event.shiftKey || key === "y") travel(redo, undo);
      else travel(undo, redo);
    }
  });

  $("share").addEventListener("click", () => {
    const link = new URL(location.href);
    link.hash = "paper=" + btoa(JSON.stringify(doc)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    $("share-url").value = link.href;
    $("copy-status").textContent = "";
    $("share-dialog").showModal();
  });
  $("copy").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("share-url").value);
      $("copy-status").textContent = "Paper link copied.";
    } catch (_) {
      $("share-url").focus();
      $("share-url").select();
      $("copy-status").textContent = "Link selected. Use your browser’s copy command.";
    }
  });
  $("export").addEventListener("click", () => {
    const filename = `foldfield-${names[doc.source].toLowerCase().replaceAll(" ", "-")}.png`;
    const print = document.createElement("canvas");
    print.width = print.height = 1600;
    Press.print(print, paper, P.inks[doc.ink], { holes, margin: 112, background: "#eee7d9" });
    print.toBlob((blob) => {
      if (!blob) { notify("Could not create the print."); return; }
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      notify("Full sheet saved as a 1600 × 1600 print.");
    }, "image/png");
  });

  names.forEach((name, source) => {
    const preset = presetDoc(source);
    const button = document.createElement("button");
    const thumb = document.createElement("canvas");
    thumb.width = thumb.height = 104;
    thumb.setAttribute("aria-hidden", "true");
    Press.print(thumb, P.build(preset.ops), P.inks[preset.ink], { margin: 0, background: "#e8dfcf", shadow: false });
    button.dataset.source = source;
    button.append(thumb, name);
    button.addEventListener("click", () => {
      tool = "punch";
      commit(preset, null, "open");
    });
    $("rack").append(button);
  });
  P.inks.forEach((ink, index) => {
    const button = document.createElement("button");
    const chip = document.createElement("i");
    chip.style.setProperty("--swatch", ink.face);
    button.dataset.ink = index;
    button.title = ink.name;
    button.setAttribute("aria-label", ink.name);
    button.append(chip);
    button.addEventListener("click", () => {
      if (doc.ink !== index) commit({ ...doc, ink: index }, paper);
    });
    $("inks").append(button);
  });
  new ResizeObserver(render).observe(canvas);
  updateTools();
  if (initial.invalidLink) notify("That paper link could not be read. The studio opened a local sheet.");
})();
