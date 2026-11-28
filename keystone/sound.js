// Keystone synthesized acoustic engine (Web Audio API):
// dry limestone clacks, wooden centering release, brass chain inversion shimmer, and trial chime.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KeystoneSound = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  function createSound() {
    var ctx = null;
    var noiseBuf = null;
    var enabled = false;
    var lastClack = 0;

    function ensure() {
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        // 0.25 s white noise buffer for stone clicks and timber release
        var len = Math.floor(ctx.sampleRate * 0.25);
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        var data = noiseBuf.getChannelData(0);
        for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === "suspended") ctx.resume().catch(function () {});
      return ctx;
    }

    function setEnabled(on) {
      enabled = !!on;
      if (enabled) ensure();
    }

    function isEnabled() { return enabled; }

    function clack(impulse, mass) {
      if (!enabled) return;
      var c = ensure();
      if (!c) return;
      var now = c.currentTime;
      if (now - lastClack < 0.028) return; // cap density so a collapse sounds crisp, not muddy
      lastClack = now;

      var gainVal = Math.min(0.45, Math.max(0.03, Math.sqrt(Math.max(0, impulse)) * 0.085));
      // Larger limestone blocks ring slightly deeper
      var baseFreq = Math.max(260, Math.min(1150, 760 / Math.pow(Math.max(0.3, mass || 1), 0.28)));
      baseFreq *= 0.92 + Math.random() * 0.16;

      // 1. Sharp stone click (bandpass noise)
      var src = c.createBufferSource();
      src.buffer = noiseBuf;
      var bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.setValueAtTime(baseFreq * 2.1, now);
      bp.Q.setValueAtTime(3.2, now);
      var ng = c.createGain();
      ng.gain.setValueAtTime(gainVal * 0.85, now);
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.045);
      src.connect(bp); bp.connect(ng); ng.connect(c.destination);
      src.start(now);
      src.stop(now + 0.055);

      // 2. Short limestone modal resonance
      var osc = c.createOscillator();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.88, now + 0.07);
      var og = c.createGain();
      og.gain.setValueAtTime(gainVal * 0.45, now);
      og.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);
      osc.connect(og); og.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    }

    function dropTimber() {
      if (!enabled) return;
      var c = ensure();
      if (!c) return;
      var now = c.currentTime;
      var osc = c.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(145, now);
      osc.frequency.exponentialRampToValueAtTime(62, now + 0.16);
      var g = c.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g); g.connect(c.destination);
      osc.start(now); osc.stop(now + 0.2);

      var src = c.createBufferSource();
      src.buffer = noiseBuf;
      var lp = c.createBiquadFilter();
      lp.type = "bandpass";
      lp.frequency.setValueAtTime(420, now);
      lp.Q.setValueAtTime(1.8, now);
      var ng = c.createGain();
      ng.gain.setValueAtTime(0.14, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      src.connect(lp); lp.connect(ng); ng.connect(c.destination);
      src.start(now); src.stop(now + 0.12);
    }

    function invertChain() {
      if (!enabled) return;
      var c = ensure();
      if (!c) return;
      var now = c.currentTime;
      var notes = [392, 587.33];
      for (var i = 0; i < notes.length; i++) {
        var t = now + i * 0.055;
        var osc = c.createOscillator();
        osc.type = "sine";
        osc.frequency.setValueAtTime(notes[i], t);
        var g = c.createGain();
        g.gain.setValueAtTime(0.08, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.35);
        osc.connect(g); g.connect(c.destination);
        osc.start(t); osc.stop(t + 0.37);
      }
    }

    function trialSolved() {
      if (!enabled) return;
      var c = ensure();
      if (!c) return;
      var now = c.currentTime;
      var chord = [293.66, 440.0, 587.33, 739.99];
      for (var i = 0; i < chord.length; i++) {
        var t = now + i * 0.075;
        var osc = c.createOscillator();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(chord[i], t);
        var g = c.createGain();
        g.gain.setValueAtTime(0.09, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.65);
        osc.connect(g); g.connect(c.destination);
        osc.start(t); osc.stop(t + 0.7);
      }
    }

    return {
      setEnabled: setEnabled,
      isEnabled: isEnabled,
      clack: clack,
      dropTimber: dropTimber,
      invertChain: invertChain,
      trialSolved: trialSolved
    };
  }

  return { createSound: createSound };
});
