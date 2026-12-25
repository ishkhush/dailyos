/* Retro mockup: original intro score, foley and the UI sound kit, synthesized live with
   WebAudio (no audio files; the repo's .gitignore bans them). 96 BPM, F minor.
     b0–5.5   console-menu ambient: detuned-saw pad through an opening filter, FM glass
              bells, rising sub, noise riser. Hard cut at b5.5 for half a beat of air.
     b6       BOOM + the drop: synthesized boom-bap kit, FM e-piano, round bass, crackle.
     b10.9    tape-stop: the band winds down; only room tone while Ish says his line.
     return   the beat drops back in as he jumps into the player card, then fades.
   Everything is scheduled up front against AudioContext.currentTime; intro.js reads the
   same clock, so heaves land on beats and the BOOM is the drop.
   The AudioContext is shared with the rest of the mockup, so stop() fades and disconnects
   but never closes it. */
(function () {
  'use strict';
  const BPM = 96, BEAT = 60 / BPM, SIX = BEAT / 4;
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  // Chords: bass root, pad voicing, bell arpeggio tones, e-piano voicing (MIDI).
  const CH = {
    Fm9: { root: 41, pad: [56, 60, 63, 67], arp: [80, 84, 87, 89, 91], ep: [56, 60, 63, 67] },
    Db9: { root: 37, pad: [53, 56, 60, 63], arp: [77, 80, 84, 85, 87], ep: [53, 56, 60, 63] },
    Eb9: { root: 39, pad: [55, 58, 63, 65], arp: [79, 82, 87, 89, 91], ep: [55, 58, 62, 65] },
    Cm7: { root: 36, pad: [55, 58, 63, 67], arp: [79, 82, 84, 87, 91], ep: [55, 58, 63, 67] },
  };

  // The score's noise, reverb and vinyl-crackle buffers: generated once per AudioContext and kept on it
  // (they were rebuilt on every start, about 640,000 random samples on the main thread right as the intro
  // began, a visible hitch). prime(ac) builds them ahead, during Replay's short hold.
  const noiseOf = ac => ac.__retroNoise || (ac.__retroNoise = (() => { const b = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; })());
  const verbOf = ac => ac.__retroVerb || (ac.__retroVerb = (() => {
    const len = (ac.sampleRate * 2.4) | 0, b = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.8); }
    return b;
  })());
  const crackleOf = ac => ac.__retroCrackle || (ac.__retroCrackle = (() => {
    const len = ac.sampleRate * 4, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.012;
    for (let k = 0; k < 90; k++) { const p = (Math.random() * len) | 0, a = (Math.random() < 0.15 ? 0.9 : 0.35) * (Math.random() < 0.5 ? -1 : 1); for (let j = 0; j < 24 && p + j < len; j++) d[p + j] += a * Math.exp(-j / 4); }
    return b;
  })());
  const prime = ac => { if (ac) { noiseOf(ac); verbOf(ac); crackleOf(ac); } };

  // Shared building blocks for one AudioContext + an output node.
  function kit(ac, out) {
    const noiseBuf = noiseOf(ac);
    const noise = (t, dur) => { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05); return s; };
    const osc = (type, f, t, dur) => { const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); o.stop(t + dur + 0.05); return o; };
    const filt = (type, f, q = 0.7) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    const amp = (t, peak, attack, decay, floor = 0.0001) => {
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(floor, t + attack + decay);
      return g;
    };
    const softClip = ac.createWaveShaper(); softClip.curve = (() => { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); } return c; })();
    softClip.connect(out);
    const verb = ac.createConvolver();
    verb.buffer = verbOf(ac);
    const verbOut = ac.createGain(); verbOut.gain.value = 0.3;
    const verbLP = filt('lowpass', 4200);
    verb.connect(verbLP).connect(verbOut).connect(out);
    const send = (node, amt) => { const g = ac.createGain(); g.gain.value = amt; node.connect(g).connect(verb); };
    function bell(t, m, v = 0.5, dest = out) {
      const f = mtof(m), car = osc('sine', f, t, 1.8), mod = osc('sine', f * 3.5, t, 1.8), mg = ac.createGain();
      mg.gain.setValueAtTime(f * 2.2 * v, t); mg.gain.exponentialRampToValueAtTime(f * 0.04 + 1, t + 0.9);
      mod.connect(mg).connect(car.frequency);
      const g = amp(t, 0.16 * v, 0.004, 1.6); car.connect(g).connect(dest); send(g, 0.4);
    }
    function whoosh(t, dur = 0.35, v = 1, f0 = 380, f1 = 2400) {
      const bp = filt('bandpass', f0, 1.4); bp.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.22 * v, t + dur * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      noise(t, dur).connect(bp).connect(g).connect(out);
    }
    return { noise, osc, filt, amp, softClip, send, bell, whoosh };
  }

  function create(ac, opts = {}) {
    const now = () => ac.currentTime;
    const out = ac.createGain(); out.gain.value = 0.0001;
    const mute = ac.createGain(); mute.gain.value = 1;
    const vol = ac.createGain(); vol.gain.value = opts.volume == null ? 1 : opts.volume;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 3.5; comp.attack.value = 0.008; comp.release.value = 0.22;
    // Master ceiling: the compressor alone let random-noise peaks reach 1.1. Clean below .85, then a
    // tanh knee that never passes .99. The curve covers ±2 (gain ½ in, ×2 out), so loud peaks round off.
    const ceilIn = ac.createGain(), ceil = ac.createWaveShaper(), ceilOut = ac.createGain();
    ceilIn.gain.value = 0.5; ceilOut.gain.value = 2;
    ceil.curve = (() => { const n = 2049, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1) * 2 - 1) * 2, a = Math.abs(x), y = a <= .85 ? a : .85 + .14 * Math.tanh((a - .85) / .14); c[i] = Math.sign(x) * y / 2; } return c; })();
    out.connect(mute).connect(vol).connect(comp).connect(ceilIn).connect(ceil).connect(ceilOut).connect(ac.destination);
    const { noise, osc, filt, amp, softClip, send, bell, whoosh } = kit(ac, out);

    const crackleBuf = crackleOf(ac);

    // Dotted-eighth delay for the bells.
    const dly = ac.createDelay(1.5); dly.delayTime.value = BEAT * 0.75;
    const fb = ac.createGain(); fb.gain.value = 0.36;
    const dlp = filt('lowpass', 3000);
    dly.connect(dlp).connect(fb).connect(dly);
    const dOut = ac.createGain(); dOut.gain.value = 0.42; dlp.connect(dOut).connect(out); send(dOut, 0.5);
    const bellBus = ac.createGain(); bellBus.connect(out); bellBus.connect(dly); send(bellBus, 0.55);
    const padFilter = filt('lowpass', 380, 0.8);
    const padBus = ac.createGain(); padBus.connect(padFilter).connect(out); send(padFilter, 0.6);
    // The band (drums, bass, keys) has its own bus so the tape-stop can wind it down.
    const band = ac.createGain(); band.connect(out);
    const bandClip = ac.createWaveShaper(); bandClip.curve = softClip.curve; bandClip.connect(band);

    // ── instruments ──
    function pad(t, notes, dur, release = 1.4, level = 0.05) {
      for (const m of notes) for (const det of [-7, 7]) {
        const o = osc('sawtooth', mtof(m), t, dur + release); o.detune.value = det;
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(level, t + Math.min(0.8, dur * 0.4)); g.gain.setValueAtTime(level, t + dur);
        g.gain.linearRampToValueAtTime(0.0001, t + dur + release);
        o.connect(g).connect(padBus);
      }
    }
    function kick(t, v = 1, dest = bandClip) {
      const o = osc('sine', 160, t, 0.5); o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
      o.connect(amp(t, 0.95 * v, 0.002, 0.42)).connect(dest);
      noise(t, 0.02).connect(filt('highpass', 4000)).connect(amp(t, 0.12 * v, 0.001, 0.015)).connect(band);
    }
    function snare(t, v = 1) {
      const n = noise(t, 0.3), g = amp(t, 0.42 * v, 0.001, 0.2);
      n.connect(filt('bandpass', 1900, 0.8)).connect(g).connect(band); send(g, 0.28);
      osc('triangle', 185, t, 0.15).connect(amp(t, 0.32 * v, 0.001, 0.09)).connect(band);
    }
    function hat(t, v = 1, open = false) { noise(t, open ? 0.35 : 0.08).connect(filt('highpass', 7600)).connect(amp(t, 0.16 * v, 0.001, open ? 0.28 : 0.045)).connect(band); }
    const bassOsc = [];
    function bass(t, m, dur, v = 1) {
      const f = mtof(m), g = ac.createGain(), lp = filt('lowpass', 680);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42 * v, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.25 * v, t + 0.25); g.gain.setValueAtTime(0.25 * v, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
      const a = osc('triangle', f, t, dur + 0.1), b = osc('sine', f, t, dur + 0.1); a.connect(lp); b.connect(lp); bassOsc.push({ t, end: t + dur, a, b });
      lp.connect(g).connect(bandClip);
    }
    const tremolo = ac.createGain(); tremolo.gain.value = 0.85;
    const lfo = ac.createOscillator(); lfo.frequency.value = 4.6; const lfoG = ac.createGain(); lfoG.gain.value = 0.15; lfo.connect(lfoG).connect(tremolo.gain); lfo.start();
    tremolo.connect(band); send(tremolo, 0.22);
    const epOsc = [];
    function epiano(t, notes, dur, v = 0.6) {
      for (const m of notes) {
        const f = mtof(m), car = osc('sine', f, t, dur + 0.6), mod = osc('sine', f, t, dur + 0.6), mg = ac.createGain();
        mg.gain.setValueAtTime(f * 1.3 * v, t); mg.gain.exponentialRampToValueAtTime(f * 0.12, t + 0.6);
        mod.connect(mg).connect(car.frequency);
        const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.085 * v, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.035 * v, t + 0.9); g.gain.setValueAtTime(0.035 * v, t + dur); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.45);
        car.connect(g).connect(tremolo); epOsc.push({ t, end: t + dur + 0.6, car, mod });
      }
    }
    // ── foley ──
    function step(t, v = 1) {
      noise(t, 0.12).connect(filt('lowpass', 520)).connect(amp(t, 0.5 * v, 0.003, 0.09)).connect(out);
      noise(t, 0.03).connect(filt('highpass', 3200)).connect(amp(t, 0.08 * v, 0.001, 0.016)).connect(out);
    }
    function rustle(t, v = 1, len = 0.22) { noise(t, len + 0.1).connect(filt('bandpass', 2900, 0.9)).connect(amp(t, 0.12 * v, 0.04, len)).connect(out); }
    function clunk(t) {
      osc('sine', 72, t, 0.4).connect(amp(t, 0.6, 0.002, 0.3)).connect(out);
      for (const [f, a] of [[431, 0.07], [1187, 0.05], [1873, 0.035]]) { const g = amp(t, a, 0.001, 0.38); osc('sine', f, t, 0.45).connect(g).connect(out); send(g, 0.4); }
      noise(t, 0.08).connect(filt('lowpass', 1200)).connect(amp(t, 0.3, 0.001, 0.05)).connect(out);
    }
    function scrape(t, dur, v = 1) {
      const g = ac.createGain(), steps = Math.max(2, Math.round(dur / 0.022));
      g.gain.setValueAtTime(0.0001, t);
      for (let k = 0; k < steps; k++) { const env = Math.exp(-k / steps * 1.6); g.gain.setValueAtTime(0.55 * v * env * (0.35 + 0.65 * Math.random()), t + k * 0.022); }
      g.gain.setValueAtTime(0.0001, t + dur);
      noise(t, dur).connect(filt('bandpass', 760, 1.3)).connect(g).connect(out); send(g, 0.2);
      const r = osc('sawtooth', 48, t, dur); r.connect(filt('lowpass', 170)).connect(amp(t, 0.22 * v, 0.02, dur)).connect(out);
      const sp = ac.createGain(); sp.gain.setValueAtTime(0, t);
      for (let k = 0; k < steps; k++) sp.gain.setValueAtTime(Math.random() < 0.3 ? 0.14 * v * Math.exp(-k / steps * 2) : 0, t + k * 0.022);
      sp.gain.setValueAtTime(0, t + dur);
      noise(t, dur).connect(filt('highpass', 5200)).connect(sp).connect(out);
    }
    // A heave lands, or a body hits the floor.
    function thud(t, v = 1) {
      const o = osc('sine', 92, t, 0.4); o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      o.connect(amp(t, 1.0 * v, 0.003, 0.34)).connect(softClip);
      noise(t, 0.12).connect(filt('lowpass', 700)).connect(amp(t, 0.45 * v, 0.002, 0.1)).connect(out);
    }
    function boom(t) {
      const sub = osc('sine', 120, t, 2.2); sub.frequency.exponentialRampToValueAtTime(34, t + 0.6);
      sub.connect(amp(t, 0.8, 0.003, 2.0)).connect(softClip);
      const c = amp(t, 0.42, 0.002, 2.2); noise(t, 2.4).connect(filt('highpass', 2600)).connect(c).connect(out); send(c, 0.7);
      noise(t, 0.4).connect(filt('lowpass', 900)).connect(amp(t, 0.9, 0.002, 0.26)).connect(out);
      kick(t, 1, softClip);
    }
    // A fingertip on the glass: a bright ping and a tiny crack.
    function tink(t) {
      for (const [f, a, d] of [[2637, 0.09, 0.5], [3951, 0.05, 0.35], [5274, 0.03, 0.22]]) { const g = amp(t, a, 0.001, d); osc('sine', f, t, d + 0.05).connect(g).connect(out); send(g, 0.5); }
      noise(t, 0.05).connect(filt('highpass', 6000)).connect(amp(t, 0.12, 0.001, 0.03)).connect(out);
      noise(t + 0.03, 0.12).connect(filt('bandpass', 3400, 2)).connect(amp(t + 0.03, 0.05, 0.002, 0.1)).connect(out);
    }
    function chime(t, soft = false) { bell(t, 84, soft ? 0.5 : 0.85, bellBus); bell(t + 0.09, 89, soft ? 0.5 : 0.85, bellBus); if (!soft) osc('square', 1046.5, t, 0.08).connect(filt('lowpass', 2400)).connect(amp(t, 0.04, 0.002, 0.06)).connect(out); }
    // Tape-stop: every band oscillator still sounding bends down two octaves and the bus dies.
    function tapeStop(t, dur = 0.42) {
      for (const o of bassOsc) if (o.t <= t && o.end > t) for (const x of [o.a, o.b]) { x.frequency.setValueAtTime(x.frequency.value || 60, t); x.frequency.exponentialRampToValueAtTime(14, t + dur); }
      for (const o of epOsc) if (o.t <= t && o.end > t) { o.car.frequency.cancelScheduledValues(t); o.car.frequency.setValueAtTime(o.car.frequency.value || 300, t); o.car.frequency.exponentialRampToValueAtTime(40, t + dur); }
      lfo.frequency.setValueAtTime(4.6, t); lfo.frequency.linearRampToValueAtTime(0.5, t + dur);
      band.gain.setValueAtTime(1, t); band.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const o = osc('sawtooth', 220, t, dur); o.frequency.exponentialRampToValueAtTime(30, t + dur);
      o.connect(filt('lowpass', 900)).connect(amp(t, 0.12, 0.005, dur)).connect(out);
    }

    // ── the score ──
    // lineBeats: how long Ish's line lasts (in beats); the beat returns after it.
    const events = [];
    function scheduleIntro(t0, { lineAt = 11, lineBeats = 2 } = {}) {
      const at = b => t0 + b * BEAT, ev = (name, b) => events.push({ name, b, t: at(b) });
      const lineEnd = lineAt + lineBeats, back = Math.ceil((lineEnd + 0.3) * 2) / 2, end = back + 8;
      out.gain.cancelScheduledValues(t0 - 0.05); out.gain.setValueAtTime(0.0001, t0 - 0.03); out.gain.linearRampToValueAtTime(0.72, t0);
      out.gain.setValueAtTime(0.72, at(back + 4)); out.gain.linearRampToValueAtTime(0.0001, at(end));

      chime(at(0)); ev('start', 0);
      // Ambient: pads open up toward the cut, sub rises, bells drift on eighths.
      padFilter.frequency.setValueAtTime(380, at(0)); padFilter.frequency.exponentialRampToValueAtTime(2600, at(5.4));
      pad(at(0.1), CH.Fm9.pad, BEAT * 1.9, 0.9); pad(at(2), CH.Db9.pad, BEAT * 2, 0.9); pad(at(4), CH.Eb9.pad, BEAT * 1.45, 0.05);
      const drone = ac.createGain(); drone.gain.setValueAtTime(0.0001, at(0)); drone.gain.linearRampToValueAtTime(0.2, at(5.45)); drone.gain.linearRampToValueAtTime(0.0001, at(5.5));
      osc('sine', mtof(29), at(0), BEAT * 5.6).connect(drone); osc('sine', mtof(41), at(0), BEAT * 5.6).connect(drone); drone.connect(softClip);
      const ord = [0, 2, 1, 3, 2, 4, 3, 1];
      for (let k = 0, b = 0.5; b < 5.5; b += 0.5, k++) { const c = b < 2 ? CH.Fm9 : b < 4 ? CH.Db9 : CH.Eb9; bell(at(b), c.arp[ord[k % 8]], 0.3 + 0.25 * ((k % 4) === 0), bellBus); }
      const rise = ac.createGain(); rise.gain.setValueAtTime(0.0001, at(3.5)); rise.gain.linearRampToValueAtTime(0.17, at(5.45)); rise.gain.linearRampToValueAtTime(0.0001, at(5.5));
      const rbp = filt('bandpass', 300, 3.5); rbp.frequency.setValueAtTime(300, at(3.5)); rbp.frequency.exponentialRampToValueAtTime(6500, at(5.45));
      noise(at(3.5), BEAT * 2.1).connect(rbp).connect(rise).connect(out);

      // Foley, locked to the choreography in intro.js.
      rustle(at(0.15), 0.9);
      for (const b of [0.42, 0.64, 0.86, 1.08, 1.3]) step(at(b), 0.7);
      clunk(at(1.5)); ev('grab', 1.5);
      for (const b of [2.1, 2.45, 2.8]) step(at(b), 0.8);
      for (const hb of [3, 4.5]) {
        rustle(at(hb - 0.25), 1, 0.22); thud(at(hb), 1); scrape(at(hb), BEAT * 0.9, 1); step(at(hb + 0.05), 1.1); step(at(hb + 0.5), 0.7); step(at(hb + 0.95), 0.6);
        padBus.gain.setValueAtTime(1, at(hb) - 0.01); padBus.gain.linearRampToValueAtTime(0.32, at(hb) + 0.02); padBus.gain.linearRampToValueAtTime(1, at(hb + 0.7));
        ev('heave', hb);
      }
      whoosh(at(5.5), BEAT * 0.4, 1); scrape(at(5.5), BEAT * 0.4, 0.8); rustle(at(5.6), 1.2, 0.3); thud(at(5.9), 0.9); ev('fall', 5.9);

      // BOOM + drop (one bar and a bit), kip-up foley, the walk to the glass.
      boom(at(6)); ev('boom', 6);
      const cr = ac.createBufferSource(); cr.buffer = crackleBuf; cr.loop = true;
      const crG = ac.createGain(); crG.gain.value = 0.6; cr.connect(filt('bandpass', 2300, 0.6)).connect(crG).connect(out); cr.start(at(6)); cr.stop(at(end + 0.5));
      const groove = (b0, chord, beats, first = true) => {
        const c = CH[chord], t = s => at(b0) + s * SIX + (s % 2 ? SIX * 0.18 : 0), S = Math.round(beats * 4);
        for (const s of [0, 7, 10]) if (s < S && (first || s)) kick(t(s), s === 0 ? 1 : 0.8);
        for (const s of [4, 12]) if (s < S) snare(t(s), 1); if (S > 15) snare(t(15), 0.22);
        for (let s = 0; s < S; s += 2) hat(t(s), s % 4 === 0 ? 0.55 : 0.32, s === 14);
        bass(t(0), c.root, BEAT * Math.min(1.4, beats), 1); if (S > 7) bass(t(7), c.root, BEAT * 0.6, 0.85); if (S > 10) bass(t(10), c.root + 7, BEAT * 0.8, 0.8); if (S > 14) bass(t(14), c.root + 12, BEAT * 0.4, 0.7);
        epiano(t(0), c.ep, BEAT * Math.min(2.4, beats), 0.75); if (S > 10) epiano(t(10), c.ep, BEAT * 1.4, 0.45);
        pad(at(b0), c.pad, BEAT * Math.min(3.9, beats), 0.8, 0.022);
        for (const s of [3, 9, 13]) if (s < S) bell(t(s), c.arp[s % 5], 0.22, bellBus);
      };
      band.gain.setValueAtTime(1, at(6));
      groove(6, 'Fm9', 4, false); groove(10, 'Db9', 0.9);
      whoosh(at(6.8), BEAT * 0.5, 0.9); rustle(at(6.9), 1, 0.3); thud(at(7.45), 0.8); step(at(7.5), 0.9); step(at(7.75), 0.7);
      for (let b = 8.1; b < 10.3; b += 0.5) step(at(b), 0.75 + 0.1 * Math.min(1, (b - 8) / 2));
      tink(at(10.75)); ev('tink', 10.75);
      tapeStop(at(10.86)); ev('tapestop', 10.86);
      ev('line', lineAt);

      // The beat returns as he jumps into the card.
      band.gain.setValueAtTime(0.0001, at(back) - 0.02); band.gain.linearRampToValueAtTime(1, at(back) + 0.01);
      lfo.frequency.setValueAtTime(4.6, at(back));
      whoosh(at(back), BEAT * 0.8, 1, 300, 3200); ev('return', back);
      groove(back, 'Eb9', 4, true); groove(back + 4, 'Cm7', 4, true);
      bell(at(back + 1), 96, 0.4, bellBus);
      return { events, lineEnd, back, end };
    }

    let stopped = false;
    return {
      ac, events, BEAT,
      scheduleIntro,
      chime: () => { const t = now() + 0.02; out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(0.8, t); chime(t, true); out.gain.setValueAtTime(0.8, t + 1.5); out.gain.linearRampToValueAtTime(0.0001, t + 2.5); },
      setMuted(m) { mute.gain.setTargetAtTime(m ? 0 : 1, now(), 0.04); },
      setVolume(v) { vol.gain.setTargetAtTime(v, now(), 0.05); },
      stop(fade = 0.4) {
        if (stopped) return; stopped = true;
        const t = now(); out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), t); out.gain.linearRampToValueAtTime(0.0001, t + fade);
        setTimeout(() => { try { comp.disconnect(); lfo.stop(); } catch (e) { /* already gone */ } }, (fade + 0.3) * 1000);
      },
    };
  }

  // ── UI sound kit: the menu sounds of the Retro world (same palette as the score). ──
  function ui(ac) {
    const out = ac.createGain(); out.gain.value = 1;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 3;
    out.connect(comp).connect(ac.destination);
    const { noise, osc, filt, amp, bell, whoosh } = kit(ac, out);
    const blip = (t, f, dur, v, type = 'square') => osc(type, f, t, dur).connect(filt('lowpass', 3200)).connect(amp(t, v, 0.002, dur)).connect(out);
    // ── metal and paper (round 7 2b) ──
    // A stamped steel dog tag: plate-like mode ratios, each mode a sine with its own exponential decay
    // (tau), higher modes shorter and quieter. amp() ramps peak → 0.0001, so its length = tau · ln(peak / 0.0001).
    const PLATE = [[1, 0.082, 1], [1.47, 0.07, 0.7], [1.83, 0.055, 0.55], [2.61, 0.04, 0.35], [3.93, 0.03, 0.2]];
    const TAG_F0 = 1760, PENTA = [0, 2, 4, 7, 9, 12];
    const jit = (x, r) => x * (1 + (Math.random() * 2 - 1) * r);
    const strike = (t, f0, v = 1, damp = 1) => {
      const f = jit(f0, 0.015), lv = jit(v, 0.1);
      for (const [r, tau, a] of PLATE) {
        const fr = f * r; if (fr > 11000) continue;
        const pk = 0.05 * lv * a, len = tau * damp * Math.log(pk / 0.0001);
        osc('sine', fr, t, len).connect(amp(t, pk, 0.0008, len)).connect(out);
      }
      noise(t, 0.004).connect(filt('highpass', 3000)).connect(amp(t, 0.07 * lv, 0.0003, 0.003)).connect(out); // the contact click
    };
    // Bead chain: n tiny ticks spread over `span` s, random (mostly small) energies.
    const chain = (t, n, span, v = 1) => {
      for (let i = 0; i < n; i++) {
        const d = t + Math.random() * span, e = Math.pow(Math.random(), 2.2);
        noise(d, 0.006).connect(filt('bandpass', 5000 + Math.random() * 3000, 2.5)).connect(amp(d, (0.012 + 0.03 * e) * v, 0.0004, 0.005)).connect(out);
      }
    };
    // Paper: a flick is a short band-passed noise burst; crinkle = micro-clicks with power-law energies.
    const flick = (t, f, v) => noise(t, 0.025).connect(filt('bandpass', f, 0.8)).connect(amp(t, v, 0.0015, 0.02)).connect(out);
    const crinkle = (t, n, span, up = 1) => {
      for (let i = 0; i < n; i++) {
        const d = t + Math.random() * span, e = Math.pow(Math.random(), 2.5);
        noise(d, 0.004).connect(filt('bandpass', (3000 + Math.random() * 3000) * up, 1.6)).connect(amp(d, 0.02 + 0.06 * e, 0.0003, 0.003)).connect(out);
      }
    };
    const S = {
      tick(t) { blip(t, 1568, 0.03, 0.05); },
      confirm(t) { blip(t, 1046.5, 0.06, 0.07); blip(t + 0.055, 1568, 0.09, 0.07); },
      back(t) { blip(t, 784, 0.05, 0.06); blip(t + 0.05, 523.3, 0.08, 0.06); },
      toggle(t) { blip(t, 1318.5, 0.04, 0.06, 'triangle'); },
      error(t) { blip(t, 196, 0.09, 0.09, 'sawtooth'); blip(t + 0.1, 174.6, 0.12, 0.09, 'sawtooth'); },
      water(t) { const o = osc('sine', 520, t, 0.16); o.frequency.exponentialRampToValueAtTime(1300, t + 0.12); o.connect(amp(t, 0.12, 0.004, 0.14)).connect(out); },
      quest(t) { [0, 0.08, 0.16].forEach((d, i) => bell(t + d, [80, 84, 87][i], 0.55)); bell(t + 0.3, 92, 0.7); blip(t, 523.3, 0.12, 0.05, 'triangle'); },
      level(t) { [0, 0.09, 0.18, 0.27, 0.42].forEach((d, i) => bell(t + d, [72, 75, 80, 84, 87][i], 0.7)); whoosh(t, 0.5, 0.7, 300, 3000); },
      punch(t) { whoosh(t, 0.14, 0.9, 900, 3600); noise(t + 0.12, 0.06).connect(filt('lowpass', 900)).connect(amp(t + 0.12, 0.3, 0.002, 0.05)).connect(out); },
      whoosh(t) { whoosh(t, 0.3, 0.8); },
      save(t) { [0, 0.07, 0.14, 0.21].forEach((d, i) => blip(t + d, [659.3, 784, 987.8, 1318.5][i], 0.06, 0.05)); },
      // Round 3: water, the tachometer and the chrome buttons.
      pour(t) { // a gurgling stream: band-passed noise with a wobbling centre, plus rising bubble blips
        const bp = filt('bandpass', 1400, 2.2), n = noise(t, 0.42); n.connect(bp).connect(amp(t, 0.16, 0.02, 0.4)).connect(out);
        const lfo = osc('sine', 9, t, 0.42), lg = ac.createGain(); lg.gain.value = 500; lfo.connect(lg).connect(bp.frequency);
        [0.04, 0.11, 0.19, 0.26, 0.33].forEach((d, i) => { const o = osc('sine', 380 + i * 60, t + d, 0.06); o.frequency.exponentialRampToValueAtTime(900 + i * 90, t + d + 0.05); o.connect(amp(t + d, 0.06, 0.003, 0.05)).connect(out); });
      },
      splash(t) { noise(t, 0.2).connect(filt('highpass', 1600)).connect(amp(t, 0.18, 0.003, 0.18)).connect(out); const o = osc('sine', 140, t, 0.12); o.frequency.exponentialRampToValueAtTime(70, t + 0.1); o.connect(amp(t, 0.16, 0.003, 0.1)).connect(out); },
      clink(t) { [[2637, 0.07], [3520, 0.05], [5274, 0.025]].forEach(([f, v], i) => osc('sine', f, t + i * 0.004, 0.5).connect(amp(t + i * 0.004, v, 0.002, 0.45)).connect(out)); },
      drain(t) { const o = osc('sine', 620, t, 0.38), tr = osc('sine', 22, t, 0.38), tg = ac.createGain(); tg.gain.value = 60; tr.connect(tg).connect(o.frequency); o.frequency.exponentialRampToValueAtTime(180, t + 0.34); o.connect(amp(t, 0.1, 0.01, 0.36)).connect(out); },
      rev(t, lvl = 3) { // engine rev: a saw that climbs with the level; Peak bounces off the limiter
        const top = 70 + lvl * 46, o = osc('sawtooth', 55, t, 0.55), lp = filt('lowpass', 500, 3);
        o.frequency.exponentialRampToValueAtTime(top, t + 0.16); o.frequency.exponentialRampToValueAtTime(top * 0.82, t + 0.5);
        lp.frequency.setValueAtTime(400, t); lp.frequency.exponentialRampToValueAtTime(900 + lvl * 380, t + 0.16); lp.frequency.exponentialRampToValueAtTime(600, t + 0.5);
        const g = amp(t, 0.11, 0.02, 0.5); o.connect(lp).connect(g).connect(out);
        if (lvl >= 5) [0.18, 0.25, 0.32].forEach(d => { g.gain.setValueAtTime(0.03, t + d); g.gain.setValueAtTime(0.1, t + d + 0.03); });
      },
      clack(t) { noise(t, 0.02).connect(filt('highpass', 2500)).connect(amp(t, 0.12, 0.001, 0.018)).connect(out); blip(t, 2093, 0.012, 0.03); },
      // Round 4: the Home instruments. Short, quiet and specific; the prayer bell is the softest.
      prayer(t) { bell(t, 79, 0.3); bell(t + 0.004, 91, 0.1); },
      rattle(t, v = 1) { // plates shifting on the sleeves while the bar comes up
        for (let i = 0; i < 4; i++) { const d = i * 0.028 + Math.random() * 0.012; noise(t + d, 0.03).connect(filt('bandpass', 2600 + Math.random() * 1800, 3)).connect(amp(t + d, 0.07 * v, 0.001, 0.025)).connect(out); }
      },
      clank(t, v = 1) { // steel on steel: inharmonic partials over a short low thud
        [[392, 0.1], [1013, 0.06], [1687, 0.04], [2711, 0.025]].forEach(([f, a]) => osc('sine', f, t, 0.5).connect(amp(t, a * v, 0.001, 0.42)).connect(out));
        noise(t, 0.05).connect(filt('lowpass', 1400)).connect(amp(t, 0.22 * v, 0.001, 0.05)).connect(out);
        const o = osc('sine', 120, t, 0.14); o.frequency.exponentialRampToValueAtTime(55, t + 0.12); o.connect(amp(t, 0.2 * v, 0.002, 0.12)).connect(out);
      },
      stamp(t, p = 1) { // a press stamp: thump, then the metal tag rings (p: pitch, the combo raises it)
        const o = osc('sine', 150 * p, t, 0.1); o.frequency.exponentialRampToValueAtTime(60 * p, t + 0.08); o.connect(amp(t, 0.2, 0.001, 0.09)).connect(out);
        noise(t, 0.03).connect(filt('lowpass', 2200 * p)).connect(amp(t, 0.16, 0.001, 0.03)).connect(out);
        [[3150, 0.04], [4720, 0.02]].forEach(([f, a]) => osc('sine', f * p, t + 0.015, 0.3).connect(amp(t + 0.015, a, 0.001, 0.26)).connect(out));
      },
      // Round 7, the quest board (2b, Ali: "a happy tapping on dog-tag metal", paper for the paper tag).
      // tag: modal synthesis of a stamped steel tag: five plate modes (inharmonic, the higher ones
      // shorter and quieter) struck by a contact click; it clinks its partner twice ("ti-tink", the
      // second a major third up) and the bead chain shimmers. n = combo hit: the pitch climbs the
      // major pentatonic (capped at an octave), and from the 3rd hit there's one more rebound.
      // Every hit varies ±1.5 % in pitch and ±10 % in level so repeats don't machine-gun.
      tag(t, n = 1) {
        const k = Math.max(1, n | 0), f0 = TAG_F0 * Math.pow(2, PENTA[Math.min(PENTA.length - 1, k - 1)] / 12);
        strike(t, f0, 1, 1); strike(t + 0.055, f0 * Math.pow(2, 4 / 12), 0.6, 0.85);
        if (k >= 3) strike(t + 0.11, f0 * Math.pow(2, 7 / 12), 0.38, 0.8);
        chain(t + 0.012, k >= 3 ? 7 : 5, 0.12, 1);
      },
      // tagOff: undo. One tag, fingers on it: a single damped strike, lower, and a short low rattle.
      tagOff(t) { strike(t, TAG_F0 * 0.84, 0.9, 0.45); chain(t + 0.01, 3, 0.06, 0.6); },
      // paper: the luggage tag. A crisp double flick on card (band-passed noise, the second brighter),
      // a little stiff-card thup, crinkle micro-clicks of random (mostly small) energy, then the rubber
      // stamp inking CLEARED: a soft low thump and a papery slap. No pitched tone anywhere.
      paper(t, n = 1) {
        const up = 1 + Math.min(5, Math.max(0, (n | 0) - 1)) * 0.12; // a combo brightens the card ~12 % a hit
        flick(t, 2200 * up, 0.16); flick(t + 0.045, 2750 * up, 0.13);
        const o = osc('sine', 180, t, 0.04); o.frequency.exponentialRampToValueAtTime(120, t + 0.03); o.connect(amp(t, 0.05, 0.001, 0.03)).connect(out);
        crinkle(t + 0.008, 4, 0.08, up);
        const st = osc('sine', 140, t + 0.07, 0.08); st.frequency.exponentialRampToValueAtTime(70, t + 0.13); st.connect(amp(t + 0.07, 0.11, 0.002, 0.06)).connect(out);
        noise(t + 0.07, 0.05).connect(filt('lowpass', 1200)).connect(amp(t + 0.07, 0.09, 0.002, 0.04)).connect(out);
      },
      // paperOff: undo on paper: one soft rustle.
      paperOff(t) { noise(t, 0.05).connect(filt('bandpass', 1600, 0.7)).connect(amp(t, 0.27, 0.004, 0.04)).connect(out); crinkle(t + 0.01, 2, 0.04); },
      // etch: one letter of a fresh tag going in. 0 = punched into metal (a tiny damped strike),
      // 1 = inked onto paper (a 4 ms soft tap).
      etch(t, paper = 0) {
        if (paper) { noise(t, 0.006).connect(filt('bandpass', 1800, 1.1)).connect(amp(t, 0.34, 0.0005, 0.004)).connect(out); return; }
        strike(t, TAG_F0 * 1.5, 0.5, 0.3);
      },
      awaken(t) {
        whoosh(t, 0.55, 0.55, 500, 6000);
        [0, 0.07, 0.14, 0.21, 0.36].forEach((d, i) => bell(t + d, [84, 88, 91, 96, 100][i], 0.42));
      },
      press(t) {
        noise(t, 0.2).connect(filt('bandpass', 2800, 0.9)).connect(amp(t, 0.05, 0.05, 0.15)).connect(out);
        const o = osc('sine', 120, t + 0.2, 0.14); o.frequency.exponentialRampToValueAtTime(46, t + 0.32); o.connect(amp(t + 0.2, 0.22, 0.001, 0.12)).connect(out);
        noise(t + 0.2, 0.04).connect(filt('lowpass', 1600)).connect(amp(t + 0.2, 0.14, 0.001, 0.035)).connect(out);
        blip(t + 0.21, 2350, 0.02, 0.03, 'triangle');
      },
      lid(t, close = 0) { // plastic hinge: a click and a smaller click as it seats (close = a touch lower); ±1.5 % each time
        const k = jit(close ? 0.86 : 1, 0.015);
        noise(t, 0.012).connect(filt('highpass', 3000 * k)).connect(amp(t, jit(0.14, 0.1), 0.0005, 0.01)).connect(out); blip(t + 0.004, 2350 * k, 0.018, 0.035, 'triangle');
        noise(t + 0.045, 0.01).connect(filt('bandpass', 1800 * k, 2)).connect(amp(t + 0.045, 0.06, 0.0005, 0.01)).connect(out);
      },
      // latch (round 7, Stack's hero moment): the case's latch snapping shut. The hook rides over the
      // catch (a bright click), then the case seats (a lower plastic thock).
      latch(t) {
        noise(t, 0.015).connect(filt('highpass', 2200)).connect(amp(t, 0.12, 0.0005, 0.012)).connect(out); blip(t + 0.002, 1900, 0.015, 0.03, 'triangle');
        const o = osc('sine', 320, t + 0.05, 0.07); o.frequency.exponentialRampToValueAtTime(150, t + 0.1); o.connect(amp(t + 0.05, 0.16, 0.001, 0.06)).connect(out);
        noise(t + 0.05, 0.03).connect(filt('bandpass', 1200, 1.2)).connect(amp(t + 0.05, 0.12, 0.001, 0.025)).connect(out);
      },
      pills(t) { for (let i = 0; i < 5; i++) { const d = 0.02 + i * 0.022 + Math.random() * 0.01; osc('triangle', 2800 + Math.random() * 1600, t + d, 0.02).connect(amp(t + d, 0.025, 0.0005, 0.015)).connect(out); } },
      pump(t) { // the fuel pump handle: a low thunk and the hose breathing
        const o = osc('sine', 96, t, 0.2); o.frequency.exponentialRampToValueAtTime(44, t + 0.16); o.connect(amp(t, 0.22, 0.003, 0.18)).connect(out);
        noise(t, 0.08).connect(filt('lowpass', 500)).connect(amp(t, 0.14, 0.002, 0.07)).connect(out);
        noise(t + 0.06, 0.14).connect(filt('bandpass', 900, 1.2)).connect(amp(t + 0.06, 0.05, 0.02, 0.12)).connect(out);
      },
      hint(t) { blip(t, 880, 0.05, 0.045, 'triangle'); blip(t + 0.045, 1318.5, 0.06, 0.035, 'triangle'); },
      // Health (round 7 step 4): real machines, no beeps.
      print(t) { // a thermal receipt printer feeding one line: the stepper whines and ticks, the paper hisses
        const L = 0.24, k = jit(1, 0.015);
        osc('square', 620 * k, t, L).connect(filt('bandpass', 1700 * k, 2.2)).connect(amp(t, 0.022, 0.01, L)).connect(out);
        for (let i = 0; i < 22; i++) noise(t + i * 0.0105, 0.003).connect(filt('bandpass', 3300 * k, 1.5)).connect(amp(t + i * 0.0105, 0.05 * (0.7 + 0.3 * Math.random()), 0.0004, 0.003)).connect(out);
        noise(t, L + 0.04).connect(filt('highpass', 4200)).connect(amp(t, 0.018, 0.03, L)).connect(out);
        noise(t + L, 0.008).connect(filt('bandpass', 2400, 1.2)).connect(amp(t + L, 0.06, 0.0005, 0.007)).connect(out);
      },
      vend(t) { // a vending coil turns (motor + ratchet), the item drops and thuds, the flap swings
        const m = osc('sawtooth', 104, t, 0.52); m.frequency.linearRampToValueAtTime(92, t + 0.5); m.connect(filt('lowpass', 520)).connect(amp(t, 0.07, 0.05, 0.47)).connect(out);
        for (let i = 0; i < 7; i++) noise(t + 0.05 + i * 0.065, 0.006).connect(filt('bandpass', 1500 + 120 * i, 2)).connect(amp(t + 0.05 + i * 0.065, 0.055, 0.0006, 0.006)).connect(out);
        const d = t + 0.58, o = osc('sine', 150, d, 0.22); o.frequency.exponentialRampToValueAtTime(58, d + 0.18); o.connect(amp(d, 0.24, 0.002, 0.2)).connect(out);
        noise(d, 0.09).connect(filt('lowpass', 900)).connect(amp(d, 0.12, 0.002, 0.08)).connect(out);
        noise(d + 0.13, 0.012).connect(filt('bandpass', 2600, 1.4)).connect(amp(d + 0.13, 0.05, 0.0006, 0.01)).connect(out);
        noise(d + 0.19, 0.01).connect(filt('bandpass', 2300, 1.4)).connect(amp(d + 0.19, 0.03, 0.0006, 0.008)).connect(out);
      },
      scale(t) { // a bathroom scale: the platform thumps, the dial's rack ratchets, the spring boings out
        const o = osc('sine', 92, t, 0.16); o.frequency.exponentialRampToValueAtTime(56, t + 0.14); o.connect(amp(t, 0.16, 0.002, 0.14)).connect(out);
        for (let i = 0; i < 6; i++) noise(t + 0.03 + i * 0.026, 0.004).connect(filt('highpass', 3200)).connect(amp(t + 0.03 + i * 0.026, 0.045, 0.0004, 0.004)).connect(out);
        const b = osc('sine', 300, t + 0.05, 0.42), lfo = osc('sine', 19, t + 0.05, 0.42), dep = ac.createGain(); dep.gain.value = 42; lfo.connect(dep).connect(b.frequency);
        b.frequency.exponentialRampToValueAtTime(190, t + 0.42); b.connect(amp(t + 0.05, 0.06, 0.004, 0.36)).connect(out);
      },
      hole(t) { // a ticket punch through card: the steel snap, the card gives, the chad ticks away
        noise(t, 0.004).connect(filt('highpass', 2600)).connect(amp(t, 0.42, 0.0003, 0.003)).connect(out);
        blip(t + 0.002, 1900 * jit(1, 0.015), 0.016, 0.07, 'triangle');
        noise(t + 0.006, 0.02).connect(filt('bandpass', 1700, 1)).connect(amp(t + 0.006, 0.32, 0.0008, 0.016)).connect(out);
        noise(t + 0.14, 0.006).connect(filt('bandpass', 4200, 2)).connect(amp(t + 0.14, 0.06, 0.0004, 0.005)).connect(out);
      },
      // Round 8: the quest-time thumbwheel. One notch per row: a tight plastic click, a touch brighter the faster it spins.
      shuttle(t, v = 0.5) { // a tape transport winds up: motor whir (pitch follows the ring) + the ring's spring click
        const s = Math.min(1, Math.max(0.1, v)), f0 = 140 + 260 * s, d = 0.16 + 0.1 * s;
        const m = osc('sawtooth', f0 * 0.7, t, d); m.frequency.exponentialRampToValueAtTime(f0, t + d * 0.8); m.connect(filt('bandpass', f0 * 3, 1.2)).connect(amp(t, 0.05, 0.03, d - 0.03)).connect(out);
        noise(t, d).connect(filt('bandpass', 1800 + 1400 * s, 0.9)).connect(amp(t, 0.025, 0.04, d - 0.04)).connect(out);
        noise(t, 0.004).connect(filt('highpass', 2600)).connect(amp(t, 0.12, 0.0003, 0.003)).connect(out);
      },
      cardsave(t) { // writing to the card: a fast patter of data blips, then a soft two-note "done"
        for (let i = 0; i < 6; i++) blip(t + i * 0.055, jit(1800 + (i % 2) * 400, 0.02), 0.018, 0.018, 'square');
        const e = t + 0.42; blip(e, 880, 0.08, 0.05, 'triangle'); blip(e + 0.09, 1320, 0.14, 0.05, 'triangle');
      },
      rank(t, v = 0.5) { // the day rank stamps in: a low thunk, then a quick rising three-note figure (higher for a better rank)
        const o = osc('sine', 130, t, 0.14); o.frequency.exponentialRampToValueAtTime(62, t + 0.12); o.connect(amp(t, 0.16, 0.002, 0.13)).connect(out);
        noise(t, 0.03).connect(filt('lowpass', 1200)).connect(amp(t, 0.06, 0.001, 0.03)).connect(out);
        const base = 523 * Math.pow(2, Math.round(Math.min(1, v) * 4) * 2 / 12);
        [1, 1.26, 1.5].forEach((r, i) => blip(t + 0.07 + i * 0.07, base * r, i === 2 ? 0.26 : 0.1, 0.045, 'triangle'));
      },
      detent(t, v = 0) {
        const k = jit(1, 0.03) * (1 + Math.min(1, v) * 0.3);
        noise(t, 0.003).connect(filt('highpass', 2800 * k)).connect(amp(t, 0.16, 0.0002, 0.0025)).connect(out);
        blip(t, 2300 * k, 0.012, 0.03, 'triangle');
      },
    };
    let last = 0;
    return {
      out, names: Object.keys(S),
      render(kind, t, arg) { S[kind](t, arg); }, // for offline checks (no resume, no rate limit)
      setVolume(v) { out.gain.setTargetAtTime(v, ac.currentTime, 0.03); },
      play(kind, arg, delay = 0) {
        if (!S[kind] || ac.state === 'closed') return;
        if (ac.state === 'suspended') ac.resume();
        const t = ac.currentTime + 0.005 + delay;
        if (kind === 'tick') { if (t - last < 0.045) return; last = t; }
        S[kind](t, arg);
      },
    };
  }

  window.RetroMusic = { BPM, BEAT, create, ui, prime };
})();
