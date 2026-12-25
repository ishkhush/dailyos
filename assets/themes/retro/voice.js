/* Retro mockup: Ish's voice line.
   Ali records the line himself (Settings → Voice line). The recording is turned into a
   PS2 sound-chip voice entirely on this device:
     trim + normalize → band-limit (120 Hz – 7 kHz) → resample to 22.05 kHz →
     real PS-ADPCM encode→decode (28-sample blocks, 5 predictors, 4-bit nibbles) →
     a small generated room.
   The result is stored only on this device (IndexedDB "dailyos-retro-voice": never synced, backed
   up or precached); the line text in localStorage "dailyos-retro:voiceText" (not a dos_* key, so
   never synced or backed up). The built-in line and its mouth keys come from the imported pack.
   A recording can also be picked as a file (a phone video, MP3, M4A, WAV): only its sound is used.
   Built in (round 7): `node check.cjs bakevoice <file>` crunches Ali's video once into
   local/voice.json (git-ignored, on his Mac only). load() uses it when this browser has no
   recording of its own. With neither, the dialogue box speaks in text blips, like PS2 RPGs. */
(function () {
  'use strict';
  const SR = 22050, MAX_S = 6, DEFAULT_TEXT = 'Welcome back, Ish.';
  const DB = 'dailyos-retro-voice';

  // ── storage (device only) ──
  function idb() { return new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
  async function kv(mode, key, value) {
    const db = await idb();
    try {
      return await new Promise((res, rej) => {
        const tx = db.transaction('kv', mode === 'get' ? 'readonly' : 'readwrite'), s = tx.objectStore('kv');
        const q = mode === 'get' ? s.get(key) : mode === 'del' ? s.delete(key) : s.put(value, key);
        q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
      });
    } finally { db.close(); }
  }
  const textKey = 'dailyos-retro:voiceText';
  const getText = () => { try { return localStorage.getItem(textKey) || DEFAULT_TEXT; } catch (e) { return DEFAULT_TEXT; } };
  const setText = t => { try { localStorage.setItem(textKey, (t || '').slice(0, 80)); } catch (e) { /* private mode */ } };

  // ── PS-ADPCM (the PlayStation sound chip's 4-bit format), encode then decode ──
  const F = [[0, 0], [60, 0], [115, -52], [98, -55], [122, -60]];
  function psAdpcm(x) { // x: Float32Array (-1..1) → Float32Array with the format's artifacts
    const out = new Float32Array(x.length);
    let h1 = 0, h2 = 0; // decoded history (int16 domain)
    for (let b = 0; b < x.length; b += 28) {
      const n = Math.min(28, x.length - b), blk = new Float32Array(28);
      for (let i = 0; i < n; i++) blk[i] = Math.max(-32768, Math.min(32767, x[b + i] * 32767));
      // Pick the predictor whose residuals are smallest (estimated on the source).
      let best = 0, bestMax = Infinity;
      for (let f = 0; f < 5; f++) {
        let s1 = h1, s2 = h2, mx = 0;
        for (let i = 0; i < 28; i++) { const p = (s1 * F[f][0] + s2 * F[f][1]) / 64, r = blk[i] - p; mx = Math.max(mx, Math.abs(r)); s2 = s1; s1 = blk[i]; }
        if (mx < bestMax) { bestMax = mx; best = f; }
      }
      let sh = 0; while (sh < 12 && bestMax / (1 << sh) > 7.5) sh++;
      const step = 1 << sh, [c1, c2] = F[best];
      for (let i = 0; i < n; i++) {
        const p = (h1 * c1 + h2 * c2) / 64;
        const q = Math.max(-8, Math.min(7, Math.round((blk[i] - p) / step)));
        const d = Math.max(-32768, Math.min(32767, q * step + p));
        h2 = h1; h1 = d; out[b + i] = d / 32768;
      }
    }
    return out;
  }

  // Lip-sync: RMS at 30 Hz, normalized 0..1.
  function envelope(pcm, sr) {
    const hop = Math.round(sr / 30), n = Math.ceil(pcm.length / hop), env = new Float32Array(n);
    let peak = 1e-6;
    for (let k = 0; k < n; k++) { let s = 0; const a = k * hop, b = Math.min(pcm.length, a + hop); for (let i = a; i < b; i++) s += pcm[i] * pcm[i]; env[k] = Math.sqrt(s / Math.max(1, b - a)); peak = Math.max(peak, env[k]); }
    for (let k = 0; k < n; k++) env[k] = Math.min(1, env[k] / peak * 1.15);
    return env;
  }

  function roomIR(ctx) {
    const len = Math.round(ctx.sampleRate * 0.2), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4) * (i < 40 ? 0 : 1);
    return b;
  }

  // Any decoded AudioBuffer → the stored voice { sr, pcm(Float32Array), env, dur }.
  async function crunch(buf) {
    // Mono, trimmed, at most MAX_S seconds, peak-normalized.
    const ch = buf.numberOfChannels, len = buf.length, mono = new Float32Array(len), sr0 = buf.sampleRate;
    for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) mono[i] += d[i] / ch; }
    // Trim by loudness in 20 ms windows: anything 40 dB under the loudest window is room noise
    // (a phone video has a noise floor; single samples over a fixed threshold would keep it).
    const win = Math.max(1, Math.round(sr0 * 0.02)), nw = Math.ceil(len / win), rms = new Float32Array(nw);
    let top = 0;
    for (let w = 0; w < nw; w++) { let s = 0; const i0 = w * win, i1 = Math.min(len, i0 + win); for (let i = i0; i < i1; i++) s += mono[i] * mono[i]; rms[w] = Math.sqrt(s / Math.max(1, i1 - i0)); top = Math.max(top, rms[w]); }
    if (top < 0.004) throw new Error('Nothing heard. Try again a little closer to the mic.');
    let wa = 0, wb = nw - 1; while (wa < nw && rms[wa] < top * 0.01) wa++; while (wb > wa && rms[wb] < top * 0.01) wb--;
    const pad = Math.round(sr0 * 0.06);
    const a = Math.max(0, wa * win - pad), b = Math.min(len, (wb + 1) * win + pad, a + Math.round(sr0 * MAX_S));
    if (b - a < sr0 * 0.15) throw new Error('Nothing heard. Try again a little closer to the mic.');
    const cut = mono.slice(a, b); let pk = 0; for (const v of cut) pk = Math.max(pk, Math.abs(v)); for (let i = 0; i < cut.length; i++) cut[i] = cut[i] / pk * 0.89;
    // Band-limit and resample to 22.05 kHz.
    const frames = Math.ceil(cut.length / buf.sampleRate * SR);
    const o1 = new OfflineAudioContext(1, frames, SR), src = o1.createBuffer(1, cut.length, buf.sampleRate); src.copyToChannel(cut, 0);
    const s1 = o1.createBufferSource(); s1.buffer = src;
    const hp = o1.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 120;
    const lp = o1.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 7000;
    // A PS2 cut-scene voice was a compressed studio take with presence: even level, words forward.
    const comp = o1.createDynamicsCompressor(); comp.threshold.value = -22; comp.knee.value = 6; comp.ratio.value = 3; comp.attack.value = 0.003; comp.release.value = 0.12;
    const pres = o1.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 2500; pres.Q.value = 0.9; pres.gain.value = 3;
    s1.connect(hp).connect(lp).connect(comp).connect(pres).connect(o1.destination); s1.start();
    const band = (await o1.startRendering()).getChannelData(0);
    { let m = 0; for (const v of band) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < band.length; i++) band[i] *= 0.89 / m; }
    // The sound chip, plus a light bit-depth grit.
    const chip = psAdpcm(band);
    for (let i = 0; i < chip.length; i++) chip[i] = Math.round(chip[i] * 2048) / 2048;
    // A small room.
    const tail = Math.round(SR * 0.22), o2 = new OfflineAudioContext(1, chip.length + tail, SR), cb = o2.createBuffer(1, chip.length, SR); cb.copyToChannel(chip, 0);
    const s2 = o2.createBufferSource(); s2.buffer = cb;
    const dry = o2.createGain(); dry.gain.value = 0.94; const wet = o2.createGain(); wet.gain.value = 0.12; // a short cut-scene room
    const conv = o2.createConvolver(); conv.buffer = roomIR(o2);
    s2.connect(dry).connect(o2.destination); s2.connect(conv).connect(wet).connect(o2.destination); s2.start();
    const pcm = (await o2.startRendering()).getChannelData(0).slice();
    let p2 = 0; for (const v of pcm) p2 = Math.max(p2, Math.abs(v)); if (p2 > 0) for (let i = 0; i < pcm.length; i++) pcm[i] *= 0.93 / p2; // same level every time
    return { sr: SR, pcm, env: envelope(pcm, SR), dur: pcm.length / SR };
  }

  // ── recording ──
  let rec = null;
  async function record({ ac, onLevel, maxMs = MAX_S * 1000 } = {}) {
    if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('This browser cannot record. Try Safari or Chrome.');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
    const chunks = [], mr = new MediaRecorder(stream);
    let raf = 0, an = null;
    if (ac && onLevel) {
      const srcN = ac.createMediaStreamSource(stream); an = ac.createAnalyser(); an.fftSize = 512; srcN.connect(an);
      const buf = new Float32Array(an.fftSize);
      const tick = () => { an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; onLevel(Math.min(1, Math.sqrt(s / buf.length) * 4)); raf = requestAnimationFrame(tick); };
      tick();
    }
    const done = new Promise((res, rej) => {
      mr.ondataavailable = e => e.data.size && chunks.push(e.data);
      mr.onstop = () => { cancelAnimationFrame(raf); stream.getTracks().forEach(t => t.stop()); rec = null; res(new Blob(chunks, { type: mr.mimeType || 'audio/webm' })); };
      mr.onerror = e => rej(e.error || new Error('Recording failed'));
    });
    mr.start();
    const timer = setTimeout(() => mr.state === 'recording' && mr.stop(), maxMs);
    rec = { stop: () => { clearTimeout(timer); if (mr.state === 'recording') mr.stop(); } };
    return { done, stop: rec.stop };
  }

  async function processBlob(blob, ac) { return crunch(await ac.decodeAudioData(await blob.arrayBuffer())); }

  async function save(v, text) {
    setText(text);
    await kv('put', 'line', { sr: v.sr, pcm: v.pcm.buffer.slice(0), env: v.env.buffer.slice(0), dur: v.dur, savedAt: Date.now() });
  }
  // The built-in line as JSON: 16-bit PCM and the 30 Hz envelope, base64.
  const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = t => { const s = atob(t), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  function pack(v) {
    const q = new Int16Array(v.pcm.length); for (let i = 0; i < q.length; i++) q[i] = Math.max(-32767, Math.min(32767, Math.round(v.pcm[i] * 32767)));
    return { app: 'dailyos-retro-voice', v: 1, sr: v.sr, dur: v.dur, pcm: b64(new Uint8Array(q.buffer)), env: b64(new Uint8Array(new Float32Array(v.env).buffer)) };
  }
  function unpack(o) {
    const q = new Int16Array(unb64(o.pcm).buffer), pcm = new Float32Array(q.length); for (let i = 0; i < q.length; i++) pcm[i] = q[i] / 32767;
    return { sr: o.sr, pcm, env: new Float32Array(unb64(o.env).buffer), dur: o.dur, builtIn: true };
  }
  let builtIn; // fetched once per page
  function loadBuiltIn() {
    if (builtIn === undefined) builtIn = Promise.resolve(window.Retro.json('local/voice.json')).then(o => o && o.app === 'dailyos-retro-voice' ? unpack(o) : null).catch(() => null);
    return builtIn;
  }
  // This browser's own recording first; else the built-in line from Ali's video; else none.
  async function load() {
    try {
      const r = await kv('get', 'line');
      if (r) return { sr: r.sr, pcm: new Float32Array(r.pcm), env: new Float32Array(r.env), dur: r.dur, savedAt: r.savedAt };
    } catch (e) { /* no IndexedDB: fall through */ }
    return loadBuiltIn();
  }
  const remove = () => kv('del', 'line');

  // Stressed syllables: peaks of the 30 Hz envelope (smoothed) over .55, at least 0.2 s apart
  // and with a real dip between them. Times in seconds. The intro hangs head moves on these.
  function stresses(env) {
    const n = env.length, sm = new Float32Array(n), out = [];
    for (let k = 0; k < n; k++) sm[k] = ((env[k - 1] || 0) + 2 * env[k] + (env[k + 1] || 0)) / 4;
    let last = -99, dip = 1;
    for (let k = 1; k < n - 1; k++) {
      dip = Math.min(dip, sm[k]);
      if (sm[k] < .55 || sm[k] < sm[k - 1] || sm[k] <= sm[k + 1]) continue;
      if (!out.length || (k - last >= 6 && sm[k] - dip >= .15)) { out.push(k / 30); last = k; dip = sm[k]; }
      else if (sm[k] > sm[last]) { out[out.length - 1] = k / 30; last = k; dip = sm[k]; }
    }
    return out;
  }

  // ── playback plans: the recorded voice, or text blips ──
  // plan(text, voice) → { dur, kind, env(t)→0..1, reveal(t)→chars shown, stress[] (voice only) }
  function plan(text, voice) {
    text = text || getText();
    if (voice) {
      // The caption types as he talks: characters follow the running total of voiced energy, so
      // it pauses in his pauses and finishes with his last syllable.
      const E = voice.env, n = E.length, cum = new Float32Array(n + 1);
      for (let k = 0; k < n; k++) cum[k + 1] = cum[k] + Math.max(0, E[k] - .08);
      const tot = cum[n] || 1;
      return { kind: 'voice', text, dur: voice.dur, voice, stress: stresses(E),
        env: t => { const k = Math.floor(t * 30); return k < 0 || k >= n ? 0 : E[k]; },
        reveal: t => { const x = Math.min(n, Math.max(0, t * 30)), k = Math.floor(x), c = k >= n ? cum[n] : cum[k] + (cum[k + 1] - cum[k]) * (x - k);
          return Math.round(text.length * Math.min(1, c / tot * 1.06)); } };
    }
    // Blips: one per letter, longer rests on punctuation.
    const marks = []; let t = 0;
    for (let i = 0; i < text.length; i++) { const c = text[i]; marks.push(t); t += /[.,!?]/.test(c) ? 0.16 : c === ' ' ? 0.05 : 0.048; }
    const dur = Math.max(1.1, t + 0.25);
    return { kind: 'blips', text, dur, marks,
      env: tt => { let i = marks.length - 1; while (i > 0 && marks[i] > tt) i--; const c = text[i] || ' ', d = tt - marks[i]; return tt < 0 || tt > t || /[\s.,!?]/.test(c) ? 0 : Math.max(0, 1 - d / 0.05); },
      reveal: tt => { let n = 0; while (n < marks.length && marks[n] <= tt) n++; return n; } };
  }
  // Schedule a plan on an AudioContext at time t (the intro uses its own clock's t).
  function schedule(ac, t, p, dest) {
    dest = dest || ac.destination;
    if (p.kind === 'voice') {
      const b = ac.createBuffer(1, p.voice.pcm.length, p.voice.sr); b.copyToChannel(p.voice.pcm, 0);
      const s = ac.createBufferSource(); s.buffer = b; const g = ac.createGain(); g.gain.value = 1; s.connect(g).connect(dest); s.start(t);
      return () => { try { s.stop(); } catch (e) { /* not started */ } };
    }
    const nodes = [];
    p.marks.forEach((m, i) => {
      const c = p.text[i]; if (/[\s.,!?]/.test(c)) return;
      const f = 440 + ((c.toLowerCase().charCodeAt(0) * 37) % 9) * 38, o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
      o.type = 'square'; o.frequency.setValueAtTime(f, t + m); lp.type = 'lowpass'; lp.frequency.value = 2600;
      g.gain.setValueAtTime(0.0001, t + m); g.gain.linearRampToValueAtTime(0.06, t + m + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + m + 0.042);
      o.connect(lp).connect(g).connect(dest); o.start(t + m); o.stop(t + m + 0.05); nodes.push(o);
    });
    return () => nodes.forEach(o => { try { o.stop(); } catch (e) { /* done */ } });
  }

  // ── lips (round 8, step 8): his line as mouth shapes ──
  // Each letter → one of the nine shapes Ali made (rough English spelling rules, no dictionary).
  // The caption's position (it follows his voiced energy) says which letter he is on, and the
  // envelope closes his lips in the pauses. Sampled at 15 Hz like a PS2 cutscene, snapping from shape
  // to shape. lips(plan).at(t) → { a, b, k, open }: shape names (a = b, k = 0: no blends), jaw 0..1.
  const SHAPES = ['REST', 'MBP', 'AA', 'EH', 'EE', 'OH', 'OO', 'FV', 'ST', 'CH', 'AE', 'UH'];
  const OPEN = { REST: 0, MBP: 0, AA: 1, EH: .6, EE: .3, OH: .7, OO: .35, FV: .15, ST: .2, CH: .2, AE: .85, UH: .5 };
  function letterShapes(text) {
    const s = text.toLowerCase(), n = s.length, out = new Array(n).fill(null);
    const L = c => /[a-z]/.test(c || ''), V = c => /[aeiouy]/.test(c || '');
    for (let i = 0; i < n; i++) {
      const c = s[i], p = s[i - 1] || '', x = s[i + 1] || '';
      if (!L(c)) { out[i] = /[0-9]/.test(c) ? 'ST' : null; continue; }
      let v = 'ST'; // t d n l s z c k g r x
      if ('bmp'.includes(c)) v = 'MBP';
      else if ('fv'.includes(c)) v = 'FV';
      else if ('wq'.includes(c)) v = 'OO';
      else if (c === 'j') v = 'CH';
      else if (c === 'o') v = 'ou'.includes(x) && x || p === 'o' ? 'OO' : 'OH';
      else if (c === 'u') v = 'yqo'.includes(p) && p ? 'OO' : 'UH'; // "up", "but"
      else if (c === 'a') v = 'iy'.includes(x) && x ? 'EH' : 'uw'.includes(x) && x ? 'OH' : 'rl'.includes(x) && x ? 'AA' : !L(x) && L(p) ? 'UH' : 'AE'; // "cat"; "car"; a final "-a" is "uh"
      else if (c === 'e') v = ('ea'.includes(x) && x) || p === 'e' ? 'EE' : !L(x) && L(p) && !V(p) && L(s[i - 3]) ? null : 'EH'; // a silent final e
      else if (c === 'i') v = L(x) && !V(x) && s[i + 2] === 'e' && !L(s[i + 3]) ? 'AA' : 'EE'; // "five", "time"
      else if (c === 'y') v = 'EE';
      else if (c === 'h') v = p === 't' ? 'ST' : 'sc'.includes(p) && p ? 'CH' : null; // th; sh, ch; a breath takes the next sound
      if ((c === 's' || c === 'c') && x === 'h') v = 'CH';
      if (c === 't' && x === 'c' && s[i + 2] === 'h') v = 'CH'; // "-tch"
      out[i] = v;
    }
    // No shape of its own (a space, a silent e, an h): the next letter's, so words run together.
    for (let i = n - 1, next = 'REST'; i >= 0; i--) { if (out[i]) next = out[i]; else out[i] = /[.,!?;:]/.test(s[i]) ? 'REST' : next; }
    return out;
  }
  // Ali's line can be keyed to his recording instead (local/lips.json from dev/lipalign.cjs: shape
  // keys timed to the sounds he actually makes; only on his Mac). Used only with the recording it was
  // made from (same length and envelope checksum). Each shape lands 40 ms before its sound (lips lead
  // the voice) and snaps in (see track()).
  const envSum = env => { let s = 0; for (let i = 0; i < env.length; i++) s += env[i]; return Math.round(s * 100); };
  let lipKeys; // fetched once per page
  function loadLips() {
    if (lipKeys === undefined) lipKeys = Promise.resolve(window.Retro.json('local/lips.json')).then(o => o && o.app === 'retro-lips' && Array.isArray(o.keys) ? o : null).catch(() => null);
    return lipKeys;
  }
  // Round 8c: shapes snap, never blend (two photographic mouths half over each other read as smudged,
  // disfigured lips, and his sounds are often shorter than a blend), and each shows for at least two
  // frames at 30 Hz: a short sound borrows time from a long neighbour, else folds into its longer
  // neighbour; a lip closure (REST, MBP) always shows, taking its time from what follows. The jaw
  // (open) eases from shape to shape over 60 ms, continuous, so the motion stays smooth.
  const LEAD = .04, HOLD = 2 / 30, JAW = .06, closed = s => s === 'REST' || s === 'MBP', ease = u => u * u * (3 - 2 * u);
  function track(segs, end) { // segs [{t, s}] sorted, each until the next → { at(t), g (the held segments) }
    let g = segs.map((x, i) => ({ t: x.t, s: x.s, d: (i + 1 < segs.length ? segs[i + 1].t : end) - x.t })).filter(x => x.d > 1e-6);
    const merge = () => { const o = []; for (const x of g) { const l = o[o.length - 1]; if (l && l.s === x.s) l.d += x.d; else o.push(x); } g = o; };
    merge();
    for (let guard = 0; guard < 400; guard++) {
      const i = g.findIndex(x => x.d < HOLD - 1e-6); if (i < 0) break;
      const x = g[i], pv = g[i - 1], nx = g[i + 1], need = HOLD - x.d, can = y => y && y.d >= HOLD + need - 1e-6;
      const donor = [nx, pv].filter(can).sort((a, b) => b.d - a.d)[0];
      if (donor === nx) { nx.t += need; nx.d -= need; x.d = HOLD; }
      else if (donor === pv) { pv.d -= need; x.t -= need; x.d = HOLD; }
      else if (closed(x.s) && nx) { const take = Math.min(need, nx.d); nx.t += take; nx.d -= take; x.d += take; if (nx.d <= 1e-6) g.splice(i + 1, 1); }
      else { const into = !pv ? nx : !nx ? pv : nx.d >= pv.d ? nx : pv; if (!into) break; if (into === nx) { nx.t = x.t; nx.d += x.d; } else pv.d += x.d; g.splice(i, 1); }
      merge();
    }
    const o0 = []; // the jaw where each segment starts (continuous across short ones)
    g.forEach((x, i) => { o0[i] = i ? o0[i - 1] + (OPEN[g[i - 1].s] - o0[i - 1]) * ease(Math.min(1, g[i - 1].d / JAW)) : OPEN[x.s]; });
    return { g, at(t) {
      let i = 0; while (i + 1 < g.length && g[i + 1].t <= t) i++;
      const x = g[i], open = o0[i] + (OPEN[x.s] - o0[i]) * ease(Math.max(0, Math.min(1, (t - x.t) / JAW)));
      return { a: x.s, b: x.s, k: 0, open };
    } };
  }
  function keyed(p, K) {
    const ks = K.keys.map(k => ({ t: k.t - LEAD, s: SHAPES.includes(k.shape) ? k.shape : 'REST' }));
    // The caption types each word while he says it (word spans from the aligner), when it has as many
    // words as the line; else it keeps the energy-paced reveal.
    const W = Array.isArray(K.words) ? K.words : [], ws = [...(p.text || '').matchAll(/\S+/g)];
    const reveal = W.length && ws.length === W.length ? t => {
      if (t >= W[W.length - 1][1]) return p.text.length;
      let n = 0;
      for (let i = 0; i < W.length && t >= W[i][0]; i++) { const u = Math.min(1, (t - W[i][0]) / Math.max(.05, W[i][1] - W[i][0])); n = ws[i].index + Math.round(ws[i][0].length * u); }
      return n;
    } : null;
    const tr = track([{ t: -60, s: 'REST' }, ...ks], Math.max(p.dur, ks.length ? ks[ks.length - 1].t : 0) + 60);
    return { shapes: SHAPES, open: OPEN, keyed: true, reveal, held: tr.g, at: tr.at };
  }
  function lips(p, K) {
    if (K && p.kind === 'voice' && p.voice && Math.abs(K.dur - p.dur) < .02 && K.sum === envSum(p.voice.env)) return keyed(p, K);
    const sh = letterShapes(p.text || ''), n = sh.length, STEP = 1 / 15;
    const at1 = t => {
      if (!n || t < 0 || t > p.dur) return 'REST';
      const i = Math.min(n - 1, p.reveal(t)), s = sh[i]; // the letter about to show: the lips lead the caption a touch
      const on = p.kind === 'voice' ? p.env(t) > .07 : /[a-z0-9']/i.test(p.text[Math.max(0, i - 1)] || '');
      return on ? s : s === 'MBP' ? 'MBP' : 'REST';
    };
    const segs = [{ t: -60, s: 'REST' }];
    for (let k = 0; k * STEP <= p.dur + STEP; k++) segs.push({ t: k * STEP, s: at1(k * STEP) });
    const tr = track(segs, p.dur + 60);
    return { shapes: SHAPES, open: OPEN, held: tr.g, at: tr.at };
  }

  window.RetroVoice = { DEFAULT_TEXT, MAX_S, getText, setText, record, processBlob, crunch, psAdpcm, save, load, remove, plan, schedule, envelope, stresses, pack, unpack, lips, letterShapes, loadLips, envSum };
})();
