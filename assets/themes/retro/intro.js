/* Retro mockup: the intro (v2, 96 BPM; 1 beat = 0.625 s).
   gate   live character card: drag to rotate, PRESS START
   b0     he turns and sprints off left while the camera drops from the card to the stage
   b2     walks back in dragging the app by its right edge; heaves on b3 and b4.5
   b5.5   final yank: he loses his grip and falls flat on his back
   b6     BOOM: the app powers on (the drop)
   b6.55  kip-up → turns to you → walks right up to the glass (letterbox, scrim)
   b10.3  squats, points at you, taps the glass (b10.75) → tape-stop
   b11    says his line (Ali's recording or text blips) in a dialogue box
   back   the beat drops back in; he jumps into the Home player card → done
   Beats come from the audio clock when sound is on, so picture and music cannot drift.
   ?debug readout + scrubber; ?t=<beat>[&freeze] jumps (silent); ?rm forces reduced motion. */
(function () {
  'use strict';
  const Q = new URLSearchParams(location.search);
  const RM = window.Retro.reduced();
  const DEBUG = Q.has('debug');
  const { m4, project } = window.PS2;
  const A = window.IshAnim, Cl = window.IshClips, { ease } = A;
  const BEAT = window.RetroMusic.BEAT, D2R = Math.PI / 180, HP = 2.6, ZC = 0.32, DRAG_YAW = -80 * D2R, HIP = 0.95, LINE_AT = 11, CLOSE_D = 2.75, CLOSE_Y = 1.36;
  // He glances at you for LEAD seconds after PRESS START; the music (beat 0) starts after it.
  const LEAD = 0.25; // music lead before beat 0 (was 0.5 s: part of the wait before he moves)
  const REPLAY_HOLD = 300; // ms the gate shows before Replay starts (was 1.2 s)
  const AUDIO_UP = 1500; // ms a just-started audio clock may take to begin moving before he goes on without music
  const $ = id => document.getElementById(id);
  const el = { stage: $('stage'), bg: $('bg'), chr: $('chr'), shd: $('shd'), fx: $('fx'), app: $('app'), slab: $('slab'), scrim: $('scrim'), bars: $('bars'), dlg: $('dlg'), dlgText: $('dlg-text'), hud: $('hud'), flash: $('flash'), crt: $('crt'), skip: $('skip'), snd: $('snd'), poly: $('poly'), view: $('view-label'), start: $('start'), load: $('load'), dbg: $('dbg') };
  const g2 = el.bg.getContext('2d'), f2 = el.fx.getContext('2d'), s2 = el.shd.getContext('2d');
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, seg = (b, a0, a1) => clamp((b - a0) / (a1 - a0));
  const eOutExpo = ease.expo, eInOut = ease.io, eOutCubic = ease.out, eInCubic = ease.in;
  const bump = (b, s, e) => { const t = seg(b, s, e); return t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t); };
  const R = window.__retro = { state: 'loading', beat: 0, fps: 0, sync: [], end: 0 };

  let model = null, rend = null, voiceRec = null, lipKeys = null;
  let W = 0, H = 0, IW = 0, IH = 0, AR = 1;

  // ── viewport, cameras, the slab ───────────────────────────────────────────
  // The page and #slab (its bezel, shadow and BOOM fringe, a separate layer) always move together.
  const slabTo = t => { el.app.style.transform = t; if (el.slab) el.slab.style.transform = t; };
  const slabCls = (add, ...c) => { for (const n of [el.app, el.slab]) if (n) n.classList[add ? 'add' : 'remove'](...c); };
  // While the intro plays, the page under it holds still (retro.css pauses its CSS animations).
  const holdPage = on => document.documentElement.classList.toggle('retro-intro', on);
  function resize() {
    W = innerWidth; H = innerHeight; AR = W / H;
    [IW, IH] = PS2.ps2Size(W, H);
    for (const c of [el.bg, el.fx, el.shd]) { c.width = IW; c.height = IH; }
    if (rend) rend.size(IW, IH, H);
    if (R.state === 'play' && model && T) mo = buildMotion();
  }
  function cams() {
    const phone = AR < 0.8, fill = phone ? 0.5 : 0.54, tg = Math.tan(13 * D2R);
    return { gate: { D: 1.8 / fill / (2 * tg), y: phone ? 0.84 : 0.8, fov: 26 }, stage: { D: (HP / 0.68) / (2 * Math.tan(15 * D2R)), y: 1.05, fov: 30 } };
  }
  const vpOf = c => m4.mul(m4.persp(c.fov * D2R, AR, 0.1, 80), m4.lookAt([0, c.y, c.D], [0, c.y, 0]));
  const mixCam = (a, b, t) => ({ D: lerp(a.D, b.D, t), y: lerp(a.y, b.y, t), fov: lerp(a.fov, b.fov, t) });
  const halfW = (c, z) => (c.D - z) * Math.tan(c.fov * D2R / 2) * AR;
  const worldX = (c, sx, z) => ((sx / W) - 0.5) * 2 * halfW(c, z);
  function panelGeo(c) { const vis = 2 * c.D * Math.tan(c.fov * D2R / 2), s = HP / vis; return { s, w: W * s, h: H * s, top: H * (0.5 - (HP - c.y) / vis), final: (W + W * s) / 2 }; }

  // ── play state ────────────────────────────────────────────────────────────
  let clock = null, music = null, sched = null, plan = null, lips = null, stopVoice = null, scrub = null, startYaw = 0, gateYaw = 0, userYaw = 0, drag = null;
  let boomDone = false, done = false, flight = null, crack = null, T = null, handed = false;
  const fired = new Set(), parts = [], shakes = [];
  let lastLabel = '';

  // The picture runs on performance.now(), steered toward the audio clock as heard (currentTime minus
  // outputLatency): currentTime moves in coarse steps on phones, and following it directly judders.
  // It corrects a tenth of the error per call, snaps only when more than 120 ms off, never runs backward.
  function beatNow() {
    if (scrub != null) return scrub;
    if (!clock) return 0;
    if (clock.mode === 'audio') {
      const ac = clock.ac, ct = ac.currentTime, now = performance.now();
      if (ct !== clock.lastCt) { if (rec && clock.lastCt != null) rec.maxStep = Math.max(rec.maxStep, ct - clock.lastCt); clock.lastCt = ct; clock.lastMove = now; }
      if (clock.lastMove ? now - clock.lastMove > 600 : now - clock.since > AUDIO_UP) {
        // The audio clock is blocked or stalled: keep the picture going, silently, from where it was.
        // (Not on ac.state: a phone's audio can take a while to come up, and that isn't a stall. Until it
        // first moves he waits at the start, in time with the music, rather than lose the music and his line.)
        if (rec) { rec.stalls++; rec.why = ac.state === 'running' ? 'stalled' : ac.state; }
        if (music) music.stop(0); music = null; if (stopVoice) stopVoice(); stopVoice = null;
        clock = { mode: 'perf', t0: now / 1000 - Math.max(0, clock.lastBeat || 0) * BEAT };
      } else {
        const heard = ct - (ac.outputLatency || 0) - clock.t0, t = now / 1000;
        let s = clock.sm == null ? heard : clock.sm + (t - clock.smAt);
        const err = heard - s;
        s = Math.abs(err) > 0.12 ? heard : s + err * 0.1;
        if (clock.sm != null && s < clock.sm) s = clock.sm;
        clock.sm = s; clock.smAt = t;
        return (clock.lastBeat = s / BEAT);
      }
    }
    return (performance.now() / 1000 - clock.t0) / BEAT;
  }
  function logSync(name, b) {
    if (!music || !clock || clock.mode !== 'audio') return;
    const ev = music.events.find(e => e.name === name && Math.abs(e.b - b) < 1e-6);
    if (ev) R.sync.push({ name, b, lagMs: Math.round((clock.ac.currentTime - ev.t) * 1000), outLatencyMs: Math.round((clock.ac.outputLatency || 0) * 1000) });
  }
  function timeline(lineBeats) {
    const lineEnd = LINE_AT + lineBeats, back = Math.ceil((lineEnd + 0.3) * 2) / 2;
    return { lineEnd, back, fly1: back + 1, end: back + 1.15 };
  }

  function start(opts = {}) {
    if (R.state !== 'gate' || !model) return;
    R.state = 'play'; recStart();
    startYaw = Math.atan2(Math.sin(gateYaw + userYaw), Math.cos(gateYaw + userYaw));
    el.hud.classList.add('go'); drag = null;
    boomDone = false; done = false; flight = null; crack = null; handed = false; fired.clear(); parts.length = 0; R.sync = [];
    plan = window.RetroVoice.plan(window.RetroVoice.getText(), voiceRec); lips = window.RetroVoice.lips ? window.RetroVoice.lips(plan, lipKeys) : null; if (lips && lips.reveal) plan.reveal = lips.reveal; R.lips = lips ? (lips.keyed ? 'keyed' : 'letters') : ''; R.held = lips && lips.held ? lips.held.map(x => ({ t: +x.t.toFixed(3), s: x.s, d: +x.d.toFixed(3) })) : null;
    T = timeline(plan.dur / BEAT); R.end = T.end; mo = buildMotion(); blinks = blinkPlan(T);
    R.line = { kind: plan.kind, dur: +plan.dur.toFixed(3), stress: (plan.stress || []).map(x => +x.toFixed(3)), at: LINE_AT, end: +T.lineEnd.toFixed(3), back: T.back };
    const lead = opts.atBeat != null ? 0 : LEAD;
    if (window.Retro.card) window.Retro.card.hide();
    const prefs = window.Retro.prefs();
    const ac = opts.silent || !prefs.sound ? null : (opts.ac || window.Retro.audio(true));
    if (RM) {
      if (ac) { music = window.RetroMusic.create(ac, { volume: prefs.music }); music.chime(); }
      slabTo('none'); slabCls(false, 'off');
      for (const n of [el.chr, el.bg, el.hud, el.skip, el.snd]) n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 400, easing: 'ease-out', fill: 'forwards' });
      setTimeout(() => { finish(false); sayLine(ac); }, 420);
      return;
    }
    if (ac) {
      music = window.RetroMusic.create(ac, { volume: prefs.music });
      const t0 = ac.currentTime + 0.12 + lead; sched = music.scheduleIntro(t0, { lineAt: LINE_AT, lineBeats: plan.dur / BEAT });
      stopVoice = window.RetroVoice.schedule(ac, t0 + LINE_AT * BEAT, plan);
      clock = { mode: 'audio', ac, t0, since: performance.now(), lastCt: ac.currentTime };
    } else {
      clock = { mode: 'perf', t0: performance.now() / 1000 + 0.05 + lead - (opts.atBeat || 0) * BEAT };
      if (opts.freeze) scrub = opts.atBeat || 0;
    }
  }
  function skip() { if (R.state === 'done' || R.state === 'loading') return; if (music) music.stop(0.4); if (stopVoice) stopVoice(); stopVoice = null; finish(true); }
  function finish(skipped) {
    if (R.state === 'done') return;
    R.state = 'done'; scrub = null; if (rend && rend.setMouth) rend.setMouth(0, 0, 0, 0); // a skip mid-line leaves no shape behind
    el.stage.classList.add('done'); el.stage.style.transform = '';
    el.hud.classList.add('gone'); el.skip.classList.add('hide'); el.snd.classList.add('hide');
    slabCls(false, 'off', 'chroma'); slabTo(''); el.app.removeAttribute('inert'); holdPage(false);
    el.chr.style.transform = el.shd.style.transform = ''; el.scrim.style.opacity = ''; el.bars.classList.remove('on');
    if (!RM) el.dlg.classList.remove('on');
    for (const n of [el.chr, el.bg, el.hud, el.skip, el.snd]) n.getAnimations().forEach(a => a.cancel());
    if (!skipped && music && clock && clock.mode === 'audio' && sched) { const m = music, left = clock.t0 + sched.end * BEAT - clock.ac.currentTime; setTimeout(() => m.stop(0.2), Math.max(0, left * 1000)); }
    parts.length = 0; shakes.length = 0; f2.clearRect(0, 0, IW, IH); s2.clearRect(0, 0, IW, IH);
    if (window.Retro.card && !handed) window.Retro.card.show({ yaw: 0, landing: !skipped && !RM });
    const sc = el.app.querySelector('.app-scroll'); if (sc && skipped) sc.scrollTop = 0;
    recFinish(skipped);
    window.Retro.emit('intro-done', { skipped });
  }
  // Reduced motion: no movement, but his line still plays over Home with the dialogue box.
  function sayLine(ac) {
    if (!plan) return;
    const t0 = ac ? ac.currentTime + 0.25 : 0, p0 = performance.now() + 250;
    if (ac) stopVoice = window.RetroVoice.schedule(ac, t0, plan);
    el.dlg.classList.add('on'); el.dlgText.textContent = '';
    const tick = () => {
      const t = (performance.now() - p0) / 1000;
      el.dlgText.textContent = plan.text.slice(0, plan.reveal(Math.max(0, t)));
      if (t < plan.dur + 1.2) requestAnimationFrame(tick); else el.dlg.classList.remove('on');
    };
    requestAnimationFrame(tick);
  }
  function toGate() {
    R.state = 'gate'; R.beat = 0; clock = null; music = null; sched = null; scrub = null; gateYaw = 0; userYaw = 0;
    el.stage.classList.remove('done'); el.hud.classList.remove('go', 'gone'); el.skip.classList.remove('hide'); el.snd.classList.remove('hide');
    slabCls(true, 'off'); el.app.setAttribute('inert', ''); slabTo(`translate3d(${-W * 2}px,0,0)`); holdPage(true);
    el.chr.style.opacity = el.shd.style.opacity = ''; el.dlg.classList.remove('on'); f2.clearRect(0, 0, IW, IH);
    const sc = el.app.querySelector('.app-scroll'); if (sc) sc.scrollTop = 0;
    window.Retro.emit('intro-start');
  }

  // ── Intro report: how this device played it (numbers only; Options → Intro shows it) ──
  // Saved device-only in localStorage 'dailyos-retro:perf' (last 3 runs), never synced or backed up.
  const PERF_KEY = 'dailyos-retro:perf';
  let rec = null, perfFrom = 0, bootReported = false;
  function recStart() { rec = { from: perfFrom || performance.now(), at: Date.now(), frames: [], move: 0, maxStep: 0, stalls: 0, why: '' }; perfFrom = 0; }
  function near(b) {
    const ev = [[0, 'start'], [HEAVES[0], 'heave 1'], [HEAVES[1], 'heave 2'], [HEAVES[2], 'heave 3'], [FALL_HIT, 'fall'], [6, 'BOOM'], [KIP_LAND, 'landing'], [10.75, 'glass crack']];
    if (T) ev.push([LINE_AT, 'his line'], [T.lineEnd, 'end of line'], [T.back, 'jump'], [T.fly1, 'into the card']);
    let best = ev[0]; for (const e of ev) if (Math.abs(e[0] - b) < Math.abs(best[0] - b)) best = e;
    if (b < 0) return 'before he moves';
    return Math.abs(best[0] - b) <= 0.6 ? best[1] : 'between events';
  }
  function recFinish(skipped) {
    const r = rec; rec = null;
    if (!r || r.frames.length < 4) return;
    const ds = [], fz = [];
    for (let i = 0; i < r.frames.length; i += 2) {
      const ms = r.frames[i], b = r.frames[i + 1]; ds.push(ms);
      if (ms > 100) fz.push({ ms: Math.round(ms), beat: +b.toFixed(2), near: near(b) });
    }
    const so = ds.slice().sort((a, b) => a - b), q = p => so[Math.min(so.length - 1, Math.floor(p * (so.length - 1)))];
    const head = model && model.head && model.head.info;
    const report = {
      at: r.at, skipped: !!skipped, frames: ds.length, fps: Math.round(1000 / q(.5)), p95: Math.round(q(.95)), worst: Math.round(so[so.length - 1]),
      slow: ds.filter(x => x > 25).length, freezes: fz.slice(0, 8), freezeCount: fz.length,
      waitMs: r.move ? Math.round(r.move - r.from) : null, // Replay (or the start) → he moves: the gate hold, then the music lead
      clock: { mode: clock ? clock.mode : 'none', stepMs: Math.round(r.maxStep * 1000), latencyMs: clock && clock.ac ? Math.round((clock.ac.outputLatency || 0) * 1000) : null, stalls: r.stalls, why: r.why },
      boot: bootReported ? null : (window.RetroBoot && window.RetroBoot.times) || null,
      bake: head ? { ms: head.ms, cached: !!head.cached } : null,
      screen: `${Math.round(W)}×${Math.round(H)} @${window.devicePixelRatio || 1}x`,
    };
    bootReported = true;
    try { const all = JSON.parse(localStorage.getItem(PERF_KEY) || '[]'); all.unshift(report); localStorage.setItem(PERF_KEY, JSON.stringify(all.slice(0, 3))); } catch (e) { /* private mode or full: the report is only for looking at */ }
    R.report = report; window.Retro.emit('perf', report);
  }

  // ── FX: sparks, dust, shake, the glass crack ──────────────────────────────
  const toI = x => x * IW / W;
  function sparks(x, y, n, power = 1) {
    for (let i = 0; i < n; i++) parts.push({ k: 's', x, y, vx: -(30 + Math.random() * 190) * power + (Math.random() < .2 ? 90 : 0), vy: -(50 + Math.random() * 210) * power, life: 0, max: .22 + Math.random() * .38 });
  }
  function dust(x, y, n, spread = 1) {
    for (let i = 0; i < n; i++) parts.push({ k: 'd', x: x + (Math.random() - .5) * 30 * spread, y, vx: (Math.random() - .5) * 70 * spread, vy: -(8 + Math.random() * 30), life: 0, max: .5 + Math.random() * .5 });
  }
  function stepFx(dt) {
    f2.clearRect(0, 0, IW, IH);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.life += dt;
      if (p.life > p.max) { parts.splice(i, 1); continue; }
      const a = 1 - p.life / p.max;
      if (p.k === 's') {
        p.vy += 760 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        f2.fillStyle = a > .66 ? '#fff4fb' : a > .33 ? '#ff9ad5' : '#ff4fa3';
        f2.fillRect(Math.round(p.x), Math.round(p.y), 2, a > .5 ? 2 : 1);
      } else {
        p.vx *= .96; p.x += p.vx * dt; p.y += p.vy * dt;
        const s = Math.round(2 + (1 - a) * 7);
        f2.fillStyle = `rgba(196,176,214,${.32 * a})`; f2.fillRect(Math.round(p.x - s / 2), Math.round(p.y - s / 2), s, s);
      }
    }
  }
  function makeCrack(x, y) {
    const lines = [], n = 7;
    for (let i = 0; i < n; i++) {
      let a = (i / n) * Math.PI * 2 + Math.random() * .5, px = x, py = y; const pts = [[px, py]], len = 10 + Math.random() * 18;
      for (let k = 0; k < 4; k++) { a += (Math.random() - .5) * .7; px += Math.cos(a) * len / 4; py += Math.sin(a) * len / 4; pts.push([px, py]); }
      lines.push(pts);
    }
    return { x, y, lines };
  }
  function drawCrack(alpha) {
    if (!crack || alpha <= 0) return;
    f2.save(); f2.globalAlpha = alpha; f2.strokeStyle = 'rgba(255,255,255,.85)'; f2.lineWidth = 1;
    for (const pts of crack.lines) { f2.beginPath(); f2.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) f2.lineTo(p[0], p[1]); f2.stroke(); }
    f2.strokeStyle = 'rgba(255,170,220,.7)'; f2.beginPath(); f2.arc(crack.x, crack.y, 3, 0, Math.PI * 2); f2.stroke();
    f2.restore();
  }
  function shake(amp, dur) { if (!RM) shakes.push({ t0: performance.now() / 1000, amp, dur }); }
  function applyShake() {
    const now = performance.now() / 1000; let a = 0;
    for (let i = shakes.length - 1; i >= 0; i--) { const s = shakes[i], p = (now - s.t0) / s.dur; if (p >= 1) { shakes.splice(i, 1); continue; } a += s.amp * (1 - p) * (1 - p); }
    el.stage.style.transform = a > .2 ? `translate3d(${((Math.random() * 2 - 1) * a).toFixed(1)}px,${((Math.random() * 2 - 1) * a * .7).toFixed(1)}px,0)` : '';
  }

  // ── backdrop: card grid → stage floor (purple world) ──────────────────────
  function drawBackdrop(mix, c, vp, panel, shadow) {
    const w = IW, h = IH;
    g2.globalAlpha = 1;
    if (mix < 1) {
      const gr = g2.createRadialGradient(w / 2, h * .46, 0, w / 2, h * .46, Math.max(w, h) * .75);
      gr.addColorStop(0, '#5b3b7e'); gr.addColorStop(.55, '#3a2654'); gr.addColorStop(1, '#170f22');
      g2.fillStyle = gr; g2.fillRect(0, 0, w, h);
      const o = project(vp, [0, 0, -0.6], w, h), u = project(vp, [0.1, 0, -0.6], w, h), sp = u[0] - o[0];
      if (sp > 2) {
        for (let i = Math.floor(-o[0] / sp) - 1; o[0] + i * sp < w; i++) { g2.fillStyle = i % 5 === 0 ? 'rgba(244,196,255,.30)' : 'rgba(226,180,255,.12)'; g2.fillRect(Math.round(o[0] + i * sp), 0, 1, h); }
        for (let j = Math.floor(-o[1] / sp) - 1; o[1] + j * sp < h; j++) { g2.fillStyle = j % 5 === 0 ? 'rgba(244,196,255,.30)' : 'rgba(226,180,255,.12)'; g2.fillRect(0, Math.round(o[1] + j * sp), w, 1); }
      }
    }
    if (mix > 0) {
      g2.globalAlpha = mix;
      const hz = project(vp, [0, 0, -400], w, h)[1];
      const sky = g2.createLinearGradient(0, 0, 0, hz); sky.addColorStop(0, '#0c0911'); sky.addColorStop(1, '#1d1429');
      g2.fillStyle = sky; g2.fillRect(0, 0, w, Math.ceil(hz));
      const fl = g2.createLinearGradient(0, hz, 0, h); fl.addColorStop(0, '#120c19'); fl.addColorStop(1, '#2b1a3a');
      g2.fillStyle = fl; g2.fillRect(0, Math.floor(hz), w, h - Math.floor(hz));
      g2.fillStyle = 'rgba(255,120,205,.28)'; g2.fillRect(0, Math.round(hz), w, 1);
      for (let z = -18; z <= c.D - 0.9; z += 0.5) {
        const p = project(vp, [0, 0, z], w, h); if (!p) continue;
        g2.fillStyle = `rgba(196,140,255,${(0.05 + 0.32 * clamp(1 + z / 18)) * (z % 2.5 === 0 ? 1.6 : 1)})`;
        g2.fillRect(0, Math.round(p[1]), w, 1);
      }
      g2.strokeStyle = 'rgba(196,140,255,.2)'; g2.lineWidth = 1; g2.beginPath();
      for (let x = -16; x <= 16; x += 0.5) { const a = project(vp, [x, 0, -18], w, h), b = project(vp, [x, 0, c.D - 0.9], w, h); if (a && b) { g2.moveTo(a[0], a[1]); g2.lineTo(b[0], b[1]); } }
      g2.stroke();
      if (panel) { // contact shadow under the slab
        const x0 = toI(panel.x), x1 = toI(panel.x + panel.w), y = toI(panel.y + panel.h);
        const sg = g2.createLinearGradient(0, y, 0, y + 12); sg.addColorStop(0, 'rgba(0,0,0,.6)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
        g2.fillStyle = sg; g2.fillRect(x0 - 6, y, x1 - x0 + 12, 12);
      }
    }
    g2.globalAlpha = 1;
    blob(g2, vp, shadow);
  }
  function blob(g, vp, shadow) {
    if (!shadow || shadow[2] <= 0) return;
    const p = project(vp, [shadow[0], 0, shadow[1]], IW, IH), px = project(vp, [shadow[0] + (shadow[3] || .34), 0, shadow[1]], IW, IH), pz = project(vp, [shadow[0], 0, shadow[1] + .14], IW, IH);
    if (p && px && pz) { g.fillStyle = `rgba(8,2,14,${.45 * shadow[2]})`; g.beginPath(); g.ellipse(p[0], p[1], Math.abs(px[0] - p[0]), Math.max(1.5, Math.abs(pz[1] - p[1])), 0, 0, Math.PI * 2); g.fill(); }
  }

  // ── gate ──────────────────────────────────────────────────────────────────
  const gateBlink = A.blinker(), BLINKS = [0.05, 6.95, 8.6, 9.85, 11.7, 13.05];
  // Blinks on the beat grid (deterministic, so frozen frames match the live run), never while he
  // talks: a blink mid-word read as his eyes blanking out (round 8c). One lands just before the line.
  let blinks = BLINKS;
  function blinkPlan(T) {
    const out = BLINKS.filter(bb => bb < LINE_AT - .42 || bb > T.lineEnd + .3), pre = LINE_AT - .5;
    if (!out.some(bb => Math.abs(bb - pre) < .6)) out.push(pre);
    return out.sort((a, b) => a - b);
  }
  function gateFrame(t, dt) {
    const C = cams(), vp = vpOf(C.gate);
    if (!drag && !RM) gateYaw += dt * 0.55;
    const yaw = gateYaw + userYaw;
    const P = A.pose(model, [{ p: Cl.IDLE[0].sample(t) }], { look: A.toModel(model, [0, 0, 0, yaw], [0, C.gate.y, C.gate.D]) });
    rend.size(IW, IH); rend.clear(); rend.setFace(P.s.face || 0);
    const Mg = Ish.rootMatrix(0, 0, 0, yaw), skg = Ish.skin(model, P.sk), gz = A.eyesTo(model, skg, Mg, [0, C.gate.y, C.gate.D]);
    rend.setEyes(gz[0] * .85, gz[1] * .7, RM ? 0 : gateBlink(t));
    rend.draw({ vp, model: Mg, bones: skg.mats }); rend.present();
    drawBackdrop(0, C.gate, vp, null, null);
    f2.clearRect(0, 0, IW, IH);
    const a = ((yaw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), label = ['Front', 'Right side', 'Back', 'Left side'][Math.round(a / (Math.PI / 2)) % 4];
    if (label !== lastLabel) { el.view.textContent = label; lastLabel = label; }
  }

  // ── motion ────────────────────────────────────────────────────────────────
  // Every moment of the intro is a pure function of the beat (so scrubbing and frozen frames
  // match the live run). Root paths are laid out once per start/resize; footstep planners plant
  // his feet along them; hand-keyed clips (clips.js) drive the body on top.
  const RUN = { launch: .3, a: 8.5, vmax: 7.5 };                 // beat, m/s², m/s
  const FALL0 = 5.5, FALL_HIT = FALL0 + 8 / 30 / BEAT;           // loses his grip on the 3rd heave
  const KIP0 = 6.58, KIP_LAND = KIP0 + 14 / 30 / BEAT;
  const W0 = 7.75, W1 = 10.25, FIN0 = 10.3, DOLLY = 2.2;
  const HEAVES = [3, 4.5, 5.5], HEAVE0 = HEAVES.map(hb => hb - 9 / 30 / BEAT);
  const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a)), lerpA = (a, b, t) => a + wrapA(b - a) * t;
  const heaveF = (b, hb, f0, f1, f2v) => b < hb + .5 ? lerp(f0, f1, eOutExpo(seg(b, hb, hb + .5))) : lerp(f1, f2v, seg(b, hb + .5, hb + 1.5));
  let mo = null;
  function dragLayers(b, st) {
    const L = [{ p: st ? Cl.dragBody.sample(st.phi * Cl.dragBody.dur) : Cl.DRAG }];
    for (const hs of HEAVE0) { const tt = (b - hs) * BEAT; if (tt > 0 && tt < Cl.heave.dur) L.push({ p: Cl.heave.sample(tt), add: true }); }
    return L;
  }
  function buildMotion() {
    const C = cams(), S = C.stage, geo = panelGeo(S), Lc = Cl.LOCO, m = { S, geo };
    // 1) The run: turn from wherever the turntable left him to face left, set, accelerate off.
    const y0 = startYaw, dy = wrapA(-Math.PI / 2 - y0), tl = RUN.launch * BEAT, tc = RUN.vmax / RUN.a, dc = .5 * RUN.a * tc * tc;
    m.tl = tl;
    m.runPath = t => {
      const b = t / BEAT, tau = Math.max(0, t - tl), d = tau < tc ? .5 * RUN.a * tau * tau : dc + RUN.vmax * (tau - tc);
      return { x: -d, z: ZC * eInOut(seg(b, 0, 1.3)), yaw: y0 + dy * eOutCubic(seg(b, 0, .32)) };
    };
    m.runSt = A.steps(model, m.runPath, -LEAD, 2.1 * BEAT, Lc.run);
    // 2) The drag: his hands ride the slab's leading edge; the root follows from the hands.
    const charPx = 0.95 / (2 * halfW(S, ZC)) * W, e0 = -charPx * 0.8, e1 = geo.final;
    m.edge = b => lerp(e0, e1, b < 3 ? .30 * eOutCubic(seg(b, 2, 3)) : b < 4.5 ? heaveF(b, 3, .30, .56, .59) : heaveF(b, 4.5, .59, .85, .89));
    const rootD = Ish.rootMatrix(0, 0, ZC, DRAG_YAW), dragX = [], DT = 1 / 60, tA = 2 * BEAT, tB = FALL0 * BEAT;
    for (let t = tA; t <= tB + DT; t += DT) {
      const b = t / BEAT, P = A.pose(model, dragLayers(b, null), {}), hw = Ish.handWorld(model, Ish.skin(model, P.sk), rootD);
      dragX.push(worldX(S, m.edge(b) - 2, hw.mid[2]) - hw.mid[0]);
    }
    m.dragX = t => { const f = clamp((t - tA) / DT, 0, dragX.length - 1.0001), i = Math.floor(f); return lerp(dragX[i], dragX[i + 1], f - i); };
    m.dragPath = t => ({ x: m.dragX(t), z: ZC, yaw: DRAG_YAW });
    m.dragSt = A.steps(model, m.dragPath, tA - .3, tB + .1, Lc.drag);
    // 3) Fall and kip-up, from where the drag lets go.
    const back = [-Math.sin(DRAG_YAW), -Math.cos(DRAG_YAW)], xd = m.dragX(tB), r1 = (Cl.fall.sample(Cl.fall.dur).root || [0])[0];
    m.back = back; m.xd = xd; m.xk = xd + back[0] * r1; m.zk = ZC + back[1] * r1;
    // 4) Walk to the glass while the camera dollies in, so it is a short walk, not a march.
    const camEnd = S.D - DOLLY, zEnd = camEnd - CLOSE_D, xEnd = 0, trav = Math.atan2(xEnd - m.xk, zEnd - m.zk);
    m.camEnd = camEnd; m.xEnd = xEnd; m.zEnd = zEnd;
    m.walkPath = t => {
      const b = t / BEAT, u = eInOut(seg(b, W0 + .05, W1));
      const yaw = b < 9.4 ? lerpA(DRAG_YAW, trav, eOutCubic(seg(b, W0, W0 + .6))) : lerpA(trav, 0, eInOut(seg(b, 9.4, W1)));
      return { x: lerp(m.xk, xEnd, u), z: lerp(m.zk, zEnd, u), yaw };
    };
    m.walkSt = A.steps(model, m.walkPath, (W0 - .2) * BEAT, (W1 + .6) * BEAT, Lc.walk);
    return m;
  }
  const feetOf = (st, p) => ({ feet: A.feetCtl(model, [p.x, p.z, p.yaw], st) });

  // The character at beat b → { root: [x, y, z, yaw, pitch], layers, edge?, shadow? } (null = off stage).
  function charAt(b, t, cam) {
    if (b < 2) { // glance at you, set, turn, accelerate, sprint off to the left
      const tt = b * BEAT, p = mo.runPath(tt), st = mo.runSt.at(tt);
      if (p.x < -(halfW(cam, p.z) + .75)) return null;
      const glW = 1 - seg(b, .05, .4), setW = eOutCubic(seg(b, -.08, .3)) * (1 - seg(b, .42, .8)), runW = eInOut(seg(b, .26, .62));
      const tau = Math.max(0, tt - mo.tl), leanW = runW * (1 - seg(tau, .3, .95));
      const layers = [
        { p: Cl.IDLE[0].sample(t) },
        { p: Cl.glance.sample(Math.max(0, (b + LEAD / BEAT) * BEAT)), w: glW },
        { p: Cl.SET, w: setW },
        { p: Cl.runBody.sample(st.phi * Cl.runBody.dur), w: runW },
        { p: Cl.LEAN, w: leanW, add: true },
        { p: feetOf(st, p), w: seg(b, -LEAD / BEAT, -LEAD / BEAT + .25) },
      ];
      return { root: [p.x, 0, p.z, p.yaw, 0], layers, shadow: [p.x, p.z, 1] };
    }
    if (b < FALL0) { // the drag (walking backwards, heaving three times)
      const tt = b * BEAT, p = mo.dragPath(tt), st = mo.dragSt.at(tt);
      return { root: [p.x, 0, ZC, DRAG_YAW, 0], layers: dragLayers(b, st).concat({ p: feetOf(st, p) }), edge: mo.edge(b), shadow: [p.x, ZC, 1] };
    }
    if (b < KIP0) { // lost his grip: windmills, lands flat on his back
      const s = Cl.fall.sample((b - FALL0) * BEAT), r = s.root || [0, 0, 0, 0], w = seg(b, FALL0, FALL0 + .12);
      const tE = FALL0 * BEAT, pE = mo.dragPath(tE), stE = mo.dragSt.at(tE);
      const x = mo.xd + mo.back[0] * r[0], z = ZC + mo.back[1] * r[0], lie = clamp(-(r[3] || 0) / 90);
      const layers = dragLayers(b, stE).concat({ p: feetOf(stE, pE), w: 1 - w }, { p: s, w });
      const e5 = mo.edge(FALL0), edge = b < 6 ? lerp(e5, mo.geo.final, eInCubic(seg(b, FALL0, 6))) : mo.geo.final;
      return { root: [x, r[1] || 0, z, DRAG_YAW, (r[3] || 0) * D2R], layers, edge, shadow: [x - .45 * lie, z, 1, .34 + .5 * lie] };
    }
    if (b < W0) { // kip-up
      const s = Cl.kip.sample((b - KIP0) * BEAT), r = s.root || [0, 0, 0, 0], x = mo.xk + mo.back[0] * r[0], z = mo.zk + mo.back[1] * r[0];
      return { root: [x, r[1] || 0, z, DRAG_YAW, (r[3] || 0) * D2R], layers: [{ p: s }], shadow: [x - .3 * (1 - seg(b, 7.1, KIP_LAND)), z, 1, .5] };
    }
    if (b < T.back) { // walk to the glass, squat, point at you, say the line
      const tt = Math.min(b, W1 + .55) * BEAT, p = mo.walkPath(tt), st = mo.walkSt.at(tt);
      const walkW = eInOut(seg(b, W0, W0 + .25)) * (1 - eInOut(seg(b, 10.05, 10.32))), finW = eInOut(seg(b, FIN0 - .06, FIN0 + .06));
      const lt = (b - LINE_AT) * BEAT, env = b >= LINE_AT && b < T.lineEnd + .2 ? plan.env(lt) : 0, talking = clamp(seg(b, LINE_AT, LINE_AT + .2) * (1 - seg(b, T.lineEnd, T.lineEnd + .3)));
      // His delivery: the chin lifts into the first stressed syllable ("what's up"), then small
      // forward nods land on the later stresses. Stresses come from the recording's envelope.
      const { lift, nod } = delivery(lt), held = clamp(seg(b, LINE_AT - .2, LINE_AT) * (1 - seg(b, T.lineEnd, T.lineEnd + .45)));
      const ml = lipAt(b), talk = { rot: { jaw: [ml ? ml.open * 4.5 * ml.on : env * 13, 0, 0], neck: [(-2 * lift + 1.5 * nod) * held, 0, 0],
        head: [(-env * 2.5 - 6 * lift + 3.5 * nod) * held + Math.sin(b * Math.PI) * 1.2 * talking, Math.sin(b * Math.PI * .5) * 2.5 * talking, 1.5 * lift * held] } };
      const layers = [
        { p: Cl.IDLE[0].sample(t) },
        { p: Cl.kip.sample(Cl.kip.dur), w: 1 - seg(b, W0, W0 + .18) },
        { p: Cl.walkBody.sample(st.phi * Cl.walkBody.dur), w: walkW },
        { p: Cl.finale.sample(Math.max(0, (b - FIN0) * BEAT)), w: finW },
        { p: talk, add: true },
        { p: feetOf(st, p), w: seg(b, W0, W0 + .18) },
      ];
      return { root: [p.x, 0, p.z, p.yaw, 0], layers, shadow: [p.x, p.z, 1, .3], point: true };
    }
    if (b < T.fly1 + .1) { // jump into the player card (held one card frame past the hand-off)
      const s = Cl.jump.sample((b - T.back) * BEAT), r = s.root || [0, 0, 0, 0], tt = (W1 + .55) * BEAT, p = mo.walkPath(tt), st = mo.walkSt.at(tt);
      return { root: [p.x, r[1] || 0, p.z, 0, 0], layers: [{ p: s }, { p: feetOf(st, p), w: 1 - seg(b, T.back + .2, T.back + .4) }], fly: true };
    }
    return null;
  }

  // Head moves keyed to the stressed syllables (seconds into the line). lift: up over 0.14 s
  // into the first stress, then settles to a third and holds. nod: a 0.36 s dip on each later one.
  function delivery(lt) {
    const st = (plan && plan.stress) || [];
    let lift = 0, nod = 0;
    if (st.length) {
      const d = lt - st[0];
      lift = d < -.14 ? 0 : d < 0 ? eOutCubic((d + .14) / .14) : 1 - .65 * eInOut(clamp(d / .55));
      for (let i = 1; i < st.length; i++) { const e = lt - st[i]; if (e > -.08 && e < .28) nod = Math.max(nod, Math.sin(Math.PI * (e + .08) / .36)); }
    }
    return { lift, nod };
  }
  // His mouth shapes (when Ali's are baked, local only): the line's shape at beat b as indices into the
  // renderer's tiles, a missing shape standing in with its nearest (OO → OH, FV → MBP, CH → OO, AE → AA,
  // UH → EH, else REST).
  // on fades in over the first syllable and out after the last; the jaw only adds a little drop.
  const STAND_IN = { OO: 'OH', FV: 'MBP', CH: 'OO', AE: 'AA', UH: 'EH' };
  // What is painted for a spoken shape when its own picture reads badly at intro size under the
  // after-dark grade (reviewed round 8c; README has the reasons). The track keeps the spoken shape.
  const SHOWS_AS = { MBP: 'REST' }; // MBP's pressed, rolled-in lips vanish at intro size (his mouth read as gone); REST is closed with full lips
  function lipAt(b) {
    const MS = lips && T && rend && rend.mouthShapes ? rend.mouthShapes() : null;
    if (!MS || !MS.have[0]) return null;
    const ix = n => { n = SHOWS_AS[n] || n; let k = MS.shapes.indexOf(n); if (k < 0 || !MS.have[k]) k = MS.shapes.indexOf(STAND_IN[n] || 'REST'); return k >= 0 && MS.have[k] ? k : 0; };
    const on = clamp(seg(b, LINE_AT - .1, LINE_AT + .05) * (1 - seg(b, T.lineEnd + .05, T.lineEnd + .35)));
    const m = lips.at((b - LINE_AT) * BEAT);
    return { a: m.a, b: m.b, ia: ix(m.a), ib: ix(m.b), k: m.k, open: m.open, on };
  }
  // While he talks the face stays neutral (the smile panel's painted grin under a talking jaw
  // reads as yelling); the smirk lands after his last syllable.
  function faceAt(b, f) {
    if (!T) return f;
    const k = seg(b, LINE_AT - .35, LINE_AT - .05) * (1 - seg(b, T.lineEnd, T.lineEnd + .45));
    return lerp(f, Math.min(f, .12), k);
  }

  function playFrame(t, dt) {
    if (RM) return;
    const b = beatNow(); R.beat = +b.toFixed(3);
    const C = cams(), S = C.stage, k = eInOut(seg(b, 0, 1.3)), cam = mixCam(C.gate, S, k), geo = mo.geo;
    // Walking up to the glass the camera dollies in and rises to his eye line.
    if (b >= 7.7) { const u = eInOut(seg(b, 7.8, W1)); cam.D = lerp(S.D, mo.camEnd, u); cam.y = lerp(S.y, CLOSE_Y, u); }
    const vp = vpOf(cam), camPos = [0, cam.y, cam.D];
    const ch = charAt(b, t, cam);
    let M = null, bones = null, shadow = null, vpDraw = vp, edge = ch && ch.edge != null ? ch.edge : b >= 6 ? geo.final : -W;
    if (ch) {
      // He points "at you" a little off the lens axis (to his right, lower), like an actor does,
      // so the hand frames his face instead of covering it.
      const [x, y, z, yaw, pitch] = ch.root, look = A.toModel(model, [x, y, z, yaw], camPos);
      const aimT = A.toModel(model, [x, y, z, yaw], [camPos[0] - .42 * Math.cos(yaw), camPos[1] - .3, camPos[2] + .42 * Math.sin(yaw)]);
      const P = A.pose(model, ch.layers, { look, aim: { S: 'R', T: aimT } });
      M = Ish.rootMatrix(x, y, z, yaw, pitch, 0, HIP);
      const sk = Ish.skin(model, P.sk); bones = sk.mats; shadow = ch.shadow || null;
      rend.setFace(faceAt(b, P.s.face || 0)); R.face = +faceAt(b, P.s.face || 0).toFixed(3);
      const ml = lipAt(b); if (ml) { rend.setMouth(ml.ia, ml.ib, ml.k, ml.on); R.mouth = ml.on > 0 ? `${ml.a}${ml.k ? '>' + ml.b : ''}` : ''; }
      // Eye contact, and blinks on the beat grid (deterministic, so frozen frames match the live run).
      const gz = A.eyesTo(model, sk, M, camPos); let bl = 0;
      for (const bb of blinks) bl = Math.max(bl, A.blinkShape((b - bb) * BEAT));
      rend.setEyes(gz[0] * .85, gz[1] * .7, bl); R.blink = +bl.toFixed(3);
      { // his face on screen (CSS px), for the checks' close-ups
        const hp = model.pivots[Ish.B.head], hw = sk.world[Ish.B.head], f = project(vpDraw, m4.apply(M, m4.apply(hw, [hp[0], hp[1] + 14, hp[2] + 20])), W, H), t = project(vpDraw, m4.apply(M, m4.apply(hw, [hp[0], hp[1] + 114, hp[2] + 20])), W, H);
        R.head = f && t ? { x: Math.round(f[0]), y: Math.round(f[1]), s: Math.round(Math.hypot(t[0] - f[0], t[1] - f[1])) } : null; }
      if (ch.point && b >= 10.75 && !crack) { // fingertip on the glass
        const tip = m4.apply(M, m4.apply(sk.world[Ish.B.ixR], model.indexTip.R)), pp = project(vp, tip, IW, IH);
        if (pp) { crack = makeCrack(pp[0], pp[1]); shake(3, .15); window.Retro.buzz(18); logSync('tink', 10.75); }
      }
      if (ch.fly) { if (!flight) flight = makeFlight(ch.root[0], ch.root[2]); const u = seg(b, T.back, T.fly1); vpDraw = flightVP(vp, u); el.shd.style.opacity = String(1 - u); if (!flight.vpCard) el.chr.style.opacity = String(1 - u); }
    }

    // Heaves, the BOOM, the end (each fires once).
    for (const hb of HEAVES) if (b >= hb && !fired.has(hb)) { fired.add(hb); shake(hb === 5.5 ? 3 : 5, .22); if (hb !== 5.5) logSync('heave', hb); }
    if (b >= FALL_HIT && !fired.has('fall')) { fired.add('fall'); shake(4, .2); const p = project(vp, [mo.xk, 0, mo.zk], IW, IH); if (p) dust(p[0], p[1], 8, 1.4); }
    if (b >= 6 && !boomDone) boom(geo);
    if (b >= KIP_LAND && !fired.has('land')) { fired.add('land'); shake(2.5, .15); }
    // Hand-off: on the frame he lands where the card draws him, the card takes over (its
    // 'land' clip starts from the jump's last pose); the intro holds that pose one more card frame.
    if (b >= T.fly1 && !handed && flight && flight.vpCard) { handed = true; window.Retro.card.show({ yaw: 0, landing: !RM }); }
    if (b >= T.end && !done) { done = true; finish(false); return; }

    // The slab.
    let px, py, ps;
    if (b < 6) { px = edge - geo.w; py = geo.top; ps = geo.s; }
    else { const z = eOutExpo(seg(b, 6.02, 6.9)); px = lerp((W - geo.w) / 2, 0, z); py = lerp(geo.top, 0, z); ps = lerp(geo.s, 1, z); }
    slabTo(`translate3d(${px.toFixed(2)}px,${py.toFixed(2)}px,0) scale(${ps.toFixed(5)})`);

    // Cutscene dressing: scrim behind him, letterbox, dialogue box.
    const scrim = b < 6.3 ? 0 : b < T.back ? lerp(.38, .62, seg(b, 7.8, 8.4)) * seg(b, 6.3, 7) : .62 * (1 - seg(b, T.back + .1, T.fly1));
    el.scrim.style.opacity = scrim.toFixed(3);
    el.bars.classList.toggle('on', b >= 7.9 && b < T.back + .2);
    const talking = b >= 10.95 && b < T.back + .1;
    el.dlg.classList.toggle('on', talking);
    if (talking) { const n = plan.reveal(Math.max(0, (b - LINE_AT) * BEAT)); if (el.dlgText.textContent.length !== n) el.dlgText.textContent = plan.text.slice(0, n); }

    // Sparks while it scrapes; dust when it lands.
    const corner = [toI(edge), toI(geo.top + geo.h) - 1];
    for (const hb of [3, 4.5]) if (b >= hb && b < hb + .7) sparks(corner[0], corner[1], Math.round(160 * dt * (1 - (b - hb) / .7)) + (Math.random() < .5 ? 1 : 0));
    if (b >= 2 && b < 5.5 && Math.random() < dt * 6) dust(corner[0] - 6, corner[1], 1, .5);
    if (b >= 5.5 && b < 6 && Math.random() < .6) sparks(corner[0], corner[1], 2, 1.3);

    rend.size(IW, IH); rend.clear();
    if (M && bones) rend.draw({ vp: vpDraw, model: M, bones });
    rend.present();
    s2.clearRect(0, 0, IW, IH);
    if (b < 6.9) drawBackdrop(k, cam, vp, b >= 2 || b < 0 ? { x: px, y: py, w: geo.w, h: geo.h } : null, b < 6 ? shadow : null);
    else g2.clearRect(0, 0, IW, IH);
    if (b >= 6) blob(s2, vpDraw, shadow); // after the BOOM he stands on the glass, in front of the app
    if (b >= 6.45 && b < 6.6 && parts.length) parts.length = 0;
    stepFx(dt);
    if (crack) drawCrack(b < T.lineEnd ? 1 : 1 - seg(b, T.lineEnd, T.lineEnd + .6));
    applyShake();
  }

  // The jump into the card is rendered, never scaled as a picture: every frame the whole body
  // is drawn through a camera that slides from the close-up to the card's own camera (mapped
  // into window space), so legs that were below the screen in the close-up are drawn too.
  // On the last frame he is exactly where, and exactly as big as, the card draws him.
  function makeFlight(rootX, rootZ) {
    const card = window.Retro.card && document.querySelector('[data-ish-card]') ? window.Retro.card.place() : null;
    let vpCard = null;
    if (card && card.rect && card.rect[2] > 4) {
      const [bl, bt, bw, bh] = card.rect, c = card.cam, A = new Float32Array(16);
      A[0] = bw / W; A[5] = bh / H; A[10] = 1; A[15] = 1; A[12] = (2 * bl + bw) / W - 1; A[13] = 1 - (2 * bt + bh) / H;
      vpCard = m4.mul(A, m4.mul(m4.persp(c.fov * D2R, bw / bh, .1, 40), m4.lookAt([rootX + c.pos[0], c.pos[1], rootZ + c.pos[2]], [rootX, c.y, rootZ])));
    }
    window.Retro.buzz(10);
    return { vpCard };
  }
  function flightVP(vp, u) {
    const e = eInOut(u), out = new Float32Array(16);
    if (flight.vpCard) for (let i = 0; i < 16; i++) out[i] = vp[i] + (flight.vpCard[i] - vp[i]) * e;
    else { // no card on screen: shrink away up and to the right
      const A = new Float32Array(16); A[0] = A[5] = 1 - .8 * e; A[10] = A[15] = 1; A[12] = .9 * e; A[13] = .9 * e;
      out.set(m4.mul(A, vp));
    }
    // The arc: a lift in clip space (× w, so it is a straight screen offset).
    const lift = Math.sin(Math.PI * u) * .3;
    out[1] += out[3] * lift; out[5] += out[7] * lift; out[9] += out[11] * lift; out[13] += out[15] * lift;
    return out;
  }

  function boom(geo) {
    boomDone = true;
    slabCls(false, 'off'); if (el.slab) { el.slab.classList.add('chroma'); setTimeout(() => el.slab.classList.remove('chroma'), 220); }
    el.flash.animate([{ opacity: .95 }, { opacity: 0 }], { duration: 170, easing: 'ease-out' });
    el.crt.animate([{ opacity: 1, transform: 'scaleY(.02)' }, { opacity: 1, transform: 'scaleY(1)', offset: .45 }, { opacity: 0, transform: 'scaleY(1)' }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)' });
    shake(16, .42);
    window.Retro.buzz([30, 30, 60]);
    const y = toI(geo.top + geo.h) - 1, x0 = toI((W - geo.w) / 2), x1 = toI((W + geo.w) / 2);
    sparks(x1, y, 26, 1.3); for (let x = x0; x < x1; x += 14) dust(x, y, 1, 1);
    logSync('boom', 6);
  }

  // ── loop ──────────────────────────────────────────────────────────────────
  let lastTs = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    const raw = lastTs ? ts - lastTs : 0;
    const dt = Math.min(.05, Math.max(0, (ts - (lastTs || ts)) / 1000)); lastTs = ts;
    if (dt > 0) R.fps = Math.round(R.fps ? R.fps * .9 + .1 / dt : 1 / dt);
    const t = ts / 1000;
    if (R.state === 'gate') gateFrame(t, dt);
    else if (R.state === 'play') { playFrame(t, dt); if (rec && raw > 0) { rec.frames.push(raw, R.beat); if (!rec.move && R.beat > 0.02) rec.move = performance.now(); } }
    if (DEBUG) debugTick();
  }

  // ── input ─────────────────────────────────────────────────────────────────
  el.hud.addEventListener('pointerdown', e => { if (R.state !== 'gate' || e.target.closest('button')) return; drag = { x: e.clientX, id: e.pointerId, moved: false, y0: userYaw }; el.hud.setPointerCapture(e.pointerId); });
  el.hud.addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 8) drag.moved = true; if (drag.moved) userYaw = drag.y0 + dx * 0.011; });
  el.hud.addEventListener('pointerup', e => { if (!drag || e.pointerId !== drag.id) return; const moved = drag.moved; drag = null; if (!moved) start(); });
  el.hud.addEventListener('pointercancel', () => { drag = null; });
  el.start.addEventListener('click', e => { e.stopPropagation(); start(); });
  el.skip.addEventListener('click', skip);
  const paintSnd = () => { const on = window.Retro.prefs().sound; el.snd.setAttribute('aria-pressed', String(on)); el.snd.textContent = on ? 'Sound on' : 'Sound off'; };
  el.snd.addEventListener('click', () => { const on = !window.Retro.prefs().sound; window.Retro.setPref('sound', on); if (music) music.setMuted(!on); paintSnd(); });
  window.Retro.on('prefs', paintSnd);
  addEventListener('keydown', e => {
    if (R.state === 'gate' && (e.key === 'Enter' || e.key === ' ') && (!e.target.closest || !e.target.closest('button:not(#start)'))) { e.preventDefault(); start(); }
    else if (R.state === 'gate' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) userYaw += e.key === 'ArrowLeft' ? -.35 : .35;
    else if (e.key === 'Escape' && R.state === 'play') skip();
  });
  addEventListener('resize', resize);
  // Settings → Replay intro behaves like picking Retro in the theme sheet: the tap already
  // unlocked sound, so after a short look at the card it starts by itself.
  window.Retro.intro = {
    replay() {
      if (R.state === 'play' || !model) return;
      const ac = window.Retro.prefs().sound ? window.Retro.audio(true) : null;
      perfFrom = performance.now(); toGate(); if (ac && window.RetroMusic.prime) window.RetroMusic.prime(ac); // the score's buffers, built during the hold
      setTimeout(() => start({ ac }), REPLAY_HOLD);
    },
  };
  window.Retro.on('voice', v => { voiceRec = v; });

  // ── debug ─────────────────────────────────────────────────────────────────
  let dbgT = null, dbgR = null, dbgF = null;
  function debugTick() {
    if (!dbgT) {
      el.dbg.hidden = false;
      el.dbg.innerHTML = '<span id="dbgT"></span><input id="dbgR" type="range" min="-0.5" max="16" step="0.05" value="0" aria-label="Scrub beat"><label><input id="dbgF" type="checkbox"> hold at slider (silent)</label><a href="lab.html">model lab →</a>';
      dbgT = $('dbgT'); dbgR = $('dbgR'); dbgF = $('dbgF');
      dbgF.addEventListener('change', () => { if (dbgF.checked) { if (R.state === 'gate') start({ silent: true }); if (music) { music.stop(0); music = null; } scrub = +dbgR.value; } else scrub = null; });
      dbgR.addEventListener('input', () => { if (dbgF.checked) scrub = +dbgR.value; });
    }
    if (T) dbgR.max = String(T.end);
    dbgT.textContent = `${R.state} · beat ${R.beat.toFixed(2)} / ${T ? T.end.toFixed(1) : '—'} · ${R.fps} fps · ${model ? model.tris : 0} tris · ${IW}×${IH}`;
  }

  // ── boot ──────────────────────────────────────────────────────────────────
  // In the app (boot.js sets RetroBoot.mode): 'home' = a normal launch, straight to the pages while the
  // model loads for the Home card; 'intro' = Retro was just picked: play it like Replay intro.
  const MODE = (window.RetroBoot && window.RetroBoot.mode) || (Q.has('home') ? 'home' : 'gate');
  (async function boot() {
    resize();
    slabTo(`translate3d(${-W * 2}px,0,0)`); holdPage(true);
    el.start.style.visibility = 'hidden';
    if (MODE === 'home') { R.state = 'gate'; finish(true); }
    paintSnd();
    window.RetroVoice.load().then(v => { voiceRec = v; });
    if (window.RetroVoice.loadLips) window.RetroVoice.loadLips().then(k => { lipKeys = k; }); // his keyed mouth track (local/, his Mac only)
    try {
      model = await A.ready();
      rend = PS2.createRenderer(el.chr, model); rend.setLook(A.LOOK); rend.setPost({ on: !/[?&]post=0\b/.test(location.search) }); rend.size(IW, IH, H);
    } catch (e) {
      if (window.Retro.file('assets/card.png')) console.error(e); // no pack = no model, not an error
      el.load.textContent = 'Model failed to load'; if (R.state !== 'done') { R.state = 'gate'; finish(true); } window.__ready = true; return;
    }
    el.poly.textContent = model.tris.toLocaleString('en-US');
    el.load.hidden = true; el.start.style.visibility = '';
    if (R.state !== 'done') R.state = 'gate'; window.__ready = true;
    if (Q.has('t')) { await Promise.all([window.RetroVoice.load().then(v => { voiceRec = v; }), window.RetroVoice.loadLips ? window.RetroVoice.loadLips().then(k => { lipKeys = k; }) : 0]); start({ silent: true, atBeat: +Q.get('t'), freeze: Q.has('freeze') }); }
    requestAnimationFrame(frame);
    if (MODE === 'intro') window.Retro.intro.replay();
  })();
})();
