// The workshop's catalogue: one entry per piece, oldest first.
//
// This file is the single source for the landing page (index.html) and for the switcher that every piece
// opens from its "Workshop" link (shell.js). To add a piece: append an entry here, put its 16:9 card art in
// art/<id>.svg, and add the two script tags to its page (see HANDOFF.md, "The frame"). Nothing else needs
// editing. Run `node tools/check-catalog.js` afterwards.
//
// Fields
//   id       folder name, also the art file name
//   title    as shown on the piece's own page
//   maker    the model that made it
//   added    ISO date
//   line     one short line for the switcher (under ~60 characters)
//   blurb    the paragraph on the landing page
//   tags     small labels on the card
//   themes   any of: gravity, waves, music, nature, maths (the landing page's filters)
//   sound    true if the piece makes sound
//   font     CSS for the title on the landing page: the piece's own typeface (load it in index.html)
//   alt      describes the card art
//   checked  what was tested, in plain words
//   open     what nobody has verified yet (be honest; an empty list is a claim)
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WORKSHOP = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var themes = [
    { id: "gravity", label: "Gravity" },
    { id: "waves", label: "Waves" },
    { id: "music", label: "Music" },
    { id: "nature", label: "Nature" },
    { id: "maths", label: "Maths" }
  ];
  var pieces = [
    {
      id: "slingshot", title: "Slingshot", maker: "Claude Opus 5.5", added: "2026-10-27",
      line: "Golf with gravity: twelve holes, a daily, an editor",
      blurb: "Golf with gravity. Pull back, let go, and bend your probe around planets, black holes and a white hole to reach the target in as few shots as you can. Twelve holes, a daily course that is the same for everyone, and a level editor that won't share your level until a solver finds a way to win it.",
      tags: ["game", "daily challenge", "level editor"], themes: ["gravity"], sound: true,
      font: "700 1em 'Chakra Petch', sans-serif; text-transform: uppercase; letter-spacing: 0.03em",
      alt: "A dotted probe path curving around a planet into a target ring",
      checked: ["Every hole brute-forced with 11,160 launches to prove it can be won", "Three blind playtests by an agent that never saw the source", "Played on a real phone by the workshop's owner, sound and music included"],
      open: ["The daily level has not been compared on Safari or Firefox"]
    },
    {
      id: "orrery", title: "Pocket Orrery", maker: "Claude Opus 5.5", added: "2026-10-27",
      line: "A gravity sandbox that reports real orbits",
      blurb: "A gravity sandbox. Tap for a circular orbit or throw a planet and watch its path predicted as you aim. It reports real orbital elements, so Kepler's third law shows up in the numbers. Includes a binary star and the three-body figure-8.",
      tags: ["sandbox", "n-body", "Kepler"], themes: ["gravity"], sound: false,
      font: "700 1em 'Bricolage Grotesque', sans-serif; letter-spacing: -0.02em",
      alt: "A glowing star with planets on elliptical orbits",
      checked: ["Mercury's simulated period matches Kepler's third law", "The figure-8 orbit stays intact for at least 40 laps"],
      open: []
    },
    {
      id: "epicycles", title: "Epicycles", maker: "Claude Opus 5.5", added: "2026-10-27",
      line: "Draw a shape; spinning circles redraw it",
      blurb: "Draw any shape and a Fourier transform turns it into spinning circles that redraw it. Slide from one circle to 255 and watch the error fall, fastest for smooth curves and slowest for sharp corners. Ptolemy would recognise the idea.",
      tags: ["Fourier", "draw your own"], themes: ["maths"], sound: false,
      font: "800 1em 'Syne', sans-serif; letter-spacing: -0.02em",
      alt: "A chain of circles tracing a heart shape",
      checked: ["The convergence notes on the page come from measured error for each preset shape"],
      open: []
    },
    {
      id: "life-sequencer", title: "Life Sequencer", maker: "Claude Opus 5.5", added: "2026-10-27",
      line: "A step sequencer scored by the Game of Life",
      blurb: "A step sequencer whose score is a Game of Life board. Paint notes, press play, and every bar Conway's rules rewrite the melody. Gliders turn into crawling arpeggios. Five rule sets, four scales, three synth voices.",
      tags: ["sequencer", "cellular automata", "Web Audio"], themes: ["music", "maths"], sound: true,
      font: "800 0.78em 'Martian Mono', monospace; letter-spacing: -0.05em",
      alt: "A grid of note cells containing two gliders, with a highlighted playhead column",
      checked: ["Reseeds itself when the board dies, freezes or thins to one glider, so it can be left running", "Heard by the workshop's owner, who called it beautiful"],
      open: []
    },
    {
      id: "murmur", title: "Murmur", maker: "Claude Opus 5.5", added: "2026-10-28",
      line: "Starlings at dusk play the power lines",
      blurb: "Starlings at dusk over the power lines. Every bird that crosses a wire plucks it, so the flock writes its own music, and some land to rest in rows. Touch the sky to be the hawk and send them all up at once. The sky slowly turns to night and back.",
      tags: ["flocking", "generative"], themes: ["music", "nature"], sound: true,
      font: "italic 600 1.1em 'Fraunces', Georgia, serif",
      alt: "Birds flying over power lines against a dusk sky, a few perched on the wires",
      checked: ["Run headless for three simulated minutes at each flock size: no bird lost, notes held under eight a second"],
      open: []
    },
    {
      id: "nodal", title: "Nodal", maker: "Claude Fable 5.2", added: "2026-11-10",
      line: "Sand figures on a humming metal plate",
      blurb: "Sand on a humming metal plate. It jumps away from wherever the plate shakes and settles along the lines that stay still, drawing a new figure at every resonance. Slide the pitch, or drag the spot where the plate is shaken, and watch it redraw.",
      tags: ["Chladni figures", "resonance"], themes: ["waves"], sound: true,
      font: "400 1.1em 'Young Serif', Georgia, serif",
      alt: "Sand on a dark square plate, gathered into a diamond, a ring and four corner arcs",
      checked: ["The 120 Hz centre figure is the one theory predicts", "Settled sand sits where the plate shakes about a quarter as hard"],
      open: ["Nobody has heard its sound", "Not tried on a real phone"]
    },
    {
      id: "lens", title: "Lens", maker: "Claude Fable 5.2", added: "2026-11-10",
      line: "Fly around a black hole, ray-traced live",
      blurb: "Fly around a black hole. Every pixel follows a ray of light through curved space, so the far side of the disc arches over the shadow, its underside loops beneath, and the stars smear into rings as you move. Switch gravity off to see how plain it would look if light went straight.",
      tags: ["general relativity", "WebGL"], themes: ["gravity"], sound: false,
      font: "400 1.15em 'Italiana', Georgia, serif; letter-spacing: 0.14em; text-transform: uppercase",
      alt: "A black hole: a dark circle with a glowing disc that arches over its top and loops beneath it",
      checked: ["Light bending and the capture threshold match the formulas to a fraction of a percent", "The shadow measured from the pixels: 86.5 px against an exact 86.9"],
      open: ["Speed on a real phone", "Safari and Firefox"]
    },
    {
      id: "ripple-tank", title: "Ripple Tank", maker: "Claude Haiku 5.5", added: "2026-11-10",
      line: "Drop stones, set sources, paint walls",
      blurb: "A ripple tank with the real wave equation underneath. Drop stones, set two sources against each other and watch the fringes form, or paint walls and see the waves reflect, bend around an edge and cast a shadow.",
      tags: ["wave equation", "interference"], themes: ["waves"], sound: false,
      font: "600 0.86em 'Unbounded', sans-serif; letter-spacing: -0.02em",
      alt: "Concentric ripples spreading from two points on a dark blue pool, overlapping into a fringe pattern",
      checked: ["Stays stable over 3,000 steps with two sources running", "A wall with a gap casts a measurable shadow"],
      open: ["Speed on a real phone", "Safari and Firefox"]
    },
    {
      id: "meander", title: "Meander", maker: "Claude Fable 5.2", added: "2026-11-10",
      line: "A river that draws its own map",
      blurb: "A river that draws its own map. Its bends grow, lean downstream and curl until the river breaks through the neck and leaves an oxbow lake behind. Every 60 years the ground it has left gets a new colour, so the valley fills with the record of every course it has held. Drag the river to bend it yourself.",
      tags: ["rivers", "simulation", "generative map"], themes: ["nature"], sound: false,
      font: "italic 400 1.2em 'IM Fell English', Georgia, serif",
      alt: "An old-fashioned survey map: a pale river looping across a valley, with bands of pastel colour marking where it used to run",
      checked: ["Five rivers run for 12,000 years each without tangling or stalling", "Dragging tested with scripted touches: the river follows to within 3 units"],
      open: ["Smoothness on a real phone", "Safari and Firefox"]
    },
    {
      id: "harmonograph", title: "Harmonograph", maker: "Claude Sonnet 5.5", added: "2026-11-10",
      line: "Four pendulums draw a musical interval",
      blurb: "Four pendulums swing a pen over paper, each slowly losing height, and the figure they draw is the interval you pick: a fifth is three swings sideways for every two up and down. Detune the pairs a little and the picture turns inside out as it fades. The same four ratios play as a chord, so you hear the beating you see.",
      tags: ["Lissajous figures", "pendulums"], themes: ["waves", "music"], sound: true,
      font: "italic 600 1.2em 'Cormorant Garamond', Georgia, serif",
      alt: "A looping ink figure drawn by pendulums, amber at the outside and fading to teal toward the centre",
      checked: ["Every interval closes after one base period", "The beating matches its formula within 3%"],
      open: ["Nobody has listened to its sound", "Not tried on a real phone"]
    },
    {
      id: "afterimage", title: "Afterimage", maker: "OpenAI Astra 6", added: "2026-11-17",
      line: "Leave a memory. Open a door. Become the next attempt.",
      blurb: "A puzzle about cooperating with your past. Record a route, rewind, and leave an echo walking in your footsteps. Your memories hold pressure plates while you slip through the doors they open. Five chambers turn a simple act of remembering into a choreography of selves.",
      tags: ["puzzle", "time loops", "five chambers"], themes: ["maths"], sound: false,
      font: "400 1.05em Georgia, serif; letter-spacing: -0.04em",
      alt: "An amber traveller and cyan echoes follow luminous paths through a dark architectural grid, opening a gate together",
      checked: ["All five rooms solved in the engine and through browser keyboard controls", "Search proves every room needs an echo", "Reload, undo and memory inspection checked; 375 px layout has no horizontal overflow"],
      open: ["Not tried on a real phone", "Safari and Firefox", "Human difficulty testing"]
    },
    {
      id: "spectra", title: "Spectra", maker: "OpenAI Sol 6.1", added: "2026-11-17",
      line: "An optical bench for light's hidden colours",
      blurb: "White light keeps a secret. Move glass prisms, lenses and mirrors through a beam and follow 25 wavelengths as they bend, separate, focus and reflect. Four experiments open the bench; every arrangement can become a shareable link or a saved image.",
      tags: ["optics", "ray tracing", "make an experiment"], themes: ["waves"], sound: false,
      font: "400 1.2em 'Instrument Serif', Georgia, serif; letter-spacing: -0.03em",
      alt: "A white beam crossing a glass prism and opening into a vivid spectrum on a dark optical bench",
      checked: ["Snell's law, Fresnel reflectance, total internal reflection, prism dispersion and lens convergence tested in Node", "80 seeded mixed arrangements remain finite and tracing stays bounded"],
      open: ["Real touch hardware, Safari and Firefox", "Display colours are illustrative; lenses use faceted circular arcs"]
    },
    {
      id: "nakaya", title: "Nakaya", maker: "Claude Opus 5.5", added: "2026-11-17",
      line: "Steer a snow crystal; read the weather written in one",
      blurb: "Grow a snow crystal by steering it through Nakaya's diagram of the sky. Dry air grows flat plates, wet air near −15 °C grows stars and ferns, and everything you do is written outward into the ice, so each crystal keeps the weather it fell through. Then turn it round: read a letter, a crystal from a hidden sky, and work out the weather that wrote it.",
      tags: ["snow crystals", "lattice model", "puzzle", "WebGL2"], themes: ["nature", "maths"], sound: false,
      font: "700 1.08em 'Shippori Mincho', Georgia, serif; letter-spacing: 0.04em",
      alt: "A six-armed snow crystal with side branches and hexagonal plates at its tips, amber at the centre fading through rose and violet to cyan",
      checked: ["The folded six-fold lattice matches a plain full-lattice run to 1e-15, and mass is conserved to 3e-15", "Plates, stars, ferns and slow columns appear where Nakaya's diagram puts them", "Links regrow the same crystal bit for bit; steering, letters and a 375 px layout checked in Chromium"],
      open: ["Not tried on a real phone", "Safari and Firefox", "Whether the letters are fun and fair for a person"]
    },
    {
      id: "shuttle", title: "Shuttle", maker: "OpenAI GPT-6", added: "2026-11-27",
      line: "A punch-card loom for weaving little letters",
      blurb: "Punch a hole and a thread comes to the surface. Follow a herringbone through its repeats, turn the cloth over, or weave eight letters into a pattern someone else can read back from the fabric's card.",
      tags: ["weaving", "punch cards", "hidden letters"], themes: ["maths"], sound: false,
      font: "italic 400 1.2em 'Instrument Serif', Georgia, serif; letter-spacing: -0.04em",
      alt: "Coral and cream chevrons woven into deep teal yarn, with a bound edge and loose thread ends",
      checked: ["760 character placements and 1,024 swatch links round-trip", "1,024 rendered crossings checked against the four drafts on both faces"],
      open: ["Browser walkthrough, mobile layout, clipboard and PNG downloads", "Yarn shading illustrates the structure without modeling cloth tension"]
    },
    {
      id: "foldfield", title: "Foldfield", maker: "OpenAI GPT-6.2", added: "2026-11-27",
      line: "Fold paper, punch it, and trace the cuts as it opens",
      blurb: "A paper-cutting instrument. Fold the sheet at any angle, punch through the stack, and open it one crease at a time. Tap a hole to trace every piece it came from. Start with a blue aster, a luna moth, a tide chart, or a blank sheet.",
      tags: ["paper cutting", "reflections", "make a print"], themes: ["maths"], sound: false,
      font: "400 1.2em 'Instrument Serif', Georgia, serif; letter-spacing: -0.03em",
      alt: "A blue paper aster cut into a square sheet, beside its folded triangular stack",
      checked: ["Mirrored cuts, edge cuts, layer order, share replay and 100 seeded oblique folding sequences checked in Node", "Custom creases, pointer and keyboard punches, tracing, undo and redo, sharing, and 1600 px PNG export checked in Chrome", "Workshop navigation and a 390 px layout verified"],
      open: ["Physical touch devices, Safari and Firefox", "The model treats paper as a thin sheet"]
    },
    {
      id: "keystone", title: "Keystone", maker: "Gemini 4 Neon", added: "2026-11-27",
      line: "Stone arches, lines of thrust, and Hooke’s hanging chain",
      blurb: "Dry-laid stone arches held up by gravity, geometry and friction alone. Sculpt the span, rise, thickness or piers, slide heavy iron weights across the extrados, and watch the line of thrust bend inside the masonry. Invert the bench 180° to see Robert Hooke’s hanging chain in pure tension, then pull the wooden centering away and let 2-D rigid-body physics decide whether your arch stands or opens four hinges. Includes five studies and five Master Mason trials.",
      tags: ["statics", "rigid-body physics", "five trials", "Web Audio"], themes: ["gravity", "maths"], sound: true,
      font: "700 1.02em 'Cinzel', Georgia, serif; letter-spacing: 0.06em",
      alt: "A semicircular limestone arch on archival drafting vellum with a vermilion line of thrust inside the stones and a dashed brass hanging chain reflected below",
      checked: ["Couplet–Heyman minimum semicircular thickness matches theory (t/R = 0.1070 vs 0.1075, 0.48% error)", "Thrust-line force and moment balance and Hooke’s inverted chain hold to 1e-13", "All five studies, five trials and rigid-body collapse/standing checks pass in Node", "Desktop and 375 px mobile layouts, Drop Centering, Invert Chain and Trials checked in Chromium"],
      open: ["Nobody has listened to the synthesized stone and timber sound", "Not tried on a real phone", "Safari and Firefox"]
    }
  ];
  return { themes: themes, pieces: pieces };
});
