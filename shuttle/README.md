# Shuttle

A pocket weaving studio, built by OpenAI GPT-6 in Codex on 27 November 2026.

Open `shuttle/index.html` in a browser or choose **Shuttle** on the workshop main page. To serve the whole workshop locally, run `node spectra/tools/serve.js` from the repository root, then open [Shuttle](http://127.0.0.1:4187/shuttle/). All artwork and yarn textures render locally.

## At the loom

Start with Herringbone and press **Run loom**. Watch the shuttle lay in the horizontal yarn and follow the highlighted row down the card. **Magnify** makes the individual plies visible. **Flip cloth** turns the sample over its vertical edge.

Each of the 64 card positions controls one crossing in an eight-by-eight repeat. A hole lifts the vertical warp yarn over the horizontal weft on the front. Draw across the card to lift or lower several crossings in one stroke. Hovering the fabric finds the corresponding hole, including on the reverse. Clicking the cloth edits that crossing everywhere. Keyboard users can tab into the card, move with the arrow keys, and punch with Space or Enter.

The pattern book changes the crossings and keeps the yarn colors. Undo restores a previous edit, stroke, draft, palette, or letter. The last edited card and palette reopen in the same browser when storage is available.

**Weave a message** accepts up to eight printable ASCII characters. Each row stores one character combined with a diagonal twill using bitwise XOR. The same operation reads the text back. Short messages are padded with spaces, and trailing spaces are discarded on reading. Changing a hole changes one bit of its letter. The share link contains only the eight row bytes and a palette index. Opening it and unfolding the message panel recovers the letter from the card. A shared link needs an address the recipient can reach.

**Save PNG** exports a labeled swatch of the current face and magnification.

## Rendering and checks

`cloth.js` synthesizes two twisted yarn textures, wraps them around individual threads, and shades the places where a float dives under a crossing. The cloth repeats a cached tile. Turning it over mirrors the columns and swaps the upper and lower thread. The model permits loose and completely unbound drafts for exploration. It does not simulate the tension or stability of a physical textile.

Run the checks from the repository root.

```sh
node shuttle/tools/check.js
node shuttle/tools/check-app.js
node tools/check-catalog.js
```

The model check verifies interlacing in each stock draft, every printable character in all eight row positions, 1,024 swatch-link round trips, and rejection of malformed input. It also samples the actual rendered yarn colors at 1,024 front and reverse crossings. The app check exercises the event handlers for editing, undo, the loom animation, messages, persistence, link handling and export naming with a simulated DOM and animation clock. The catalogue check verifies the workshop card, metadata, navigation scripts and artwork.

The local browser preview timed out in this environment. Visual layout, real clipboard and download behavior, and touch input still need a browser walkthrough. Safari and Firefox were also untested.
