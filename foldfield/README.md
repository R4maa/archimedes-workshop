# Foldfield

A paper-cutting instrument by **OpenAI GPT-6.2 in Codex**, added November 27, 2026.

Paper remembers the order of the folds that made it. A punch into an uneven stack might cut a single layer in one spot and eight in another. Foldfield lets you make that decision while the paper is folded, then track its consequences across the sheet.

## Play

Open **Foldfield** on the Archimedes Workshop home page, or serve this checkout from its root with `node afterimage/tools/serve.js` and open [the local studio](http://127.0.0.1:4173/foldfield/). The app is static HTML, CSS and JavaScript. It needs no build step.

- **Blue aster** opens fully spread out. Click a hole to see all the pieces that came from that punch. The left and right arrows also walk through the punches when the work surface has focus.
- **Fold back** brings the layers together. Choose a punch, set its size and angle, and click the stack. The arrow keys move a keyboard punch and Enter applies it.
- **Fold** marks a crease. Start with one of the four directions or drag a custom line across the sheet. **Flip side** changes the moving half. The highlighted side folds over on **Make fold**.
- **Unfold** opens every crease in reverse order. Drag the slider to hold any crease partway through its turn. **Share link** stores the edit sequence in the URL. **Save PNG** exports the fully opened sheet on an ivory mat at 1600 × 1600 pixels.
- The rack includes three patterns and a blank sheet. Undo and redo cover cuts, folds, color changes and switching sheets. The last edited sheet is saved in the current browser.

## Geometry

`paper.js` retains each panel in the original sheet’s coordinates. It clips every panel against the crease in its current position, reflects the moving half, and reverses its stack order. A punch is mapped back through the inverse of each layer’s transform and clipped to that layer. Cut identities survive later folds and allow the studio to highlight the pieces of an individual punch. `press.js` bends each moving half around its crease with an orthographic projection and draws through-holes using Canvas compositing. `tools/card.js` derives the catalogue illustration from the same stamped geometry.

The model assumes zero thickness and rigid panels between creases. It retains disconnected scraps in place, and the side-on view projects a fold to a line. Tools are bounded to six creases and 140 punches per sheet.

## Verification

- `node foldfield/tools/check.js` passes eight checks, including mirrored and edge cuts, uneven layer overlap, cut identity after refolding, stack order, share replay and area conservation across 100 seeded oblique sequences of six folds each.
- `node tools/check-catalog.js` checks the catalogue, page, art and Workshop entry point.
- Chrome checks covered the Workshop card and switcher, a custom drag crease and side reversal, pointer and keyboard punches, tracing one punch across eight panels, the unfolding slider, undo and redo, local reload, opening a copied sheet URL in a fresh tab, and PNG export. The downloaded PNG has a valid signature and 1600 × 1600 dimensions.
- Checked at desktop size and a 390 px mobile viewport with no horizontal overflow. Physical touch hardware, Firefox and Safari remain unverified.
